import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedXml } from '../scripts/build-log.mjs';
import { feedCards } from '../scripts/cards.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(repo, p), 'utf8');

const card = (id, date, more = {}) => ({ id, date, title: `Title ${id}`, why: `Why ${id}`, ...more });
const data = (shipped, lab = []) => ({ products: [{ shipped }], lab });
const feed = (d, withLab = false) => feedXml(feedCards(d, withLab));
const all = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]);
const ids = (xml) => all(xml, 'id').slice(1); // the first <id> belongs to the feed itself

/** Small well-formedness check: every tag closes in order, and every & starts a known escape. */
function assertWellFormed(xml) {
  const open = [];
  const text = xml.replace(/^<\?xml[^>]*\?>/, '').replace(/<(\/?)([a-z]+)((?:\s+[a-z]+="[^"<]*")*)\s*(\/?)>/g, (_, close, name, attrs, self) => {
    if (close) assert.equal(open.pop(), name, `</${name}> closes the last open tag`);
    else if (!self) open.push(name);
    return attrs;
  });
  assert.deepEqual(open, [], 'every tag is closed');
  assert.doesNotMatch(text, /[<>]/, 'no stray < or >');
  assert.doesNotMatch(text, /&(?!(?:amp|lt|gt|quot|#39);)/, 'no bare &');
}

test('the published feed is well-formed, without log entries or plans', () => {
  const xml = read('feed.xml');
  assertWellFormed(xml);
  assert.doesNotMatch(xml, /\/log\/|Ep \d/);
  for (const n of JSON.parse(read('data/cards.json')).next) assert.ok(!xml.includes(n.title), n.title);
});

test('every shipped card is in the feed, and its link opens a card that exists', () => {
  const xml = read('feed.xml');
  const shipped = JSON.parse(read('data/cards.json')).products.flatMap((p) => p.shipped);
  for (const c of shipped) assert.ok(ids(xml).includes(`https://alepax.com/work/#${c.id}`), c.id);
  const links = [...xml.matchAll(/<link href="https:\/\/alepax\.com\/(work|lab)\/#([^"]+)"\/>/g)];
  assert.equal(links.length, ids(xml).length, 'one link per entry');
  for (const [, page, id] of links) assert.ok(read(`${page}/index.html`).includes(`id="${id}"`), `${page}/#${id}`);
});

test('special characters are escaped', () => {
  const xml = feed(data([card('a', '2026-01-01', { title: 'R&D <b>"fast"</b>', why: "It's 1 < 2 & 3 > 2" })]));
  assertWellFormed(xml);
  assert.ok(xml.includes('<title>R&amp;D &lt;b&gt;&quot;fast&quot;&lt;/b&gt;</title>'));
  assert.ok(xml.includes('<summary>It&#39;s 1 &lt; 2 &amp; 3 &gt; 2</summary>'));
});

test('newest first; cards with the same date keep their order', () => {
  const xml = feed(data([card('old', '2026-01-01'), card('new-a', '2026-03-01'), card('new-b', '2026-03-01'), card('mid', '2026-02-01')]));
  assert.deepEqual(ids(xml).map((u) => u.split('#')[1]), ['new-a', 'new-b', 'mid', 'old']);
  assert.equal(all(xml, 'updated')[0], '2026-03-01T00:00:00Z', 'the feed carries the newest date');
});

test('editing a card keeps its id', () => {
  const before = feed(data([card('a', '2026-01-01')]));
  const after = feed(data([card('a', '2026-05-05', { title: 'New title', why: 'New text' })]));
  assert.notEqual(before, after);
  assert.deepEqual(ids(before), ids(after));
});

test('Lab cards join only when the Lab is on', () => {
  const d = data([card('a', '2026-01-01')], [card('log', '2026-02-01')]);
  assert.deepEqual(ids(feed(d, false)), ['https://alepax.com/work/#a']);
  assert.deepEqual(ids(feed(d, true)), ['https://alepax.com/lab/#log', 'https://alepax.com/work/#a']);
});
