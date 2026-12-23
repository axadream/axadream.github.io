// motion.js: small animations for the cards on alepax.com. No libraries.
//
// How it works: every animation is ONE function, draw(c, p).
//   c = the canvas pen. The drawing area is always 320 x 180.
//   p = progress, from 0 (start) to 1 (end).
// The player at the bottom calls draw() about 60 times a second with a growing p.
// To add an animation: write one function, then add one line to MOTIONS.

const COLOR = { bg: '#0a0d12', line: '#3b4552', text: '#e6edf3', dim: '#9aa4b2',
                ai: '#2dd4bf', math: '#f5b942', d3: '#a78bfa' };

// ---------- small helpers ----------

// Turns part of the timeline into its own 0-to-1 progress.
// part(p, 0.2, 0.5) is 0 before 20%, grows, and is 1 after 50%.
function part(p, from, to) {
  return Math.min(1, Math.max(0, (p - from) / (to - from)));
}

function write(c, text, x, y, color = COLOR.text, size = 12, align = 'left') {
  c.fillStyle = color;
  c.font = `500 ${size}px Inter, system-ui, sans-serif`;
  c.textAlign = align;
  c.fillText(text, x, y);
}

function line(c, x1, y1, x2, y2, color, width = 2) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

// ---------- the animations ----------

// MATH: each step multiplies sound power by 10, but adds only 10 decibels.
function decibels(c, p) {
  const STEPS = 11;                       // whisper 30 dB -> jet engine 140 dB
  const now = part(p, 0, 0.85) * STEPS;
  const left = 24, right = 296, bottom = 150, height = 92;
  const x = (s) => left + (s / STEPS) * (right - left);
  line(c, left, bottom, right, bottom, COLOR.line, 1);
  for (let s = 0.1; s <= now + 0.001; s += 0.1) {
    const power = (v) => bottom - height * (10 ** v / 10 ** STEPS);
    const decibel = (v) => bottom - height * (v / STEPS);
    line(c, x(s - 0.1), power(s - 0.1), x(s), power(s), COLOR.dim, 2);
    line(c, x(s - 0.1), decibel(s - 0.1), x(s), decibel(s), COLOR.math, 3);
  }
  const step = Math.floor(now + 0.001);    // the two numbers change together
  const times = 10 ** step;
  write(c, `${30 + step * 10} dB`, left, 28, COLOR.math, 18);
  write(c, `power \u00d7 ${times.toLocaleString('en-US')}`, right, 27, COLOR.dim, 12, 'right');
  write(c, 'whisper', left, 168, COLOR.dim, 11);
  write(c, 'jet engine', right, 168, COLOR.dim, 11, 'right');
}

// AI: RAG looks things up first, then answers from what it found.
function rag(c, p) {
  const steps = ['Question', 'Search', 'Sources', 'Answer'];
  const notes = ['You ask something', 'Find matching notes',
                 'Keep the best ones', 'Reply, with sources'];
  const x = (i) => 43 + i * 78;
  const at = part(p, 0.05, 0.85) * 3;     // position of the moving dot, 0 to 3
  const current = Math.floor(at + 0.001);
  line(c, x(0), 80, x(3), 80, COLOR.line, 2);
  line(c, x(0), 80, x(at), 80, COLOR.ai, 2);
  steps.forEach((name, i) => {
    const reached = i <= current;
    c.beginPath();
    c.arc(x(i), 80, 15, 0, Math.PI * 2);
    c.fillStyle = reached ? COLOR.ai : COLOR.bg;
    c.fill();
    c.strokeStyle = reached ? COLOR.ai : COLOR.line;
    c.lineWidth = 2;
    c.stroke();
    write(c, String(i + 1), x(i), 84.5, reached ? COLOR.bg : COLOR.dim, 13, 'center');
    write(c, name, x(i), 116, reached ? COLOR.text : COLOR.dim, 12, 'center');
  });
  c.beginPath();
  c.arc(x(at), 80, 4, 0, Math.PI * 2);
  c.fillStyle = COLOR.text;
  if (at < 3) c.fill();
  write(c, notes[current], 160, 152, COLOR.ai, 13, 'center');
}

// 3D: a cube turned with sine and cosine, then flattened onto the screen.
function cube(c, p) {
  const angle = p * Math.PI * 2;          // one full turn, so the loop is smooth
  const tilt = 0.5;
  const points = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const x1 = x * Math.cos(angle) + z * Math.sin(angle);   // turn left-right
    const z1 = z * Math.cos(angle) - x * Math.sin(angle);
    const y1 = y * Math.cos(tilt) - z1 * Math.sin(tilt);    // tilt towards us
    const z2 = z1 * Math.cos(tilt) + y * Math.sin(tilt);
    const scale = 190 / (z2 + 5);                           // far = smaller
    points.push({ x: 160 + x1 * scale, y: 90 + y1 * scale, z: z2 });
  }
  // Two corners share an edge when their numbers differ by exactly 1, 2 or 4.
  for (let a = 0; a < 8; a++) for (const step of [1, 2, 4]) {
    const b = a ^ step;
    if (a > b) continue;
    c.globalAlpha = points[a].z + points[b].z > 0.6 ? 0.4 : 1;   // back edges are faint
    line(c, points[a].x, points[a].y, points[b].x, points[b].y, COLOR.d3, 2.5);
  }
  c.globalAlpha = 1;
  for (const q of points) {
    c.beginPath();
    c.arc(q.x, q.y, 3.5, 0, Math.PI * 2);
    c.fillStyle = COLOR.text;
    c.fill();
  }
}

// WORK: a long article is read, then three short summary lines appear.
function summary(c, p) {
  const read = part(p, 0, 0.45);
  write(c, 'Long article', 24, 26, COLOR.dim, 12);
  for (let i = 0; i < 10; i++) {
    const done = i < read * 10;
    line(c, 26, 42 + i * 13, i % 4 === 3 ? 92 : 130, 42 + i * 13, done ? COLOR.dim : COLOR.line, 4);
  }
  const arrow = part(p, 0.4, 0.55);
  if (arrow > 0) {
    line(c, 146, 100, 146 + 22 * arrow, 100, COLOR.ai, 2);
    if (arrow === 1) { line(c, 168, 100, 162, 94, COLOR.ai); line(c, 168, 100, 162, 106, COLOR.ai); }
  }
  write(c, 'Short summary', 186, 58, arrow === 1 ? COLOR.text : COLOR.dim, 12);
  [104, 88, 60].forEach((width, i) => {
    const grow = part(p, 0.55 + i * 0.1, 0.65 + i * 0.1);
    if (grow > 0) line(c, 188, 80 + i * 18, 188 + width * grow, 80 + i * 18, COLOR.ai, 6);
  });
}

// name: function, length in seconds, and which moment to show as the still image
const MOTIONS = {
  decibels: { draw: decibels, seconds: 6, still: 1 },
  rag:      { draw: rag,      seconds: 6, still: 1 },
  cube:     { draw: cube,     seconds: 8, still: 0.09 },
  summary:  { draw: summary,  seconds: 5, still: 1 },
};

// ---------- the player ----------
// Plays on mouse hover, or with the button (touch and keyboard).
// Visitors who ask for reduced motion get no hover play, only the button.

function setupMotion(box) {
  const button = box.querySelector('button');
  const video = box.querySelector('video');       // for Blender or screen recordings
  const canvas = box.querySelector('canvas');
  const motion = MOTIONS[box.dataset.motion];
  if (!button || (!video && !(canvas && motion))) return;
  let frame = 0;

  function show(p) {
    const width = canvas.clientWidth;
    const sharp = window.devicePixelRatio || 1;
    canvas.width = width * sharp;
    canvas.height = width * sharp * 180 / 320;
    const c = canvas.getContext('2d');
    c.scale(canvas.width / 320, canvas.width / 320);
    c.fillStyle = COLOR.bg;
    c.fillRect(0, 0, 320, 180);
    motion.draw(c, p);
  }

  function setPlaying(on) {
    cancelAnimationFrame(frame);
    box.classList.toggle('is-playing', on);
    button.textContent = on ? 'Stop' : 'Play';
    if (video) { on ? video.play().catch(() => setPlaying(false)) : video.pause(); return; }
    if (!on) { show(motion.still); return; }
    const start = performance.now();
    const next = (time) => {
      show((Math.max(0, time - start) / 1000 / motion.seconds) % 1);
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  button.addEventListener('click', () => setPlaying(!box.classList.contains('is-playing')));
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !calm.matches) setPlaying(true); });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setPlaying(false); });
  if (canvas) {
    show(motion.still);
    window.addEventListener('resize', () => { if (!box.classList.contains('is-playing')) show(motion.still); });
  }
}

document.querySelectorAll('.motion').forEach(setupMotion);
