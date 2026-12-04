import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { ensureSchema } from '../src/d1-schema.js';

const sql = readFileSync(new URL('../migrations/0001.sql', import.meta.url), 'utf8');
function binding(sqlite) {
  return {
    prepare(query) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        async first() { return sqlite.prepare(query).get(...params); },
        async all() { return {results:sqlite.prepare(query).all(...params)}; },
        async run() { return sqlite.prepare(query).run(...params); },
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        for (const statement of statements) await statement.run();
        sqlite.exec('COMMIT');
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
}
function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  return sqlite;
}
const count = (sqlite, table) => sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

test('空 D1 自动建表，再次冷启动沿用 Wrangler 台账', async t => {
  const sqlite = database(t);
  await ensureSchema(binding(sqlite));
  assert.equal(count(sqlite, 'revision_state'), 0);
  assert.equal(count(sqlite, 'write_limits'), 2);
  assert.equal(sqlite.prepare('SELECT name FROM d1_migrations').get().name, '0001.sql');
  const next = binding(sqlite);
  next.batch = () => assert.fail('不应重跑已应用迁移');
  await ensureSchema(next);
});

test('已有修订、票数、历史和自定义额度的未登记数据库可安全接入', async t => {
  const sqlite = database(t);
  sqlite.exec(sql);
  sqlite.exec(`INSERT INTO revisions(kind,a,b,legend_id,remark) VALUES ('pair',1,2,5,'保留这条修订');
    INSERT INTO votes VALUES(1,lower(hex(zeroblob(32))),'up');
    UPDATE write_limits SET max_writes=19 WHERE kind='revisions'`);
  const before = sqlite.prepare('SELECT * FROM revision_state').all();
  const counters = sqlite.prepare('SELECT * FROM daily_writes ORDER BY kind').all();
  await ensureSchema(binding(sqlite));
  assert.deepEqual(sqlite.prepare('SELECT * FROM revision_state').all(), before);
  assert.deepEqual(sqlite.prepare('SELECT * FROM daily_writes ORDER BY kind').all(), counters);
  assert.equal(count(sqlite, 'votes'), 1);
  assert.equal(sqlite.prepare("SELECT max_writes FROM write_limits WHERE kind='revisions'").get().max_writes, 19);
});

test('迁移错误时回滚台账及 DDL，同一实例的下一次访问可以重试', async t => {
  const sqlite=database(t), db=binding(sqlite), batch=db.batch;
  db.batch=statements=>batch([...statements,db.prepare('SELECT no_such_column')]);
  await assert.rejects(ensureSchema(db), /no_such_column/);
  assert.equal(count(sqlite, 'd1_migrations'),0);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='revisions'").get().n,0);
  db.batch=batch;
  await ensureSchema(db);
  assert.equal(count(sqlite,'revision_state'),0);
});

test('两次冷启动同时看到未迁移时，已提交的迁移成为唯一记录', async t => {
  const sqlite=database(t), db=binding(sqlite), batch=db.batch;
  db.batch=async statements=>{
    await batch(statements); // Other cold start commits immediately before ours.
    return batch(statements);
  };
  await ensureSchema(db);
  assert.equal(count(sqlite,'d1_migrations'),1);
  assert.equal(count(sqlite,'write_limits'),2);
});
