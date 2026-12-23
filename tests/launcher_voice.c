// Says sentences with the launcher's own code and the real voices of Windows, into memory instead of the speakers: a build
// machine has none. Built and run by .github/workflows/build.yml; never shipped.
#define wWinMain launcher_main
#include "../launcher/launcher.c"
#undef wWinMain

static const GUID WAVE = {0xC31ADBAE, 0x527F, 0x4FF5, {0xA2, 0x30, 0xF6, 0x2B, 0xB6, 0x1F, 0xF7, 0x0C}};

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
  printf("%-22s %6d ms   %.120s\n", said, ms, json);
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
  int nobody = spoken("{\"text\":\"Bonjour\",\"langs\":\"0\"}");
  if (slow < 1000 || fast < 300 || fast >= slow || nobody != -1) g_bad++;
  printf(g_bad ? "voice test FAILED (%d)\n" : "voice test passed\n", g_bad);
  return g_bad != 0;
}
