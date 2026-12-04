// Wrangler's SQL splitter preserves semicolons inside CREATE TRIGGER bodies.
import { unstable_splitSqlQuery } from 'wrangler';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../migrations/', import.meta.url);
const names = (await readdir(dir)).filter(name => name.endsWith('.sql')).sort();
if (!names.length) throw new Error('Missing D1 migrations');
const manifest = await Promise.all(names.map(async name => ({
  name,
  statements: unstable_splitSqlQuery(await readFile(new URL(name, dir), 'utf8')),
})));
const output = new URL('../src/d1-migrations.generated.json', import.meta.url);
const contents = JSON.stringify(manifest, null, 2) + '\n';
if (await readFile(output, 'utf8').catch(() => null) !== contents) await writeFile(output, contents);
