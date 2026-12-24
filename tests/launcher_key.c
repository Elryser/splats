// The key of the secrets, with the launcher's own code and the real protection of Windows (1.9.3). Built and run by
// .github/workflows/build.yml; never shipped.
#define wWinMain launcher_main
#include "../launcher/launcher.c"
#undef wWinMain

static int g_failed = 0;
static void check(BOOL ok, const char *what) {
  printf("%s  %s\n", ok ? "ok    " : "FAILED", what);
  if (!ok) g_failed++;
}
static BOOL holds(const char *in, int n, const void *what, int k) {
  for (int i = 0; i + k <= n; i++) if (!memcmp(in + i, what, k)) return TRUE;
  return FALSE;
}

int main(void) {
  wchar_t path[MAX_PATH], aside[MAX_PATH], seen[128];
  BYTE a[KEY_BYTES], b[KEY_BYTES];
  char file[1024];
  GetTempPathW(MAX_PATH - 40, g_data);
  swprintf(g_data + wcslen(g_data), 40, L"splats-key-%lu", GetCurrentProcessId());
  CreateDirectoryW(g_data, NULL);
  joinPath(path, MAX_PATH, g_data, L"key.bin");
  joinPath(aside, MAX_PATH, g_data, L"key.old");

  check(secretsKey(a) && fileExists(path), "a first start makes a key");
  int n = readSmallFile(path, file, sizeof file);
  check(n > KEY_BYTES && !holds(file, n, a, KEY_BYTES), "the file does not hold it in plain");
  check(secretsKey(b) && !memcmp(a, b, KEY_BYTES), "the next starts find the same");

  giveKey(TRUE);
  DWORD len = GetEnvironmentVariableW(KEY_ENV, seen, 128);
  wchar_t want[3];
  swprintf(want, 3, L"%02x", a[KEY_BYTES - 1]);
  check(len == 2 * KEY_BYTES && !wcscmp(seen + 2 * KEY_BYTES - 2, want), "the engine gets it whole");
  giveKey(FALSE);
  check(!GetEnvironmentVariableW(KEY_ENV, seen, 128), "nothing started later does");

  HANDLE held = CreateFileW(path, GENERIC_READ, 0, NULL, OPEN_EXISTING, 0, NULL);
  check(!secretsKey(b) && fileExists(path) && !fileExists(aside), "held by another program: no key, and the file stays");
  CloseHandle(held);
  check(secretsKey(b) && !memcmp(a, b, KEY_BYTES), "found again afterwards");

  for (int i = n / 2; i < n; i++) file[i] ^= 0x5a;
  writeWhole(path, file, (DWORD)n);
  check(secretsKey(b) && memcmp(a, b, KEY_BYTES) && fileExists(aside), "one that Windows does not open is put aside for a new one");
  check(secretsKey(a) && !memcmp(a, b, KEY_BYTES), "which stays");

  DeleteFileW(path), DeleteFileW(aside), RemoveDirectoryW(g_data);
  printf(g_failed ? "%d failed\n" : "the key of the secrets: all good\n", g_failed);
  return g_failed != 0;
}
