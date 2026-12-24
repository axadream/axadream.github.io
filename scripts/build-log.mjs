// build-log.mjs - generates the practice log from content/log/*.md.
//
// Usage:
//   node scripts/build-log.mjs           write outputs
//   node scripts/build-log.mjs --check   render in memory, exit 1 if any output is out of date
//
// Inputs : content/log/*.md, schema/log-entry.schema.json, data/projects.json, data/cards.json, index.html
// Also: content/about.md -> about/index.html, sitemap.xml entries, and index.html JSON-LD jobTitle.
// Outputs: index.html (only the map, lab and next regions), work/index.html, lab/index.html,
//          log/index.html (unlinked archive, noindex), feed.xml (shipped cards), data/nodes.json (log data, no page uses it)
// The cards themselves are checked and rendered in cards.mjs.
// Schema-invalid entries are reported, skipped, and make the run exit 1. A front matter PARSE failure
// throws (exit 1, names the file). Drafts are skipped silently.
// Plain Node ESM, node: builtins only. Importing this module does not run the build.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCards, feedCards, homeLab, homeNext, labNav, workMain, labMain } from './cards.mjs';
import { mapHtml } from './map.mjs';

const NODE_COUNT = 12;
const LABEL_MAX = 60;
const ROOT_DEFAULT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_PATH = join(ROOT_DEFAULT, 'schema', 'log-entry.schema.json');
const SCHEMA = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'));
const FEED_TITLE = 'Alex Pintea: recently shipped';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- parsing ----------

const ESCAPES = { n: '\n', t: '\t', r: '\r', '0': '\0', '"': '"', '\\': '\\', '/': '/', ' ': ' ' };
const isBlank = (l) => l.trim() === '';
const indentOf = (l) => /^ */.exec(l)[0].length;

/** Read a quoted scalar starting at `start` (first char is the quote) on lines[i]; may span lines. */
function readQuoted(lines, i, start) {
  const q = start[0];
  let cur = start.slice(1), out = '', joinNone = false;
  for (;;) {
    for (let j = 0; j < cur.length; j++) {
      const c = cur[j];
      if (q === '"' && c === '\\') {
        const n = cur[++j];
        if (n === undefined) joinNone = true; // escaped line break: join without space
        else if (n === 'u') { out += String.fromCharCode(parseInt(cur.slice(j + 1, j + 5), 16)); j += 4; }
        else out += n in ESCAPES ? ESCAPES[n] : n;
      } else if (c === q) {
        if (q === "'" && cur[j + 1] === "'") { out += "'"; j++; continue; }
        const rest = cur.slice(j + 1).trim();
        if (rest && !rest.startsWith('#')) throw new Error(`unexpected text after closing quote: ${rest}`);
        return { value: out, next: i + 1 };
      } else out += c;
    }
    // line ended inside the quotes: fold (single break -> space, blank lines -> newlines)
    let b = 0;
    i++;
    while (i < lines.length && isBlank(lines[i])) { b++; i++; }
    if (i >= lines.length) throw new Error('unterminated quoted string');
    if (!joinNone) out = out.replace(/[ \t]+$/, '');
    out += b ? '\n'.repeat(b) : (joinNone ? '' : ' ');
    joinNone = false;
    cur = lines[i].replace(/^[ \t]+/, '');
  }
}

/** Read a | or > block scalar whose header is lines[i-1]; returns { value, next }. */
function readBlock(lines, i, style) {
  let k = i;
  while (k < lines.length && isBlank(lines[k])) k++;
  const ind = k < lines.length ? indentOf(lines[k]) : 0;
  if (ind === 0) return { value: '', next: i };
  const body = [];
  let j = i;
  for (; j < lines.length; j++) {
    if (isBlank(lines[j])) { body.push(''); continue; }
    if (indentOf(lines[j]) < ind) break;
    body.push(lines[j].slice(ind));
  }
  let value;
  if (style === '|') value = body.join('\n');
  else {
    value = '';
    body.forEach((l, n) => {
      if (n === 0) value = l;
      else if (l === '') value += '\n';
      else value += (body[n - 1] === '' || value.endsWith('\n') ? '' : ' ') + l;
    });
  }
  return { value: value.replace(/\s+$/, ''), next: j };
}

function scalar(raw) {
  const v = raw.trim();
  if (v[0] === '"' || v[0] === "'") return readQuoted([v], 0, v).value;
  return v;
}

/**
 * Parse "---\nkey: value\n---\nbody" into an object; body becomes `text`.
 * Supports plain/quoted (multi-line) scalars, | and > block scalars, and block or flow lists
 * (the forms Sveltia CMS writes). Empty values and empty lists are treated as absent.
 */
export function parseEntryFile(text) {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/.exec(src);
  if (!m) throw new Error('missing front matter block (--- ... ---)');
  const props = SCHEMA.properties || {};
  const lines = m[1].split('\n');
  const obj = {};
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (isBlank(line) || line.trim().startsWith('#')) { i++; continue; }
    const km = /^([A-Za-z_][\w-]*)[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/.exec(line);
    if (!km) throw new Error(`bad front matter line: ${line}`);
    const key = km[1];
    const v = (km[2] || '').trim();
    let val;
    i++;
    if (/^[|>][+-]?$/.test(v)) {
      const r = readBlock(lines, i, v[0]);
      val = r.value; i = r.next;
    } else if (v[0] === '"' || v[0] === "'") {
      const r = readQuoted(lines, i - 1, v);
      val = r.value; i = r.next;
    } else if (v === '' || v[0] === '[') {
      if (v[0] === '[') {
        if (!v.endsWith(']')) throw new Error(`unterminated flow list for "${key}"`);
        val = v.slice(1, -1).split(',').map((x) => scalar(x)).filter((x) => x !== '');
      } else {
        const items = [];
        while (i < lines.length && (isBlank(lines[i]) || /^[ \t]*-([ \t]|$)/.test(lines[i]))) {
          if (!isBlank(lines[i])) items.push(scalar(lines[i].replace(/^[ \t]*-[ \t]*/, '')));
          i++;
        }
        val = items.length ? items.filter((x) => x !== '') : '';
      }
    } else {
      val = v;
    }
    if (val === '' || (Array.isArray(val) && !val.length)) continue; // CMS writes empty optionals as '' / [] -> absent
    const type = props[key] && props[key].type;
    if (type === 'integer' && /^-?\d+$/.test(val)) obj[key] = Number(val);
    else if (type === 'boolean' && (val === 'true' || val === 'false')) obj[key] = val === 'true';
    else obj[key] = val;
  }
  obj.text = (m[2] || '').trim();
  return obj;
}

// ---------- validation (driven by the schema file) ----------

/** Validate an entry object against the schema; returns an array of error strings. */
export function validateEntry(obj) {
  const errs = [];
  const props = SCHEMA.properties || {};
  for (const k of SCHEMA.required || []) {
    if (obj[k] === undefined || obj[k] === '') errs.push(`missing required field "${k}"`);
  }
  for (const [k, v] of Object.entries(obj)) {
    const p = props[k];
    if (!p) {
      if (SCHEMA.additionalProperties === false) errs.push(`unknown key "${k}"`);
      continue;
    }
    if (v === undefined || (v === '' && (SCHEMA.required || []).includes(k))) continue;
    if (p.type === 'array') {
      if (!Array.isArray(v)) { errs.push(`"${k}" must be a list`); continue; }
      const ip = p.items || {};
      v.forEach((it) => {
        if (typeof it !== 'string') errs.push(`"${k}" items must be strings`);
        else if (ip.pattern && !new RegExp(ip.pattern).test(it)) errs.push(`"${k}" item "${it}" does not match ${ip.pattern}`);
      });
      continue;
    }
    const typeOk = p.type === 'integer' ? Number.isInteger(v) : typeof v === p.type;
    if (!typeOk) { errs.push(`"${k}" must be ${p.type}`); continue; }
    if (p.enum && !p.enum.includes(v)) errs.push(`"${k}" must be one of: ${p.enum.join(', ')}`);
    if (typeof v === 'string') {
      if (p.minLength !== undefined && v.length < p.minLength) errs.push(`"${k}" shorter than ${p.minLength}`);
      if (p.maxLength !== undefined && v.length > p.maxLength) errs.push(`"${k}" longer than ${p.maxLength} (${v.length})`);
      if (p.pattern && !new RegExp(p.pattern).test(v)) errs.push(`"${k}" does not match ${p.pattern}`);
    }
    if (typeof v === 'number') {
      if (p.minimum !== undefined && v < p.minimum) errs.push(`"${k}" below minimum ${p.minimum}`);
      if (p.maximum !== undefined && v > p.maximum) errs.push(`"${k}" above maximum ${p.maximum}`);
    }
    if (k === 'ts' && typeof v === 'string' && Number.isNaN(Date.parse(v))) errs.push('"ts" is not a valid date-time');
  }
  return errs;
}

// ---------- time helpers ----------

/** Compact UTC timestamp YYYYMMDDTHHMMSSZ. */
export function compactTs(ts) {
  return new Date(ts).toISOString().replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '');
}

/** Local date parts in the entry's own offset: { date: 'YYYY-MM-DD', dow: 'Mon' }. */
export function localParts(ts) {
  const m = /(Z|[+-])(\d{2})?:?(\d{2})?$/.exec(ts);
  let off = 0;
  if (m && m[1] !== 'Z') off = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  const d = new Date(Date.parse(ts) + off * 60000);
  return { date: d.toISOString().slice(0, 10), dow: DAYS[d.getUTCDay()] };
}

// ---------- rendering ----------

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Minimal safe markdown for the trace: escape everything, blank line = paragraph, newline = <br>. */
function traceHtml(t) {
  return t.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}

function rowHtml(e, handbookBase = '') {
  const min = e.minutes ? `<span class="log-min"> · ${e.minutes} min</span>` : '';
  const proof = e.proof ? `<a class="log-src" href="${esc(e.proof)}" rel="noopener noreferrer">Proof</a>` : '';
  const cards = (e.cards || []).map((id) => handbookBase
    ? `<a class="log-card-id" href="${esc(handbookBase)}#${esc(id.toLowerCase())}">${esc(id)}</a>`
    : `<span class="log-card-id">${esc(id)}</span>`).join('');
  const meta = `<span class="log-meta"><span class="badge-made badge-made-${slug(e.made)}">${esc(e.made)}</span>` +
    `<span class="log-track track-${slug(e.track)}">${esc(e.track)}</span>` +
    (cards ? `<span class="log-cards">${cards}</span>` : '') + `</span>`;
  const trace = e.trace ? `<details class="log-trace"><summary>Prompt trace</summary>${traceHtml(e.trace)}</details>` : '';
  return `<li class="log-row" id="e-${e.cts}"><span class="log-ep">Ep ${e.n}</span>` +
    `<time datetime="${esc(e.ts)}">${e.date} ${e.dow}</time>${meta}` +
    `<span class="log-note">${esc(e.text)}${min}${proof}</span>${trace}</li>`;
}

function between(html, startTag, endTag) {
  const a = html.indexOf(startTag), b = html.indexOf(endTag);
  if (a < 0 || b < a) throw new Error(`index.html: markers ${startTag} / ${endTag} not found`);
  return [a + startTag.length, b];
}

/** Start-here nav: exactly three links; the handbook link is omitted when handbook_base is empty. */
export function startHereHtml(base = '') {
  const items = [
    '    <li><a href="/Feedalcove/">Feedalcove</a></li>\n',
    base ? `    <li><a href="${esc(base)}">Handbook</a></li>\n` : '',
    '    <li><a href="https://github.com/axadream" rel="noopener noreferrer">GitHub</a></li>\n',
  ].join('');
  return `<nav class="start-here" aria-label="Start here">\n  <ul>\n${items}  </ul>\n</nav>\n`;
}

/** Static legend for the archive page only. Badge classes match the card badges. */
const LEGEND_HTML = `<section class="log-legend" aria-label="Legend">
    <dl>
      <div><dt><span class="badge-made badge-made-manual">Manual</span></dt><dd>I typed every line; AI may explain, never write. Proof: commit or test output.</dd></div>
      <div><dt><span class="badge-made badge-made-ai-guided">AI-guided</span></dt><dd>I wrote the spec and prompts; AI wrote the code. Proof: one prompt, one AI bug I caught.</dd></div>
      <div><dt><span class="badge-made badge-made-mixed">Mixed</span></dt><dd>The post states which part is which.</dd></div>
    </dl>
  </section>
`;

/** Open Graph / Twitter card tags plus the Atom alternate link. Inputs are plain text. */
export function metaTags({ title, desc, url, image, version, profile = false, feed = false }) {
  if (!version) throw new Error('metaTags(): version is required');
  const img = `https://alepax.com/assets/img/${image}?v=${version}`;
  return [
    `<meta property="og:type" content="${profile ? 'profile' : 'website'}">`,
    ...(profile ? ['<meta property="profile:first_name" content="Alex">', '<meta property="profile:last_name" content="Pintea">'] : []),
    '<meta property="og:site_name" content="Alex Pintea">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    ...(feed ? [`<link rel="alternate" type="application/atom+xml" title="${FEED_TITLE}" href="https://alepax.com/feed.xml">`] : []),
  ].join('\n');
}

const ld = (o) => `<script type="application/ld+json">\n${JSON.stringify(o).replace(/</g, '\\u003c')}\n</script>\n`;

const POST_COUNT = 10;
const newestFirst = (list, n) => [...list].reverse().slice(0, n);

/**
 * Atom 1.0 feed of the shipped cards, newest first. `items` comes from feedCards() in cards.mjs.
 * The <id> uses only the page and the card id, so editing a card never makes it look new to a feed reader.
 */
export function feedXml(items) {
  const iso = (date) => `${date}T00:00:00Z`;
  const updated = items.length ? iso(items[0].date) : '1970-01-01T00:00:00Z';
  const entries = items.map((c) => {
    const url = `https://alepax.com${c.page}#${c.id}`;
    return `  <entry>
    <id>${esc(url)}</id>
    <title>${esc(c.title)}</title>
    <link href="${esc(url)}"/>
    <updated>${iso(c.date)}</updated>
    <summary>${esc(c.why)}</summary>
  </entry>
`;
  }).join('');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>https://alepax.com/feed.xml</id>
  <title>${FEED_TITLE}</title>
  <link rel="self" type="application/atom+xml" href="https://alepax.com/feed.xml"/>
  <link rel="alternate" type="text/html" href="https://alepax.com/work/"/>
  <updated>${updated}</updated>
  <author><name>Alex Pintea</name><uri>https://alepax.com/</uri></author>
${entries}</feed>
`;
}

const RSS_LINK = ' · <a href="/feed.xml">RSS</a>';

/** Shared page chrome taken from index.html: head template, header (nav fixed for sub-pages), footer. */
function chrome(index, version, { current = '', archive = false } = {}) {
  const themeScript = (/<script>try\{var t=localStorage\.theme[\s\S]*?<\/script>/.exec(index) || [])[0];
  const header = (/<header class="site-header">[\s\S]*?<\/header>/.exec(index) || [])[0];
  let footer = (/<footer class="site-footer">[\s\S]*?<\/footer>/.exec(index) || [])[0];
  if (!themeScript || !header || !footer) throw new Error('index.html: theme script, header or footer not found');
  if (archive) footer = footer.replace(RSS_LINK, ''); // the feed no longer lists the log
  const nav = current ? header.replace(`<a href="${current}">`, `<a href="${current}" aria-current="page">`) : header;
  if (current && nav === header) throw new Error(`index.html header: link ${current} not found`);
  // title/desc are plain text (escaped here); image is a file name under /assets/img/.
  const head = (title, desc, canonical, extra, image, profile = false) => {
  if (image === undefined) throw new Error('head(): image is required');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
${archive ? '<meta name="robots" content="noindex">\n' : ''}<meta name="theme-color" content="#0E1116" id="tc">
<meta name="color-scheme" content="dark">
${themeScript}
${metaTags({ title, desc, url: canonical, image, version, profile, feed: !archive })}
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/img/favicon.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="preload" href="/vendor/space-grotesk/SpaceGrotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
${extra}</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>

${nav}

`;
  };
  return { head, footer };
}

const PERSON = { name: 'Alex Pintea', url: 'https://alepax.com/', sameAs: ['https://github.com/axadream', 'https://www.linkedin.com/in/alex-pintea'] };

/** Parse content/about.md into { jobTitle, paras[] }. Throws when jobTitle is missing or empty. */
export function parseAbout(text) {
  const o = parseEntryFile(text);
  if (!o.jobTitle || !String(o.jobTitle).trim()) throw new Error('content/about.md: jobTitle is required');
  const paras = o.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) throw new Error('content/about.md: empty body');
  return { jobTitle: o.jobTitle.trim(), paras };
}

function aboutHtml(index, about, version) {
  const { head, footer } = chrome(index, version, { current: '/about/' });
  if (about.paras.length < 5) throw new Error('content/about.md: expected headline, 2 paragraphs, location, education');
  const [headline, p1, p2, location, edu] = about.paras;
  const person = { '@context': 'https://schema.org', '@type': 'Person', ...PERSON, jobTitle: about.jobTitle };
  const page = { '@context': 'https://schema.org', '@type': 'ProfilePage', url: 'https://alepax.com/about/', mainEntity: { '@type': 'Person', name: PERSON.name, url: PERSON.url } };
  const step = (title, text) => `<li><strong>${title}</strong><span>${text}</span></li>\n`;
  return head('About Alex Pintea', p1, 'https://alepax.com/about/', ld(person) + ld(page), 'og-about.png', true) + `<main id="main" class="wrap page">
<section class="about-lead">
<h1>${esc(headline)}</h1>
<p>${esc(p1)}</p>
<p>${esc(p2)}</p>
</section>
<section aria-labelledby="job-title">
<h2 id="job-title">What I do in my day job</h2>
<ol class="steps">
${step('Listen', 'Find out what production really needs.')}${step('Specify', 'Write it as a clear technical requirement.')}${step('Check', 'Make sure it works on the shop floor.')}</ol>
</section>
<section aria-label="Facts">
<dl class="facts">
<div><dt>Education</dt><dd>${edu.split(' · ').map(esc).join('<br>')}</dd></div>
<div><dt>Based in</dt><dd>${esc(location)}</dd></div>
<div><dt>Learning now</dt><dd>AI engineering, math, 3D</dd></div>
</dl>
</section>
<section class="tile band" aria-labelledby="hb-title">
<div>
<h2 id="hb-title">My AI engineering notes</h2>
<p>I add a card only when I have proved the idea with my own code. It starts with Python basics and grows as I learn. Free to read and reuse.</p>
</div>
<p class="links"><a class="btn btn-secondary" href="https://alepax.com/AI_Engineering_Handbook/">Read my notes</a></p>
</section>
</main>

${footer}

<script type="module" src="/assets/js/site.js"></script>
</body>
</html>
`;
}

/** motion.js is loaded only on a page that has an animation. */
const motionTag = (html) => (html.includes('class="motion"') ? '<script src="/assets/js/motion.js" defer></script>\n' : '');

/** /work/ and /lab/: shared chrome around the card pages from cards.mjs. */
function cardPage(index, version, { path, title, desc, image, main }) {
  const { head, footer } = chrome(index, version, { current: path });
  return head(title, desc, `https://alepax.com${path}`, '', image) + main + `
${footer}

<script type="module" src="/assets/js/site.js"></script>
${motionTag(main)}</body>
</html>
`;
}

function archiveHtml(index, entries, base, version) {
  const { head, footer } = chrome(index, version, { archive: true });
  const n = entries.length;
  const rows = [...entries].reverse().map((e) => `      ${rowHtml(e, base)}`).join('\n');
  const author = { '@type': 'Person', name: PERSON.name, url: PERSON.url };
  const blog = {
    '@context': 'https://schema.org', '@type': 'Blog', name: 'Practice log', url: 'https://alepax.com/log/', author,
    blogPost: newestFirst(entries, POST_COUNT).map((e) => ({
      '@type': 'BlogPosting', headline: `Ep ${e.n} · ${e.track}`, url: `https://alepax.com/log/#e-${e.cts}`, datePublished: e.date, author,
    })),
  };
  return head('Log · alepax', `Archive of Alex Pintea's daily practice log: ${n} ${n === 1 ? 'entry' : 'entries'}.`, 'https://alepax.com/log/', ld(blog), 'og-log.png') + `<main id="main" class="wrap">
  <h1 class="section-title">Practice log</h1>
  ${startHereHtml(base)}  ${LEGEND_HTML}  <div class="card log-card">
    <p class="log-intro">Daily practice log. ${n} ${n === 1 ? 'entry' : 'entries'}.</p>
    <ol class="log-list">
${rows}
    </ol>
  </div>
</main>

${footer}

<script type="module" src="/assets/js/site.js"></script>
</body>
</html>
`;
}

// ---------- build ----------

/**
 * Render everything for the repo at `root`. Returns { outputs: {relPath: content}, stats, warnings }.
 * Does not write anything; see writeOutputs.
 */
export function build({ root = ROOT_DEFAULT } = {}) {
  const dir = join(root, 'content', 'log');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
  const warnings = [];
  const valid = [];
  let invalid = 0, draft = 0;
  for (const f of files) {
    let obj;
    try { obj = parseEntryFile(readFileSync(join(dir, f), 'utf8')); } catch (e) {
      throw new Error(`content/log/${f}: front matter parse failure: ${e.message}`);
    }
    const errs = validateEntry(obj);
    if (errs.length) { errs.forEach((e) => warnings.push(`warn: ${f}: ${e}`)); invalid++; continue; }
    if (obj.draft === true) { draft++; continue; }
    valid.push(obj);
  }
  valid.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  valid.forEach((e, i) => Object.assign(e, { n: i + 1, cts: compactTs(e.ts) }, localParts(e.ts)));

  const newest = [...valid].reverse().slice(0, NODE_COUNT);
  let index = readFileSync(join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  // Footer year: newest year among valid non-draft log entries (as written in their ts local parts).
  // content/about.md has no date field, so it does not contribute. Deterministic: no mtimes, no git dates.
  const year = valid.length ? Math.max(...valid.map((x) => Number(x.date.slice(0, 4)))) : null;
  if (!/© \d{4} Alex Pintea/.test(index)) throw new Error('index.html: footer "© <year> Alex Pintea" not found');
  if (year) index = index.replace(/© \d{4} Alex Pintea/, `© ${year} Alex Pintea`);
  const cfgPath = join(root, 'site.config.json');
  const cfg = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};
  const base = String(cfg.handbook_base || '').trim();
  const version = String(cfg.version || '').trim();
  if (!version) throw new Error('site.config.json: "version" is missing');
  // Share-image cache bust: og:image / twitter:image of the hand-written index.html carry ?v=<version>.
  for (const prop of ['property="og:image"', 'name="twitter:image"']) {
    const re = new RegExp(`(<meta ${prop} content="https://alepax\\.com/assets/img/og-home\\.png)(?:\\?v=[^"]*)?(")`);
    if (!re.test(index)) throw new Error(`index.html: ${prop} tag for og-home.png not found`);
    index = index.replace(re, `$1?v=${version}$2`);
  }
  const cards = loadCards(root);
  const projects = JSON.parse(readFileSync(join(root, 'data', 'projects.json'), 'utf8'));
  const logNodes = newest.map((x) => {
    const t = x.text.length > LABEL_MAX ? x.text.slice(0, LABEL_MAX - 1) + '…' : x.text;
    const node = { id: `log-${x.cts}`, type: 'log', label: `Ep ${x.n} · ${x.date} · ${t}`, date: x.date, url: `/log/#e-${x.cts}` };
    node.track = slug(x.track);
    return node;
  });
  const nodes = [...projects, ...logNodes];

  const aboutPath = join(root, 'content', 'about.md');
  const about = existsSync(aboutPath) ? parseAbout(readFileSync(aboutPath, 'utf8')) : null;
  let home = index;
  for (const [name, html] of [['map', mapHtml(cards)], ['lab', homeLab(cards)], ['next', homeNext(cards)], ['labnav', labNav(cards)], ['motion', motionTag(homeLab(cards))]]) {
    const [from, to] = between(home, `<!-- ${name}:start -->\n`, `<!-- ${name}:end -->`);
    home = home.slice(0, from) + html + home.slice(to);
  }
  if (about) {
    let found = false;
    home = home.replace(/("jobTitle":)"(?:[^"\\]|\\.)*"/, (_, k) => { found = true; return k + JSON.stringify(about.jobTitle); });
    if (!found) throw new Error('index.html: Person JSON-LD jobTitle not found');
  }

  const outputs = {
    'index.html': home,
    'work/index.html': cardPage(home, version, { path: '/work/', title: 'Work by Alex Pintea', desc: 'Feedalcove, a news reader for AI and tech: what it does, how it is built and what shipped recently.', image: 'og-work.png', main: workMain(cards) }),
    ...(cards.lab.length ? { 'lab/index.html': cardPage(home, version, { path: '/lab/', title: 'Lab by Alex Pintea', desc: 'Math in real life: small cards that move, each with the calculation behind it.', image: 'og-lab.png', main: labMain(cards) }) } : {}),
    'log/index.html': archiveHtml(home, valid, base, version),
    'feed.xml': feedXml(feedCards(cards, cfg.lab === true)),
    'data/nodes.json': '[\n' + nodes.map((n) => '  ' + JSON.stringify(n)).join(',\n') + '\n]\n',
  };
  const smPath = join(root, 'sitemap.xml');
  if (about) outputs['about/index.html'] = aboutHtml(home, about, version);
  if (existsSync(smPath)) {
    let sm = readFileSync(smPath, 'utf8').replace(/\r\n/g, '\n');
    const day = valid.length ? valid[valid.length - 1].date : null;
    // Appends a <url> before </urlset> unless its <loc> is already present; lastmod omitted when null.
    const addUrl = (loc, lastmod) => {
      if (sm.includes(`<loc>${loc}</loc>`)) return;
      const lm = lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : '';
      const end = sm.indexOf('</urlset>');
      sm = sm.slice(0, end) + `  <url>\n    <loc>${loc}</loc>\n${lm}  </url>\n` + sm.slice(end);
    };
    sm = sm.replace(/  <url>\s*<loc>https:\/\/alepax\.com\/log\/<\/loc>[\s\S]*?<\/url>\n/, ''); // the archive is noindex
    addUrl('https://alepax.com/work/', null);
    if (cards.lab.length) addUrl('https://alepax.com/lab/', null);
    if (about) addUrl('https://alepax.com/about/', day);
    addUrl('https://alepax.com/AI_Engineering_Handbook/', null);
    outputs['sitemap.xml'] = sm;
  }
  return {
    outputs,
    stats: { valid: valid.length, invalid, draft, cards: cards.products.reduce((n, p) => n + p.shipped.length, cards.lab.length), archive: valid.length, projects: projects.length, logs: logNodes.length },
    warnings,
  };
}

/** Compare outputs to disk; returns relative paths that differ. */
export function outOfDate(root, outputs) {
  return Object.entries(outputs).filter(([p, c]) => {
    const f = join(root, p);
    return !existsSync(f) || readFileSync(f, 'utf8').replace(/\r\n/g, '\n') !== c;
  }).map(([p]) => p);
}

export function writeOutputs(root, outputs) {
  for (const [p, c] of Object.entries(outputs)) {
    const f = join(root, p);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, c, 'utf8');
  }
}

function main() {
  const check = process.argv.includes('--check');
  const { outputs, stats: s, warnings } = build();
  warnings.forEach((w) => console.log(w));
  if (s.invalid && check) {
    console.log(`build-log: ${s.invalid} invalid entr${s.invalid === 1 ? 'y' : 'ies'}; failing`);
    process.exit(1);
  }
  if (check) {
    const stale = outOfDate(ROOT_DEFAULT, outputs);
    if (stale.length) {
      console.log('build-log: out of date:\n' + stale.map((p) => `  ${p}`).join('\n'));
      process.exit(1);
    }
    console.log('build-log: up to date');
    return;
  }
  writeOutputs(ROOT_DEFAULT, outputs);
  console.log(`build-log: ${s.valid} valid, ${s.invalid} invalid, ${s.draft} draft; cards ${s.cards}, archive ${s.archive}; nodes ${s.projects}+${s.logs}`);
  if (s.invalid) { console.log(`build-log: ${s.invalid} invalid entr${s.invalid === 1 ? 'y' : 'ies'}; failing`); process.exit(1); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error(`build-log: ERROR ${e.message}`); process.exit(1); }
}
