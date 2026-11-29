// Segmentation helpers: build soft alpha masks from photos at load time.
// Works on a Uint8 mask (0/1) of size w*h.
const Seg = (() => {
  function boxCount(m, w, h, r) {
    // integral image -> count of ones in (2r+1)^2 box
    const I = new Uint32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += m[y * w + x];
        I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
      }
    }
    const out = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        out[y * w + x] = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      }
    }
    return out;
  }
  // morphological ops with square structuring element via box counts
  function erode(m, w, h, r) {
    const c = boxCount(m, w, h, r), full = (2 * r + 1) ** 2, o = new Uint8Array(w * h);
    for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { const i = y * w + x; o[i] = c[i] >= full ? 1 : 0; }
    return o;
  }
  function dilate(m, w, h, r) {
    const c = boxCount(m, w, h, r), o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = c[i] > 0 ? 1 : 0;
    return o;
  }
  const open = (m, w, h, r) => dilate(erode(m, w, h, r), w, h, r);
  const close = (m, w, h, r) => erode(dilate(m, w, h, r), w, h, r);
  function largest(m, w, h, seedTest) {
    const lab = new Int32Array(w * h), stack = new Int32Array(w * h);
    let best = 0, bestSize = 0, id = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue;
      id++; let sp = 0, size = 0, ok = false; stack[sp++] = s; lab[s] = id;
      while (sp) {
        const i = stack[--sp]; size++;
        if (seedTest && seedTest(i % w, (i / w) | 0)) ok = true;
        const x = i % w, y = (i / w) | 0;
        if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack[sp++] = i - 1; }
        if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack[sp++] = i + 1; }
        if (y > 0 && m[i - w] && !lab[i - w]) { lab[i - w] = id; stack[sp++] = i - w; }
        if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = id; stack[sp++] = i + w; }
      }
      if ((!seedTest || ok) && size > bestSize) { bestSize = size; best = id; }
    }
    const o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = lab[i] === best ? 1 : 0;
    return o;
  }
  function fillHoles(m, w, h) {
    // flood background from border; anything not reached is inside
    const inv = new Uint8Array(w * h);
    for (let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
    const bg = largest(inv, w, h, (x, y) => x === 0 || y === 0 || x === w - 1 || y === h - 1);
    const o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = bg[i] ? 0 : 1;
    return o;
  }
  function blur(m, w, h, r) {
    // box blur x2 -> soft float alpha 0..1
    let a = Float32Array.from(m);
    for (let pass = 0; pass < 2; pass++) {
      const b = new Float32Array(w * h), n = 2 * r + 1;
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) { b[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
      const c = new Float32Array(w * h);
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) { c[y * w + x] = s / n; s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
      a = c;
    }
    return a;
  }
  function pixels(img, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  }
  // Black cat on a gingham sheet: dark pixels, then remove the small dark checks by opening.
  function catMask(img, w, h) {
    // The sheet always has white checks within a few px; the cat (even its glossy
    // highlights) never does. So: cat = pixels with no bright pixel nearby.
    // In the cat's shadow the white checks get dim, so also treat strong local
    // contrast (checkerboard) as "sheet".
    const d = pixels(img, w, h), L = new Float32Array(w * h), bright = new Uint8Array(w * h);
    for (let i = 0; i < L.length; i++) L[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2];
    const k = Math.max(2, Math.round(w * 0.009)), c = Math.max(2, Math.round(w * 0.005));
    const tex = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (L[i] > 150) bright[i] = 1;
      let lo = 255, hi = 0;
      for (let j = Math.max(0, y - c); j <= Math.min(h - 1, y + c); j++)
        for (let q = Math.max(0, x - c); q <= Math.min(w - 1, x + c); q++) { const v = L[j * w + q]; if (v < lo) lo = v; if (v > hi) hi = v; }
      tex[i] = hi - lo > 50 ? 1 : 0;
    }
    // checkerboard texture covers big areas densely; eyes / highlights are small -> opening removes them
    const sheet = erode(open(tex, w, h, 3 * c), w, h, c);
    // A: "no bright check nearby" keeps thin parts (ears, tail, paws) but also the shaded sheet
    let o = dilate(bright, w, h, k);
    for (let i = 0; i < o.length; i++) o[i] = o[i] ? 0 : 1;
    o = largest(o, w, h);
    o = dilate(o, w, h, k);          // grow back to the true edge
    o = close(o, w, h, k);
    // B: remove shaded checkerboard areas
    for (let i = 0; i < o.length; i++) if (sheet[i]) o[i] = 0;
    o = open(o, w, h, Math.max(1, c >> 1));
    o = largest(o, w, h);
    o = fillHoles(o, w, h);
    return o;
  }
  function polygon(pts, w, h, scale) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * scale, y * scale) : g.moveTo(x * scale, y * scale)); g.closePath(); g.fill();
    const P = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = P[4 * i + 3] > 127 ? 1 : 0;
    return m;
  }
  return { catMask, blur, erode, dilate, pixels, polygon, largest, fillHoles };
})();
