-- รุ่นทดสอบการอัปเดตเท่านั้น: เพิ่มตารางและคอลัมน์ใหม่บนฐานที่มีข้อมูลแล้ว
CREATE TABLE IF NOT EXISTS update_probe (id INTEGER PRIMARY KEY, note TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')));
INSERT INTO update_probe (id, note) VALUES (1, 'migrated by 0.6.1');
ALTER TABLE students ADD COLUMN update_probe_note TEXT;
