ALTER TABLE studios ADD COLUMN owner_account_id TEXT;
ALTER TABLE studios ADD COLUMN draft_authors_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE studios ADD COLUMN submitted_by TEXT;
ALTER TABLE studios ADD COLUMN submitted_hash TEXT;
ALTER TABLE studios ADD COLUMN submission_json TEXT;
ALTER TABLE studios ADD COLUMN legacy_approved TEXT;
ALTER TABLE studios ADD COLUMN audit_head TEXT NOT NULL DEFAULT '';
ALTER TABLE studios ADD COLUMN audit_seq INTEGER NOT NULL DEFAULT 0;
UPDATE studios SET legacy_approved=approved,approved=NULL,status='legacy',published_version=published_version+1;
ALTER TABLE studio_media ADD COLUMN sha256 TEXT;
ALTER TABLE studio_media ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;

CREATE TABLE studio_accounts (
 account_id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,display_name TEXT NOT NULL,last_seen TEXT NOT NULL
);
CREATE TABLE studio_grants (
 studio_id TEXT NOT NULL REFERENCES studios(id),account_id TEXT NOT NULL REFERENCES studio_accounts(account_id),
 role TEXT NOT NULL CHECK(role IN ('editor','moderator','host')),screen_ids_json TEXT NOT NULL DEFAULT '[]',
 granted_by TEXT NOT NULL,granted_at TEXT NOT NULL,PRIMARY KEY(studio_id,account_id,role)
);
CREATE TABLE studio_screen_controls (
 studio_id TEXT NOT NULL REFERENCES studios(id),screen_id TEXT NOT NULL,paused INTEGER NOT NULL DEFAULT 0,
 updated_by TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(studio_id,screen_id)
);
CREATE TABLE studio_revisions (
 id TEXT PRIMARY KEY,studio_id TEXT NOT NULL REFERENCES studios(id),version INTEGER NOT NULL,
 kind TEXT NOT NULL,payload_json TEXT NOT NULL,content_hash TEXT NOT NULL,signature TEXT NOT NULL,
 key_id TEXT NOT NULL,actor_id TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(studio_id,version,kind)
);
CREATE TABLE studio_audit (
 id TEXT PRIMARY KEY,studio_id TEXT NOT NULL REFERENCES studios(id),seq INTEGER NOT NULL,
 previous_hash TEXT NOT NULL,entry_hash TEXT NOT NULL,payload_json TEXT NOT NULL,
 signature TEXT NOT NULL,key_id TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(studio_id,seq)
);
CREATE TABLE studio_mutation_guard (id TEXT PRIMARY KEY);
CREATE TRIGGER studio_mutation_check BEFORE INSERT ON studio_mutation_guard WHEN NOT EXISTS(SELECT 1 FROM studio_audit a JOIN studios s ON s.id=a.studio_id WHERE a.id=NEW.id AND s.audit_head=a.entry_hash) BEGIN SELECT RAISE(ABORT,'Workspace changed');END;
CREATE TRIGGER studio_audit_no_update BEFORE UPDATE ON studio_audit BEGIN SELECT RAISE(ABORT,'Audit records are immutable');END;
CREATE TRIGGER studio_audit_no_delete BEFORE DELETE ON studio_audit BEGIN SELECT RAISE(ABORT,'Audit records are immutable');END;
CREATE TRIGGER studio_audit_chain BEFORE INSERT ON studio_audit BEGIN
 SELECT CASE WHEN NEW.seq!=COALESCE((SELECT MAX(seq)+1 FROM studio_audit WHERE studio_id=NEW.studio_id),1) THEN RAISE(ABORT,'Audit sequence mismatch') END;
 SELECT CASE WHEN NEW.previous_hash!=COALESCE((SELECT entry_hash FROM studio_audit WHERE studio_id=NEW.studio_id ORDER BY seq DESC LIMIT 1),'') THEN RAISE(ABORT,'Audit chain mismatch') END;
END;
CREATE TRIGGER studio_revision_no_update BEFORE UPDATE ON studio_revisions BEGIN SELECT RAISE(ABORT,'Published revisions are immutable');END;
CREATE TRIGGER studio_revision_no_delete BEFORE DELETE ON studio_revisions BEGIN SELECT RAISE(ABORT,'Published revisions are immutable');END;
CREATE TRIGGER studio_media_content_no_update BEFORE UPDATE OF sha256,mime,size,studio_id ON studio_media WHEN OLD.sha256 IS NOT NULL BEGIN SELECT RAISE(ABORT,'Media content is immutable');END;
CREATE TRIGGER studio_media_chunk_no_update BEFORE UPDATE ON studio_media_chunks BEGIN SELECT RAISE(ABORT,'Media content is immutable');END;
CREATE TRIGGER studio_media_chunk_no_delete BEFORE DELETE ON studio_media_chunks BEGIN SELECT RAISE(ABORT,'Media content is immutable');END;
