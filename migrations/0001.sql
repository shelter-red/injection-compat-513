-- D1 / SQLite. The id is the insertion order, including ties in created_at.
CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('pair', 'clinical')),
  a INTEGER, b INTEGER, legend_id INTEGER,
  table_no INTEGER, column_no INTEGER, field TEXT, value TEXT,
  remark TEXT NOT NULL CHECK (length(trim(remark, char(9,10,11,12,13,32))) > 0 AND length(remark) <= 500 AND instr(remark, char(0)) = 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  up INTEGER NOT NULL DEFAULT 0 CHECK (up >= 0),
  down INTEGER NOT NULL DEFAULT 0 CHECK (down >= 0),
  target_key TEXT GENERATED ALWAYS AS (CASE kind WHEN 'pair' THEN 'p:' || a || ':' || b
    ELSE 'c:' || table_no || ':' || column_no || ':' || field END) STORED,
  CHECK ((kind = 'pair' AND a IS NOT NULL AND b IS NOT NULL AND 1 <= a AND a < b AND b <= 400
    AND legend_id IS NOT NULL AND legend_id BETWEEN 1 AND 8
    AND table_no IS NULL AND column_no IS NULL AND field IS NULL AND value IS NULL)
    OR (kind = 'clinical' AND a IS NULL AND b IS NULL AND legend_id IS NULL
    AND table_no IS NOT NULL AND table_no BETWEEN 1 AND 6 AND column_no IS NOT NULL
    AND column_no BETWEEN 1 AND CASE table_no WHEN 1 THEN 14 WHEN 2 THEN 21 WHEN 3 THEN 21 WHEN 4 THEN 20 WHEN 5 THEN 20 WHEN 6 THEN 18 END
    AND field IS NOT NULL AND field IN ('name','spec','ph','effect','usage','adverse','caution')
    AND value IS NOT NULL AND length(value) <= 2000 AND instr(value, char(0)) = 0
    AND (field <> 'name' OR length(trim(value)) > 0)))
) STRICT;
CREATE INDEX IF NOT EXISTS revisions_eligible ON revisions(target_key, id DESC) WHERE up >= down;

CREATE TABLE IF NOT EXISTS votes (
  revision_id INTEGER NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
  voter TEXT NOT NULL CHECK (length(voter) = 64 AND voter NOT GLOB '*[^0-9a-f]*'),
  direction TEXT NOT NULL CHECK (direction IN ('up','down')),
  PRIMARY KEY (revision_id, voter)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS write_limits (
  kind TEXT PRIMARY KEY CHECK (kind IN ('revisions','votes')),
  max_writes INTEGER NOT NULL CHECK (max_writes >= 0)
) STRICT, WITHOUT ROWID;
INSERT INTO write_limits(kind,max_writes) VALUES ('revisions',1000),('votes',10000)
  ON CONFLICT(kind) DO NOTHING;
CREATE TABLE IF NOT EXISTS daily_writes (
  day TEXT NOT NULL, kind TEXT NOT NULL REFERENCES write_limits(kind),
  used INTEGER NOT NULL CHECK (used > 0), PRIMARY KEY (day,kind)
) STRICT, WITHOUT ROWID;

-- A failing trigger aborts its complete top-level statement, including its counters.
CREATE TRIGGER IF NOT EXISTS daily_limit_insert BEFORE INSERT ON daily_writes BEGIN
  SELECT RAISE(ABORT,'daily_write_limit') WHERE
    coalesce((SELECT used FROM daily_writes WHERE day=NEW.day AND kind=NEW.kind),0)
      >= (SELECT max_writes FROM write_limits WHERE kind=NEW.kind);
END;
CREATE TRIGGER IF NOT EXISTS revisions_charge AFTER INSERT ON revisions BEGIN
  INSERT INTO daily_writes VALUES(date('now'),'revisions',1)
    ON CONFLICT(day,kind) DO UPDATE SET used=used+1;
END;
CREATE TRIGGER IF NOT EXISTS votes_insert AFTER INSERT ON votes BEGIN
  INSERT INTO daily_writes VALUES(date('now'),'votes',1)
    ON CONFLICT(day,kind) DO UPDATE SET used=used+1;
  UPDATE revisions SET up=up+(NEW.direction='up'), down=down+(NEW.direction='down') WHERE id=NEW.revision_id;
END;
CREATE TRIGGER IF NOT EXISTS votes_change AFTER UPDATE OF direction ON votes WHEN NEW.direction <> OLD.direction BEGIN
  INSERT INTO daily_writes VALUES(date('now'),'votes',1)
    ON CONFLICT(day,kind) DO UPDATE SET used=used+1;
  UPDATE revisions SET up=up+(NEW.direction='up')-(OLD.direction='up'),
    down=down+(NEW.direction='down')-(OLD.direction='down') WHERE id=NEW.revision_id;
END;
CREATE TRIGGER IF NOT EXISTS votes_remove AFTER DELETE ON votes BEGIN
  UPDATE revisions SET up=up-(OLD.direction='up'), down=down-(OLD.direction='down') WHERE id=OLD.revision_id;
END;

CREATE VIEW IF NOT EXISTS revision_state AS
SELECT r.id,r.kind,r.a,r.b,r.legend_id,r.table_no AS "table",r.column_no AS "column",r.field,r.value,
       r.remark,r.created_at,r.up,r.down,
       (r.up >= r.down AND NOT EXISTS (SELECT 1 FROM revisions newer
          WHERE newer.target_key=r.target_key AND newer.up >= newer.down AND newer.id > r.id)) AS active
FROM revisions r;
