import migrations from './d1-migrations.generated.json' with { type: 'json' };

const ready = new WeakSet();
// Schema and unique filename follow Wrangler's d1 migrations apply convention.
const ledger = `CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;

export async function ensureSchema(db) {
  if (ready.has(db)) return;
  const exists = await db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='d1_migrations'").first();
  if (!exists) await db.prepare(ledger).run();
  const {results} = await db.prepare('SELECT name FROM d1_migrations').all();
  const applied = new Set(results.map(row => row.name));
  for (const {name, statements} of migrations) {
    if (applied.has(name)) continue;
    try {
      // D1 batch is transactional. The unique first insert serializes concurrent
      // cold starts; any failing DDL rolls back both the marker and the schema.
      await db.batch([
        db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').bind(name),
        ...statements.map(sql => db.prepare(sql)),
      ]);
    } catch (error) {
      if (!await db.prepare('SELECT 1 FROM d1_migrations WHERE name=?').bind(name).first()) throw error;
    }
  }
  ready.add(db);
}
