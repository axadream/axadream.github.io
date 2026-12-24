import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapData, mapHtml } from '../scripts/map.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');
const cards = () => JSON.parse(read('data/cards.json'));
const card = { id: 'skid', track: 'math', label: 'Math, radicals', title: 'Skid marks', why: 'Why.', uses: ['code', '3d'] };
const neighbours = (d, id) => {
  const i = d.nodes.findIndex((n) => n.id === id);
  return d.edges.filter((e) => e.includes(i)).map(([a, b]) => d.nodes[a === i ? b : a].id);
};

test('math joins AI, coding and 3D', () => {
  assert.deepEqual(neighbours(mapData(cards()), 'math').slice(0, 3), ['ai', 'code', '3d']);
});

test('the first three features are on the map, and each link has a target', () => {
  const c = cards(), d = mapData(c);
  c.products[0].shipped.slice(0, 3).forEach((f) => assert.ok(d.nodes.some((n) => n.id === 'f-' + f.id), f.id));
  const pages = { '/work/': read('work/index.html'), '': read('index.html') };
  if (existsSync(join(repo, 'lab/index.html'))) pages['/lab/'] = read('lab/index.html');
  for (const n of d.nodes) {
    const [page, id] = n.href.split('#');
    if (id) assert.ok(pages[page].includes(`id="${id}"`), n.href);
  }
});

test('a new lab card gets a ball tied to math and to what it uses; math and 3D become real', () => {
  const before = mapData({ ...cards(), lab: [] }), after = mapData({ ...cards(), lab: [card] });
  const planned = (d, id) => !!d.nodes.find((n) => n.id === id).planned;
  assert.deepEqual([planned(before, 'math'), planned(before, '3d')], [true, true]);
  assert.deepEqual([planned(after, 'math'), planned(after, '3d')], [false, false]);
  assert.deepEqual(neighbours(after, 'l-skid'), ['math', 'code', '3d']);
});

test('balls stay inside the map and do not overlap', () => {
  const lab = Array.from({ length: 6 }, (_, i) => ({ ...card, id: 'c' + i }));
  const { nodes } = mapData({ ...cards(), lab });
  for (const n of nodes) assert.ok(n.x >= 7 && n.x <= 93 && n.y >= 6 && n.y <= 90, n.id);
  nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => assert.ok(Math.hypot((a.x - b.x) * 3.5, (a.y - b.y) * 4.6) >= 40, `${a.id} and ${b.id}`)));
});

test('the map works without JavaScript and loads Three.js only on Play', () => {
  const html = mapHtml(cards());
  assert.equal((html.match(/class="map-node /g) || []).length, mapData(cards()).nodes.length);
  assert.ok(!read('index.html').includes('three.module'));
  assert.equal(read('assets/js/map.js').split('/* user-action-load */').length - 1, 1);
});
