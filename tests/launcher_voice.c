// Says sentences with the launcher's own code and the real voices of Windows, into memory instead of the speakers: a build
// machine has none. Built and run by .github/workflows/build.yml; never shipped.
#define wWinMain launcher_main
#include "../launcher/launcher.c"
#undef wWinMain

static const GUID WAVE = {0xC31ADBAE, 0x527F, 0x4FF5, {0xA2, 0x30, 0xF6, 0x2B, 0xB6, 0x1F, 0xF7, 0x0C}};

/* The height of the voice in the last sound, in Hz: the middle one of its voiced moments. */
static int g_pitch;
static int byHeight(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
static int height(const short *s, int n) {
  static int found[4000];
  int count = 0;
  for (int at = 0; at + 1200 < n && count < 4000; at += 441) {
    double best = 0, all = 1;
    int lag = 0;
    for (int i = 0; i < 800; i++) all += (double)s[at + i] * s[at + i];
    if (all / 800 < 90000) continue; /* silence */
    for (int l = 60; l < 315; l++) { /* 70 to 367 Hz */
      double sum = 0, other = 1;
      for (int i = 0; i < 800; i++) sum += (double)s[at + i] * s[at + i + l], other += (double)s[at + i + l] * s[at + i + l];
      double like = sum * (sum < 0 ? 0 : sum) / (all * other);
      if (like > best * 1.05) best = like, lag = l;
    }
    if (best > 0.6) found[count++] = 22050 / lag;
  }
  qsort(found, count, sizeof found[0], byHeight);
  return count ? found[count / 2] : 0;
}

/* Hands the request to the launcher, and returns how many milliseconds of sound came out (-1: it refused). */
static int spoken(const char *json) {
  WAVEFORMATEX f = {WAVE_FORMAT_PCM, 1, 22050, 44100, 2, 16, 0};
  IStream *mem = NULL;
  ISpStream *out = NULL;
  wchar_t file[MAX_PATH];
  char said[64] = "";
  STATSTG st = {0};
  if (g_voice) ISpVoice_Release(g_voice);
  g_voice = NULL;
  if (FAILED(CoCreateInstance(&CLSID_SpVoice, NULL, CLSCTX_ALL, &IID_ISpVoice, (void **)&g_voice)) ||
      FAILED(CoCreateInstance(&CLSID_SpStream, NULL, CLSCTX_ALL, &IID_ISpStream, (void **)&out)) ||
      FAILED(CreateStreamOnHGlobal(NULL, TRUE, &mem)) || FAILED(ISpStream_SetBaseStream(out, mem, &WAVE, &f)) ||
      FAILED(ISpVoice_SetOutput(g_voice, (IUnknown *)out, FALSE))) return -2;
  joinPath(file, MAX_PATH, g_runDir, L"say.json");
  writeSmallFile(file, json);
  sayEngineText();
  joinPath(file, MAX_PATH, g_runDir, L"voice");
  readSmallFile(file, said, sizeof said);
  ISpVoice_WaitUntilDone(g_voice, 20000);
  IStream_Stat(mem, &st, STATFLAG_NONAME);
  int ms = strcmp(said, "ok") ? -1 : (int)(st.cbSize.QuadPart * 1000 / 44100);
  HGLOBAL h = NULL;
  g_pitch = 0;
  if (ms > 0 && SUCCEEDED(GetHGlobalFromStream(mem, &h))) {
    g_pitch = height(GlobalLock(h), (int)(st.cbSize.QuadPart / 2));
    GlobalUnlock(h);
  }
  printf("%-15s %6d ms %4d Hz   %.150s\n", said, ms, g_pitch, json);
  ISpStream_Release(out);
  IStream_Release(mem);
  return ms;
}

static int g_bad, g_voices;
static BOOL tryVoice(const wchar_t *id, const wchar_t *langs, const wchar_t *name, void *arg) {
  (void)langs, (void)name, (void)arg;
  char json[1200], path[600];
  int n = 0;
  g_voices++;
  for (; *id && n < 590; id++) {
    if (*id == L'\\') path[n++] = '\\';
    path[n++] = (char)*id;
  }
  path[n] = 0;
  snprintf(json, sizeof json, "{\"text\":\"Set won 3 to 1, plus 24 points.\",\"voice\":\"%s\",\"langs\":\"0\",\"rate\":\"0\",\"volume\":\"80\"}", path);
  if (spoken(json) < 1000) g_bad++;
  return FALSE;
}

int main(void) {
  GetTempPathW(MAX_PATH, g_runDir);
  wcscat(g_runDir, L"splats-voice");
  CreateDirectoryW(g_runDir, NULL);
  g_com = SUCCEEDED(CoInitializeEx(NULL, COINIT_APARTMENTTHREADED));
  eachVoice(tryVoice, NULL); /* each voice of this PC, by its id */
  if (!g_voices) {
    printf("no voice on this machine: nothing to try\n");
    return 0;
  }
  int slow = spoken("{\"text\":\"Set won 3 to 1, plus 24 points.\",\"langs\":\"409;809\",\"rate\":\"0\",\"volume\":\"80\"}");
  int fast = spoken("{\"text\":\"Set won 3 to 1, plus 24 points.\",\"langs\":\"409;809\",\"rate\":\"6\",\"volume\":\"80\"}");
  /* The tone: the tags are followed, not read aloud. */
  int even = spoken("{\"text\":\"<pitch middle='0'><rate speed='0'>Set won 3 to 1, plus 24 points.</rate></pitch>\",\"xml\":\"1\",\"langs\":\"409;809\",\"rate\":\"0\",\"volume\":\"80\"}");
  int up = spoken("{\"text\":\"<pitch middle='3'><rate speed='1'>Set won 3 to 1, plus 24 points.</rate></pitch>\",\"xml\":\"1\",\"langs\":\"409;809\",\"rate\":\"0\",\"volume\":\"80\"}"), upAt = g_pitch;
  int soft = spoken("{\"text\":\"<pitch middle='-2'><rate speed='-1'>Set won 3 to 1, plus 24 points.</rate></pitch>\",\"xml\":\"1\",\"langs\":\"409;809\",\"rate\":\"0\",\"volume\":\"80\"}"), softAt = g_pitch;
  int two = spoken("{\"text\":\"<pitch middle='0'><rate speed='0'>You &amp; me</rate></pitch><silence msec='250'/><pitch middle='0'><rate speed='0'>Well done!</rate></pitch>\",\"xml\":\"1\",\"langs\":\"409;809\",\"rate\":\"0\",\"volume\":\"80\"}");
  printf("cheerful %d Hz, gentle %d Hz\n", upAt, softAt);
  if (abs(even - slow) > slow / 5 || up >= even || soft <= even || two < 500 || two > 5000) g_bad++;
  int nobody = spoken("{\"text\":\"Bonjour\",\"langs\":\"0\"}");
  if (slow < 1000 || fast < 300 || fast >= slow || nobody != -1) g_bad++;
  printf(g_bad ? "voice test FAILED (%d)\n" : "voice test passed\n", g_bad);
  return g_bad != 0;
}
