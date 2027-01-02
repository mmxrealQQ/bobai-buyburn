-- BRAIN GAME 6 player counter (D1 brain-game-counter), as the builder wrote it. See counter.js.
CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, first TEXT NOT NULL, last TEXT NOT NULL, seen INTEGER NOT NULL, drove INTEGER NOT NULL DEFAULT 0, league INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS players_last ON players (last);
CREATE INDEX IF NOT EXISTS players_seen ON players (seen);
CREATE TABLE IF NOT EXISTS totals (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT OR IGNORE INTO totals VALUES ('drives', 0);
