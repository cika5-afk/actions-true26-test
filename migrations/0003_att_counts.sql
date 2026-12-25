CREATE TABLE IF NOT EXISTS att_counts (term_id INTEGER NOT NULL, student_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('L','P')), code INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (term_id, student_id, kind, code));
CREATE TABLE IF NOT EXISTS att_counts_meta (term_id INTEGER PRIMARY KEY, starts_on TEXT NOT NULL, through TEXT NOT NULL, built_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TRIGGER IF NOT EXISTS trg_attc_ins AFTER INSERT ON attendance_marks BEGIN
  INSERT INTO att_counts (term_id, student_id, kind, code, n)
  SELECT c.term_id, NEW.student_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END, NEW.code, 1
    FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id
   WHERE a.id = NEW.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through
  ON CONFLICT(term_id, student_id, kind, code) DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_attc_upd AFTER UPDATE OF code ON attendance_marks WHEN OLD.code <> NEW.code BEGIN
  UPDATE att_counts SET n = n - 1 WHERE student_id = OLD.student_id AND code = OLD.code AND (term_id, kind) IN (
    SELECT c.term_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id
     WHERE a.id = OLD.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through);
  INSERT INTO att_counts (term_id, student_id, kind, code, n)
  SELECT c.term_id, NEW.student_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END, NEW.code, 1
    FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id
   WHERE a.id = NEW.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through
  ON CONFLICT(term_id, student_id, kind, code) DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_attc_del AFTER DELETE ON attendance_marks BEGIN
  UPDATE att_counts SET n = n - 1 WHERE student_id = OLD.student_id AND code = OLD.code AND (term_id, kind) IN (
    SELECT c.term_id, CASE WHEN a.slot = 0 THEN 'L' ELSE 'P' END FROM attendance_sessions a JOIN classrooms r ON r.id = a.classroom_id JOIN att_counts_meta c ON c.term_id = r.term_id
     WHERE a.id = OLD.session_id AND a.on_date >= c.starts_on AND a.on_date <= c.through);
END;
