// map.mjs - builds the map on Home from data/cards.json. Used by build-log.mjs.
// Math is in the centre and joins AI, coding and 3D. Every card gets its own ball.
// x and y are percentages of the map. Plain Node ESM, no dependencies.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Free places for the newest cards, in order.
const FEATURE_PLACES = [[22, 13], [38, 7], [54, 7]];
const LAB_PLACES = [[54, 82], [70, 84], [91, 46], [92, 12], [86, 88], [67, 8]];

export function mapData(cards) {
  const p = cards.products[0], lab = cards.lab.length > 0, live3d = cards.lab.some((c) => (c.uses || []).includes('3d'));
  const nodes = [
    { id: 'math', x: 52, y: 48, track: 'math', big: true, planned: !lab, label: 'Math', kind: lab ? 'The thread' : 'The thread, first cards coming next',
      title: 'Math joins it all', text: 'I learn a concept, write it in Python and draw it in motion. The same math runs AI and 3D.', link: lab ? 'Open the Lab' : 'See what comes next', href: lab ? '/lab/' : '#next-title' },
    { id: 'ai', x: 27, y: 42, track: 'ai', big: true, label: 'AI', kind: 'AI', title: 'AI that people can use',
      text: 'Vectors and probability are how AI compares things and predicts the next word.', link: 'See my work', href: '/work/' },
    { id: 'code', x: 78, y: 27, track: 'code', big: true, label: 'Coding', kind: 'Coding', title: 'Coding',
      text: 'Every idea becomes a program. My code is public, so anyone can check it.', link: 'Open my GitHub', href: 'https://github.com/axadream' },
    { id: '3d', x: 82, y: 67, track: '3d', big: true, planned: !live3d, label: '3D', kind: live3d ? '3D' : '3D, coming next', title: '3D for the web',
      text: 'Sine, cosine and vectors turn and move every object in a scene.', link: live3d ? 'Open the Lab' : 'See what comes next', href: live3d ? '/lab/' : '#next-title' },
    { id: p.id, x: 44, y: 24, track: 'ai', big: true, label: p.name, kind: `${p.type}, ${p.status.toLowerCase()}`, title: p.name, text: p.problem, link: 'See the app', href: '/work/' },
    { id: 'notes', x: 11, y: 24, track: 'ai', kind: 'AI notes', title: 'My AI engineering notes', text: 'I add a note only when I have proved the idea with my own code.', link: 'Read my notes', href: 'https://alepax.com/AI_Engineering_Handbook/' },
    { id: 'next-ai', x: 9, y: 44, track: 'ai', planned: true, kind: 'AI, coming next', title: 'My next AI app', text: 'With tests that measure how good its answers are.', link: 'See the plan', href: '/work/#planned-title' },
  ];
  const pairs = [['math', 'ai'], ['math', 'code'], ['math', '3d'], [p.id, 'ai'], [p.id, 'code'], ['ai', 'notes'], ['ai', 'next-ai']];
  p.shipped.slice(0, FEATURE_PLACES.length).forEach((c, i) => {
    const [x, y] = FEATURE_PLACES[i];
    nodes.push({ id: 'f-' + c.id, x, y, track: 'ai', kind: `Shipped in ${p.name}`, title: c.title, text: c.why, link: 'See the feature', href: `/work/#${c.id}` });
    pairs.push([p.id, 'f-' + c.id]);
  });
  cards.lab.slice(0, LAB_PLACES.length).forEach((c, i) => {
    const [x, y] = LAB_PLACES[i];
    nodes.push({ id: 'l-' + c.id, x, y, track: 'math', kind: c.label, title: c.title, text: c.why, link: 'Open the card', href: `/lab/#${c.id}` });
    pairs.push(['math', 'l-' + c.id]);
    for (const u of c.uses || ['code']) pairs.push(['l-' + c.id, u]);
  });
  const at = (id) => nodes.findIndex((n) => n.id === id);
  return { nodes, edges: pairs.map(([a, b]) => [at(a), at(b)]) };
}

export function mapHtml(cards) {
  const data = mapData(cards), { nodes, edges } = data, first = nodes[0];
  const line = ([a, b]) => `<line x1="${nodes[a].x}" y1="${nodes[a].y}" x2="${nodes[b].x}" y2="${nodes[b].y}"${nodes[a].planned || nodes[b].planned ? ' stroke-dasharray="4 4"' : ''}/>`;
  const node = (n, i) => `<li><a id="n-${esc(n.id)}" class="map-node k-${n.track}${n.big ? ' is-big' : ''}${n.planned ? ' is-planned' : ''}${i ? '' : ' is-on'}" href="${esc(n.href)}" draggable="false" title="${esc(n.title)}" style="left:${n.x}%;top:${n.y}%"><span class="map-dot"></span><span class="${n.label ? 'map-name' : 'sr-only'}">${esc(n.label || n.title)}</span></a></li>`;
  return `<section class="wrap map" aria-labelledby="map-heading">
<h2 id="map-heading">Math is the thread between the AI, code and 3D I build.</h2>
<div class="map-bar">
<button type="button" class="btn btn-primary" id="map-play">Play the map</button>
<p id="map-status" role="status"></p>
<ul class="map-legend" aria-label="Colours"><li class="k-ai">AI</li><li class="k-math">Math</li><li class="k-code">Coding</li><li class="k-3d">3D</li><li class="is-planned">Coming next</li></ul>
</div>
<div class="map-frame">
<div class="map-box" id="map-box">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${edges.map(line).join('')}</svg>
<ul aria-label="Everything on the map">
${nodes.map(node).join('\n')}
</ul>
</div>
<div class="map-info k-${first.track}" id="map-info" aria-live="polite">
<p id="map-kind">${esc(first.kind)}</p>
<h3 id="map-title">${esc(first.title)}</h3>
<p id="map-text">${esc(first.text)}</p>
<a class="more" id="map-link" href="${esc(first.href)}">${esc(first.link)}</a>
</div>
</div>
<script type="application/json" id="map-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</section>
`;
}
