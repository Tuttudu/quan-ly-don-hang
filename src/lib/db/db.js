import Dexie from 'dexie';
import { STORES } from './schema.js';
import { MIGRATIONS } from './migrations.js';

// SPEC-v2 dùng CSDL mới (dữ liệu thử của bản cũ không chuyển sang).
export const DB_NAME = 'donhang-v2';

export function createDb(name = DB_NAME) {
  const db = new Dexie(name);
  for (const v of Object.keys(STORES).map(Number).sort((a, b) => a - b)) {
    const version = db.version(v).stores(STORES[v]);
    const migrate = MIGRATIONS[v];
    if (migrate) {
      version.upgrade(async (tx) => {
        const names = Object.keys(STORES[v]);
        const data = {};
        for (const t of names) data[t] = await tx.table(t).toArray();
        const next = migrate(data);
        for (const t of names) {
          if (next[t] === data[t]) continue;
          await tx.table(t).clear();
          await tx.table(t).bulkAdd(next[t] || []);
        }
      });
    }
  }
  return db;
}

export const db = createDb();
