/* A program that holds the microphone, like a voice call: named Discord.exe by the test. */
#define wWinMain unusedMain
#include "../launcher/micro.c"
#undef wWinMain
int wmain(void) {
  short pcm[RATE];
  CoInitializeEx(NULL, COINIT_MULTITHREADED);
  HRESULT hr = micOpen("");
  printf("hold: %08lX\n", (unsigned long)hr);
  fflush(stdout);
  for (int i = 0; i < 600 && SUCCEEDED(hr); i++) { micRead(pcm, RATE); Sleep(100); }
  return 0;
}
