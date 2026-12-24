// SPLATS.exe — tray launcher for the SPLATS engine (Deno).
// Starts the engine hidden, keeps it alive, shows a tray icon, manages "start with Windows", and applies the
// self-updates the engine stages in .update\SPLATS (swap with rollback, then start the new SPLATS.exe).
// 1.9.1: says the engine's sentences, gives its status to the Discord app of this PC, and starts the program that
// listens (micro.c) when the player has installed it. Nothing in SPLATS.exe itself can listen.
// 1.9.3: keeps the key of the player's secrets (Nintendo sign-in, AI key...) under Windows's protection, for the engine.
// Build: see build.sh (zig cc, x86_64-windows-gnu, -municode -mwindows).
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define COBJMACROS
#include <windows.h>
#include <wincrypt.h>
#include <dpapi.h>
#include <shellapi.h>
#include <mmsystem.h>
#include <initguid.h>
#include <objbase.h>
#include <sapi.h>
#include <stdio.h>
#include <wchar.h>

#define WM_TRAY (WM_APP + 1)
#define WM_ENGINE_EXIT (WM_APP + 2)
#define ID_OPEN 1001
#define ID_AUTOSTART 1002
#define ID_QUIT 1003
#define ID_MICRO 1004
#define TIMER_RESTART 1
#define TIMER_AUTOSTART_SYNC 2
#define TIMER_OPEN 3 /* first start: open SPLATS once the engine has written its port */
#define OPEN_WAIT_TICKS 200 /* 200 × 300 ms: give up after a minute */
#define MAX_CRASHES 5
#define CRASH_WINDOW_MS (10 * 60 * 1000)
#define EXIT_UPDATE 75 /* the engine staged an update and wants it applied (app/update/updater.ts) */
#define MAX_ITEMS 64

static const wchar_t *RUN_KEY = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static wchar_t g_exe[MAX_PATH], g_dir[MAX_PATH], g_data[MAX_PATH], g_runDir[MAX_PATH], g_upd[MAX_PATH];
static HWND g_hwnd;
static HANDLE g_job, g_proc, g_mutex;
static HANDLE g_talking; /* set while a voice of Windows speaks: the program that listens must not hear it (micro.c) */
static BOOL g_saying = FALSE;
static NOTIFYICONDATAW g_nid;
static BOOL g_notifyOn = TRUE; /* the engine only writes notifications when they are enabled */
static UINT g_taskbarCreated;
static BOOL g_quitting = FALSE, g_firstStart = TRUE, g_fr = TRUE;
static DWORD g_crashTimes[MAX_CRASHES];
static int g_crashCount = 0, g_restartIndex = 0;
static DWORD g_startTick = 0;
static int g_openTicks = 0;
/* The installer's key (Inno Setup: AppId + "_is1"), whose version Windows shows in Settings > Apps. */
static const wchar_t *UNINSTALL_KEY = L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{B6F1F3A2-5C4D-4E8B-9A71-53504C415453}_is1";
static const UINT RESTART_DELAYS_S[] = {2, 5, 15, 30, 60};

static const wchar_t *T(const wchar_t *fr, const wchar_t *en) { return g_fr ? fr : en; }

static void joinPath(wchar_t *out, size_t n, const wchar_t *a, const wchar_t *b) {
  swprintf(out, n, L"%ls\\%ls", a, b);
}

static BOOL fileExists(const wchar_t *p) {
  DWORD a = GetFileAttributesW(p);
  return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static int readSmallFile(const wchar_t *path, char *buf, int size) {
  HANDLE f = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, 0, NULL);
  if (f == INVALID_HANDLE_VALUE) return -1;
  DWORD got = 0;
  BOOL ok = ReadFile(f, buf, size - 1, &got, NULL);
  CloseHandle(f);
  if (!ok) return -1;
  buf[got] = 0;
  return (int)got;
}

static void writeSmallFile(const wchar_t *path, const char *text) {
  HANDLE f = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
  if (f == INVALID_HANDLE_VALUE) return;
  DWORD put;
  WriteFile(f, text, (DWORD)strlen(text), &put, NULL);
  CloseHandle(f);
}

static int enginePort(void) {
  wchar_t p[MAX_PATH];
  char buf[32];
  joinPath(p, MAX_PATH, g_runDir, L"port");
  if (readSmallFile(p, buf, sizeof buf) <= 0) return 0;
  int port = atoi(buf);
  return (port > 0 && port < 65536) ? port : 0;
}

/* 1.3.14: SPLATS opens in its own window, Microsoft Edge in app mode (no tabs, no address bar), with a profile of its
   own in <data>\window (its size and zoom are kept, nothing mixes with the user's browsing). <data>\run\window holds
   "browser" when the settings page or the installer chose a browser tab instead; without Edge, the default browser.
   The window may speak (1.9.1, Edge's natural voices) without having been clicked first: hence the last option. */
static void openUi(const wchar_t *page) {
  int port = enginePort();
  if (!port) port = 47321;
  wchar_t url[240], p[MAX_PATH];
  swprintf(url, 240, page[0] ? L"http://127.0.0.1:%d/#/%ls" : L"http://127.0.0.1:%d/", port, page);
  char buf[16];
  joinPath(p, MAX_PATH, g_runDir, L"window");
  BOOL browser = readSmallFile(p, buf, sizeof buf) > 0 && !strncmp(buf, "browser", 7);
  if (!browser) {
    wchar_t profile[MAX_PATH];
    static wchar_t args[2 * MAX_PATH];
    joinPath(profile, MAX_PATH, g_data, L"window");
    swprintf(args, sizeof args / sizeof args[0], L"--app=%ls --user-data-dir=\"%ls\" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required", url, profile);
    /* "msedge.exe" alone: Windows finds Edge through its App Paths entry, wherever it is installed. */
    if ((INT_PTR)ShellExecuteW(NULL, L"open", L"msedge.exe", args, NULL, SW_SHOWNORMAL) > 32) return;
  }
  ShellExecuteW(NULL, L"open", url, NULL, NULL, SW_SHOWNORMAL);
}

/* <data>\run\show (1.9.2): a page the player asked SPLATS for ("analysis/builds", or an empty line) while none of its
   windows was open. */
static void showAsked(void) {
  wchar_t file[MAX_PATH], page[170];
  char buf[170];
  joinPath(file, MAX_PATH, g_runDir, L"show");
  if (!fileExists(file)) return;
  int n = readSmallFile(file, buf, sizeof buf), at = 0;
  DeleteFileW(file);
  for (int i = 0; i < n && buf[i] != '\n' && buf[i] != '\r'; i++) {
    char c = buf[i];
    /* Only what the address of a page holds: this goes on a command line. */
    if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("/_-.", c))) return;
    page[at++] = (wchar_t)c;
  }
  page[at] = 0;
  openUi(page);
}

/* After an update, the version Windows shows for an installed SPLATS (Settings > Apps) follows the new one. */
static void updateInstalledVersion(const char *version) {
  HKEY k;
  if (RegOpenKeyExW(HKEY_CURRENT_USER, UNINSTALL_KEY, 0, KEY_SET_VALUE, &k) != ERROR_SUCCESS) return; /* not installed */
  wchar_t v[32];
  int n = MultiByteToWideChar(CP_UTF8, 0, version, -1, v, 32);
  if (n > 1) RegSetValueExW(k, L"DisplayVersion", 0, REG_SZ, (const BYTE *)v, (DWORD)(n * sizeof(wchar_t)));
  RegCloseKey(k);
}

static void balloonFlags(const wchar_t *title, const wchar_t *text, DWORD flags) {
  g_nid.uFlags = NIF_INFO;
  wcsncpy(g_nid.szInfoTitle, title, 63);
  g_nid.szInfoTitle[63] = 0;
  wcsncpy(g_nid.szInfo, text, 255);
  g_nid.szInfo[255] = 0;
  g_nid.dwInfoFlags = flags;
  Shell_NotifyIconW(NIM_MODIFY, &g_nid);
}

static void balloon(const wchar_t *title, const wchar_t *text) { balloonFlags(title, text, NIIF_WARNING); }

/* ---------- self-update ---------- */

static BOOL pathExists(const wchar_t *p) { return GetFileAttributesW(p) != INVALID_FILE_ATTRIBUTES; }

/* Antivirus scans of freshly written files can hold them for a moment: retry for about 5 seconds. */
static BOOL moveRetry(const wchar_t *from, const wchar_t *to) {
  for (int i = 0; i < 20; i++) {
    if (MoveFileExW(from, to, MOVEFILE_WRITE_THROUGH)) return TRUE;
    Sleep(250);
  }
  return FALSE;
}

static BOOL updateStaged(void) {
  wchar_t p[MAX_PATH];
  joinPath(p, MAX_PATH, g_upd, L"ready");
  return fileExists(p);
}

/* "ready" becomes "failed": the engine reports it once and drops the staged files; never retried in a loop. */
static void markUpdateFailed(void) {
  wchar_t ready[MAX_PATH], failed[MAX_PATH];
  joinPath(ready, MAX_PATH, g_upd, L"ready");
  joinPath(failed, MAX_PATH, g_upd, L"failed");
  if (!MoveFileExW(ready, failed, MOVEFILE_REPLACE_EXISTING)) writeSmallFile(failed, "?");
}

/*
 * Moves every item of .update\SPLATS into the app folder; what it replaces goes to .update\old (deleted by the
 * engine later). All or nothing: on any failure the items already swapped are put back.
 */
static BOOL applyUpdate(void) {
  static wchar_t names[MAX_ITEMS][MAX_PATH];
  static BOOL hadOld[MAX_ITEMS];
  wchar_t staged[MAX_PATH], old[MAX_PATH], probe[MAX_PATH], live[MAX_PATH], aside[MAX_PATH], next[MAX_PATH];
  joinPath(staged, MAX_PATH, g_upd, L"SPLATS");
  joinPath(old, MAX_PATH, g_upd, L"old");
  static const wchar_t *NEED[] = {L"SPLATS.exe", L"app\\main.ts", L"runtime\\deno.exe"};
  for (int i = 0; i < 3; i++) {
    joinPath(probe, MAX_PATH, staged, NEED[i]);
    if (!fileExists(probe)) return FALSE;
  }
  if (pathExists(old)) { /* left by an earlier update: set aside, the engine deletes old-* folders */
    wchar_t prev[MAX_PATH];
    swprintf(prev, MAX_PATH, L"%ls\\old-%lu", g_upd, (unsigned long)GetTickCount());
    if (!MoveFileExW(old, prev, 0)) return FALSE;
  }
  if (!CreateDirectoryW(old, NULL)) return FALSE;

  int count = 0;
  WIN32_FIND_DATAW fd;
  joinPath(probe, MAX_PATH, staged, L"*");
  HANDLE f = FindFirstFileW(probe, &fd);
  if (f == INVALID_HANDLE_VALUE) return FALSE;
  do {
    if (!wcscmp(fd.cFileName, L".") || !wcscmp(fd.cFileName, L"..") || !_wcsicmp(fd.cFileName, L".update")) continue;
    if (count == MAX_ITEMS) {
      FindClose(f);
      return FALSE;
    }
    wcsncpy(names[count], fd.cFileName, MAX_PATH - 1);
    names[count++][MAX_PATH - 1] = 0;
  } while (FindNextFileW(f, &fd));
  FindClose(f);

  int done = 0;
  for (; done < count; done++) {
    joinPath(live, MAX_PATH, g_dir, names[done]);
    joinPath(aside, MAX_PATH, old, names[done]);
    joinPath(next, MAX_PATH, staged, names[done]);
    hadOld[done] = pathExists(live);
    if (hadOld[done] && !moveRetry(live, aside)) break;
    if (!moveRetry(next, live)) {
      if (hadOld[done]) moveRetry(aside, live);
      break;
    }
  }
  if (done < count) {
    for (int i = done - 1; i >= 0; i--) {
      joinPath(live, MAX_PATH, g_dir, names[i]);
      joinPath(aside, MAX_PATH, old, names[i]);
      joinPath(next, MAX_PATH, staged, names[i]);
      moveRetry(live, next);
      if (hadOld[i]) moveRetry(aside, live);
    }
    return FALSE;
  }
  joinPath(probe, MAX_PATH, g_upd, L"ready");
  char version[32];
  if (readSmallFile(probe, version, sizeof version) > 0) updateInstalledVersion(version);
  DeleteFileW(probe);
  RemoveDirectoryW(staged);
  return TRUE;
}

/* Starts the (new) SPLATS.exe and lets it take over: tray icon and single-instance mutex released first. */
static BOOL startNewLauncher(const wchar_t *args) {
  static wchar_t cmd[MAX_PATH + 64];
  swprintf(cmd, MAX_PATH + 64, L"\"%ls\"%ls", g_exe, args);
  Shell_NotifyIconW(NIM_DELETE, &g_nid);
  if (g_mutex) {
    ReleaseMutex(g_mutex);
    CloseHandle(g_mutex); /* closed, not just released: the new process must not see ERROR_ALREADY_EXISTS */
    g_mutex = NULL;
  }
  STARTUPINFOW si;
  ZeroMemory(&si, sizeof si);
  si.cb = sizeof si;
  PROCESS_INFORMATION pi;
  if (!CreateProcessW(g_exe, cmd, NULL, NULL, FALSE, 0, NULL, g_dir, &si, &pi)) {
    g_mutex = CreateMutexW(NULL, TRUE, L"Local\\SPLATS");
    Shell_NotifyIconW(NIM_ADD, &g_nid);
    return FALSE;
  }
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  return TRUE;
}

static void updateFailedBalloon(void) {
  balloon(L"SPLATS", T(L"La mise à jour n'a pas pu remplacer les fichiers (l'un d'eux était bloqué). SPLATS reste dans sa version actuelle.",
                       L"The update could not replace the files (one of them was locked). SPLATS stays on its current version."));
}

/* ---------- notifications written by the engine ---------- */

/* Copies the JSON string value of "key" from a (wide) JSON object into out; minimal escapes, no nesting. */
static BOOL jsonString(const wchar_t *json, const wchar_t *key, wchar_t *out, size_t cap) {
  wchar_t pat[32];
  swprintf(pat, 32, L"\"%ls\"", key);
  const wchar_t *p = wcsstr(json, pat);
  if (!p) return FALSE;
  p += wcslen(pat);
  while (*p == L' ' || *p == L'\t' || *p == L'\r' || *p == L'\n') p++;
  if (*p++ != L':') return FALSE;
  while (*p == L' ' || *p == L'\t' || *p == L'\r' || *p == L'\n') p++;
  if (*p++ != L'"') return FALSE;
  size_t n = 0;
  while (*p && *p != L'"' && n + 1 < cap) {
    wchar_t c = *p++;
    if (c == L'\\') {
      wchar_t e = *p++;
      if (!e) break;
      switch (e) {
      case L'n': c = L'\n'; break;
      case L't': c = L'\t'; break;
      case L'r': c = L'\r'; break;
      case L'b': case L'f': c = L' '; break;
      case L'u': {
        unsigned v = 0;
        for (int i = 0; i < 4 && *p; i++, p++) {
          wchar_t h = *p;
          v = v * 16 + (h >= L'0' && h <= L'9' ? h - L'0' : h >= L'a' && h <= L'f' ? h - L'a' + 10 : h >= L'A' && h <= L'F' ? h - L'A' + 10 : 0);
        }
        c = (wchar_t)v;
        break;
      }
      default: c = e; /* \" \\ \/ */
      }
    }
    out[n++] = c;
  }
  out[n] = 0;
  return TRUE;
}

/* Plays a sound the engine named, only from <data>\sounds (WAV or MP3), without waiting for it to end. */
static BOOL g_soundOpen = FALSE;
static void playEngineSound(const wchar_t *path) {
  wchar_t dir[MAX_PATH], cmd[MAX_PATH + 64];
  joinPath(dir, MAX_PATH, g_data, L"sounds\\");
  size_t n = wcslen(dir);
  if (_wcsnicmp(path, dir, n) != 0 || wcsstr(path, L"..") || wcschr(path + n, L'\\') || wcschr(path, L'"')) return;
  if (GetFileAttributesW(path) == INVALID_FILE_ATTRIBUTES) return;
  if (g_soundOpen) mciSendStringW(L"close splatsnd", NULL, 0, NULL);
  swprintf(cmd, MAX_PATH + 64, L"open \"%ls\" type mpegvideo alias splatsnd", path);
  g_soundOpen = mciSendStringW(cmd, NULL, 0, NULL) == 0;
  if (g_soundOpen) mciSendStringW(L"play splatsnd", NULL, 0, NULL);
  else PlaySoundW(path, NULL, SND_FILENAME | SND_ASYNC | SND_NODEFAULT); /* a WAV still plays without MCI */
}

/* ---------- the voice (1.9.1): what the engine asks to say, with the voices of Windows ---------- */

/* The voices added in Windows' settings are in the second place; both work the same way. */
static const wchar_t *VOICE_PLACES[] = {L"HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Speech_OneCore\\Voices", L"HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Speech\\Voices"};
static ISpVoice *g_voice = NULL;
static BOOL g_com = FALSE;

/* Calls fn for each voice (its id, its languages "40C;C", its name) until it returns TRUE; that voice is returned, to be released. */
static ISpObjectToken *eachVoice(BOOL (*fn)(const wchar_t *id, const wchar_t *langs, const wchar_t *name, void *arg), void *arg) {
  for (int i = 0; i < 2; i++) {
    ISpObjectTokenCategory *cat = NULL;
    IEnumSpObjectTokens *all = NULL;
    ISpObjectToken *t = NULL;
    if (FAILED(CoCreateInstance(&CLSID_SpObjectTokenCategory, NULL, CLSCTX_ALL, &IID_ISpObjectTokenCategory, (void **)&cat))) continue;
    if (SUCCEEDED(ISpObjectTokenCategory_SetId(cat, VOICE_PLACES[i], FALSE)) && SUCCEEDED(ISpObjectTokenCategory_EnumTokens(cat, NULL, NULL, &all)) && all) {
      while (IEnumSpObjectTokens_Next(all, 1, &t, NULL) == S_OK && t) {
        WCHAR *id = NULL, *name = NULL, *langs = NULL;
        ISpDataKey *attr = NULL;
        ISpObjectToken_GetId(t, &id);
        ISpObjectToken_GetStringValue(t, NULL, &name);
        if (SUCCEEDED(ISpObjectToken_OpenKey(t, L"Attributes", &attr)) && attr) {
          ISpDataKey_GetStringValue(attr, L"Language", &langs);
          ISpDataKey_Release(attr);
        }
        BOOL stop = id && fn(id, langs ? langs : L"", name ? name : id, arg);
        CoTaskMemFree(id);
        CoTaskMemFree(name);
        CoTaskMemFree(langs);
        if (stop) break;
        ISpObjectToken_Release(t);
        t = NULL;
      }
      IEnumSpObjectTokens_Release(all);
    }
    ISpObjectTokenCategory_Release(cat);
    if (t) return t;
  }
  return NULL;
}

static BOOL listVoice(const wchar_t *id, const wchar_t *langs, const wchar_t *name, void *arg) {
  wchar_t line[700];
  char utf[2100];
  DWORD put;
  swprintf(line, 700, L"%.300ls\t%.40ls\t%.200ls\n", id, langs, name);
  int n = WideCharToMultiByte(CP_UTF8, 0, line, -1, utf, sizeof utf, NULL, NULL);
  if (n > 1) WriteFile((HANDLE)arg, utf, (DWORD)(n - 1), &put, NULL);
  return FALSE;
}
static BOOL voiceIs(const wchar_t *id, const wchar_t *langs, const wchar_t *name, void *arg) {
  (void)langs; (void)name;
  return _wcsicmp(id, (const wchar_t *)arg) == 0;
}
/* arg: one language, "40C". */
static BOOL voiceSpeaks(const wchar_t *id, const wchar_t *langs, const wchar_t *name, void *arg) {
  (void)id; (void)name;
  size_t n = wcslen((const wchar_t *)arg);
  for (const wchar_t *p = langs; *p;) {
    size_t len = wcscspn(p, L";");
    if (len == n && _wcsnicmp(p, (const wchar_t *)arg, n) == 0) return TRUE;
    p += len + (p[len] == L';');
  }
  return FALSE;
}

static void talking(BOOL on) {
  g_saying = on;
  if (g_talking) on ? SetEvent(g_talking) : ResetEvent(g_talking);
}

/* <data>\run\say.json: { "list": "1" } writes the voices in run\voices.txt; { "hush": "1" } stops the one that speaks;
   { "text", "voice", "langs", "rate", "volume" }
   says the text (with SAPI's tags for the tone when "xml" is there), over whatever was being said. run\voice then holds "ok", "none" (no voice for this language) or "error" and
   Windows' own number for it. */
static void sayEngineText(void) {
  wchar_t file[MAX_PATH], out[MAX_PATH], tmp[MAX_PATH];
  joinPath(file, MAX_PATH, g_runDir, L"say.json");
  if (!fileExists(file)) return;
  static char buf[8193];
  static wchar_t wide[8193], text[1200];
  int got = readSmallFile(file, buf, sizeof buf);
  DeleteFileW(file); /* valid or not, never said twice */
  int n = got > 0 ? MultiByteToWideChar(CP_UTF8, 0, buf, got, wide, 8192) : 0;
  if (n <= 0) return;
  wide[n] = 0;
  if (!g_com) g_com = SUCCEEDED(CoInitializeEx(NULL, COINIT_APARTMENTTHREADED));
  wchar_t v[300];
  if (jsonString(wide, L"list", v, 300)) {
    joinPath(out, MAX_PATH, g_runDir, L"voices.txt");
    joinPath(tmp, MAX_PATH, g_runDir, L"voices.tmp");
    HANDLE f = CreateFileW(tmp, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (f != INVALID_HANDLE_VALUE) {
      ISpObjectToken *none = eachVoice(listVoice, f);
      if (none) ISpObjectToken_Release(none);
      CloseHandle(f);
      MoveFileExW(tmp, out, MOVEFILE_REPLACE_EXISTING);
    }
  }
  if (g_voice && jsonString(wide, L"hush", v, 300)) {
    ISpVoice_Speak(g_voice, NULL, SPF_PURGEBEFORESPEAK | SPF_ASYNC, NULL);
    talking(FALSE);
  }
  if (!jsonString(wide, L"text", text, 1200) || !text[0]) return;
  joinPath(out, MAX_PATH, g_runDir, L"voice");
  ISpObjectToken *t = jsonString(wide, L"voice", v, 300) && v[0] ? eachVoice(voiceIs, v) : NULL;
  wchar_t langs[64];
  if (!t && jsonString(wide, L"langs", langs, 64)) {
    wchar_t *next = NULL;
    for (wchar_t *l = wcstok(langs, L";", &next); l && !t; l = wcstok(NULL, L";", &next)) t = eachVoice(voiceSpeaks, l);
  }
  if (!t) {
    writeSmallFile(out, "none");
    return;
  }
  HRESULT hr = g_voice ? S_OK : CoCreateInstance(&CLSID_SpVoice, NULL, CLSCTX_ALL, &IID_ISpVoice, (void **)&g_voice);
  if (SUCCEEDED(hr) && g_voice) {
    ISpVoice_Speak(g_voice, NULL, SPF_PURGEBEFORESPEAK | SPF_ASYNC, NULL);
    hr = ISpVoice_SetVoice(g_voice, t);
    int rate = jsonString(wide, L"rate", v, 300) ? _wtoi(v) : 0, volume = jsonString(wide, L"volume", v, 300) ? _wtoi(v) : 100;
    ISpVoice_SetRate(g_voice, rate < -10 ? -10 : rate > 10 ? 10 : rate);
    ISpVoice_SetVolume(g_voice, (USHORT)(volume < 0 ? 0 : volume > 100 ? 100 : volume));
    if (SUCCEEDED(hr)) hr = ISpVoice_Speak(g_voice, text, SPF_ASYNC | (jsonString(wide, L"xml", v, 300) ? SPF_IS_XML : SPF_IS_NOT_XML), NULL);
    talking(SUCCEEDED(hr)); /* the main loop hears of its end */
  }
  ISpObjectToken_Release(t);
  char said[32] = "ok";
  if (FAILED(hr)) snprintf(said, sizeof said, "error %08lX", (unsigned long)hr);
  writeSmallFile(out, said);
}

/* Shows the oldest pending notification from <data>\run\notify (one per timer tick), then deletes the file. */
static void showEngineNotification(void) {
  wchar_t dir[MAX_PATH], pattern[MAX_PATH], file[MAX_PATH];
  joinPath(dir, MAX_PATH, g_runDir, L"notify");
  joinPath(pattern, MAX_PATH, dir, L"*.json");
  WIN32_FIND_DATAW fd;
  HANDLE f = FindFirstFileW(pattern, &fd);
  if (f == INVALID_HANDLE_VALUE) return;
  FindClose(f);
  joinPath(file, MAX_PATH, dir, fd.cFileName);
  char buf[4097];
  DWORD got = 0;
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, NULL, OPEN_EXISTING, 0, NULL);
  if (h != INVALID_HANDLE_VALUE) {
    if (!ReadFile(h, buf, 4096, &got, NULL)) got = 0;
    CloseHandle(h);
  }
  DeleteFileW(file); /* valid or not, never shown twice */
  if (!got || !g_notifyOn) return;
  buf[got] = 0;
  static wchar_t wide[4097], title[64], body[256], sound[MAX_PATH];
  int n = MultiByteToWideChar(CP_UTF8, 0, buf, (int)got, wide, 4096);
  if (n <= 0) return;
  wide[n] = 0;
  BOOL withSound = jsonString(wide, L"sound", sound, MAX_PATH) && sound[0];
  if (withSound) playEngineSound(sound);
  if (!jsonString(wide, L"title", title, 64)) return; /* a sound alone (stop-loss with notifications off, or a test) */
  if (!jsonString(wide, L"body", body, 256)) body[0] = 0;
  balloonFlags(title, body, NIIF_INFO | (withSound ? NIIF_NOSOUND : 0));
}

/* ---------- the program that listens (1.9.1, micro.c) ---------- */

static HANDLE g_micro = NULL;
static DWORD g_microTick = 0;

/* <data>\run\micro, written by the engine: "1" it must run, "2" it runs and the player has closed the microphone, "0". */
static char microWanted(void) {
  wchar_t p[MAX_PATH];
  char buf[8];
  joinPath(p, MAX_PATH, g_runDir, L"micro");
  return readSmallFile(p, buf, sizeof buf) > 0 && (buf[0] == '1' || buf[0] == '2') ? buf[0] : 0;
}
static void stopMicro(void) {
  if (!g_micro) return;
  TerminateProcess(g_micro, 0); /* it keeps nothing: the microphone closes with it */
  WaitForSingleObject(g_micro, 2000);
  CloseHandle(g_micro);
  g_micro = NULL;
}
/* Started, started again if it stopped, or stopped, as the engine asks. It only comes with <data>\micro (app/micro/pack.ts). */
static void syncMicro(void) {
  if (!microWanted() || !g_proc) {
    stopMicro();
    return;
  }
  if (g_micro && WaitForSingleObject(g_micro, 0) != WAIT_TIMEOUT) {
    CloseHandle(g_micro);
    g_micro = NULL;
  }
  if (g_micro || (g_microTick && GetTickCount() - g_microTick < 5000)) return;
  g_microTick = GetTickCount();
  wchar_t dir[MAX_PATH], exe[MAX_PATH];
  static wchar_t cmd[2 * MAX_PATH + 16];
  joinPath(dir, MAX_PATH, g_data, L"micro");
  joinPath(exe, MAX_PATH, dir, L"SPLATS-micro.exe");
  if (!fileExists(exe)) return;
  swprintf(cmd, sizeof cmd / sizeof cmd[0], L"\"%ls\" \"%ls\"", exe, g_data);
  STARTUPINFOW si;
  ZeroMemory(&si, sizeof si);
  si.cb = sizeof si;
  PROCESS_INFORMATION pi;
  if (!CreateProcessW(exe, cmd, NULL, NULL, FALSE, CREATE_SUSPENDED, NULL, dir, &si, &pi)) return;
  AssignProcessToJobObject(g_job, pi.hProcess); /* it never outlives SPLATS */
  ResumeThread(pi.hThread);
  CloseHandle(pi.hThread);
  g_micro = pi.hProcess;
}
static void flipMicro(void) {
  HANDLE e = OpenEventW(EVENT_MODIFY_STATE, FALSE, L"Local\\SPLATS-micro-toggle");
  if (!e) return;
  SetEvent(e);
  CloseHandle(e);
}

/* ---------- the Discord status (1.9.1) ---------- */

/* The Discord app of this PC answers on a named pipe: no account, no password, nothing on the network. The engine writes
   <data>\run\discord.json: SPLATS's number at Discord, a line break, then what to show ("%PID%" is ours); the file goes
   away and so does the status. How it went is in run\discord: "ok", the account's id, picture and name; "closed" while
   Discord is not open; "error" and what it said. */
static HANDLE g_pipe = INVALID_HANDLE_VALUE;

static BOOL pipeSend(int op, const char *json) {
  static char out[8 + 4096];
  DWORD n = (DWORD)strlen(json), put = 0;
  if (n > 4096) return FALSE;
  memcpy(out, &op, 4);
  memcpy(out + 4, &n, 4);
  memcpy(out + 8, json, n);
  return WriteFile(g_pipe, out, n + 8, &put, NULL) && put == n + 8;
}
/* The next message, once it has come whole: its kind, -1 when there is none, -2 when Discord has closed the pipe. What
   comes is read at once, even in pieces: a program at the other end may wait for that before it sends the rest. */
static char g_got[16384];
static DWORD g_gotLen = 0;
static int pipeRead(char *out, DWORD cap) {
  for (int late = 0;;) {
    DWORD head[2], there = 0, n = 0;
    if (g_gotLen >= 8) {
      memcpy(head, g_got, 8);
      if (head[1] > sizeof g_got - 8) return -2; /* not Discord */
      if (g_gotLen >= 8 + head[1]) {
        n = min(head[1], cap - 1);
        memcpy(out, g_got + 8, n);
        out[n] = 0;
        g_gotLen -= 8 + head[1];
        memmove(g_got, g_got + 8 + head[1], g_gotLen);
        return (int)head[0];
      }
    }
    if (!PeekNamedPipe(g_pipe, NULL, 0, NULL, &there, NULL)) return -2;
    if (there) {
      if (!ReadFile(g_pipe, g_got + g_gotLen, min(there, (DWORD)sizeof g_got - g_gotLen), &n, NULL) || !n) return -2;
      g_gotLen += n;
    } else if (!g_gotLen || ++late > 50) return -1; /* nothing; or the rest is late: next time */
    else Sleep(10);
  }
}
/* A string of Discord's JSON, as it is (its escapes are kept: the engine reads it). */
static void rawString(const char *json, const char *key, char *out, size_t cap) {
  char pat[32];
  snprintf(pat, sizeof pat, "\"%s\":\"", key);
  const char *p = strstr(json, pat);
  size_t n = 0;
  if (p)
    for (p += strlen(pat); *p && *p != '"' && n + 2 < cap;) {
      if (*p == '\\' && p[1]) out[n++] = *p++;
      out[n++] = *p++;
    }
  out[n] = 0;
}
static void discordSays(const char *text) {
  static char last[700] = "?";
  wchar_t p[MAX_PATH];
  if (!strcmp(last, text)) return;
  snprintf(last, sizeof last, "%s", text);
  joinPath(p, MAX_PATH, g_runDir, L"discord");
  writeSmallFile(p, text);
}
static DWORD WINAPI discordLoop(LPVOID arg) {
  (void)arg;
  static char want[4097], sent[4097], in[8193], line[700], cmd[4097];
  char app[40] = "";
  wchar_t file[MAX_PATH], name[64];
  BOOL ready = FALSE;
  joinPath(file, MAX_PATH, g_runDir, L"discord.json");
  for (;; Sleep(700)) {
    char *json = readSmallFile(file, want, sizeof want) > 0 ? strchr(want, '\n') : NULL;
    if (json) *json++ = 0;
    if (!json || (g_pipe != INVALID_HANDLE_VALUE && strcmp(app, want))) { /* nothing to show any more, or another number */
      if (g_pipe != INVALID_HANDLE_VALUE) CloseHandle(g_pipe); /* Discord takes the status away by itself */
      g_pipe = INVALID_HANDLE_VALUE;
      ready = FALSE;
      sent[0] = 0;
      if (!json) {
        discordSays("");
        continue;
      }
    }
    if (g_pipe == INVALID_HANDLE_VALUE) {
      for (int i = 0; i < 10 && g_pipe == INVALID_HANDLE_VALUE; i++) {
        swprintf(name, 64, L"\\\\.\\pipe\\discord-ipc-%d", i);
        g_pipe = CreateFileW(name, GENERIC_READ | GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL);
      }
      if (g_pipe == INVALID_HANDLE_VALUE) {
        discordSays("closed");
        Sleep(4000);
        continue;
      }
      snprintf(app, sizeof app, "%.39s", want);
      snprintf(cmd, sizeof cmd, "{\"v\":1,\"client_id\":\"%s\"}", app);
      ready = sent[0] = 0;
      g_gotLen = 0;
      pipeSend(0, cmd);
    }
    int kind;
    while ((kind = pipeRead(in, sizeof in)) >= 0) {
      char a[64], b[128], c[256];
      if (kind == 3) pipeSend(4, in); /* a ping */
      else if (kind == 2 || strstr(in, "\"evt\":\"ERROR\"")) {
        rawString(in, "message", c, sizeof c);
        snprintf(line, sizeof line, "error\t%s", c);
        discordSays(line);
        if (kind == 2) break;
      } else if (strstr(in, "\"evt\":\"READY\"")) {
        const char *user = strstr(in, "\"user\":");
        rawString(user ? user : "", "id", a, sizeof a);
        rawString(user ? user : "", "avatar", b, sizeof b);
        rawString(user ? user : "", "global_name", c, sizeof c);
        if (!c[0]) rawString(user ? user : "", "username", c, sizeof c);
        snprintf(line, sizeof line, "ok\t%s\t%s\t%s", a, b, c);
        discordSays(line);
        ready = TRUE;
      }
    }
    if (kind == -2 || kind == 2) { /* Discord was closed, or does not want us: tried again later */
      CloseHandle(g_pipe);
      g_pipe = INVALID_HANDLE_VALUE;
      if (kind == -2) discordSays("closed");
      Sleep(kind == 2 ? 30000 : 4000);
      continue;
    }
    if (!ready || !strcmp(sent, json)) continue;
    strcpy(sent, json);
    char *pid = strstr(json, "%PID%");
    if (pid) snprintf(cmd, sizeof cmd, "%.*s%lu%s", (int)(pid - json), json, (unsigned long)GetCurrentProcessId(), pid + 5);
    else snprintf(cmd, sizeof cmd, "%s", json);
    pipeSend(1, cmd);
  }
}

/* ---------- start with Windows ---------- */

static BOOL autostartEnabled(void) {
  HKEY k;
  if (RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY, 0, KEY_QUERY_VALUE, &k) != ERROR_SUCCESS) return FALSE;
  LONG r = RegQueryValueExW(k, L"SPLATS", NULL, NULL, NULL, NULL);
  RegCloseKey(k);
  return r == ERROR_SUCCESS;
}

/* The Run entry starts this SPLATS.exe (and not one left in another folder, e.g. the zip's before the installer). */
static BOOL autostartIsThisExe(void) {
  HKEY k;
  if (RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY, 0, KEY_QUERY_VALUE, &k) != ERROR_SUCCESS) return FALSE;
  wchar_t v[MAX_PATH + 4], want[MAX_PATH + 4];
  DWORD size = sizeof v, type = 0;
  LONG r = RegQueryValueExW(k, L"SPLATS", NULL, &type, (BYTE *)v, &size);
  RegCloseKey(k);
  if (r != ERROR_SUCCESS || type != REG_SZ) return FALSE;
  v[(sizeof v / sizeof v[0]) - 1] = 0;
  swprintf(want, MAX_PATH + 4, L"\"%ls\"", g_exe);
  return !_wcsicmp(v, want);
}

static void setAutostart(BOOL on) {
  HKEY k;
  if (RegCreateKeyExW(HKEY_CURRENT_USER, RUN_KEY, 0, NULL, 0, KEY_SET_VALUE, NULL, &k, NULL) != ERROR_SUCCESS) return;
  if (on) {
    wchar_t cmd[MAX_PATH + 4];
    swprintf(cmd, MAX_PATH + 4, L"\"%ls\"", g_exe);
    RegSetValueExW(k, L"SPLATS", 0, REG_SZ, (const BYTE *)cmd, (DWORD)((wcslen(cmd) + 1) * sizeof(wchar_t)));
  } else {
    RegDeleteValueW(k, L"SPLATS");
  }
  RegCloseKey(k);
}

/* The wizard and the settings page write <data>\run\autostart ("1" or "0"); apply it to the registry. */
static void syncAutostartFromFile(void) {
  wchar_t p[MAX_PATH];
  char buf[8];
  joinPath(p, MAX_PATH, g_runDir, L"autostart");
  if (readSmallFile(p, buf, sizeof buf) <= 0) return;
  BOOL want = buf[0] == '1';
  if (want != autostartEnabled() || (want && !autostartIsThisExe())) setAutostart(want);
}

/* ---------- the key of the secrets (1.9.3) ---------- */

/* The engine seals the player's secrets with a key of 32 random bytes (app/vault.ts). <data>\key.bin holds it, itself
   sealed by Windows for this session on this PC (DPAPI): copied elsewhere, it opens nothing. */
#define KEY_BYTES 32
#define KEY_ENV L"SPLATS_KEY"
BOOLEAN NTAPI SystemFunction036(PVOID buffer, ULONG length); /* RtlGenRandom */

/* Seals or opens `in` into `out` (at most `max` bytes). Returns the length, 0 when Windows refuses. */
static DWORD dpapi(BOOL seal, const void *in, DWORD n, void *out, DWORD max) {
  static BYTE about[] = "SPLATS";
  DATA_BLOB from = {n, (BYTE *)in}, name = {sizeof about - 1, about}, to = {0, NULL};
  BOOL ok = seal ? CryptProtectData(&from, NULL, &name, NULL, NULL, CRYPTPROTECT_UI_FORBIDDEN, &to)
                 : CryptUnprotectData(&from, NULL, &name, NULL, NULL, CRYPTPROTECT_UI_FORBIDDEN, &to);
  if (!ok) return 0;
  DWORD got = to.cbData <= max ? to.cbData : 0;
  if (got) memcpy(out, to.pbData, got);
  SecureZeroMemory(to.pbData, to.cbData);
  LocalFree(to.pbData);
  return got;
}

static BOOL writeWhole(const wchar_t *path, const void *data, DWORD n) {
  wchar_t tmp[MAX_PATH];
  swprintf(tmp, MAX_PATH, L"%ls.tmp", path);
  HANDLE f = CreateFileW(tmp, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
  if (f == INVALID_HANDLE_VALUE) return FALSE;
  DWORD put = 0;
  BOOL ok = WriteFile(f, data, n, &put, NULL) && put == n && FlushFileBuffers(f);
  CloseHandle(f);
  return ok && MoveFileExW(tmp, path, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH);
}

/* The key, made at the first start. FALSE: no key this time, the engine does without (it seals nothing, and takes what
   is sealed for absent). A key that Windows no longer opens (folder of another PC, session reset) is put aside. */
static BOOL secretsKey(BYTE key[KEY_BYTES]) {
  wchar_t path[MAX_PATH], aside[MAX_PATH];
  char sealed[1024];
  joinPath(path, MAX_PATH, g_data, L"key.bin");
  if (fileExists(path)) {
    int n = readSmallFile(path, sealed, sizeof sealed);
    if (n < 0) return FALSE; /* held by another program: a new key would lose what is sealed */
    for (int i = 0; i < 3; i++) {
      if (i) Sleep(300);
      if (n && dpapi(FALSE, sealed, (DWORD)n, key, KEY_BYTES) == KEY_BYTES) return TRUE;
    }
    joinPath(aside, MAX_PATH, g_data, L"key.old");
    if (!MoveFileExW(path, aside, MOVEFILE_REPLACE_EXISTING)) return FALSE;
  }
  if (!SystemFunction036(key, KEY_BYTES)) return FALSE;
  DWORD n = dpapi(TRUE, key, KEY_BYTES, sealed, sizeof sealed);
  return n && writeWhole(path, sealed, n);
}

/* In the environment of the engine only: taken back as soon as it is started, and the engine erases its own copy. */
static void giveKey(BOOL give) {
  BYTE key[KEY_BYTES];
  wchar_t hex[2 * KEY_BYTES + 1] = L"";
  BOOL ok = give && secretsKey(key);
  for (int i = 0; ok && i < KEY_BYTES; i++) swprintf(hex + 2 * i, 3, L"%02x", key[i]);
  SetEnvironmentVariableW(KEY_ENV, ok ? hex : NULL);
  SecureZeroMemory(key, sizeof key);
  SecureZeroMemory(hex, sizeof hex);
}

/* ---------- engine process ---------- */

static DWORD WINAPI waitEngine(LPVOID proc) {
  WaitForSingleObject((HANDLE)proc, INFINITE);
  PostMessageW(g_hwnd, WM_ENGINE_EXIT, 0, 0);
  return 0;
}

static BOOL startEngine(void) {
  wchar_t deno[MAX_PATH], mainTs[MAX_PATH], denoDir[MAX_PATH];
  joinPath(deno, MAX_PATH, g_dir, L"runtime\\deno.exe");
  joinPath(mainTs, MAX_PATH, g_dir, L"app\\main.ts");
  joinPath(denoDir, MAX_PATH, g_dir, L"deno_dir");
  if (!fileExists(deno) || !fileExists(mainTs)) {
    MessageBoxW(NULL, T(L"Fichiers de SPLATS introuvables (runtime\\deno.exe, app\\main.ts). Décompresse tout le dossier SPLATS avant de lancer SPLATS.exe.",
                        L"SPLATS files not found (runtime\\deno.exe, app\\main.ts). Extract the whole SPLATS folder before starting SPLATS.exe."),
                L"SPLATS", MB_ICONERROR);
    return FALSE;
  }
  SetEnvironmentVariableW(L"DENO_DIR", denoDir);
  SetEnvironmentVariableW(L"DENO_NO_UPDATE_CHECK", L"1");
  SetEnvironmentVariableW(L"NO_COLOR", L"1");

  static wchar_t cmd[4 * MAX_PATH + 512];
  swprintf(cmd, sizeof cmd / sizeof cmd[0],
           L"\"%ls\" run --cached-only --no-prompt --allow-net --allow-read --allow-write --allow-env --allow-sys "
           L"--allow-run=explorer.exe \"%ls\" --data \"%ls\"",
           deno, mainTs, g_data);
  /* First start: SPLATS.exe opens SPLATS itself once the engine listens (it writes its port then), in its own
     window or the browser. A port file left by an earlier run must not open a dead address. */
  if (g_firstStart) {
    wchar_t portFile[MAX_PATH];
    joinPath(portFile, MAX_PATH, g_runDir, L"port");
    DeleteFileW(portFile);
    g_openTicks = 0;
    SetTimer(g_hwnd, TIMER_OPEN, 300, NULL);
  }

  STARTUPINFOW si;
  ZeroMemory(&si, sizeof si);
  si.cb = sizeof si;
  PROCESS_INFORMATION pi;
  giveKey(TRUE);
  BOOL started = CreateProcessW(NULL, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW | CREATE_SUSPENDED, NULL, g_dir, &si, &pi);
  giveKey(FALSE);
  if (!started) return FALSE;
  AssignProcessToJobObject(g_job, pi.hProcess);
  ResumeThread(pi.hThread);
  CloseHandle(pi.hThread);
  if (g_proc) CloseHandle(g_proc);
  g_proc = pi.hProcess;
  g_firstStart = FALSE;
  g_startTick = GetTickCount();
  CloseHandle(CreateThread(NULL, 0, waitEngine, g_proc, 0, NULL));
  return TRUE;
}

static BOOL startEngine(void);

/* The engine exited with EXIT_UPDATE: swap the files, then hand over to the new SPLATS.exe. */
static void onUpdateExit(void) {
  stopMicro();
  if (updateStaged() && applyUpdate()) {
    if (startNewLauncher(L" --no-open --updated")) {
      g_quitting = TRUE;
      if (g_job) CloseHandle(g_job);
      g_job = NULL;
      PostQuitMessage(0);
      return;
    }
    startEngine(); /* could not start the new launcher: this one runs the new engine */
    return;
  }
  markUpdateFailed();
  updateFailedBalloon();
  startEngine();
}

static void onEngineExit(void) {
  if (g_quitting) return;
  DWORD code = 0;
  if (g_proc && GetExitCodeProcess(g_proc, &code) && code == EXIT_UPDATE) {
    onUpdateExit();
    return;
  }
  DWORD now = GetTickCount();
  if (now - g_startTick > CRASH_WINDOW_MS) g_restartIndex = 0; /* it ran fine for a while: restart fast again */
  int recent = 0;
  for (int i = 0; i < g_crashCount; i++)
    if (now - g_crashTimes[i] < CRASH_WINDOW_MS) g_crashTimes[recent++] = g_crashTimes[i];
  g_crashCount = recent;
  if (g_crashCount < MAX_CRASHES) g_crashTimes[g_crashCount++] = now;
  if (g_crashCount >= MAX_CRASHES) {
    balloon(L"SPLATS", T(L"SPLATS s'est arrêté plusieurs fois. Ouvre le fichier de diagnostic depuis l'appli, ou relance SPLATS.exe.",
                          L"SPLATS stopped several times. Get the diagnostic file from the app, or restart SPLATS.exe."));
    return;
  }
  UINT delay = RESTART_DELAYS_S[g_restartIndex < 4 ? g_restartIndex : 4];
  if (g_restartIndex < 4) g_restartIndex++;
  SetTimer(g_hwnd, TIMER_RESTART, delay * 1000, NULL);
}

/* ---------- tray ---------- */

static void addTrayIcon(void) {
  ZeroMemory(&g_nid, sizeof g_nid);
  g_nid.cbSize = sizeof g_nid;
  g_nid.hWnd = g_hwnd;
  g_nid.uID = 1;
  g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
  g_nid.uCallbackMessage = WM_TRAY;
  g_nid.hIcon = (HICON)LoadImageW(GetModuleHandleW(NULL), MAKEINTRESOURCEW(1), IMAGE_ICON, GetSystemMetrics(SM_CXSMICON),
                                  GetSystemMetrics(SM_CYSMICON), 0);
  wcsncpy(g_nid.szTip, L"SPLATS", 127);
  Shell_NotifyIconW(NIM_ADD, &g_nid);
}

static void showMenu(void) {
  HMENU m = CreatePopupMenu();
  AppendMenuW(m, MF_STRING, ID_OPEN, T(L"Ouvrir SPLATS", L"Open SPLATS"));
  AppendMenuW(m, MF_STRING | (autostartEnabled() ? MF_CHECKED : 0), ID_AUTOSTART, T(L"Lancer avec Windows", L"Start with Windows"));
  char micro = microWanted();
  if (micro) AppendMenuW(m, MF_STRING | (micro == '1' ? MF_CHECKED : 0), ID_MICRO, T(L"Micro ouvert", L"Microphone on"));
  AppendMenuW(m, MF_SEPARATOR, 0, NULL);
  AppendMenuW(m, MF_STRING, ID_QUIT, T(L"Quitter", L"Quit"));
  SetMenuDefaultItem(m, ID_OPEN, FALSE);
  POINT pt;
  GetCursorPos(&pt);
  SetForegroundWindow(g_hwnd);
  TrackPopupMenu(m, TPM_RIGHTBUTTON, pt.x, pt.y, 0, g_hwnd, NULL);
  PostMessageW(g_hwnd, WM_NULL, 0, 0);
  DestroyMenu(m);
}

static void quit(void) {
  g_quitting = TRUE;
  if (g_soundOpen) mciSendStringW(L"close splatsnd", NULL, 0, NULL);
  if (g_voice) {
    ISpVoice_Speak(g_voice, NULL, SPF_PURGEBEFORESPEAK | SPF_ASYNC, NULL);
    ISpVoice_Release(g_voice);
    g_voice = NULL;
  }
  Shell_NotifyIconW(NIM_DELETE, &g_nid);
  if (g_job) CloseHandle(g_job); /* JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE stops the engine */
  PostQuitMessage(0);
}

static LRESULT CALLBACK wndProc(HWND h, UINT msg, WPARAM wp, LPARAM lp) {
  if (msg == g_taskbarCreated && g_taskbarCreated) {
    addTrayIcon();
    return 0;
  }
  switch (msg) {
  case WM_TRAY:
    if (LOWORD(lp) == WM_LBUTTONUP) openUi(L"");
    else if (LOWORD(lp) == WM_RBUTTONUP || LOWORD(lp) == WM_CONTEXTMENU) showMenu();
    return 0;
  case WM_COMMAND:
    switch (LOWORD(wp)) {
    case ID_OPEN: openUi(L""); break;
    case ID_AUTOSTART: {
      BOOL on = !autostartEnabled();
      setAutostart(on);
      wchar_t p[MAX_PATH];
      joinPath(p, MAX_PATH, g_runDir, L"autostart");
      writeSmallFile(p, on ? "1\n" : "0\n");
      break;
    }
    case ID_MICRO: flipMicro(); break;
    case ID_QUIT: quit(); break;
    }
    return 0;
  case WM_ENGINE_EXIT:
    onEngineExit();
    return 0;
  case WM_TIMER:
    if (wp == TIMER_RESTART) {
      KillTimer(h, TIMER_RESTART);
      if (!g_quitting) startEngine();
    } else if (wp == TIMER_OPEN) {
      if (enginePort()) {
        KillTimer(h, TIMER_OPEN);
        openUi(L"");
      } else if (++g_openTicks >= OPEN_WAIT_TICKS) {
        KillTimer(h, TIMER_OPEN);
      }
    } else if (wp == TIMER_AUTOSTART_SYNC) {
      syncAutostartFromFile();
      showEngineNotification();
      sayEngineText();
      showAsked();
      syncMicro();
    }
    return 0;
  case WM_ENDSESSION:
    if (wp) quit();
    return 0;
  }
  return DefWindowProcW(h, msg, wp, lp);
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE prev, PWSTR cmdLine, int show) {
  (void)prev; (void)show;
  BOOL updated = cmdLine && wcsstr(cmdLine, L"--updated") != NULL;
  if (cmdLine && wcsstr(cmdLine, L"--no-open")) g_firstStart = FALSE; /* restarted for an update: the page reloads itself */
  g_fr = PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_FRENCH;

  GetModuleFileNameW(NULL, g_exe, MAX_PATH);
  wcscpy(g_dir, g_exe);
  wchar_t *slash = wcsrchr(g_dir, L'\\');
  if (slash) *slash = 0;
  joinPath(g_upd, MAX_PATH, g_dir, L".update");

  wchar_t local[MAX_PATH];
  if (!GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX_PATH)) wcscpy(local, g_dir);
  joinPath(g_data, MAX_PATH, local, L"SPLATS");
  joinPath(g_runDir, MAX_PATH, g_data, L"run");
  CreateDirectoryW(g_data, NULL);
  CreateDirectoryW(g_runDir, NULL);

  g_mutex = CreateMutexW(NULL, TRUE, L"Local\\SPLATS");
  if (GetLastError() == ERROR_ALREADY_EXISTS) {
    openUi(L""); /* already running: just bring the interface up */
    return 0;
  }

  g_talking = CreateEventW(NULL, TRUE, FALSE, L"Local\\SPLATS-talking");
  wchar_t old[MAX_PATH]; /* what the last SPLATS showed on Discord: the engine says it again if it still holds */
  joinPath(old, MAX_PATH, g_runDir, L"discord.json");
  DeleteFileW(old);
  joinPath(old, MAX_PATH, g_runDir, L"show");
  DeleteFileW(old);
  g_job = CreateJobObjectW(NULL, NULL);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION lim;
  ZeroMemory(&lim, sizeof lim);
  lim.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  SetInformationJobObject(g_job, JobObjectExtendedLimitInformation, &lim, sizeof lim);

  WNDCLASSW wc = {0};
  wc.lpfnWndProc = wndProc;
  wc.hInstance = inst;
  wc.lpszClassName = L"SPLATSTray";
  RegisterClassW(&wc);
  g_hwnd = CreateWindowW(L"SPLATSTray", L"SPLATS", 0, 0, 0, 0, 0, NULL, NULL, inst, NULL);
  g_taskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");
  addTrayIcon();

  /* An update staged by a session that quit before restarting: apply it before anything runs. */
  if (updateStaged()) {
    if (applyUpdate()) {
      if (startNewLauncher(g_firstStart ? L" --updated" : L" --no-open --updated")) {
        if (g_job) CloseHandle(g_job);
        return 0;
      }
    } else {
      markUpdateFailed();
      updateFailedBalloon();
    }
  } else if (updated) {
    balloonFlags(L"SPLATS", T(L"SPLATS a été mis à jour.", L"SPLATS has been updated."), NIIF_INFO);
  }

  if (!startEngine()) {
    quit();
  }
  SetTimer(g_hwnd, TIMER_AUTOSTART_SYNC, 5000, NULL);
  CloseHandle(CreateThread(NULL, 0, discordLoop, NULL, 0, NULL));

  /* 1.9.1: a file that comes in <data>\run is read at once (an answer cannot wait for the next tick), and so is the end
     of a sentence. */
  HANDLE change = FindFirstChangeNotificationW(g_runDir, FALSE, FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE);
  MSG msg;
  msg.message = 0;
  while (msg.message != WM_QUIT) {
    HANDLE on[2];
    DWORD n = 0;
    if (change != INVALID_HANDLE_VALUE) on[n++] = change;
    if (g_saying && g_voice) on[n++] = ISpVoice_SpeakCompleteEvent(g_voice);
    /* INPUTAVAILABLE: a message that a voice of Windows has already seen while it started still wakes this up. */
    DWORD r = MsgWaitForMultipleObjectsEx(n, on, INFINITE, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
    if (r < WAIT_OBJECT_0 + n) {
      if (on[r - WAIT_OBJECT_0] == change) {
        FindNextChangeNotification(change);
        sayEngineText();
        showAsked();
        syncMicro();
      } else talking(FALSE);
      continue;
    }
    while (msg.message != WM_QUIT && PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
  }
  if (g_mutex) {
    ReleaseMutex(g_mutex);
    CloseHandle(g_mutex);
  }
  return 0;
}
