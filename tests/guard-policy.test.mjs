import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..');
const skip = /[\\/](\.git|node_modules|\.claude)([\\/]|$)/;
const created = [];

// Copy the repo into a temp dir so the tests never mutate the real checkout.
function makeCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'alepax-guard-'));
  created.push(dir);
  cpSync(repo, dir, { recursive: true, filter: (src) => !skip.test(src) });
  // Use schema v2 fixtures as the log content so these tests do not depend on the live posts' schema.
  rmSync(join(dir, 'content', 'log'), { recursive: true, force: true });
  mkdirSync(join(dir, 'content', 'log'), { recursive: true });
  for (const f of ['valid.md', 'valid-west.md']) cpSync(join(here, 'fixtures', 'log', f), join(dir, 'content', 'log', f));
  return dir;
}

function run(cwd, args) {
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
}

function guard(dir, extra = []) {
  return run(dir, [join(dir, 'scripts', 'check-no-business.mjs'), ...extra]);
}

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

test('fresh build outputs: guard passes in default and strict mode', () => {
  const dir = makeCopy();
  const build = run(dir, [join(dir, 'scripts', 'build-log.mjs')]);
  assert.equal(build.status, 0, build.stderr);

  const def = guard(dir);
  assert.equal(def.status, 0, def.stdout + def.stderr);

  const strict = guard(dir, ['--strict']);
  assert.equal(strict.status, 0, strict.stdout + strict.stderr);
});

test('stale build outputs: default warns and passes, strict fails', () => {
  const dir = makeCopy();
  const build = run(dir, [join(dir, 'scripts', 'build-log.mjs')]);
  assert.equal(build.status, 0, build.stderr);

  // Add a valid new entry without rebuilding, so build-log --check reports stale.
  writeFileSync(
    join(dir, 'content', 'log', '20261201T190000Z-stale-probe.md'),
    '---\nts: 2026-12-01T20:00:00+01:00\nmade: Manual\ntrack: Math\n---\nStale probe entry.\n',
    'utf8'
  );

  const def = guard(dir);
  assert.equal(def.status, 0, def.stdout + def.stderr);
  assert.match(def.stdout + def.stderr, /WARN/);

  const strict = guard(dir, ['--strict']);
  assert.equal(strict.status, 1, strict.stdout + strict.stderr);
});

function proofCase(name) {
  const dir = makeCopy();
  cpSync(join(here, 'fixtures', 'guard-proof', name + '.md'), join(dir, 'content', 'log', name + '.md'));
  assert.equal(run(dir, [join(dir, 'scripts', 'build-log.mjs')]).status, 0);
  return dir;
}

for (const [name, made] of [['ai-no-proof', 'AI-guided'], ['mixed-no-proof', 'Mixed']]) {
  test(`proof rule: ${made} without proof fails (default and strict)`, () => {
    const dir = proofCase(name);
    for (const extra of [[], ['--strict']]) {
      const r = guard(dir, extra);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, new RegExp(`content/log/${name}\\.md: made=${made} requires proof`));
    }
  });
}

for (const name of ['manual-no-proof', 'ai-proof']) {
  test(`proof rule: ${name} passes (default and strict)`, () => {
    const dir = proofCase(name);
    for (const extra of [[], ['--strict']]) {
      const r = guard(dir, extra);
      assert.equal(r.status, 0, r.stdout + r.stderr);
    }
  });
}

test('user-action load: map.js Three.js import without the marker fails the guard', () => {
  const dir = makeCopy();
  // Fixture map.js whose only Three.js reference lacks the /* user-action-load */ marker.
  writeFileSync(
    join(dir, 'assets', 'js', 'map.js'),
    "const three = () => import('../../vendor/three.module.min.js');\n",
    'utf8'
  );

  const def = guard(dir);
  assert.equal(def.status, 1, def.stdout + def.stderr);
  assert.match(def.stdout, /user-action load: assets\/js\/map\.js line 1 .*\/\* user-action-load \*\//);
});

// Replace the version inside a page's .foot-ver paragraph with 0.0.1 (a stale footer).
function staleFooter(dir, page) {
  const file = join(dir, page);
  const html = readFileSync(file, 'utf8');
  const next = html.replace(/(<p class="foot-ver"[^>]*>[\s\S]*?)v\d+\.\d+\.\d+/, (_, pre) => `${pre}v0.0.1`);
  assert.notEqual(next, html, `no footer version found in ${page}`);
  writeFileSync(file, next, 'utf8');
}

for (const page of ['about/index.html', 'log/index.html']) {
  test(`stale footer on ${page} fails the guard and names the page`, () => {
    const dir = makeCopy();
    staleFooter(dir, page);
    const r = guard(dir);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const escaped = page.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    assert.match(r.stdout + r.stderr, new RegExp(`${escaped}: footer has v0\\.0\\.1`));
  });
}

test('the old app address holds only the two redirect files', () => {
  const dir = makeCopy();
  assert.equal(run(dir, [join(dir, 'scripts', 'build-log.mjs')]).status, 0);
  assert.equal(guard(dir).status, 0);
  writeFileSync(join(dir, 'OpenHorizon', 'extra.html'), '<p>extra</p>', 'utf8');
  mkdirSync(join(dir, 'Feedalcove'));
  writeFileSync(join(dir, 'Feedalcove', 'index.html'), '<p>clash</p>', 'utf8');
  const res = guard(dir);
  assert.equal(res.status, 1);
  assert.match(res.stdout, /OpenHorizon[\\/]extra\.html: path contains reserved segment/);
  assert.match(res.stdout, /Feedalcove[\\/]index\.html: path contains reserved segment/);
});
