import { join } from "node:path";

// One scheduler per private storage directory, including when a second console
// is accidentally launched on another port. SQLite releases the lock on exit.
export async function openVideoLedger(folder) {
  const { DatabaseSync } = await import("node:sqlite");
  const lock = new DatabaseSync(join(folder, "scheduler.lock.sqlite"));
  let db;
  try {
    lock.exec("BEGIN EXCLUSIVE");
    db = new DatabaseSync(join(folder, "video-ledger.sqlite"));
    db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs(seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, value TEXT NOT NULL)",
    );
  } catch (e) {
    db?.close();
    lock.close();
    throw e;
  }
  const putJob = db.prepare(
    "INSERT INTO jobs(id,value) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
  );
  const putSettings = db.prepare(
    "INSERT OR REPLACE INTO settings(id,value) VALUES(1,?)",
  );
  let known = new Map();
  return {
    read() {
      const cfg = db.prepare("SELECT value FROM settings WHERE id=1").get();
      if (!cfg) return null;
      known = new Map(
        db
          .prepare("SELECT id,value FROM jobs ORDER BY seq")
          .all()
          .map((row) => [row.id, row.value]),
      );
      return {
        ...JSON.parse(cfg.value),
        jobs: [...known.values()].map((s) => JSON.parse(s)),
      };
    },
    write(jobs, settings) {
      const changes = [];
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const job of jobs) {
          const value = JSON.stringify(job);
          if (known.get(job.id) === value) continue;
          putJob.run(job.id, value);
          changes.push([job.id, value]);
        }
        putSettings.run(JSON.stringify(settings));
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      for (const [id, value] of changes) known.set(id, value);
    },
    close() {
      db.close();
      lock.close();
    },
  };
}
