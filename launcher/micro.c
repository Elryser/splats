// SPLATS-micro.exe: the part of SPLATS that listens (1.9.1). SPLATS does not come with it: the engine downloads it when the
// player asks for it in Settings > The voice, and deletes it when they take it away. Without it, nothing here can listen.
//   Everything stays on this PC. The sound goes to Vosk (libvosk.dll, a free recognizer that works offline) and nowhere else:
// it is never kept, never sent. Only what is said to SPLATS (its name first, or the answer to its question) reaches the
// engine, as text, on 127.0.0.1.
//   The microphone is really closed, not just ignored, when the player pauses it, during a voice call (Discord and the like)
// and while OBS is live; it comes back on its own.
//   SPLATS-micro.exe <data folder>     started and stopped by SPLATS.exe (launcher.c)
// Build: build.sh. The same file builds on Linux for the tests, with a sound file in place of the microphone.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define COBJMACROS
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <initguid.h>
#include <objbase.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <functiondiscoverykeys_devpkey.h>
#else
#include <arpa/inet.h>
#include <dlfcn.h>
#include <netinet/in.h>
#include <pthread.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
#endif
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define RATE 16000
#define ARMED_MS 6000 /* the name alone: how long the question may take to come */
#define ASK_MS 900    /* the name alone, then silence: SPLATS says "yes?" */

/* ---------- the two systems ---------- */

#ifdef _WIN32
typedef SOCKET Sock;
#define NO_SOCK INVALID_SOCKET
static CRITICAL_SECTION g_cs;
static void lock(void) { EnterCriticalSection(&g_cs); }
static void unlock(void) { LeaveCriticalSection(&g_cs); }
static long long now(void) { return (long long)GetTickCount64(); }
static void nap(int ms) { Sleep(ms); }
typedef struct { void (*fn)(void); } Start;
static DWORD WINAPI threadMain(LPVOID p) {
  Start s = *(Start *)p;
  free(p);
  s.fn();
  return 0;
}
static void startThread(void (*fn)(void)) {
  Start *s = malloc(sizeof *s);
  s->fn = fn;
  CloseHandle(CreateThread(NULL, 0, threadMain, s, 0, NULL));
}
#else
typedef int Sock;
#define NO_SOCK (-1)
#define closesocket close
static pthread_mutex_t g_cs = PTHREAD_MUTEX_INITIALIZER;
static void lock(void) { pthread_mutex_lock(&g_cs); }
static void unlock(void) { pthread_mutex_unlock(&g_cs); }
static long long now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000LL + t.tv_nsec / 1000000;
}
static void nap(int ms) { usleep(ms * 1000); }
static void *threadMain(void *p) {
  ((void (*)(void))p)();
  return NULL;
}
static void startThread(void (*fn)(void)) {
  pthread_t t;
  pthread_create(&t, NULL, threadMain, (void *)fn);
  pthread_detach(t);
}
#endif

/* ---------- what the engine asked for, and where things stand (under the lock) ---------- */

enum { BUSY_CALL = 1, BUSY_LIVE = 2 };
typedef struct {
  char model[32];     /* the folder of the language, next to this program */
  char device[400];   /* the microphone's id; empty: Windows' own choice */
  int mask;           /* BUSY_*: what closes the microphone */
  int key;            /* the function key of the shortcut (Ctrl+Shift+F..), 0: none */
  char wake[600];     /* SPLATS's name as Vosk writes it: "|ce plat|plat|" */
  char stops[600];    /* what is obeyed while SPLATS itself is talking */
  char loose[600];    /* the words after which anything may come ("search ..."): the sentence is heard again without the list */
  int always;         /* every sentence is (the player has their own language model) */
} Config;
static Config g_cfg;
static char *g_phrases = NULL; /* "a b c|d e f": what may be said */
static int g_ready = 0, g_rebuild = 0, g_connected = 0, g_paused = 0, g_busy = 0, g_live = 0, g_level = 0, g_webTalk = 0;
static int g_openFor = 0;           /* asked window without the name, to start once SPLATS has stopped talking */
static long long g_openAsked = 0, g_openUntil = 0;
static int g_openLoose = 0;         /* ... for the search: whatever is said */
static char g_mic[16] = "off", g_code[20] = "";
static char g_dir[1024], g_portFile[1100];

static int g_port = 0;

/* ---------- to the engine ---------- */

static int readPort(void) {
  char buf[32] = "";
#ifdef _WIN32
  wchar_t w[1100];
  MultiByteToWideChar(CP_UTF8, 0, g_portFile, -1, w, 1100);
  FILE *f = _wfopen(w, L"rb");
#else
  FILE *f = fopen(g_portFile, "rb");
#endif
  if (!f) return 0;
  size_t n = fread(buf, 1, sizeof buf - 1, f);
  fclose(f);
  buf[n] = 0;
  int port = atoi(buf);
  return port > 0 && port < 65536 ? port : 0;
}

static Sock dial(void) {
  int port = readPort();
  if (!port) return NO_SOCK;
  g_port = port;
  Sock s = socket(AF_INET, SOCK_STREAM, 0);
  if (s == NO_SOCK) return NO_SOCK;
  struct sockaddr_in a;
  memset(&a, 0, sizeof a);
  a.sin_family = AF_INET;
  a.sin_port = htons((unsigned short)port);
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (connect(s, (struct sockaddr *)&a, sizeof a) != 0) {
    closesocket(s);
    return NO_SOCK;
  }
  return s;
}
static int sendAll(Sock s, const char *p, int n) {
  while (n > 0) {
    int put = (int)send(s, p, n, 0);
    if (put <= 0) return 0;
    p += put;
    n -= put;
  }
  return 1;
}

/* What is waiting to be sent: a slow engine never holds the microphone up. */
typedef struct Mail { char path[40]; char *body; struct Mail *next; } Mail;
static Mail *g_mail = NULL;
static void post(const char *path, const char *body) {
  Mail *m = malloc(sizeof *m), **at;
  snprintf(m->path, sizeof m->path, "%s", path);
  m->body = malloc(strlen(body) + 1);
  strcpy(m->body, body);
  m->next = NULL;
  lock();
  int n = 0;
  for (at = &g_mail; *at; at = &(*at)->next) n++;
  if (n < 50) *at = m;
  unlock();
  if (n >= 50) free(m->body), free(m);
}
static void mailLoop(void) {
  for (;;) {
    lock();
    Mail *m = g_mail;
    if (m) g_mail = m->next;
    unlock();
    if (!m) {
      nap(10);
      continue;
    }
    Sock s = dial();
    if (s != NO_SOCK) {
      char head[300], back[512];
      int n = snprintf(head, sizeof head, "POST /api/micro/%s HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nX-Splats: 1\r\nContent-Type: application/json\r\nContent-Length: %u\r\nConnection: close\r\n\r\n",
                       m->path, g_port, (unsigned)strlen(m->body));
      if (sendAll(s, head, n) && sendAll(s, m->body, (int)strlen(m->body)))
        while (recv(s, back, sizeof back, 0) > 0) {}
      closesocket(s);
    }
    free(m->body);
    free(m);
  }
}

typedef struct { char *p; size_t n, cap; } Buf;
static void add(Buf *b, const char *s, size_t n) {
  if (b->n + n + 1 > b->cap) {
    b->cap = (b->n + n + 1) * 2;
    b->p = realloc(b->p, b->cap);
  }
  memcpy(b->p + b->n, s, n);
  b->n += n;
  b->p[b->n] = 0;
}
static void adds(Buf *b, const char *s) { add(b, s, strlen(s)); }
/* As the inside of a JSON string. */
static void addJson(Buf *b, const char *s) {
  char u[8];
  for (; *s; s++) {
    unsigned char c = (unsigned char)*s;
    if (c == '"' || c == '\\') snprintf(u, sizeof u, "\\%c", c);
    else if (c < 0x20) snprintf(u, sizeof u, "\\u%04x", c);
    else u[0] = (char)c, u[1] = 0;
    adds(b, u);
  }
}

static void tellState(void) {
  char out[300];
  lock();
  snprintf(out, sizeof out, "{\"mic\":\"%s\",\"code\":\"%s\",\"paused\":%s,\"call\":%s,\"live\":%s}", g_mic, g_code, g_paused ? "true" : "false",
           g_busy & BUSY_CALL ? "true" : "false", (g_busy & BUSY_LIVE) || g_live ? "true" : "false");
  unlock();
  static char last[300];
  static int lastPort = -1;
  if (!strcmp(last, out) && lastPort == g_connected) return;
  strcpy(last, out);
  lastPort = g_connected;
  if (g_connected) post("state", out);
}
static void setMic(const char *s, long code) {
  lock();
  snprintf(g_mic, sizeof g_mic, "%s", s);
  if (code) snprintf(g_code, sizeof g_code, "%08lX", (unsigned long)code & 0xFFFFFFFFul);
  else g_code[0] = 0;
  unlock();
  tellState();
}

/* One order: "name<tab>value<tab>value". */
static void obey(char *line) {
  char *f[10] = {0};
  int n = 0;
  if (!strncmp(line, "phrases\t", 8)) {
    lock();
    free(g_phrases);
    g_phrases = malloc(strlen(line + 8) + 1);
    strcpy(g_phrases, line + 8);
    g_rebuild = g_ready = 1;
    unlock();
    return;
  }
  for (char *p = line; p && n < 10; n++) {
    f[n] = p;
    p = strchr(p, '\t');
    if (p) *p++ = 0;
  }
#define ARG(i) (f[i] ? f[i] : "")
  lock();
  if (!strcmp(f[0], "set")) {
    if (strcmp(g_cfg.model, ARG(1))) g_rebuild = 1;
    snprintf(g_cfg.model, sizeof g_cfg.model, "%s", ARG(1));
    snprintf(g_cfg.device, sizeof g_cfg.device, "%s", ARG(2));
    g_cfg.mask = atoi(ARG(3));
    g_cfg.key = atoi(ARG(4));
    snprintf(g_cfg.wake, sizeof g_cfg.wake, "%s", ARG(5));
    snprintf(g_cfg.stops, sizeof g_cfg.stops, "%s", ARG(6));
    snprintf(g_cfg.loose, sizeof g_cfg.loose, "%s", ARG(7));
    g_cfg.always = atoi(ARG(8));
  } else if (!strcmp(f[0], "open")) {
    g_openLoose = !strcmp(ARG(2), "free");
    g_openFor = g_openLoose ? 0 : atoi(ARG(1));
    g_openAsked = now();
    g_openUntil = g_openLoose ? now() + atoi(ARG(1)) : 0; /* the player has just clicked: at once */
  } else if (!strcmp(f[0], "shut")) g_openFor = g_openLoose = 0, g_openUntil = 0;
  else if (!strcmp(f[0], "talk")) g_webTalk = atoi(ARG(1));
  else if (!strcmp(f[0], "pause")) g_paused = atoi(ARG(1));
  else if (!strcmp(f[0], "live")) g_live = atoi(ARG(1));
  else if (!strcmp(f[0], "level")) g_level = atoi(ARG(1));
  unlock();
  tellState();
}

/* What has come of the engine's stream: its pieces ("1a2\r\n", that many bytes, an empty line), and in them one order a
   line. What is not whole yet stays in `raw` and `line`. */
static void pieces(Buf *raw, Buf *line, long *left) {
  size_t at = 0;
  while (at < raw->n) {
    if (*left <= 0) {
      char *nl = memchr(raw->p + at, '\n', raw->n - at);
      if (!nl) break;
      if (nl - (raw->p + at) > 1) *left = strtol(raw->p + at, NULL, 16);
      at = (size_t)(nl + 1 - raw->p);
      continue;
    }
    size_t take = raw->n - at < (size_t)*left ? raw->n - at : (size_t)*left;
    for (size_t i = 0; i < take; i++) {
      char c = raw->p[at + i];
      if (c != '\n') {
        add(line, &c, 1);
        continue;
      }
      if (line->n > 6 && !strncmp(line->p, "data: ", 6)) obey(line->p + 6);
      line->n = 0;
    }
    at += take;
    *left -= (long)take;
  }
  memmove(raw->p, raw->p + at, raw->n - at + 1);
  raw->n -= at;
}

static void hello(void);
/* The engine's orders, as server-sent events; the microphone stays closed while there is no engine. */
static void liveLoop(void) {
  Buf raw = {0}, line = {0};
  char got[8192];
  for (;; nap(700)) {
    Sock s = dial();
    if (s == NO_SOCK) continue;
    int n = snprintf(got, sizeof got, "GET /api/micro/live HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nX-Splats: 1\r\nAccept: text/event-stream\r\n\r\n", g_port);
    int ok = sendAll(s, got, n), inBody = 0;
    long left = 0; /* of the current chunk */
    raw.n = line.n = 0;
    while (ok && (n = (int)recv(s, got, sizeof got, 0)) > 0) {
      add(&raw, got, n);
      if (!inBody) {
        char *end = strstr(raw.p, "\r\n\r\n");
        if (!end) continue;
        if (strncmp(raw.p, "HTTP/1.1 200", 12) || !strstr(raw.p, "text/event-stream")) break;
        size_t head = (size_t)(end + 4 - raw.p);
        memmove(raw.p, raw.p + head, raw.n - head + 1);
        raw.n -= head;
        inBody = 1;
        lock();
        g_connected = 1;
        unlock();
        hello();
        tellState();
      }
      pieces(&raw, &line, &left);
    }
    closesocket(s);
    lock();
    g_connected = g_ready = 0;
    unlock();
  }
}

/* ---------- Vosk ---------- */

typedef struct VoskModel VoskModel;
typedef struct VoskRecognizer VoskRecognizer;
static VoskModel *(*v_model)(const char *);
static void (*v_modelFree)(VoskModel *);
static int (*v_word)(VoskModel *, const char *);
static VoskRecognizer *(*v_new)(VoskModel *, float, const char *);
static VoskRecognizer *(*v_newLoose)(VoskModel *, float);
static void (*v_words)(VoskRecognizer *, int);
static int (*v_accept)(VoskRecognizer *, const short *, int);
static const char *(*v_result)(VoskRecognizer *);
static const char *(*v_partial)(VoskRecognizer *);
static const char *(*v_final)(VoskRecognizer *);
static void (*v_reset)(VoskRecognizer *);
static void (*v_free)(VoskRecognizer *);
static void (*v_log)(int);
static VoskModel *g_model = NULL;
static VoskRecognizer *g_rec = NULL;
static char g_modelName[32] = "";

static int loadVosk(void) {
  if (v_model) return 1;
#ifdef _WIN32
  wchar_t dir[1024], dll[1100];
  MultiByteToWideChar(CP_UTF8, 0, g_dir, -1, dir, 1024);
  swprintf(dll, 1100, L"%ls\\libvosk.dll", dir);
  HMODULE h = LoadLibraryExW(dll, NULL, LOAD_WITH_ALTERED_SEARCH_PATH); /* its own folder first: the three libraries it needs */
#define GET(f, name) *(FARPROC *)&f = GetProcAddress(h, name)
#else
  void *h = dlopen(getenv("SPLATS_VOSK"), RTLD_NOW);
#define GET(f, name) *(void **)&f = dlsym(h, name)
#endif
  if (!h) return 0;
  GET(v_log, "vosk_set_log_level");
  GET(v_modelFree, "vosk_model_free");
  GET(v_word, "vosk_model_find_word");
  GET(v_new, "vosk_recognizer_new_grm");
  GET(v_newLoose, "vosk_recognizer_new");
  GET(v_words, "vosk_recognizer_set_words");
  GET(v_accept, "vosk_recognizer_accept_waveform_s");
  GET(v_result, "vosk_recognizer_result");
  GET(v_partial, "vosk_recognizer_partial_result");
  GET(v_final, "vosk_recognizer_final_result");
  GET(v_reset, "vosk_recognizer_reset");
  GET(v_free, "vosk_recognizer_free");
  GET(v_model, "vosk_model_new");
  if (v_log) v_log(-1);
  return v_model && v_modelFree && v_word && v_new && v_words && v_accept && v_result && v_partial && v_final && v_reset && v_free;
}

/* One word as the language file knows it: itself, or cut into words it knows (Japanese and Chinese are not written with
   spaces; "l'arme" may be known as "l'" and "arme"). Fewest pieces; 0 when it cannot be done. */
static int known(const char *w, Buf *out) {
  if (v_word(g_model, w) >= 0) {
    adds(out, w);
    return 1;
  }
  int n = (int)strlen(w), cut[200], from[200];
  if (n >= 199) return 0;
  int wide = 0;
  for (int i = 0; i < n; i++) wide |= (unsigned char)w[i] >= 0xE1; /* the scripts without spaces */
  if (!wide && !strchr(w, '\'')) return 0;
  char piece[200];
  for (int i = 0; i <= n; i++) cut[i] = i ? 999 : 0, from[i] = -1;
  for (int i = 1; i <= n; i++) {
    if (((unsigned char)w[i] & 0xC0) == 0x80) continue; /* inside a letter */
    for (int j = i - 1; j >= 0; j--) {
      if (cut[j] >= 999 || cut[j] + 1 >= cut[i] || ((unsigned char)w[j] & 0xC0) == 0x80) continue;
      if (!wide && j && w[j - 1] != '\'') continue;
      memcpy(piece, w + j, (size_t)(i - j));
      piece[i - j] = 0;
      if (v_word(g_model, piece) >= 0) cut[i] = cut[j] + 1, from[i] = j;
    }
  }
  if (cut[n] >= 999) return 0;
  int ends[200], k = 0;
  for (int i = n; i > 0; i = from[i]) ends[k++] = i;
  for (int i = k - 1, a = 0; i >= 0; i--) {
    if (a) adds(out, " ");
    add(out, w + a, (size_t)(ends[i] - a));
    a = ends[i];
  }
  return 1;
}

/* The sentences Vosk will know, as the JSON list it wants; those with an unknown word are left out and counted. */
static char *grammar(const char *phrases, int *kept, int *left) {
  Buf out = {0}, one = {0};
  char word[200];
  *kept = *left = 0;
  adds(&out, "[");
  for (const char *p = phrases; *p;) {
    const char *end = strchr(p, '|');
    if (!end) end = p + strlen(p);
    one.n = 0;
    adds(&one, "");
    int ok = end > p;
    while (p < end && ok) {
      const char *sp = memchr(p, ' ', (size_t)(end - p));
      if (!sp) sp = end;
      if (sp > p && sp - p < 199) {
        memcpy(word, p, (size_t)(sp - p));
        word[sp - p] = 0;
        if (one.n) adds(&one, " ");
        ok = !strcmp(word, "[unk]") ? (adds(&one, word), 1) : known(word, &one);
      }
      p = sp + (sp < end);
    }
    if (ok) {
      adds(&out, out.n > 1 ? ",\"" : "\"");
      addJson(&out, one.p);
      adds(&out, "\"");
      (*kept)++;
    } else (*left)++;
    p = *end ? end + 1 : end;
  }
  adds(&out, "]");
  free(one.p);
  return out.p;
}

/* The language and its sentences, ready to listen; 0: something is missing. */
static int prepare(void) {
  char model[32];
  char *phrases = NULL;
  lock();
  strcpy(model, g_cfg.model);
  int again = g_rebuild || !g_rec;
  if (again && g_phrases) {
    phrases = malloc(strlen(g_phrases) + 1);
    strcpy(phrases, g_phrases);
  }
  g_rebuild = 0;
  unlock();
  if (!again) return 1;
  if (!phrases) return 0;
  if (g_rec) v_free(g_rec), g_rec = NULL;
  if (!loadVosk()) {
    free(phrases);
    return 0;
  }
  if (g_model && strcmp(model, g_modelName)) v_modelFree(g_model), g_model = NULL;
  if (!g_model) {
#ifdef _WIN32
    /* A relative name: Vosk reads its files with narrow names, which an accent in the user's folder would break. */
    wchar_t dir[1024];
    MultiByteToWideChar(CP_UTF8, 0, g_dir, -1, dir, 1024);
    SetCurrentDirectoryW(dir);
#else
    if (chdir(g_dir)) return 0;
#endif
    g_model = v_model(model);
    snprintf(g_modelName, sizeof g_modelName, "%s", model);
  }
  if (!g_model) {
    free(phrases);
    return 0;
  }
  int kept, left;
  char *json = grammar(phrases, &kept, &left), note[120];
  free(phrases);
  g_rec = kept ? v_new(g_model, RATE, json) : NULL;
  free(json);
  if (!g_rec) return 0;
  v_words(g_rec, 1);
  snprintf(note, sizeof note, "{\"kept\":%d,\"left\":%d}", kept, left);
  post("ready", note);
  return 1;
}

/* ---------- the microphone ---------- */

#ifdef _WIN32
static IMMDeviceEnumerator *g_devices = NULL;
static IAudioClient *g_client = NULL;
static IAudioCaptureClient *g_capture = NULL;
static int g_channels, g_float, g_bits;
static double g_step;                    /* sounds of the microphone for one of ours */
static float g_past[4096 * 8];           /* what the filter still needs, then what has just come */
static int g_have = 0;
static double g_at = 0;                  /* the next one of ours, counted in g_past */
#define PHASES 256
static float *g_filter = NULL;
static int g_half = 0;
static wchar_t g_openId[400];            /* the default microphone when it was opened: another one may take its place */

static IMMDeviceEnumerator *devices(void) {
  if (!g_devices) CoCreateInstance(&CLSID_MMDeviceEnumerator, NULL, CLSCTX_ALL, &IID_IMMDeviceEnumerator, (void **)&g_devices);
  return g_devices;
}
static void defaultId(wchar_t *out, int cap) {
  IMMDevice *d = NULL;
  LPWSTR id = NULL;
  out[0] = 0;
  if (!devices() || FAILED(IMMDeviceEnumerator_GetDefaultAudioEndpoint(g_devices, eCapture, eConsole, &d)) || !d) return;
  if (SUCCEEDED(IMMDevice_GetId(d, &id)) && id) {
    wcsncpy(out, id, (size_t)cap - 1);
    out[cap - 1] = 0;
    CoTaskMemFree(id);
  }
  IMMDevice_Release(d);
}

/* A low-pass filter (7 kHz) sampled at PHASES places between two sounds: from any rate to 16 kHz without a whistle. */
static void makeFilter(double rate) {
  double cut = 7000.0 / rate;
  g_step = rate / RATE;
  g_half = (int)(10 * g_step) + 2;
  int taps = 2 * g_half;
  free(g_filter);
  g_filter = malloc(sizeof(float) * (size_t)(taps * PHASES));
  for (int p = 0; p < PHASES; p++) {
    double sum = 0;
    for (int i = 0; i < taps; i++) {
      double x = i - g_half + 1 - (double)p / PHASES, y = 2 * 3.14159265358979 * cut * x;
      double h = (x == 0 ? 1 : sin(y) / y) * (0.5 + 0.5 * cos(3.14159265358979 * x / g_half));
      if (x <= -g_half || x >= g_half) h = 0;
      g_filter[p * taps + i] = (float)h;
      sum += h;
    }
    for (int i = 0; i < taps; i++) g_filter[p * taps + i] /= (float)sum;
  }
  g_have = g_half;
  memset(g_past, 0, sizeof(float) * (size_t)g_half);
  g_at = g_half - 1;
}

static void micClose(void) {
  if (g_client) IAudioClient_Stop(g_client);
  if (g_capture) IAudioCaptureClient_Release(g_capture);
  if (g_client) IAudioClient_Release(g_client);
  g_capture = NULL;
  g_client = NULL;
}
static HRESULT micOpen(const char *device) {
  IMMDevice *d = NULL;
  WAVEFORMATEX *f = NULL;
  HRESULT hr = E_FAIL;
  micClose();
  if (!devices()) return E_FAIL;
  defaultId(g_openId, 400);
  if (device[0]) {
    wchar_t id[400];
    MultiByteToWideChar(CP_UTF8, 0, device, -1, id, 400);
    DWORD on = 0;
    if (FAILED(IMMDeviceEnumerator_GetDevice(g_devices, id, &d))) d = NULL;
    else if (FAILED(IMMDevice_GetState(d, &on)) || on != DEVICE_STATE_ACTIVE) IMMDevice_Release(d), d = NULL; /* unplugged: Windows' choice meanwhile */
  }
  if (!d) hr = IMMDeviceEnumerator_GetDefaultAudioEndpoint(g_devices, eCapture, eConsole, &d);
  if (!d) return FAILED(hr) ? hr : E_FAIL;
  hr = IMMDevice_Activate(d, &IID_IAudioClient, CLSCTX_ALL, NULL, (void **)&g_client);
  IMMDevice_Release(d);
  if (SUCCEEDED(hr)) hr = IAudioClient_GetMixFormat(g_client, &f);
  if (SUCCEEDED(hr) && f) {
    static const GUID FLOATS = {0x00000003, 0x0000, 0x0010, {0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71}};
    g_channels = f->nChannels;
    g_bits = f->wBitsPerSample;
    g_float = f->wFormatTag == WAVE_FORMAT_IEEE_FLOAT || (f->wFormatTag == WAVE_FORMAT_EXTENSIBLE && IsEqualGUID(&((WAVEFORMATEXTENSIBLE *)f)->SubFormat, &FLOATS));
    makeFilter(f->nSamplesPerSec);
    hr = IAudioClient_Initialize(g_client, AUDCLNT_SHAREMODE_SHARED, 0, 20000000 /* 2 s */, 0, f, NULL);
  }
  CoTaskMemFree(f);
  if (SUCCEEDED(hr)) hr = IAudioClient_GetService(g_client, &IID_IAudioCaptureClient, (void **)&g_capture);
  if (SUCCEEDED(hr)) hr = IAudioClient_Start(g_client);
  if (FAILED(hr)) micClose();
  return hr;
}
static float sample(const BYTE *p) {
  if (g_float) return *(const float *)p;
  if (g_bits == 16) return *(const short *)p / 32768.0f;
  if (g_bits == 24) return (float)((int)((unsigned)p[0] << 8 | (unsigned)p[1] << 16 | (unsigned)p[2] << 24) / 2147483648.0);
  return (float)(*(const int *)p / 2147483648.0);
}
/* What has been heard since the last time, at 16 kHz, one channel; -1: the microphone has gone. */
static int micRead(short *out, int cap) {
  int put = 0;
  for (;;) {
    int taps = 2 * g_half;
    while (put < cap && (int)g_at + g_half < g_have) {
      int k = (int)g_at, phase = (int)((g_at - k) * PHASES);
      const float *h = g_filter + phase * taps, *x = g_past + k - g_half + 1;
      double y = 0;
      for (int i = 0; i < taps; i++) y += h[i] * x[i];
      y *= 32767;
      out[put++] = (short)(y > 32767 ? 32767 : y < -32768 ? -32768 : y);
      g_at += g_step;
    }
    int drop = (int)g_at - g_half + 1;
    if (drop > 0) {
      memmove(g_past, g_past + drop, sizeof(float) * (size_t)(g_have - drop));
      g_have -= drop;
      g_at -= drop;
    }
    if (put >= cap) return put;
    UINT32 size = 0, frames = 0;
    DWORD flags = 0;
    BYTE *data = NULL;
    HRESULT hr = IAudioCaptureClient_GetNextPacketSize(g_capture, &size);
    if (FAILED(hr)) return -1;
    if (!size) return put;
    hr = IAudioCaptureClient_GetBuffer(g_capture, &data, &frames, &flags, NULL, NULL);
    if (FAILED(hr)) return -1;
    int bytes = g_bits / 8, room = (int)(sizeof g_past / sizeof g_past[0]) - g_have;
    for (UINT32 i = 0; i < frames && (int)i < room; i++) {
      float sum = 0;
      if (!(flags & AUDCLNT_BUFFERFLAGS_SILENT))
        for (int c = 0; c < g_channels; c++) sum += sample(data + (i * (UINT32)g_channels + (UINT32)c) * (UINT32)bytes);
      g_past[g_have++] = sum / (float)g_channels;
    }
    IAudioCaptureClient_ReleaseBuffer(g_capture, frames);
  }
}
/* Windows' default microphone has changed (a headset plugged in): take the new one. */
static int micMoved(const char *device) {
  wchar_t id[400];
  if (device[0]) return 0;
  defaultId(id, 400);
  return wcscmp(id, g_openId) != 0;
}

static void addWide(Buf *b, const wchar_t *w) {
  char u[1200];
  if (WideCharToMultiByte(CP_UTF8, 0, w, -1, u, sizeof u, NULL, NULL) > 0) addJson(b, u);
}
static char *listDevices(void) {
  Buf b = {0};
  IMMDeviceCollection *all = NULL;
  UINT n = 0;
  adds(&b, "[");
  if (devices() && SUCCEEDED(IMMDeviceEnumerator_EnumAudioEndpoints(g_devices, eCapture, DEVICE_STATE_ACTIVE, &all)) && all) {
    IMMDeviceCollection_GetCount(all, &n);
    for (UINT i = 0; i < n && i < 20; i++) {
      IMMDevice *d = NULL;
      IPropertyStore *props = NULL;
      LPWSTR id = NULL;
      PROPVARIANT v;
      PropVariantInit(&v);
      if (FAILED(IMMDeviceCollection_Item(all, i, &d)) || !d) continue;
      if (SUCCEEDED(IMMDevice_GetId(d, &id)) && id && SUCCEEDED(IMMDevice_OpenPropertyStore(d, STGM_READ, &props)) && props) {
        IPropertyStore_GetValue(props, &PKEY_Device_FriendlyName, &v);
        adds(&b, b.n > 1 ? ",{\"id\":\"" : "{\"id\":\"");
        addWide(&b, id);
        adds(&b, "\",\"name\":\"");
        addWide(&b, v.vt == VT_LPWSTR && v.pwszVal ? v.pwszVal : L"?");
        adds(&b, "\"}");
      }
      PropVariantClear(&v);
      if (props) IPropertyStore_Release(props);
      CoTaskMemFree(id);
      IMMDevice_Release(d);
    }
    IMMDeviceCollection_Release(all);
  }
  adds(&b, "]");
  return b.p;
}
#else
/* The tests: the sounds of a file (16 kHz, 16 bits, one channel), ten times faster than life, then silence. */
static FILE *g_file = NULL;
static void micClose(void) {
  if (g_file) fclose(g_file);
  g_file = NULL;
}
static long micOpen(const char *device) {
  (void)device;
  g_file = fopen(getenv("SPLATS_SOUND"), "rb");
  return g_file ? 0 : -1;
}
static int micRead(short *out, int cap) {
  int n = (int)fread(out, 2, cap < 1600 ? (size_t)cap : 1600, g_file);
  nap(10);
  if (n > 0) return n;
  memset(out, 0, 3200);
  return 1600;
}
static int micMoved(const char *device) { return (void)device, 0; }
static char *listDevices(void) {
  char *s = malloc(60);
  strcpy(s, "[{\"id\":\"file\",\"name\":\"A \\\"file\\\"\"}]");
  return s;
}
#define FAILED(x) ((x) != 0)
#endif

static void hello(void) {
  char *list = listDevices();
  Buf b = {0};
  adds(&b, "{\"devices\":");
  adds(&b, list);
  adds(&b, "}");
  post("hello", b.p);
  free(b.p);
  free(list);
}

/* ---------- what closes the microphone: a call, a live ---------- */

#ifdef _WIN32
static BOOL has(const wchar_t *name, const wchar_t *part) {
  wchar_t low[300];
  wcsncpy(low, name, 299);
  low[299] = 0;
  _wcslwr(low);
  return wcsstr(low, part) != NULL;
}
/* The programs people talk to each other with. Others that hold the microphone (OBS, a noise filter) do not count. */
static BOOL talksToPeople(const wchar_t *exe) {
  static const wchar_t *LIST[] = {L"discord", L"vesktop", L"legcord", L"armcord", L"webcord", L"teamspeak", L"ts3client", L"mumble", L"skype", L"teams", L"zoom", L"guilded", L"element",
                                  L"signal", L"telegram", L"whatsapp", L"messenger", L"slack", L"webex", L"steam", L"chrome", L"msedge", L"firefox", L"opera", L"brave", L"vivaldi"};
  for (size_t i = 0; i < sizeof LIST / sizeof LIST[0]; i++)
    if (has(exe, LIST[i])) return TRUE;
  return FALSE;
}
static BOOL processName(DWORD pid, wchar_t *out, DWORD cap) {
  HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  BOOL ok = p && QueryFullProcessImageNameW(p, 0, out, &cap);
  if (p) CloseHandle(p);
  if (!ok) return FALSE;
  wchar_t *slash = wcsrchr(out, L'\\');
  if (slash) memmove(out, slash + 1, (wcslen(slash + 1) + 1) * sizeof(wchar_t));
  return TRUE;
}
/* A program people talk with holds a microphone at this moment: a call is on. */
static BOOL inCall(IMMDeviceEnumerator *en) {
  IMMDeviceCollection *all = NULL;
  UINT n = 0;
  BOOL yes = FALSE;
  if (FAILED(IMMDeviceEnumerator_EnumAudioEndpoints(en, eCapture, DEVICE_STATE_ACTIVE, &all)) || !all) return FALSE;
  IMMDeviceCollection_GetCount(all, &n);
  for (UINT i = 0; i < n && !yes; i++) {
    IMMDevice *d = NULL;
    IAudioSessionManager2 *m = NULL;
    IAudioSessionEnumerator *list = NULL;
    int count = 0;
    if (FAILED(IMMDeviceCollection_Item(all, i, &d)) || !d) continue;
    if (SUCCEEDED(IMMDevice_Activate(d, &IID_IAudioSessionManager2, CLSCTX_ALL, NULL, (void **)&m)) && m && SUCCEEDED(IAudioSessionManager2_GetSessionEnumerator(m, &list)) && list)
      IAudioSessionEnumerator_GetCount(list, &count);
    for (int k = 0; k < count && !yes; k++) {
      IAudioSessionControl *c = NULL;
      IAudioSessionControl2 *c2 = NULL;
      AudioSessionState st = AudioSessionStateInactive;
      DWORD pid = 0;
      wchar_t exe[1024];
      if (FAILED(IAudioSessionEnumerator_GetSession(list, k, &c)) || !c) continue;
      if (SUCCEEDED(IAudioSessionControl_GetState(c, &st)) && st == AudioSessionStateActive && SUCCEEDED(IAudioSessionControl_QueryInterface(c, &IID_IAudioSessionControl2, (void **)&c2)) && c2) {
        if (SUCCEEDED(IAudioSessionControl2_GetProcessId(c2, &pid)) && pid && pid != GetCurrentProcessId() && processName(pid, exe, 1024)) yes = talksToPeople(exe);
        IAudioSessionControl2_Release(c2);
      }
      IAudioSessionControl_Release(c);
    }
    if (list) IAudioSessionEnumerator_Release(list);
    if (m) IAudioSessionManager2_Release(m);
    IMMDevice_Release(d);
  }
  IMMDeviceCollection_Release(all);
  return yes;
}

static BOOL running(const wchar_t *exe) {
  HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  PROCESSENTRY32W e;
  BOOL yes = FALSE;
  e.dwSize = sizeof e;
  if (s == INVALID_HANDLE_VALUE) return FALSE;
  for (BOOL ok = Process32FirstW(s, &e); ok && !yes; ok = Process32NextW(s, &e)) yes = !_wcsicmp(e.szExeFile, exe);
  CloseHandle(s);
  return yes;
}
/* OBS writes "==== Streaming Start ====" and "==== Streaming Stop ====" in its log, whatever the site it streams to: its
   newest log says whether it is live. Read bit by bit, from where the last look stopped. */
typedef struct { const wchar_t *exe, *folder; wchar_t name[300]; long long at; BOOL live; } ObsLog;
static ObsLog g_obs[2] = {{L"obs64.exe", L"obs-studio\\logs", L"", 0, FALSE}, {L"Streamlabs Desktop.exe", L"slobs-client\\node-obs\\logs", L"", 0, FALSE}};
static BOOL liveNow(ObsLog *o) {
  wchar_t base[600], path[1000], newest[300] = L"";
  WIN32_FIND_DATAW fd;
  DWORD n = GetEnvironmentVariableW(L"APPDATA", base, 600);
  if (!n || n >= 600 || !running(o->exe)) return FALSE;
  swprintf(path, 1000, L"%ls\\%ls\\*.txt", base, o->folder);
  HANDLE f = FindFirstFileW(path, &fd);
  if (f == INVALID_HANDLE_VALUE) return FALSE;
  do {
    if (wcscmp(fd.cFileName, newest) > 0) wcsncpy(newest, fd.cFileName, 299), newest[299] = 0; /* named after their date */
  } while (FindNextFileW(f, &fd));
  FindClose(f);
  if (wcscmp(newest, o->name)) wcscpy(o->name, newest), o->at = 0, o->live = FALSE;
  swprintf(path, 1000, L"%ls\\%ls\\%ls", base, o->folder, newest);
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, 0, NULL);
  if (h == INVALID_HANDLE_VALUE) return o->live;
  LARGE_INTEGER to;
  to.QuadPart = o->at;
  SetFilePointerEx(h, to, NULL, FILE_BEGIN);
  static char buf[65537];
  DWORD got = 0;
  while (ReadFile(h, buf, 65536, &got, NULL) && got) {
    buf[got] = 0;
    for (DWORD i = 0; i < got; i++)
      if (!buf[i]) buf[i] = ' ';
    for (char *p = buf; (p = strstr(p, "==== S")); p += 6) {
      if (!strncmp(p, "==== Streaming Start", 20)) o->live = TRUE;
      else if (!strncmp(p, "==== Streaming Stop", 19) || !strncmp(p, "==== Shutting down", 18)) o->live = FALSE;
    }
    /* A line cut in two at the end of the block is read again next time. */
    DWORD whole = got;
    while (whole && buf[whole - 1] != '\n') whole--;
    o->at += whole ? whole : got;
    if (got < 65536) break;
    to.QuadPart = o->at;
    SetFilePointerEx(h, to, NULL, FILE_BEGIN);
  }
  CloseHandle(h);
  return o->live;
}

static void watchLoop(void) {
  CoInitializeEx(NULL, COINIT_MULTITHREADED);
  IMMDeviceEnumerator *en = NULL;
  CoCreateInstance(&CLSID_MMDeviceEnumerator, NULL, CLSCTX_ALL, &IID_IMMDeviceEnumerator, (void **)&en);
  char *before = NULL;
  int quiet = 0;
  for (int turn = 0;; turn++, nap(1500)) {
    int busy = 0;
    /* A call that has just ended may only be changing channel: two quiet looks in a row before coming back. */
    if (en && inCall(en)) quiet = 0, busy |= BUSY_CALL;
    else if (++quiet < 2 && (g_busy & BUSY_CALL)) busy |= BUSY_CALL;
    for (int i = 0; i < 2; i++)
      if (liveNow(&g_obs[i])) busy |= BUSY_LIVE;
    lock();
    int same = busy == g_busy;
    g_busy = busy;
    unlock();
    if (!same) tellState();
    if (turn % 4 == 0 && g_connected) { /* a microphone plugged in or out */
      char *list = listDevices();
      if (before && strcmp(before, list)) hello();
      free(before);
      before = list;
    }
  }
}
static HANDLE g_talking = NULL;
static int isTalking(void) {
  if (!g_talking) g_talking = OpenEventW(SYNCHRONIZE, FALSE, L"Local\\SPLATS-talking");
  return g_webTalk || (g_talking && WaitForSingleObject(g_talking, 0) == WAIT_OBJECT_0);
}
#else
static int isTalking(void) { return g_webTalk; }
#endif

/* ---------- listening ---------- */

/* The value of "text" in Vosk's answer. */
static void textOf(const char *json, const char *key, char *out, size_t cap) {
  char pat[24];
  snprintf(pat, sizeof pat, "\"%s\" : \"", key);
  const char *p = strstr(json, pat), *end = p ? strchr(p + strlen(pat), '"') : NULL;
  size_t n = 0;
  if (p && end) {
    p += strlen(pat);
    n = (size_t)(end - p) < cap - 1 ? (size_t)(end - p) : cap - 1;
    memcpy(out, p, n);
  }
  out[n] = 0;
}
/* Where `text` stands after the saying from `p` to `end`; NULL: that is not what it says. The words Vosk was given may be
   cut in two (known), so the spaces do not count; but it ends where a word ends. */
static const char *after(const char *text, const char *p, const char *end) {
  for (; p < end; p++) {
    if (*p == ' ') continue;
    while (*text == ' ') text++;
    if (*text++ != *p) return NULL;
  }
  return !*text || *text == ' ' ? text : NULL;
}
/* Whether one of the listed sayings ("|a b|c|") is in the text, as whole words; `whole`: is all there is ("[unk]": a noise). */
static int says(const char *text, const char *list, int whole) {
  char t[1001];
  snprintf(t, sizeof t, "%.1000s", text);
  if (whole)
    for (char *at; (at = strstr(t, "[unk]"));) memset(at, ' ', 5);
  for (const char *p = list, *end; *p == '|' && (end = strchr(p + 1, '|')); p = end) {
    if (end == p + 1) continue;
    for (const char *w = t + strspn(t, " "); *w;) {
      const char *q = after(w, p + 1, end);
      if (q && (!whole || !q[strspn(q, " ")])) return 1;
      if (whole) break;
      w += strcspn(w, " ");
      w += strspn(w, " ");
    }
  }
  return 0;
}
/* The sentence being said: only in memory, and forgotten as soon as it is over. */
#define KEPT (RATE * 14)
static short g_kept[KEPT];
static int g_keptN = 0;
static void keep(const short *pcm, int n) {
  if (n > KEPT) pcm += n - KEPT, n = KEPT;
  int drop = g_keptN + n - KEPT;
  if (drop > 0) memmove(g_kept, g_kept + drop, (size_t)(g_keptN - drop) * sizeof *g_kept), g_keptN -= drop;
  memcpy(g_kept + g_keptN, pcm, (size_t)n * sizeof *pcm);
  g_keptN += n;
}
static int loudest(const short *p, int n) {
  int top = 0;
  for (int i = 0; i < n; i++) {
    int a = p[i] < 0 ? -p[i] : p[i];
    if (a > top) top = a;
  }
  return top;
}
/* Whether Vosk is unsure of a word, or heard one that is not in the list. */
static int doubtful(const char *json) {
  static const char KEY[] = "\"conf\" : ";
  for (const char *p = json; (p = strstr(p, KEY));) {
    p += sizeof KEY - 1;
    if (atof(p) < 0.6) return 1;
  }
  return strstr(json, "[unk]") != NULL;
}
/* The same sentence heard without the list: a player's name, a note, a question that was not foreseen. */
static void hearLoose(char *out, size_t cap) {
  out[0] = 0;
  VoskRecognizer *r = v_newLoose && g_model ? v_newLoose(g_model, RATE) : NULL;
  if (!r) return;
  const int step = RATE / 10, top = loudest(g_kept, g_keptN);
  int from = 0;
  char piece[600];
  while (from + step < g_keptN && loudest(g_kept + from, step) * 12 < top) from += step; /* the silence before it */
  from = from > 3 * step ? from - 3 * step : 0;
  for (int i = from, last = 0; !last; i += 2 * step) {
    last = i + 2 * step >= g_keptN;
    int over = v_accept(r, g_kept + i, last ? g_keptN - i : 2 * step);
    if (!over && !last) continue;
    textOf(last ? v_final(r) : v_result(r), "text", piece, sizeof piece);
    size_t n = strlen(out);
    if (piece[0]) snprintf(out + n, cap - n, n ? " %s" : "%s", piece);
  }
  v_free(r);
}

static void tellHeard(const char *json, int name, int open, int talking, const char *loose) {
  Buf b = {0};
  char head[100];
  snprintf(head, sizeof head, "{\"name\":%s,\"open\":%s,\"talking\":%s,\"heard\":", name ? "true" : "false", open ? "true" : "false", talking ? "true" : "false");
  adds(&b, head);
  adds(&b, json && json[0] ? json : "null");
  if (loose && loose[0]) {
    adds(&b, ",\"free\":\"");
    addJson(&b, loose);
    adds(&b, "\"");
  }
  adds(&b, "}");
  post("heard", b.p);
  free(b.p);
}

static long long g_armed = 0, g_askAt = 0;
/* A sentence is over. What was not said to SPLATS is forgotten here. */
static void sentence(const char *json, int talking) {
  char text[1000], loose[1000] = "";
  textOf(json, "text", text, sizeof text);
  if (!text[0]) return;
  Config c;
  lock();
  c = g_cfg;
  int open = now() < g_openUntil, any = open && g_openLoose;
  unlock();
  int name = says(text, c.wake, 0);
  if (says(text, c.wake, 1)) { /* its name alone: the question comes after */
    g_armed = now() + ARMED_MS;
    g_askAt = now() + ASK_MS;
    return;
  }
  /* While it talks, the microphone hears it too: only its name or "stop" gets through. */
  if (talking ? !name && !says(text, c.stops, 0) : !name && !open && now() >= g_armed) return;
  if (!talking && (any || c.always || doubtful(json) || says(text, c.loose, 0))) hearLoose(loose, sizeof loose);
  tellHeard(json, name || now() < g_armed, open, talking, loose);
  g_armed = g_askAt = 0;
  if (any) {
    lock();
    g_openLoose = 0;
    unlock();
  }
}

static void listenLoop(void) {
#ifdef _WIN32
  CoInitializeEx(NULL, COINIT_MULTITHREADED);
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL); /* short work, but on time */
#endif
  static short pcm[RATE];
  char device[400] = "", part[400];
  int open = 0, wasTalking = 0, peak = 0;
  long long closedAt = now(), lookAt = 0, levelAt = 0, partAt = 0, talkEnd = 0;
  for (;;) {
    Config c;
    lock();
    c = g_cfg;
    int busy = g_busy | (g_live ? BUSY_LIVE : 0), want = g_connected && g_ready && !g_paused && !(busy & c.mask), level = g_level;
    unlock();
    if (!want) {
      if (open) {
        micClose();
        open = 0;
        closedAt = now();
      }
      if (g_connected) setMic("off", 0);
      if (g_model && now() - closedAt > 60000) { /* its memory goes back to the PC */
        if (g_rec) v_free(g_rec), g_rec = NULL;
        v_modelFree(g_model);
        g_model = NULL;
      }
      nap(60);
      continue;
    }
    if (!prepare()) {
      setMic("nofile", 0);
      nap(2000);
      continue;
    }
    if (open && (strcmp(device, c.device) || (now() > lookAt && micMoved(c.device)))) micClose(), open = 0;
    if (now() > lookAt) lookAt = now() + 3000;
    if (!open) {
      strcpy(device, c.device);
      long hr = (long)micOpen(device);
      if (FAILED(hr)) {
#ifdef _WIN32
        setMic(hr == E_ACCESSDENIED ? "denied" : hr == (long)HRESULT_FROM_WIN32(ERROR_NOT_FOUND) ? "missing" : "error", hr);
#else
        setMic("missing", hr);
#endif
        nap(1500);
        continue;
      }
      open = 1;
      g_keptN = 0;
      v_reset(g_rec);
      setMic("on", 0);
    }
    int n = micRead(pcm, RATE);
    if (n < 0) { /* unplugged */
      micClose();
      open = 0;
      closedAt = now();
      nap(300);
      continue;
    }
    if (!n) {
      nap(20);
      continue;
    }
    int talking = isTalking();
    if (wasTalking && !talking) { /* what it heard of SPLATS itself */
      g_keptN = 0;
      v_reset(g_rec);
      talkEnd = now();
    }
    wasTalking = talking;
    for (int i = 0; i < n; i++) {
      int a = pcm[i] < 0 ? -pcm[i] : pcm[i];
      if (a > peak) peak = a;
    }
    if (level && now() > levelAt) {
      char out[40];
      snprintf(out, sizeof out, "{\"v\":%d}", peak * 100 / 32767);
      post("level", out);
      peak = 0;
      levelAt = now() + 130;
    }
    keep(pcm, n);
    if (v_accept(g_rec, pcm, n)) sentence(v_result(g_rec), talking), g_keptN = 0, partAt = now() + 200;
    else if (now() > partAt) {
      partAt = now() + 200;
      textOf(v_partial(g_rec), "partial", part, sizeof part);
      if (part[0] && g_askAt) g_askAt = now() + ASK_MS, g_armed = now() + ARMED_MS; /* the question is coming */
      lock();
      if (part[0] && g_openUntil && now() < g_openUntil) g_openUntil = now() + 2500 > g_openUntil ? now() + 2500 : g_openUntil;
      unlock();
    }
    if (g_askAt && now() > g_askAt) {
      g_askAt = 0;
      tellHeard(NULL, 1, 0, 0, NULL); /* "yes?" */
    }
    lock();
    /* The window to answer without its name starts when SPLATS has stopped talking (or has not started). */
    if (g_openFor && !talking && (talkEnd > g_openAsked || now() - g_openAsked > 2500)) g_openUntil = now() + g_openFor, g_openFor = 0;
    unlock();
  }
}

/* ---------- start ---------- */

#ifdef _WIN32
#define ID_KEY 1
static int g_key = -1;
int WINAPI wWinMain(HINSTANCE inst, HINSTANCE prev, PWSTR cmdLine, int show) {
  (void)inst; (void)prev; (void)cmdLine; (void)show;
  CreateMutexW(NULL, TRUE, L"Local\\SPLATS-micro");
  if (GetLastError() == ERROR_ALREADY_EXISTS) return 0;
  int argc = 0;
  LPWSTR *argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  wchar_t exe[1024];
  if (!argv || argc < 2) return 2;
  GetModuleFileNameW(NULL, exe, 1024);
  wchar_t *slash = wcsrchr(exe, L'\\');
  if (slash) *slash = 0;
  WideCharToMultiByte(CP_UTF8, 0, exe, -1, g_dir, sizeof g_dir, NULL, NULL);
  char data[1024];
  wchar_t full[1024];
  if (!GetFullPathNameW(argv[1], 1024, full, NULL)) return 2; /* prepare() changes the current folder */
  WideCharToMultiByte(CP_UTF8, 0, full, -1, data, sizeof data, NULL, NULL);
  snprintf(g_portFile, sizeof g_portFile, "%s\\run\\port", data);
  WSADATA wsa;
  WSAStartup(MAKEWORD(2, 2), &wsa);
  InitializeCriticalSection(&g_cs);
  CoInitializeEx(NULL, COINIT_MULTITHREADED);
  startThread(mailLoop);
  startThread(liveLoop);
  startThread(watchLoop);
  startThread(listenLoop);
  /* This thread: the shortcut, and the "microphone" line of the menu near the clock (launcher.c sets the event). */
  HANDLE toggle = CreateEventW(NULL, FALSE, FALSE, L"Local\\SPLATS-micro-toggle");
  for (;;) {
    int flip = 0, key;
    MSG msg;
    if (MsgWaitForMultipleObjects(1, &toggle, FALSE, 500, QS_ALLINPUT) == WAIT_OBJECT_0) flip = 1;
    while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE))
      if (msg.message == WM_HOTKEY) flip = 1;
    lock();
    key = g_connected ? g_cfg.key : 0;
    if (flip) g_paused = !g_paused;
    int paused = g_paused;
    unlock();
    if (flip) {
      post("flip", paused ? "{\"paused\":true}" : "{\"paused\":false}");
      tellState();
    }
    if (key != g_key) {
      if (g_key > 0) UnregisterHotKey(NULL, ID_KEY);
      BOOL ok = key <= 0 || RegisterHotKey(NULL, ID_KEY, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, (UINT)(VK_F1 + key - 1));
      if (key > 0) post("key", ok ? "{\"ok\":true}" : "{\"ok\":false}"); /* another program may already have it */
      g_key = key;
    }
  }
}
#else
int main(int argc, char **argv) {
  char full[4096];
  if (argc < 2 || !realpath(argv[1], full)) return 2;
  snprintf(g_dir, sizeof g_dir, "%.900s/micro", full);
  snprintf(g_portFile, sizeof g_portFile, "%.900s/run/port", full);
  startThread(mailLoop);
  startThread(liveLoop);
  listenLoop();
}
#endif
