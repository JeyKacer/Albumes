-- Esquema de Atlas de Discos (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS groups (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE,          -- código de invitación
  owner_id   INTEGER NOT NULL,
  tz         TEXT NOT NULL DEFAULT 'UTC',   -- zona horaria que define cuándo cambia el día del grupo
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY,
  username   TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash  TEXT NOT NULL,
  pass_salt  TEXT NOT NULL,
  tz         TEXT NOT NULL DEFAULT 'UTC',
  group_id   INTEGER REFERENCES groups(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_failures (
  username TEXT NOT NULL COLLATE NOCASE,
  at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_failures ON login_failures(username, at);

CREATE TABLE IF NOT EXISTS albums (
  id            INTEGER PRIMARY KEY,
  artist        TEXT NOT NULL,
  title         TEXT NOT NULL,
  year          INTEGER NOT NULL,
  country       TEXT NOT NULL,
  code          TEXT NOT NULL,              -- ISO 3166-1 alfa-2
  region        TEXT NOT NULL,
  genre         TEXT NOT NULL,
  mbid          TEXT,                       -- release-group de MusicBrainz (para la tapa)
  cover_checked INTEGER NOT NULL DEFAULT 0,
  apple_url     TEXT,                       -- enlace directo al álbum en Apple Music
  cover_url     TEXT,                       -- tapa precalculada (data/enlaces.json)
  ytmusic_url   TEXT,                       -- enlace directo al álbum en YouTube Music
  links_checked INTEGER NOT NULL DEFAULT 0,
  activo        INTEGER NOT NULL DEFAULT 1, -- 0 = retirado del catálogo (queda solo en los historiales)
  cat_version   TEXT,                       -- versión del catálogo en la que apareció por última vez
  UNIQUE(artist, title)
);

-- El álbum que le toca al grupo cada día
CREATE TABLE IF NOT EXISTS group_days (
  group_id INTEGER NOT NULL REFERENCES groups(id),
  day      TEXT NOT NULL,                   -- AAAA-MM-DD
  album_id INTEGER NOT NULL REFERENCES albums(id),
  PRIMARY KEY (group_id, day)
);

-- Un álbum asignado a una persona, con su puntaje
CREATE TABLE IF NOT EXISTS assignments (
  id       INTEGER PRIMARY KEY,
  user_id  INTEGER NOT NULL REFERENCES users(id),
  album_id INTEGER NOT NULL REFERENCES albums(id),
  day      TEXT NOT NULL,
  group_id INTEGER REFERENCES groups(id),
  rating   INTEGER CHECK (rating BETWEEN 1 AND 10),  -- medias estrellas: 1 = 0,5 … 10 = 5
  review   TEXT,
  skipped  INTEGER NOT NULL DEFAULT 0,
  rated_at TEXT,
  UNIQUE(user_id, album_id)
);
CREATE INDEX IF NOT EXISTS idx_assignments_user_day ON assignments(user_id, day);
CREATE INDEX IF NOT EXISTS idx_assignments_album ON assignments(album_id);

-- Versión del esquema + catálogo ya instalada (la escribe el sitio al arrancar)
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
