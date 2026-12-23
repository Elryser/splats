// The Settings page's sections (1.4) and every setting by its name, for the search of the page and the one of the
// whole app (Ctrl+K). `card`: the title of the card that holds it, when it has no row of its own.

export const SECTIONS = [
  { id: "general", key: "settings.general" }, { id: "sessions", key: "sets.sessions" }, { id: "voice", key: "voice.title" }, { id: "rotations", key: "nav.rotations" },
  { id: "backup", key: "sets.backup" }, { id: "phone", key: "sets.phone" }, { id: "share", key: "sets.share" },
  { id: "patches", key: "settings.patches" }, { id: "updates", key: "sets.updates" },
];

export const SETTINGS = [
  { section: "general", key: "settings.theme", help: "settings.themeHelp" },
  { section: "general", key: "settings.colors", help: "settings.colorsHelp" },
  { section: "general", key: "settings.events", help: "settings.eventsHelp" },
  { section: "general", key: "settings.lang", help: "settings.langHelp" },
  { section: "general", key: "settings.syncInterval", help: "settings.syncIntervalHelp" },
  { section: "general", key: "settings.autostart" },
  { section: "general", key: "settings.window", help: "settings.windowHelp" },
  { section: "sessions", key: "settings.gap", help: "settings.gapHelp" },
  { section: "sessions", key: "settings.lossStreak", help: "settings.lossStreakHelp" },
  { section: "sessions", key: "pause.setting", help: "pause.settingHelp" },
  { section: "sessions", key: "settings.xpDrop", help: "settings.xpDropHelp" },
  { section: "sessions", key: "settings.formStreak", help: "settings.formStreakHelp" },
  { section: "sessions", key: "settings.ideal", help: "settings.idealHelp" },
  { section: "sessions", key: "settings.lossSound", help: "settings.lossSoundHelp" },
  { section: "sessions", key: "settings.unlockSound", help: "settings.unlockSoundHelp" },
  { section: "sessions", key: "settings.weekNotice", help: "settings.weekNoticeHelp" },
  { section: "sessions", key: "settings.focus", help: "settings.focusHelp" },
  { section: "sessions", key: "settings.notify", help: "settings.notifyHelp" },
  { section: "voice", key: "voice.on", help: "voice.onHelp" },
  { section: "voice", key: "voice.who", help: "voice.whoHelp" },
  { section: "voice", key: "voice.topics" },
  { section: "voice", key: "voice.quiet" },
  { section: "voice", key: "micro.title", help: "micro.help", vars: { name: "Splats" } },
  { section: "voice", key: "micro.call", help: "micro.callHelp" },
  { section: "voice", key: "micro.live", help: "micro.liveHelp" },
  { section: "voice", key: "micro.key", help: "micro.keyHelp" },
  { section: "rotations", key: "settings.rotationAlerts", help: "settings.rotationAlertsHelp" },
  { section: "rotations", key: "settings.bestMapAlerts", help: "settings.bestMapAlertsHelp" },
  { section: "backup", key: "backup.title", help: "backup.help" },
  { section: "backup", key: "backup.copyTitle" },
  { section: "phone", key: "phone.title", help: "phone.help" },
  { section: "share", key: "dstatus.title", help: "dstatus.help" },
  { section: "share", key: "discord.title", help: "discord.help" },
  { section: "share", key: "studio.title", help: "studio.fromSettings" },
  { section: "patches", key: "settings.patches", help: "settings.patchesHelp" },
  { section: "updates", key: "sets.updates" },
];
/** What this window can set: the microphone and the Discord status are the PC's, and the second needs a SPLATS that Discord knows. */
export const settingsHere = (status) => SETTINGS.filter((x) => !((status?.readOnly && /^(micro|dstatus)\./.test(x.key)) || (!status?.discord && x.key.startsWith("dstatus."))));
