const { app } = require('electron');
const { mkdtempSync, rmSync } = require('node:fs');
const { join, resolve, sep } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');

const folder = mkdtempSync(join(tmpdir(), 'timetrace-sqlite-'));
app.setPath('userData', folder);
const file = join(folder, 'probe.db');
let db;
let code = 1;
try {
  assert.ok(require.resolve('better-sqlite3').startsWith(resolve(__dirname, '../node_modules') + sep));
  const Database = require('better-sqlite3');
  db = new Database(file);
  db.exec('CREATE TABLE probe (stamp INTEGER); INSERT INTO probe VALUES (1797638400123)');
  db.close();
  db = new Database(file, { readonly: true, fileMustExist: true });
  assert.equal(db.prepare('SELECT stamp FROM probe').pluck().get(), 1797638400123);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  const { electron, node, modules, napi } = process.versions;
  console.log({ electron, node, modules, napi, sqlite: db.prepare('SELECT sqlite_version()').pluck().get() });
  code = 0;
} catch (err) {
  console.error(err);
} finally {
  db?.close();
  rmSync(folder, { recursive: true });
  app.exit(code);
}
