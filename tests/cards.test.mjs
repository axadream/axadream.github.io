import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCards, homeLab, labNav, labMain } from '../scripts/cards.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');
const data = () => JSON.parse(read('data/cards.json'));
const sample = () => ({ id: 'log', date: '2026-12-20', track: 'math', label: 'Math, logarithms', title: 'A sample card', why: 'Why it matters.', motion: 'decibels', alt: 'A curve', how: 'How it works.' });
const errsAfter = (change) => { const d = data(); d.lab = [sample()]; change(d); return validateCards(d, repo).join('\n'); };
const PAGES = ['index.html', 'work/index.html', 'about/index.html', 'log/index.html'];

test('the published card data is valid, and so is a sample lab card', () => {
  assert.deepEqual(validateCards(data(), repo), []);
  assert.equal(errsAfter(() => {}), '');
});

test('bad card data is refused with a clear message', () => {
  assert.match(errsAfter((d) => { delete d.lab[0].why; }), /card log: missing "why"/);
  assert.match(errsAfter((d) => { delete d.lab[0].date; }), /card log: missing "date"/);
  assert.match(errsAfter((d) => { d.lab[0].motion = 'nope'; }), /motion "nope" is not in motion\.js/);
  assert.match(errsAfter((d) => { d.lab[0].learned = '[one sentence]'; }), /placeholder left in the data: \[one sentence\]/);
  assert.match(errsAfter((d) => { d.products[0].shipped[0].date = 'soon'; }), /date must be YYYY-MM-DD/);
  assert.match(errsAfter((d) => { d.products[0].shipped[1].image = '/assets/work/none.webp'; }), /none\.webp not found/);
  assert.match(errsAfter((d) => { d.lab[0].why = 'After 20+ years of work'; }), /number of years/);
});

test('/work/ shows every shipped card', () => {
  data().products.forEach((p) => p.shipped.forEach((c) => assert.ok(read('work/index.html').includes(`>${c.title}<`), c.title)));
});

test('motion.js is loaded only on a page with an animation', () => {
  for (const p of PAGES) assert.equal(read(p).includes('/assets/js/motion.js'), read(p).includes('class="motion"'), p);
});

test('the Lab appears everywhere with its first card, and nowhere without one', () => {
  const has = data().lab.length > 0;
  assert.equal(existsSync(join(repo, 'lab/index.html')), has);
  assert.equal(read('.lighthouserc.json').includes('/lab/'), has, 'Lighthouse list');
  assert.equal(read('sitemap.xml').includes('/lab/'), has, 'sitemap');
  for (const p of PAGES) assert.equal(read(p).includes('href="/lab/"'), has, p);
  assert.equal(homeLab({ lab: [] }) + labNav({ lab: [] }), '');
  const one = { lab: [sample()] };
  assert.ok(homeLab(one).includes('A sample card') && labNav(one).includes('/lab/') && labMain(one).includes('Under the hood'));
});

test('the current page is marked in the navigation', () => {
  for (const p of ['work', 'about']) assert.ok(read(`${p}/index.html`).includes(`<a href="/${p}/" aria-current="page">`), p);
});
