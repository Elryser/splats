// The parts of SPLATS-micro.exe that need neither a microphone nor Vosk: the engine's orders however the network cuts them,
// and its name in what was heard. Built and run by .github/workflows/build.yml (and with gcc); never shipped.
#ifdef _WIN32
#define wWinMain micro_main
#include "../launcher/micro.c"
#undef wWinMain
#else
#define main micro_main
#include "../launcher/micro.c"
#undef main
#endif

static int g_bad = 0;
static void check(int ok, const char *what) {
  if (!ok) printf("FAILED: %s\n", what), g_bad++;
}

static void orders(size_t cut) {
  static const char *SENT[] = {": hello\n\n", "data: set\tfr-0.22\t\t3\t9\t|ce plat|plat|\t|stop|\t|cherche|\t1\n\n", "data: phrases\tla suite|et apres\n\n", ": still here\n\n", "data: open\t6000\n\n"};
  Buf all = {0};
  for (size_t i = 0; i < sizeof SENT / sizeof SENT[0]; i++) { /* each as the engine's server sends it */
    char size[20];
    snprintf(size, sizeof size, "%x\r\n", (unsigned)strlen(SENT[i]));
    adds(&all, size), adds(&all, SENT[i]), adds(&all, "\r\n");
  }
  Buf raw = {0}, line = {0};
  long left = 0;
  char what[60];
  memset(&g_cfg, 0, sizeof g_cfg);
  free(g_phrases);
  g_phrases = NULL;
  g_openFor = g_ready = 0;
  for (size_t at = 0; at < all.n; at += cut) {
    add(&raw, all.p + at, all.n - at < cut ? all.n - at : cut);
    pieces(&raw, &line, &left);
  }
  snprintf(what, sizeof what, "orders, %u bytes at a time", (unsigned)cut);
  check(!strcmp(g_cfg.model, "fr-0.22") && !g_cfg.device[0] && g_cfg.mask == 3 && g_cfg.key == 9 && !strcmp(g_cfg.wake, "|ce plat|plat|") && !strcmp(g_cfg.stops, "|stop|") && !strcmp(g_cfg.loose, "|cherche|") && g_cfg.always == 1 && g_ready &&
          g_phrases && !strcmp(g_phrases, "la suite|et apres") && g_openFor == 6000 && !raw.n && !left,
        what);
  free(raw.p), free(line.p), free(all.p);
}

static void named(const char *text, const char *names, int whole, int want) { check(says(text, names, whole) == want, text); }

int main(void) {
#ifdef _WIN32
  InitializeCriticalSection(&g_cs);
#endif
  for (size_t cut = 1; cut < 200 && !g_bad; cut++) orders(cut);
  static const char FR[] = "|ce plat|plat|plate|", JA[] = "|\xE3\x82\xB9\xE3\x83\x97\xE3\x83\xA9\xE3\x83\x83\xE3\x82\xB7\xE3\x83\xA5|"; /* スプラッシュ */
  named("ce plat c'est quoi la suite", FR, 0, 1);
  named("c'est quoi ce plat", FR, 0, 1);
  named("un plateau de fruits", FR, 0, 0);
  named("ce plateau", FR, 0, 0);
  named("aplat", FR, 0, 0);
  named("", FR, 0, 0);
  named("ce plat", FR, 1, 1);
  named("[unk] ce plat [unk]", FR, 1, 1); /* a noise before and after */
  named("ce plat oui", FR, 1, 0);
  named("[unk]", FR, 1, 0);
  named("plat", "||", 0, 0);
  named("plat", "", 0, 0);
  /* Cut in two by the language's own words: "スプラ ッシュ". */
  named("\xE3\x82\xB9\xE3\x83\x97\xE3\x83\xA9 \xE3\x83\x83\xE3\x82\xB7\xE3\x83\xA5 \xE6\xAC\xA1", JA, 0, 1);
  named("\xE3\x82\xB9\xE3\x83\x97\xE3\x83\xA9 \xE3\x83\x83\xE3\x82\xB7\xE3\x83\xA5", JA, 1, 1);
  named("\xE3\x82\xB9\xE3\x83\x97\xE3\x83\xA9 \xE3\x83\x83\xE3\x82\xB7\xE3\x83\xA5\xE6\xAC\xA1", JA, 0, 0);
  printf(g_bad ? "%d failed\n" : "the parts of SPLATS-micro.exe: all good\n", g_bad);
  return g_bad != 0;
}
