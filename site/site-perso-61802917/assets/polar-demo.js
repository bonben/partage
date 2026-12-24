// Small forward error correction simulation for the homepage, computed in the browser:
// image -> polar code (N = 1024, K = 512) -> BPSK over a Gaussian channel -> successive cancellation decoding.
(() => {
  const demo = document.getElementById('polar-demo');
  if (!demo) return;
  const N = 1024, K = 512, LOG = 10, W = 128, H = 64, FRAMES = (W * H) / K;
  const slider = demo.querySelector('input');
  const label = demo.querySelector('output');
  const curve = demo.querySelector('.ber-curve');
  const dots = demo.querySelector('.ber-dots');
  const cursor = demo.querySelector('.ber-cursor');
  const status = demo.querySelector('.polar-status');
  const views = [...demo.querySelectorAll('canvas')].map((canvas) => {
    canvas.width = W;
    canvas.height = H;
    const context = canvas.getContext('2d');
    return { context, image: context.createImageData(W, H) };
  });

  // Information positions: the K most reliable channels, ranked by polarization weight
  const weight = Array.from({ length: N }, (_, i) => {
    let w = 0;
    for (let b = 0; b < LOG; b++) if ((i >> b) & 1) w += 2 ** (b / 4);
    return w;
  });
  const info = weight.map((_, i) => i).sort((a, b) => weight[b] - weight[a]).slice(0, K).sort((a, b) => a - b);
  const frozen = new Uint8Array(N).fill(1);
  for (const i of info) frozen[i] = 0;

  function encode(x) {
    for (let half = 1; half < N; half *= 2)
      for (let i = 0; i < N; i += 2 * half) for (let j = i; j < i + half; j++) x[j] ^= x[j + half];
  }

  // Successive cancellation on the code tree; llr[d] holds the beliefs at a node of size N >> d
  const llr = Array.from({ length: LOG + 1 }, (_, d) => new Float32Array(N >> d));
  const sums = new Uint8Array(N), decided = new Uint8Array(N);
  function decodeNode(depth, start) {
    const size = N >> depth, l = llr[depth];
    if (size === 1) {
      sums[start] = decided[start] = frozen[start] ? 0 : +(l[0] < 0);
      return;
    }
    const half = size / 2, child = llr[depth + 1];
    for (let i = 0; i < half; i++) {
      const a = l[i], b = l[i + half], m = Math.min(Math.abs(a), Math.abs(b));
      child[i] = a < 0 !== b < 0 ? -m : m;
    }
    decodeNode(depth + 1, start);
    for (let i = 0; i < half; i++) child[i] = l[i + half] + (sums[start + i] ? -l[i] : l[i]);
    decodeNode(depth + 1, start + half);
    for (let i = start; i < start + half; i++) sums[i] ^= sums[i + half];
  }

  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  const word = new Uint8Array(N);
  // Sends K bits through the coded chain, returns the number of wrong bits
  function transmit(bits, offset, result, ebn0) {
    const sigma = Math.sqrt(1 / (2 * (K / N) * 10 ** (ebn0 / 10)));
    word.fill(0);
    for (let k = 0; k < K; k++) word[info[k]] = bits[offset + k];
    encode(word);
    for (let i = 0; i < N; i++) llr[0][i] = (2 * (1 - 2 * word[i] + sigma * gauss())) / (sigma * sigma);
    decodeNode(0, 0);
    let errors = 0;
    for (let k = 0; k < K; k++) {
      result[offset + k] = decided[info[k]];
      errors += result[offset + k] ^ bits[offset + k];
    }
    return errors;
  }

  const source = new Uint8Array(W * H), received = new Uint8Array(W * H), decoded = new Uint8Array(W * H);
  function drawSource() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#fff';
    c.fillRect(0, 0, W, H);
    c.fillStyle = c.strokeStyle = '#000';
    c.font = '700 31px "DM Sans", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('AFF3CT', W / 2, 36, W - 10);
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 6; x <= W - 6; x++) c.lineTo(x, 51 + 6 * Math.sin(x / 5) * Math.sin(((x - 6) / (W - 12)) * Math.PI));
    c.stroke();
    const px = c.getImageData(0, 0, W, H).data;
    for (let i = 0; i < source.length; i++) source[i] = +(px[i * 4] < 140);
  }

  function paint(view, bits) {
    for (let i = 0; i < bits.length; i++) {
      const p = i * 4, wrong = bits[i] !== source[i];
      const color = wrong ? [214, 69, 65] : bits[i] ? [18, 60, 80] : [250, 252, 252];
      view.image.data.set(color, p);
      view.image.data[p + 3] = 255;
    }
    view.context.putImageData(view.image, 0, 0);
  }

  // Bit error rate chart: uncoded reference and points measured in the page
  const STEP = 0.25, MAX = 4, FLOOR = 1e-5;
  const X = (db) => 40 + (db / MAX) * 270;
  const Y = (ber) => 10 + (Math.log10(Math.max(ber, FLOOR)) / Math.log10(FLOOR)) * 130;
  const stats = Array.from({ length: MAX / STEP + 1 }, () => ({ bits: 0, errors: 0, frames: 0 }));
  function drawCurve() {
    let path = '', marks = '';
    stats.forEach(({ bits, errors, frames }, i) => {
      // At least five wrong frames, for a meaningful estimate
      if (frames < 5 || errors / bits < FLOOR) return;
      const x = X(i * STEP).toFixed(1), y = Y(errors / bits).toFixed(1);
      path += `${path ? 'L' : 'M'}${x} ${y}`;
      marks += `<circle cx="${x}" cy="${y}" r="3" />`;
    });
    curve.setAttribute('d', path);
    dots.innerHTML = marks;
  }

  let sweep = 0;
  function simulate() {
    const ebn0 = Number(slider.value);
    const sigma = Math.sqrt(1 / (2 * 10 ** (ebn0 / 10)));
    let raw = 0, coded = 0;
    for (let i = 0; i < source.length; i++) {
      received[i] = +(1 - 2 * source[i] + sigma * gauss() < 0);
      raw += received[i] ^ source[i];
    }
    for (let f = 0; f < FRAMES; f++) {
      const errors = transmit(source, f * K, decoded, ebn0);
      coded += errors;
      if (errors) stats[Math.round(ebn0 / STEP)].frames++;
    }
    paint(views[0], received);
    paint(views[1], decoded);
    const point = stats[Math.round(ebn0 / STEP)];
    point.bits += source.length;
    point.errors += coded;
    label.textContent = `${ebn0.toFixed(2)} dB`;
    cursor.setAttribute('transform', `translate(${X(ebn0)} 0)`);
    status.children[0].textContent = `${raw} wrong pixels`;
    status.children[1].textContent = coded ? `${coded} wrong pixels` : 'no error';
  }

  // Monte Carlo sweep in the background: a few frames at each noise level in turn
  const scratch = new Uint8Array(K);
  function measure(frames) {
    for (let f = 0; f < frames; f++) {
      sweep = (sweep + 1) % stats.length;
      const point = stats[sweep];
      const errors = transmit(source, 0, scratch, sweep * STEP);
      point.errors += errors;
      if (errors) point.frames++;
      point.bits += K;
    }
    drawCurve();
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false, timer = 0;
  const run = () => {
    clearInterval(timer);
    if (visible && !reduced.matches && !document.hidden) timer = setInterval(() => { simulate(); measure(34); }, 250);
  };
  slider.addEventListener('input', simulate);
  document.addEventListener('visibilitychange', run);
  reduced.addEventListener('change', run);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(demo);
  const init = () => { drawSource(); simulate(); measure(340); };
  init();
  document.fonts?.ready.then(init);
})();
