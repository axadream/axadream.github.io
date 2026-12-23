import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');

test('about page: title line and jobTitle are emitted', () => {
  const about = read('about/index.html');
  assert.ok(about.includes('I work where the factory floor meets software.'), 'headline');
  assert.ok(about.includes('"jobTitle":"Industrial IT and MES consultant"'), 'jobTitle');
});

test('shipped pages contain no double-encoded characters', () => {
  const bad = /â€|Â[·©]/;
  for (const p of ['index.html', 'work/index.html', 'about/index.html', 'log/index.html']) {
    assert.ok(!bad.test(read(p)), p + ' has mojibake');
  }
});
