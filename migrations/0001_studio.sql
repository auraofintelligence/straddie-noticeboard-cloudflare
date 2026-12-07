CREATE TABLE IF NOT EXISTS studios (
 id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, draft TEXT NOT NULL,
 approved TEXT, version INTEGER NOT NULL DEFAULT 1, published_version INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'draft', history TEXT NOT NULL DEFAULT '[]',
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, creator_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studios_created ON studios(created_at);
CREATE INDEX IF NOT EXISTS studios_creator ON studios(creator_hash,created_at);
CREATE TABLE IF NOT EXISTS studio_seen (
 studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
 screen_id TEXT NOT NULL, version INTEGER NOT NULL, scene_id TEXT NOT NULL, seen_at TEXT NOT NULL,
 PRIMARY KEY(studio_id,screen_id)
);
CREATE TABLE IF NOT EXISTS studio_media (
 id TEXT PRIMARY KEY, studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
 mime TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_media_owner ON studio_media(studio_id);
CREATE TABLE IF NOT EXISTS studio_media_chunks (
 media_id TEXT NOT NULL REFERENCES studio_media(id) ON DELETE CASCADE,
 chunk_index INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(media_id,chunk_index)
);
