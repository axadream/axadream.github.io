// map.js: the map on Home. The page already contains the balls (links) and the lines (SVG),
// so it works without JavaScript. This file does two things:
//   1. a click on a ball fills the info card;
//   2. "Play the map" loads Three.js, draws the balls in 3D and makes them float and drag.
// Pressing Play is a clear wish for motion, so it also works when the system asks for less motion.

const box = document.getElementById('map-box');
if (box) setupMap(JSON.parse(document.getElementById('map-data').textContent));

function setupMap({ nodes, edges }) {
  const play = document.getElementById('map-play');
  const status = document.getElementById('map-status');
  const links = nodes.map((n) => document.getElementById('n-' + n.id));
  let scene = null;                       // set while the map is running

  // ---------- 1. the info card ----------
  const part = (name) => document.getElementById('map-' + name);
  function select(i) {
    const n = nodes[i];
    links.forEach((a, j) => a.classList.toggle('is-on', i === j));
    part('info').className = 'map-info k-' + n.track;
    part('kind').textContent = n.kind;
    part('title').textContent = n.title;
    part('text').textContent = n.text;
    part('link').textContent = n.link;
    part('link').href = n.href;
  }

  // ---------- 2. moving balls ----------
  // Each ball has a home, an offset (where the visitor dropped it), a position and a speed.
  const balls = nodes.map((n, i) => ({ ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0, phase: i * 1.7 }));
  let held = -1, moved = false, startX = 0, startY = 0, pointer = { x: 0, y: 0 };
  let frame = 0, last = 0;

  const size = () => ({ w: box.clientWidth, h: box.clientHeight });
  const home = (i) => ({ x: (nodes[i].x / 100) * size().w, y: (nodes[i].y / 100) * size().h });
  const keep = (v, max) => Math.min(max - 22, Math.max(22, v));     // stay inside the box

  function step(time) {
    const dt = Math.min(0.033, (time - last) / 1000 || 0.016);      // seconds since the last frame
    last = time;
    const { w, h } = size();
    balls.forEach((b, i) => {
      if (i === held && moved) {                                    // in the visitor's hand
        const at = home(i);
        b.x = keep(pointer.x, w); b.y = keep(pointer.y, h);
        b.ox = b.x - at.x; b.oy = b.y - at.y; b.vx = b.vy = 0;
        return;
      }
      const at = home(i), t = time / 1000;
      let tx = at.x + b.ox + 9 * Math.sin(t * 0.7 + b.phase);       // slow floating
      let ty = at.y + b.oy + 9 * Math.cos(t * 0.55 + b.phase * 1.3);
      if (held >= 0 && moved && edges.some(([p, q]) => (p === held && q === i) || (q === held && p === i))) {
        tx += 0.25 * (pointer.x - b.x); ty += 0.25 * (pointer.y - b.y);   // neighbours follow a little
      }
      b.vx += ((tx - b.x) * 40 - b.vx * 9) * dt;                    // a spring with some friction
      b.vy += ((ty - b.y) * 40 - b.vy * 9) * dt;
      b.x = keep(b.x + b.vx * dt, w); b.y = keep(b.y + b.vy * dt, h);
    });
    links.forEach((a, i) => {                                       // the link follows its ball
      const at = home(i);
      a.style.translate = `${balls[i].x - at.x}px ${balls[i].y - at.y}px`;
    });
    scene.draw(balls, w, h, time / 1000);
    frame = requestAnimationFrame(step);
  }

  function resumeOrPause() {
    cancelAnimationFrame(frame);
    if (scene && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(step); }
  }

  async function start() {
    play.disabled = true;
    status.textContent = 'Loading…';
    try {
      const THREE = await import('../../vendor/three.module.min.js'); /* user-action-load */
      scene = createScene(THREE, box, nodes, edges, stop);
      balls.forEach((b, i) => { const at = home(i); Object.assign(b, { ox: 0, oy: 0, x: at.x, y: at.y, vx: 0, vy: 0 }); });
      box.classList.add('is-running');
      play.textContent = 'Stop';
      status.textContent = 'Drag a ball in any direction.';
      resumeOrPause();
    } catch (e) {
      status.textContent = '3D could not start in this browser. You can still click the balls.';
    }
    play.disabled = false;
  }

  function stop() {
    if (!scene) return;
    cancelAnimationFrame(frame);
    scene.remove();
    scene = null;
    held = -1;
    box.classList.remove('is-running');
    links.forEach((a) => { a.style.translate = ''; });
    play.textContent = 'Play the map';
    status.textContent = '';
  }

  play.addEventListener('click', () => (scene ? stop() : start()));
  document.addEventListener('visibilitychange', resumeOrPause);
  addEventListener('pagehide', stop);

  // Mouse, pen and finger all send pointer events, so one set of handlers is enough.
  const place = (e) => { const r = box.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; };
  links.forEach((a, i) => {
    a.addEventListener('click', (e) => { e.preventDefault(); if (!moved) select(i); moved = false; });
    a.addEventListener('pointerdown', (e) => {
      moved = false;
      if (!scene || e.button !== 0) return;
      held = i; startX = e.clientX; startY = e.clientY;
      place(e);
      a.setPointerCapture(e.pointerId);
    });
    a.addEventListener('pointermove', (e) => {
      if (held !== i) return;
      place(e);
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) moved = true;   // a drag, not a click
    });
    for (const end of ['pointerup', 'pointercancel']) a.addEventListener(end, () => { held = -1; });
  });
}

// Everything that needs Three.js. One unit in the scene is one pixel on the page.
function createScene(THREE, box, nodes, edges, onLost) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  box.prepend(canvas);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { canvas.remove(); throw e; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  canvas.addEventListener('webglcontextlost', onLost);
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -500, 500);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const lamp = new THREE.DirectionalLight(0xffffff, 2.6);
  lamp.position.set(-1, 1.4, 2);
  scene.add(lamp);

  const colour = (n) => new THREE.Color(getComputedStyle(box).getPropertyValue('--t-' + n.track).trim());
  const ball = new THREE.SphereGeometry(1, 32, 24), ring = new THREE.TorusGeometry(1, 0.14, 12, 40);
  const meshes = nodes.map((n) => {       // a ring means "coming next", a full ball means "it exists"
    const material = new THREE.MeshStandardMaterial({ color: colour(n), roughness: 0.45, emissive: colour(n), emissiveIntensity: 0.25 });
    const mesh = new THREE.Mesh(n.planned ? ring : ball, material);
    scene.add(mesh);
    return mesh;
  });
  const points = new THREE.BufferAttribute(new Float32Array(edges.length * 6), 3);
  const geometry = new THREE.BufferGeometry().setAttribute('position', points);
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x3f6f6b }));
  lines.frustumCulled = false;
  scene.add(lines);
  let width = 0, height = 0;

  return {
    draw(balls, w, h, t) {
      if (w !== width || h !== height) {
        width = w; height = h;
        renderer.setSize(w, h, false);
        camera.right = w; camera.bottom = -h;
        camera.updateProjectionMatrix();
      }
      meshes.forEach((mesh, i) => {
        const depth = Math.sin(t * 0.6 + balls[i].phase);            // -1 is far, 1 is near
        mesh.position.set(balls[i].x, -balls[i].y, depth * 60);
        mesh.scale.setScalar((nodes[i].big ? 15 : 9) * (1 + depth * 0.14));
        if (nodes[i].planned) mesh.rotation.set(0.6 * Math.sin(t * 0.8 + i), 0.7 * Math.sin(t * 0.6 + i), 0);
      });
      edges.forEach(([a, b], e) => {
        points.setXYZ(e * 2, balls[a].x, -balls[a].y, -100);
        points.setXYZ(e * 2 + 1, balls[b].x, -balls[b].y, -100);
      });
      points.needsUpdate = true;
      renderer.render(scene, camera);
    },
    remove() {
      canvas.removeEventListener('webglcontextlost', onLost);
      meshes.forEach((m) => m.material.dispose());
      [ball, ring, geometry, lines.material].forEach((o) => o.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
