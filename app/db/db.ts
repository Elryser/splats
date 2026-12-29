import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

export const MIGRATIONS: string[] = [
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, name_id TEXT, byname TEXT, level INTEGER, updated_at TEXT NOT NULL
  );
  CREATE TABLE matches (
    account_id TEXT NOT NULL, key TEXT NOT NULL, played_at TEXT NOT NULL, mode TEXT NOT NULL, rule TEXT NOT NULL,
    stage_id TEXT NOT NULL, stage_name TEXT NOT NULL, stage_image TEXT, judgement TEXT NOT NULL, outcome TEXT NOT NULL,
    knockout TEXT, duration_sec INTEGER NOT NULL, my_score INTEGER, their_score INTEGER, my_paint_ratio REAL,
    xp_before REAL, xp_after REAL, anarchy_rank TEXT, anarchy_points_delta INTEGER, anarchy_power REAL, fest_power REAL,
    replay_code TEXT, weapon_id TEXT NOT NULL, weapon_name TEXT NOT NULL, kills INTEGER, assists INTEGER,
    deaths INTEGER, specials INTEGER, paint INTEGER NOT NULL,
    PRIMARY KEY (account_id, key)
  );
  CREATE INDEX matches_time ON matches(account_id, played_at);
  CREATE INDEX matches_mode_rule ON matches(account_id, mode, rule);
  CREATE INDEX matches_stage ON matches(account_id, stage_id);
  CREATE TABLE players (
    account_id TEXT NOT NULL, match_key TEXT NOT NULL, ord INTEGER NOT NULL, team TEXT NOT NULL, is_self INTEGER NOT NULL,
    uid TEXT, name TEXT NOT NULL, name_id TEXT, weapon_id TEXT NOT NULL, weapon_name TEXT NOT NULL, sub_name TEXT NOT NULL,
    special_name TEXT, kills INTEGER, assists INTEGER, deaths INTEGER, specials INTEGER, paint INTEGER NOT NULL,
    gear_json TEXT NOT NULL,
    PRIMARY KEY (account_id, match_key, ord),
    FOREIGN KEY (account_id, match_key) REFERENCES matches(account_id, key) ON DELETE CASCADE
  );
  CREATE INDEX players_uid ON players(account_id, uid);
  CREATE TABLE mmr_entries (
    account_id TEXT NOT NULL, match_key TEXT NOT NULL, value REAL NOT NULL, source TEXT NOT NULL, entered_at TEXT NOT NULL,
    PRIMARY KEY (account_id, match_key)
  );
  CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
  CREATE TABLE sync_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, account_id TEXT, kind TEXT NOT NULL,
    fetched INTEGER, skipped INTEGER, failed INTEGER, error TEXT
  );
  `,
  `
  ALTER TABLE matches ADD COLUMN lang TEXT;
  ALTER TABLE players ADD COLUMN sub_id TEXT;
  ALTER TABLE players ADD COLUMN special_id TEXT;
  ALTER TABLE players ADD COLUMN byname TEXT;
  ALTER TABLE players ADD COLUMN nameplate_json TEXT;
  ALTER TABLE accounts ADD COLUMN profile_json TEXT;
  CREATE INDEX players_name ON players(account_id, name);
  CREATE TABLE lexicon_names (kind TEXT NOT NULL, key TEXT NOT NULL, lang TEXT NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY (kind, key, lang));
  CREATE TABLE lexicon_images (kind TEXT NOT NULL, key TEXT NOT NULL, img TEXT NOT NULL, PRIMARY KEY (kind, key));
  `,
  `
  CREATE TABLE reviews (account_id TEXT NOT NULL, match_key TEXT NOT NULL, session_id TEXT NOT NULL, reason TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, note TEXT, PRIMARY KEY (account_id, match_key));
  CREATE TABLE journal (account_id TEXT NOT NULL, target TEXT NOT NULL, feel TEXT, tag TEXT, at TEXT NOT NULL,
    PRIMARY KEY (account_id, target));
  CREATE TABLE alerts_sent (account_id TEXT NOT NULL, alert_key TEXT NOT NULL, at TEXT NOT NULL, title TEXT, body TEXT,
    PRIMARY KEY (account_id, alert_key));
  `,
  // 4: teams you make yourself (captain mode), for each tournament or league you play in.
  `
  CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, name TEXT NOT NULL, event TEXT,
    created_at TEXT NOT NULL);
  CREATE TABLE team_members (team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, player_id TEXT NOT NULL,
    name TEXT NOT NULL, name_id TEXT, PRIMARY KEY (team_id, player_id));
  `,
  // 5: every game language (0.8): "fr"/"en" become the locales they always were.
  `
  UPDATE OR REPLACE lexicon_names SET lang = 'fr-FR' WHERE lang = 'fr';
  UPDATE OR REPLACE lexicon_names SET lang = 'en-US' WHERE lang = 'en';
  UPDATE matches SET lang = 'fr-FR' WHERE lang = 'fr';
  UPDATE matches SET lang = 'en-US' WHERE lang = 'en';
  UPDATE meta SET v = 'fr-FR' WHERE k = 'lang' AND v = 'fr';
  UPDATE meta SET v = 'en-US' WHERE k = 'lang' AND v = 'en';
  `,
  // 6: Series Weapon Power per match and the position in X / Series sets (1.1), filled from the archive by reindex.
  `
  ALTER TABLE matches ADD COLUMN series_power REAL;
  ALTER TABLE matches ADD COLUMN set_json TEXT;
  `,
  // 7: subs in the teams you make (1.2).
  `
  ALTER TABLE team_members ADD COLUMN sub INTEGER NOT NULL DEFAULT 0;
  `,
  // 8: the medals of each match (1.3.7), filled from the archive by reindex.
  `
  ALTER TABLE matches ADD COLUMN awards_json TEXT;
  `,
  // 9: when SPLATS first saw a match's replay code (1.3.7), for the 30 days it stays on the servers.
  `
  ALTER TABLE matches ADD COLUMN replay_at TEXT;
  `,
  // 10: how each Anarchy Series ended, as SplatNet tells it (1.3.8), filled from the archive by reindex.
  `
  ALTER TABLE matches ADD COLUMN series_json TEXT;
  `,
  // 11: the top 500 crown of each player (1.3.15), filled from the archive by reindex.
  `
  ALTER TABLE players ADD COLUMN crown INTEGER;
  `,
  // 12: the share of the ground of the other team in Turf War (1.9.4), filled from the archive by reindex.
  `
  ALTER TABLE matches ADD COLUMN their_paint_ratio REAL;
  `,
  // 13: what was read on the game's picture during a match (1.9.5), and the same in a few numbers. The player's own notes and
  // drawings are apart, as are the other views of the match (a teammate's recording, the game's replay): reading it again leaves them.
  // Matches that are not in the history (somebody else's, watched in a recording or through OBS) are kept whole, on their own.
  `
  CREATE TABLE films (account_id TEXT NOT NULL, match_key TEXT NOT NULL, at TEXT NOT NULL, via TEXT NOT NULL, film TEXT NOT NULL,
    digest TEXT NOT NULL, PRIMARY KEY (account_id, match_key),
    FOREIGN KEY (account_id, match_key) REFERENCES matches(account_id, key) ON DELETE CASCADE);
  CREATE TABLE film_views (account_id TEXT NOT NULL, match_key TEXT NOT NULL, views TEXT NOT NULL, PRIMARY KEY (account_id, match_key),
    FOREIGN KEY (account_id, match_key) REFERENCES matches(account_id, key) ON DELETE CASCADE);
  CREATE TABLE film_notes (account_id TEXT NOT NULL, match_key TEXT NOT NULL, notes TEXT NOT NULL, PRIMARY KEY (account_id, match_key),
    FOREIGN KEY (account_id, match_key) REFERENCES matches(account_id, key) ON DELETE CASCADE);
  CREATE TABLE watched (account_id TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, info TEXT NOT NULL, via TEXT NOT NULL, film TEXT NOT NULL,
    digest TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '[]', views TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (account_id, id));
  `,
  // What the player draws and places on the plans of the maps (1.9.5).
  `CREATE TABLE boards (account_id TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, board TEXT NOT NULL, PRIMARY KEY (account_id, id));`,
  // The way of a player on the plan, for each pair of eyes a match was filmed through (1.9.6).
  `CREATE TABLE film_trails (account_id TEXT NOT NULL, match_key TEXT NOT NULL, trails TEXT NOT NULL, PRIMARY KEY (account_id, match_key));
   CREATE TABLE name_pics (id INTEGER PRIMARY KEY, name TEXT NOT NULL, w INTEGER NOT NULL, px TEXT NOT NULL, n INTEGER NOT NULL, last TEXT NOT NULL, at TEXT NOT NULL);`,
];

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON;");
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}
