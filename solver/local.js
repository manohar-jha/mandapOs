import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { repository, StorageError } from "./repository.js";

export function localRepository(file = join(homedir(), ".mandapos", "weddings.sqlite")) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  function query(sql, ...values) {
    const db = new DatabaseSync(file);
    try {
      db.exec(`PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS weddings (
          id TEXT PRIMARY KEY, version INTEGER NOT NULL, document TEXT NOT NULL
        )`);
      return db.prepare(sql).get(...values);
    } finally {
      db.close();
    }
  }
  return repository({
    read(id) {
      const row = query("SELECT document FROM weddings WHERE id = ?", id);
      return row && JSON.parse(row.document);
    },
    write(data, expected) {
      const args = [data.version, JSON.stringify(data), data.id];
      const row = expected === 0
        ? query(`INSERT INTO weddings(version, document, id) VALUES (?, ?, ?)
                 ON CONFLICT(id) DO NOTHING RETURNING version`, ...args)
        : query(`UPDATE weddings SET version = ?, document = ?
                 WHERE id = ? AND version = ? RETURNING version`, ...args, expected);
      if (!row) throw new StorageError(409);
    },
  });
}
