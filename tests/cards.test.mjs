import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCards } from '../scripts/cards.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');
const data = () => JSON.parse(read('data/cards.json'));
const errsAfter = (change) => { const d = data(); change(d); return validateCards(d, repo).join('\n'); };

test('the published card data is valid', () => {
  assert.deepEqual(validateCards(data(), repo), []);
});

test('bad card data is refused with a clear message', () => {
  assert.match(errsAfter((d) => { delete d.lab[0].why; }), /card rag: missing "why"/);
  assert.match(errsAfter((d) => { d.lab[0].motion = 'nope'; }), /motion "nope" is not in motion\.js/);
  assert.match(errsAfter((d) => { d.lab[0].learned = '[one sentence]'; }), /placeholder left in the data: \[one sentence\]/);
  assert.match(errsAfter((d) => { d.products[0].shipped[0].date = 'soon'; }), /date must be YYYY-MM-DD/);
  assert.match(errsAfter((d) => { d.products[0].shipped[1].image = '/assets/work/none.webp'; }), /none\.webp not found/);
  assert.match(errsAfter((d) => { d.lab[0].why = 'After 20+ years of work'; }), /number of years/);
});

test('pages show every card, and motion.js only where a card moves', () => {
  const d = data();
  const shown = (c, page) => assert.ok(read(page).includes(`>${c.title}<`), `${c.title} on ${page}`);
  d.products.forEach((p) => p.shipped.forEach((c) => shown(c, 'work/index.html')));
  d.lab.forEach((c) => shown(c, 'lab/index.html'));
  for (const p of ['index.html', 'work/index.html', 'lab/index.html']) assert.ok(read(p).includes('/assets/js/motion.js'), p);
  for (const p of ['about/index.html', 'log/index.html']) assert.ok(!read(p).includes('motion.js'), p);
});

test('the current page is marked in the navigation', () => {
  for (const p of ['work', 'lab', 'about']) assert.ok(read(`${p}/index.html`).includes(`<a href="/${p}/" aria-current="page">`), p);
});
