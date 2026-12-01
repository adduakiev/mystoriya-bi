import { openSync, closeSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDemoProductStore } from '../web/lib/products/store.ts';

if (process.argv.length !== 3) throw Error('Usage: node --experimental-strip-types scripts/products-demo-db.mjs NEW_FILE.sqlite');
const target = resolve(process.argv[2]);
const db = openDemoProductStore();
try {
  // Refuse to overwrite any existing database, including an empty one.
  closeSync(openSync(target, 'wx', 0o600));
  try {
    db.prepare('VACUUM INTO ?').run(target);
  } catch (error) {
    unlinkSync(target);
    throw error;
  }
} finally {
  db.close();
}
