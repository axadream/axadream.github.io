// cards.mjs - checks data/cards.json and turns it into HTML for /, /work/ and /lab/.
// Used by build-log.mjs. To add a card, edit data/cards.json and run the build.
// Plain Node ESM, node: builtins only.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TRACKS = ['ai', 'math', '3d'];
const TYPES = ['App', 'Website', 'SaaS', 'AIaaS'];
const STATUSES = ['Live', 'Beta', 'Planned'];

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));

/** Returns a list of problems; an empty list means the data can be published. */
export function validateCards(data, root) {
  const errs = [];
  const need = (o, keys, where) => keys.forEach((k) => {
    if (o[k] === undefined || String(o[k]).trim() === '') errs.push(`${where}: missing "${k}"`);
  });
  const motionSrc = readFileSync(join(root, 'assets', 'js', 'motion.js'), 'utf8');
  const list = /const MOTIONS = \{([\s\S]*?)\n\};/.exec(motionSrc);
  const motions = list ? [...list[1].matchAll(/^\s*(\w+):/gm)].map((m) => m[1]) : [];
  const media = (c, where) => {
    if (!c.motion === !c.image) errs.push(`${where}: needs either "motion" or "image"`);
    if (c.motion && !motions.includes(c.motion)) errs.push(`${where}: motion "${c.motion}" is not in motion.js`);
    if (c.image && !existsSync(join(root, c.image))) errs.push(`${where}: image ${c.image} not found`);
  };
  for (const p of data.products) {
    need(p, ['id', 'name', 'type', 'status', 'problem', 'live'], `product ${p.id}`);
    if (!TYPES.includes(p.type)) errs.push(`product ${p.id}: type must be one of ${TYPES.join(', ')}`);
    if (!STATUSES.includes(p.status)) errs.push(`product ${p.id}: status must be one of ${STATUSES.join(', ')}`);
    for (const c of p.shipped) {
      need(c, ['id', 'date', 'title', 'why', 'alt', 'how'], `card ${c.id}`);
      if (!isDate(c.date)) errs.push(`card ${c.id}: date must be YYYY-MM-DD`);
      media(c, `card ${c.id}`);
    }
  }
  for (const c of data.lab) {
    need(c, ['id', 'date', 'label', 'title', 'why', 'alt', 'how'], `card ${c.id}`);
    if (!isDate(c.date)) errs.push(`card ${c.id}: date must be YYYY-MM-DD`);
    for (const u of c.uses || []) if (!['ai', 'code', '3d'].includes(u)) errs.push(`card ${c.id}: uses "${u}" must be ai, code or 3d`);
    if (!TRACKS.includes(c.track)) errs.push(`card ${c.id}: track must be one of ${TRACKS.join(', ')}`);
    media(c, `card ${c.id}`);
  }
  const text = JSON.stringify(data);
  // A leftover placeholder such as "[date]" must never reach the live site.
  for (const m of text.matchAll(/"[^"]*(\[[A-Za-z][^\]"]*\])[^"]*"/g)) errs.push(`placeholder left in the data: ${m[1]}`);
  // House rule: no number of years.
  for (const m of text.matchAll(/\b(\d+\+?|twenty|thirty) years\b/gi)) errs.push(`number of years in the data: ${m[0]}`);
  return errs;
}

export function loadCards(root) {
  const data = JSON.parse(readFileSync(join(root, 'data', 'cards.json'), 'utf8'));
  const errs = validateCards(data, root);
  if (errs.length) throw new Error(`data/cards.json:\n  ${errs.join('\n  ')}`);
  return data;
}

/** Cards for feed.xml, newest first; cards with the same date keep their order from the file. */
export function feedCards(data, withLab) {
  const work = data.products.flatMap((p) => p.shipped).map((c) => ({ ...c, page: '/work/' }));
  const lab = withLab ? data.lab.map((c) => ({ ...c, page: '/lab/' })) : [];
  return [...work, ...lab].sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- pieces ----------

/** The animation (or screenshot) at the top of a card. */
function mediaHtml(c, titleId) {
  if (c.image) return `<img class="feature-shot" src="${esc(c.image)}" width="780" height="520" loading="lazy" decoding="async" alt="${esc(c.alt)}">`;
  return `<div class="motion" data-motion="${esc(c.motion)}"><canvas role="img" aria-label="${esc(c.alt)}"></canvas><button type="button" aria-describedby="${esc(titleId)}">Play</button></div>`;
}

/** "Under the hood" drawer. "learned" and "made" are optional and simply left out when missing. */
function hoodHtml(c) {
  const rows = [
    `<p>${esc(c.how)}</p>`,
    c.learned ? `<p>What I learned: ${esc(c.learned)}</p>` : '',
    c.made ? `<p>How it was made: ${esc(c.made)}</p>` : '',
    c.code ? `<p><a href="${esc(c.code)}" rel="noopener">See the code</a></p>` : '',
  ].join('');
  return `<details class="hood"><summary>Under the hood</summary>${rows}</details>`;
}

function labCard(c, h, drawer) {
  const id = `c-${c.id}`;
  return `<article class="tile"${drawer ? ` id="${esc(c.id)}"` : ''} aria-labelledby="${id}">
${mediaHtml(c, id)}
<div class="tile-body">
<span class="kicker k-${c.track}">${esc(c.label)}</span>
<${h} id="${id}">${esc(c.title)}</${h}>
<p>${esc(c.why)}</p>
${drawer ? hoodHtml(c) + '\n' : ''}</div>
</article>
`;
}

const niceDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function featureCard(c) {
  const id = `f-${c.id}`;
  return `<article class="tile feature" id="${esc(c.id)}" aria-labelledby="${id}">
${mediaHtml(c, id)}
<div class="tile-body">
<time datetime="${c.date}">${niceDate(c.date)}</time>
<h3 id="${id}">${esc(c.title)}</h3>
<p>${esc(c.why)}</p>
${hoodHtml(c)}
</div>
</article>
`;
}

// ---------- page parts ----------

/** Home: the Lab section. Empty while data.lab is empty, so nothing about the Lab is shown. */
export const homeLab = (data) => (data.lab.length ? `<section class="wrap block" aria-labelledby="lab-title">
<div class="block-head">
<h2 id="lab-title">Math in real life</h2>
<a class="more" href="/lab/">Open the Lab</a>
</div>
<div class="tiles">
${data.lab.slice(0, 3).map((c) => labCard(c, 'h3', false)).join('')}</div>
</section>
` : '');

/** Navigation item for the Lab; appears with the first card. */
export const labNav = (data) => (data.lab.length ? '        <li><a href="/lab/">Lab</a></li>\n' : '');

export const homeNext = (data) => `<ul>\n${data.next.map((n) => `<li class="k-${n.track}"><p><strong>${esc(n.title)}</strong> <span>${esc(n.text)}</span></p></li>\n`).join('')}</ul>\n`;

export function workMain(data) {
  const products = data.products.map((p, i) => {
    const h = i === 0 ? 'h1' : 'h2';
    const facts = (p.facts || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>\n`).join('');
    return `<section aria-labelledby="p-${esc(p.id)}">
<div class="product-head">
<div>
<span class="kicker">${esc(p.type)}, ${esc(p.status.toLowerCase())}</span>
<${h} id="p-${esc(p.id)}">${esc(p.name)}</${h}>
<p class="lead">${esc(p.problem)}</p>
</div>
<p class="links"><a class="btn btn-primary" href="${esc(p.live)}">Open the app</a>${p.code ? `<a class="btn btn-secondary" href="${esc(p.code)}" rel="noopener">See the code</a>` : ''}</p>
</div>
<dl class="facts">
${facts}</dl>
</section>
<section aria-labelledby="s-${esc(p.id)}">
<h2 id="s-${esc(p.id)}">Recently shipped</h2>
<div class="features">
${p.shipped.map(featureCard).join('')}</div>
</section>
`;
  }).join('');
  return `<main id="main" class="wrap page">
${products}<section class="planned" aria-labelledby="planned-title">
<span class="kicker">Planned</span>
<h2 id="planned-title">${esc(data.planned.title)}</h2>
<p>${esc(data.planned.text)}</p>
</section>
</main>
`;
}

export function labMain(data) {
  return `<main id="main" class="wrap page">
<section>
<h1>Math in real life</h1>
<p class="lead">Math I learned, shown in real situations. Press Play to see it move, then open the details to see the calculation.</p>
</section>
<section class="tiles" aria-label="Lab cards">
${data.lab.map((c) => labCard(c, 'h2', true)).join('')}</section>
<p><a class="more" href="https://github.com/axadream/axadream.github.io/blob/main/assets/js/motion.js" rel="noopener">See the animation code</a></p>
</main>
`;
}
