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

// MATH: the speed of a car from its skid marks. Speed grows with the square root of the length.
function skid(c, p) {
  const GRIP = 0.7;                       // dry road, a typical value
  const speed = (metres) => Math.sqrt(2 * GRIP * 9.81 * metres) * 3.6;   // in km/h
  const lane = (y, metres, now) => {      // one car sliding to a stop
    const x = 24 + now * metres * 3.2;    // 3.2 pixels for each metre
    line(c, 24, y + 12, 300, y + 12, COLOR.line, 1);
    if (now > 0) {
      line(c, 24, y + 8, x, y + 8, COLOR.math, 3);
      c.fillStyle = COLOR.text;           // the car: body, roof, wheels
      c.fillRect(x, y - 4, 34, 10);
      c.fillRect(x + 8, y - 11, 16, 8);
      c.fillStyle = COLOR.dim;
      for (const wheel of [8, 26]) { c.beginPath(); c.arc(x + wheel, y + 8, 4, 0, Math.PI * 2); c.fill(); }
    }
    if (now === 1) write(c, `${metres} m of marks: ${Math.round(speed(metres))} km/h`, 24, y - 18, COLOR.text, 13);
  };
  lane(50, 15, part(p, 0.05, 0.3));
  lane(116, 60, part(p, 0.35, 0.75));
  if (p > 0.82) write(c, '4 \u00d7 longer marks, only 2 \u00d7 the speed', 160, 162, COLOR.math, 14, 'center');
}

// name: function, length in seconds, and which moment to show as the still image
const MOTIONS = {
  decibels: { draw: decibels, seconds: 6, still: 1 },
  skid:     { draw: skid,     seconds: 7, still: 1 },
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
