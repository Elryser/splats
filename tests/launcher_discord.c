// In place of the Discord app, for the check on Windows (.github/workflows/build.yml): greets SPLATS.exe on Discord's pipe,
// then writes down what it is asked to show, one message a line ("kind json").
// python -m ziglang cc -target x86_64-windows-gnu -O2 tests/launcher_discord.c -o discord.exe
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <string.h>

static HANDLE g_pipe;
static BOOL take(void *to, DWORD n) {
  for (DWORD got = 0; n; n -= got, to = (char *)to + got)
    if (!ReadFile(g_pipe, to, n, &got, NULL) || !got) return FALSE;
  return TRUE;
}
static BOOL message(void) {
  static char text[8193];
  DWORD head[2];
  if (!take(head, 8) || head[1] > 8192 || !take(text, head[1])) return FALSE;
  text[head[1]] = 0;
  printf("%lu %s\n", head[0], text);
  fflush(stdout);
  return TRUE;
}
int main(void) {
  static const char READY[] = "{\"cmd\":\"DISPATCH\",\"data\":{\"v\":1,\"user\":{\"id\":\"42\",\"username\":\"tester\",\"global_name\":\"T\\u00e9st \\\"x\\\"\",\"avatar\":\"abc\"}},\"evt\":\"READY\",\"nonce\":null}";
  DWORD head[2] = {1, sizeof READY - 1}, put;
  g_pipe = CreateNamedPipeW(L"\\\\.\\pipe\\discord-ipc-0", PIPE_ACCESS_DUPLEX, PIPE_TYPE_BYTE | PIPE_WAIT, 1, 65536, 65536, 0, NULL);
  if (g_pipe == INVALID_HANDLE_VALUE) return 1;
  if (!ConnectNamedPipe(g_pipe, NULL) && GetLastError() != ERROR_PIPE_CONNECTED) return 2;
  if (!message()) return 3;
  WriteFile(g_pipe, head, 8, &put, NULL);
  WriteFile(g_pipe, READY, head[1], &put, NULL);
  while (message()) {}
  printf("closed\n");
  return 0;
}
