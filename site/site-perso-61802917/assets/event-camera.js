// Simulated event camera for the homepage: each pixel compares its log brightness with the last value it
// reported and fires an ON (red) or OFF (blue) event when the change exceeds a threshold.
// Moving the pointer moves the camera, so that the still background starts to produce events too.
(() => {
  const canvas = document.getElementById('event-camera');
  if (!canvas) return;
  const W = 320, H = 180, MARGIN = 14, THRESHOLD = 0.16;
  canvas.width = W * 2;
  canvas.height = H;
  const out = canvas.getContext('2d');
  const scene = document.createElement('canvas');
  scene.width = W;
  scene.height = H;
  const g = scene.getContext('2d', { willReadFrequently: true });
  const events = out.createImageData(W, H);
  const reference = new Float32Array(W * H);
  const trace = new Float32Array(W * H);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const camera = { x: 0, y: 0, tx: 0, ty: 0 };
  let ready = false, visible = false, frame = 0, last = 0, time = 0;

  const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const disc = (c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

  function car(x, y, s, body) {
    g.save();
    g.translate(x, y);
    g.scale(s, 1);
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(-34, 0); g.lineTo(-33, -11); g.lineTo(-20, -14); g.lineTo(-11, -25); g.lineTo(11, -25);
    g.lineTo(20, -14); g.lineTo(33, -10); g.lineTo(34, 0); g.closePath(); g.fill();
    g.fillStyle = '#26333a';
    g.beginPath(); g.moveTo(-15, -14); g.lineTo(-9, -22); g.lineTo(-1, -22); g.lineTo(-1, -14); g.fill();
    g.beginPath(); g.moveTo(2, -14); g.lineTo(2, -22); g.lineTo(9, -22); g.lineTo(15, -14); g.fill();
    for (const w of [-20, 20]) { disc('#15191c', w, 0, 7); disc('#9aa5aa', w, 0, 3); }
    g.restore();
  }

  function walker(x, y, t) {
    const a = Math.sin(t * 6) * 6;
    g.strokeStyle = '#1f2d3a';
    g.lineCap = 'round';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x, y - 17); g.lineTo(x + a, y); g.moveTo(x, y - 17); g.lineTo(x - a, y);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y - 30); g.lineTo(x - a, y - 19); g.moveTo(x, y - 30); g.lineTo(x + a, y - 19); g.stroke();
    rect('#c9573f', x - 4, y - 33, 8, 17);
    disc('#e2b594', x, y - 38, 4.5);
  }

  function drawScene(t) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    rect('#a9c4d2', 0, 0, W, H);
    g.translate(-camera.x, -camera.y);
    const L = -MARGIN, R = W + MARGIN * 2;
    rect('#8d9a92', L, 82, R, 24);
    rect('#c8b9a2', 18, 26, 62, 72); rect('#a88f7a', 96, 44, 48, 54); rect('#d6cfc2', 232, 32, 70, 66);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      rect('#4b5c66', 26 + i * 18, 34 + j * 19, 10, 11);
      rect('#5a6970', 240 + i * 21, 40 + j * 18, 12, 10);
    }
    rect('#5b4636', 186, 74, 5, 26); disc('#4c7a51', 188, 60, 19); disc('#5b8c5e', 178, 68, 11);
    rect('#b9bdb9', L, 98, R, 12); rect('#596369', L, 110, R, 56); rect('#b9bdb9', L, 166, R, 30);
    for (let x = -10; x < W + 20; x += 38) rect('#e8e6dc', x, 136, 20, 3);
    const span = W + 120;
    car(((t * 62) % span) - 60, 130, 1, '#d9a62e');
    car(W + 60 - ((t * 44 + 150) % span), 159, -1, '#e4e8ea');
    walker(((t * 17 + 90) % (W + 40)) - 20, 107, t);
  }

  function render(dt) {
    drawScene(time);
    const px = g.getImageData(0, 0, W, H).data;
    const fade = Math.exp(-dt / 0.07);
    for (let i = 0, p = 0; i < trace.length; i++, p += 4) {
      const level = Math.log(12 + 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2]);
      if (!ready) reference[i] = level;
      const change = level - reference[i];
      trace[i] *= fade;
      if (Math.abs(change) > THRESHOLD) { trace[i] = change > 0 ? 1 : -1; reference[i] = level; }
      const v = Math.abs(trace[i]), on = trace[i] > 0;
      events.data[p] = on ? 255 - 25 * v : 255 - 230 * v;
      events.data[p + 1] = 255 - 225 * v;
      events.data[p + 2] = on ? 255 - 215 * v : 255 - 10 * v;
      events.data[p + 3] = 255;
    }
    ready = true;
    out.drawImage(scene, 0, 0);
    out.putImageData(events, W, 0);
  }

  function tick(now) {
    frame = 0;
    if (!visible || reduced.matches) return;
    const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
    last = now;
    time += dt;
    camera.x += (camera.tx - camera.x) * Math.min(1, dt * 9);
    camera.y += (camera.ty - camera.y) * Math.min(1, dt * 9);
    render(dt);
    frame = requestAnimationFrame(tick);
  }

  function still() {
    for (let i = 0; i < 6; i++) { time += 0.03; render(0.03); }
  }

  time = 2.2;
  still();
  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    camera.tx = ((event.clientX - box.left) / box.width - 0.5) * 2 * MARGIN;
    camera.ty = ((event.clientY - box.top) / box.height - 0.5) * MARGIN;
  });
  const start = () => { if (visible && !frame && !reduced.matches) { last = 0; frame = requestAnimationFrame(tick); } };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); }).observe(canvas);
  reduced.addEventListener('change', start);
})();
