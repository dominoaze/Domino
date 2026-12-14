CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at TEXT NOT NULL DEFAULT (datetime('now','+4 hours')),
  w1 INTEGER NOT NULL REFERENCES players(id),
  w2 INTEGER NOT NULL REFERENCES players(id),
  l1 INTEGER NOT NULL REFERENCES players(id),
  l2 INTEGER NOT NULL REFERENCES players(id),
  result INTEGER NOT NULL CHECK (result IN (1,2,3,4)),
  cancelled INTEGER NOT NULL DEFAULT 0,
  comment TEXT,
  created_by TEXT,
  CHECK(w1<>w2 AND l1<>l2 AND w1 NOT IN(l1,l2) AND w2 NOT IN(l1,l2))
);
CREATE INDEX idx_matches_played ON matches(played_at);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT
);

CREATE TABLE ai_cache(player_id INTEGER PRIMARY KEY, games INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS match_recaps (
    match_id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    telegram_state TEXT NOT NULL DEFAULT 'pending',
    telegram_message_id INTEGER,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE IF NOT EXISTS telegram_config (
    id INTEGER PRIMARY KEY CHECK(id=1),
    chat_id TEXT NOT NULL,
    chat_title TEXT NOT NULL
  );
