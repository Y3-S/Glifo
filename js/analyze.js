/* Glifo — analisi dei glifi condivisa.
   Usata dal build (indice Google Fonts) e dall'app (font caricati).
   analyzeFont(buffer) -> { name, feat, sig, ot } */
(function (G) {
  'use strict';
  const FS = 120, CW = 340, CH = 320, BASE = 220, X0 = 70;
  const SIG_GLYPHS = 'aegRksQy', SIG_N = 12;
  let cv, cx, uid = 0;

  function ctx() {
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
      cx = cv.getContext('2d', { willReadFrequently: true });
    }
    return cx;
  }

  // ---------- rendering ----------
  function glyph(fam, ch) {
    const c = ctx();
    c.clearRect(0, 0, CW, CH);
    c.font = `${FS}px "${fam}"`;
    c.fillStyle = '#000';
    c.textBaseline = 'alphabetic';
    c.fillText(ch, X0, BASE);
    const d = c.getImageData(0, 0, CW, CH).data;
    let x0 = CW, y0 = CH, x1 = -1, y1 = -1;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      if (d[(y * CW + x) * 4 + 3] > 110) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      m[y * w + x] = d[((y + y0) * CW + x + x0) * 4 + 3] > 110 ? 1 : 0;
    return { w, h, m, top: BASE - y0, bot: BASE - y1, base: BASE - y0, left: x0 - X0 };
  }

  // connected components; val=1 ink (8-conn), val=0 background (4-conn)
  function comps(g, val) {
    const { w, h, m } = g, N = w * h, lab = new Int32Array(N).fill(-1), q = new Int32Array(N), out = [];
    const nb = val ? [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] : [[1,0],[-1,0],[0,1],[0,-1]];
    for (let s = 0; s < N; s++) {
      if (m[s] !== val || lab[s] >= 0) continue;
      let qh = 0, qt = 0; q[qt++] = s; lab[s] = out.length;
      let n = 0, minx = w, maxx = 0, miny = h, maxy = 0, sx = 0, sy = 0, edge = false;
      while (qh < qt) {
        const i = q[qh++], x = i % w, y = (i / w) | 0;
        n++; sx += x; sy += y;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        for (const [dx, dy] of nb) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (m[j] === val && lab[j] < 0) { lab[j] = lab[s]; q[qt++] = j; }
        }
      }
      out.push({ n, minx, maxx, miny, maxy, cx: sx / n, cy: sy / n, edge, bw: maxx - minx + 1, bh: maxy - miny + 1 });
    }
    return out;
  }
  const minArea = g => Math.max(12, g.w * g.h * 0.004);
  const holes = g => comps(g, 0).filter(c => !c.edge && c.n > minArea(g)).sort((a, b) => b.n - a.n);
  const inks = g => comps(g, 1).filter(c => c.n > minArea(g)).sort((a, b) => b.n - a.n);

  function runs(g, y) { // horizontal runs in row y: [start,end]
    const r = []; let s = -1;
    for (let x = 0; x <= g.w; x++) {
      const v = x < g.w ? g.m[y * g.w + x] : 0;
      if (v && s < 0) s = x; else if (!v && s >= 0) { r.push([s, x - 1]); s = -1; }
    }
    return r;
  }
  function vruns(g, x) {
    const r = []; let s = -1;
    for (let y = 0; y <= g.h; y++) {
      const v = y < g.h ? g.m[y * g.w + x] : 0;
      if (v && s < 0) s = y; else if (!v && s >= 0) { r.push([s, y - 1]); s = -1; }
    }
    return r;
  }
  const rowExt = (g, y) => { const r = runs(g, y); return r.length ? [r[0][0], r[r.length - 1][1]] : null; };
  function stem(g, fy) { // longest run around a fractional height
    let best = null;
    for (const f of [fy, fy - 0.05, fy + 0.05]) {
      const y = Math.max(0, Math.min(g.h - 1, Math.round(g.h * f)));
      for (const r of runs(g, y)) if (!best || r[1] - r[0] > best[1] - best[0]) best = r;
    }
    return best ? { l: best[0], r: best[1], w: best[1] - best[0] + 1 } : null;
  }
  function median(a) { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; }
  function stemMedian(g, f0, f1) { // median stroke width (shortest runs) over a band
    const ws = [];
    for (let y = Math.round(g.h * f0); y < Math.round(g.h * f1); y++) for (const r of runs(g, y)) ws.push(r[1] - r[0] + 1);
    return median(ws);
  }

  // ---------- classifiers ----------
  function zeroForm(g) {
    const H = holes(g), I = inks(g);
    if (H.length >= 2) {
      const [a, b] = H, dx = Math.abs(a.cx - b.cx) / g.w, dy = Math.abs(a.cy - b.cy) / g.h;
      return (dx > 0.08 && dy > 0.08) ? 'slashed' : 'barred';
    }
    if (I.length >= 2) {
      const c = I[1], asp = Math.max(c.bw, c.bh) / Math.max(1, Math.min(c.bw, c.bh));
      return asp > 2.2 ? 'slashed' : 'dotted';
    }
    if (H.length === 1) {
      const fill = H[0].n / (H[0].bw * H[0].bh);
      return fill < 0.62 ? 'other' : 'plain';
    }
    return 'other';
  }

  function lForm(g) {
    if (holes(g).length) return 'loop';
    const s = stem(g, 0.5); if (!s) return 'other';
    let er = 0, el = 0, tl = 0, tr = 0;
    for (let y = Math.round(g.h * 0.86); y < g.h; y++) { const e = rowExt(g, y); if (e) { er = Math.max(er, e[1] - s.r); el = Math.max(el, s.l - e[0]); } }
    for (let y = 0; y < Math.round(g.h * 0.14); y++) { const e = rowExt(g, y); if (e) { tl = Math.max(tl, s.l - e[0]); tr = Math.max(tr, e[1] - s.r); } }
    const k = s.w;
    if (el > 0.4 * k && er > 0.4 * k) return 'serif';
    if (er > 0.55 * k) return 'tail';
    if (el > 0.55 * k) return 'other';
    if (tl > 0.45 * k || tr > 0.45 * k) return 'flag';
    // stem curvature: centre line drift
    const c1 = stem(g, 0.25), c2 = stem(g, 0.75);
    if (c1 && c2 && Math.abs((c1.l + c1.r) - (c2.l + c2.r)) / 2 > 0.6 * k) return 'curved';
    return 'plain';
  }

  function capIForm(g) {
    const s = stem(g, 0.5); if (!s) return 'other';
    let t = 0, b = 0;
    for (let y = 0; y < Math.max(2, g.h * 0.08); y++) { const e = rowExt(g, y); if (e) t = Math.max(t, e[1] - e[0] + 1); }
    for (let y = Math.round(g.h * 0.92); y < g.h; y++) { const e = rowExt(g, y); if (e) b = Math.max(b, e[1] - e[0] + 1); }
    return (t > 1.7 * s.w || b > 1.7 * s.w) ? 'serif' : 'plain';
  }

  function serifKind(g) { // on capital I
    const s = stem(g, 0.5); if (!s) return null;
    if (capIForm(g) === 'plain') return 'none';
    let rows = 0;
    for (let y = g.h - 1; y > g.h * 0.6; y--) { const e = rowExt(g, y); if (e && e[1] - e[0] + 1 > 1.45 * s.w) rows++; else break; }
    const t = rows / s.w;
    if (t < 0.4) return 'hair';
    if (t > 0.95) return 'slab';
    return 'regular';
  }

  function oneForm(g) {
    const s = stem(g, 0.55); if (!s) return { flag: null, base: null };
    let base = false, flag = false;
    for (let y = Math.round(g.h * 0.93); y < g.h; y++) { const e = rowExt(g, y); if (e && e[1] - e[0] + 1 > 2.0 * s.w) base = true; }
    for (let y = 0; y < Math.round(g.h * 0.4); y++) { const e = rowExt(g, y); if (e && e[0] < s.l - 0.5 * s.w) flag = true; }
    return { flag, base };
  }

  function sevenBar(g) {
    let mx = 0;
    for (let y = Math.round(g.h * 0.38); y < Math.round(g.h * 0.72); y++) for (const r of runs(g, y)) mx = Math.max(mx, r[1] - r[0] + 1);
    const diag = stemMedian(g, 0.78, 0.95) || 1;
    return mx > 0.45 * g.w && mx > 2.4 * diag;
  }

  function aForm(g) {
    const H = holes(g); if (!H.length) return 'other';
    return H[0].miny / g.h > 0.3 ? 'double' : 'single';
  }
  function gForm(g) {
    const H = holes(g); if (!H.length) return 'other';
    if (H.length >= 2 && H[1].n > g.w * g.h * 0.012) return 'double';
    return 'single';
  }
  function yForm(g) {
    if (holes(g).length) return 'loop';
    const baseRow = g.top, desc = g.h - baseRow;
    if (desc < 8) return 'other';
    const sw = stemMedian(g, 0.2, 0.5) || 4;
    const L = y => { const e = rowExt(g, Math.min(g.h - 1, Math.round(y))); return e ? e[0] : null; };
    const r1 = baseRow + 0.15 * desc, r2 = baseRow + 0.5 * desc, rb = g.h - 2;
    const l1 = L(r1), l2 = L(r2), lb = L(rb);
    if (l1 == null || l2 == null || lb == null) return 'other';
    const pred = l1 + (l2 - l1) / (r2 - r1) * (rb - r1);
    return lb < pred - 0.7 * sw ? 'curved' : 'straight';
  }
  function tForm(g) {
    const s = stem(g, 0.55); if (!s) return 'other';
    let er = 0;
    for (let y = Math.round(g.h * 0.85); y < g.h; y++) { const e = rowExt(g, y); if (e) er = Math.max(er, e[1] - s.r); }
    return er > 0.6 * s.w ? 'hook' : 'straight';
  }
  function holeFill(g) { const H = holes(g); return H.length ? H[0].n / (H[0].bw * H[0].bh) : 0; }
  function qForm(gQ, gO) {
    const I = inks(gQ);
    if (I.length >= 2) return 'detached';
    if (holes(gQ).length >= 2) return 'crossing';
    const fq = holeFill(gQ), fo = holeFill(gO);
    if (fo && fq / fo < 0.9) return 'crossing';
    return 'attached';
  }
  function dollarForm(g) {
    const n = Math.max(2, Math.round(g.h * 0.05)); let cnt = 0, narrow = true;
    for (let y = 0; y < n; y++) { const r = runs(g, y); cnt = Math.max(cnt, r.length); for (const x of r) if (x[1] - x[0] + 1 > 0.3 * g.w) narrow = false; }
    if (!narrow) return 'none';
    return cnt >= 2 ? 'double' : 'single';
  }
  function tittle(g) {
    const I = inks(g); if (I.length < 2) return 'none';
    const d = I.slice(1).sort((a, b) => a.cy - b.cy)[0], f = d.n / (d.bw * d.bh);
    if (f > 0.9) return 'square';
    if (f > 0.7) return 'round';
    return 'other';
  }
  function apertureC(g) {
    const x = Math.round(g.w * 0.88), r = vruns(g, Math.min(g.w - 1, x));
    if (r.length >= 2) return (r[r.length - 1][0] - r[0][1]) / g.h;
    return r.length ? 0.15 : 1;
  }
  function contrastO(g) {
    const yr = runs(g, Math.round(g.h / 2)), xr = vruns(g, Math.round(g.w / 2));
    if (!yr.length || !xr.length) return null;
    const thick = Math.max(yr[0][1] - yr[0][0] + 1, yr[yr.length - 1][1] - yr[yr.length - 1][0] + 1);
    const thin = Math.min(xr[0][1] - xr[0][0] + 1, xr[xr.length - 1][1] - xr[xr.length - 1][0] + 1);
    return Math.max(0, Math.min(1, 1 - thin / thick));
  }

  function signature(gs) {
    const bytes = new Uint8Array(SIG_GLYPHS.length * SIG_N * SIG_N / 2);
    let k = 0;
    gs.forEach(g => {
      const cells = new Array(SIG_N * SIG_N).fill(0);
      if (g) {
        const s = Math.max(g.w, g.h), ox = (s - g.w) / 2, oy = (s - g.h) / 2;
        const cnt = new Array(SIG_N * SIG_N).fill(0);
        for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
          const cxi = Math.min(SIG_N - 1, Math.floor((x + ox) / s * SIG_N)), cyi = Math.min(SIG_N - 1, Math.floor((y + oy) / s * SIG_N));
          const i = cyi * SIG_N + cxi; cnt[i]++; cells[i] += g.m[y * g.w + x];
        }
        const area = (s / SIG_N) ** 2;
        for (let i = 0; i < cells.length; i++) cells[i] = Math.min(15, Math.round(cells[i] / area * 15));
      }
      for (let i = 0; i < cells.length; i += 2) bytes[k++] = (cells[i] << 4) | cells[i + 1];
    });
    let s = ''; for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }

  // ---------- OpenType info ----------
  const SCRIPT_TESTS = {
    'latin': 'AZaz', 'latin-ext': 'ĄČŁőŞ', 'vietnamese': 'ươạế', 'cyrillic': 'ЖдЯ', 'cyrillic-ext': 'ҐЄ', 'greek': 'Ωλπ',
    'hebrew': 'אש', 'arabic': 'بس', 'devanagari': 'कख', 'thai': 'กข', 'japanese': 'あア', 'korean': '가한',
    'chinese-simplified': '这们', 'armenian': 'Աա', 'georgian': 'აბ', 'bengali': 'কখ', 'tamil': 'கங', 'math': '∑∫√', 'symbols': '←✓★'
  };
  function otInfo(buf) {
    const res = { feats: [], axes: [], subsets: [], name: null, glyphs: 0, mono: null, weightClass: null };
    if (!G.opentype) return res;
    let f;
    try { f = G.opentype.parse(buf); } catch (e) { return res; }
    try {
      const nm = f.names || {};
      const pick = o => o && (o.en || Object.values(o)[0]);
      res.name = pick(nm.preferredFamily) || pick(nm.fontFamily) || null;
      res.style = pick(nm.preferredSubfamily) || pick(nm.fontSubfamily) || null;
      res.designer = pick(nm.designer) || pick(nm.manufacturer) || null;
      res.glyphs = f.numGlyphs || 0;
      const os2 = f.tables.os2; if (os2) res.weightClass = os2.usWeightClass;
      if (f.tables.post) res.mono = !!f.tables.post.isFixedPitch;
      const tags = new Set();
      for (const t of ['gsub', 'gpos']) { const tb = f.tables[t]; if (tb && tb.features) for (const ft of tb.features) tags.add(ft.tag); }
      res.feats = [...tags].sort();
      if (f.tables.fvar) res.axes = f.tables.fvar.axes.map(a => [a.tag, a.minValue, a.maxValue]);
      const cmap = f.tables.cmap && f.tables.cmap.glyphIndexMap;
      if (cmap) for (const [k, v] of Object.entries(SCRIPT_TESTS)) if ([...v].every(ch => cmap[ch.codePointAt(0)])) res.subsets.push(k);
      res.has = ch => cmap ? !!cmap[ch.codePointAt(0)] : null;
    } catch (e) { /* partial info is fine */ }
    return res;
  }

  // ---------- main ----------
  function hasGlyph(fam, ch, ot) {
    if (ot && ot.has) { const v = ot.has(ch); if (v !== null) return v; }
    const c = ctx();
    c.font = `40px "${fam}", monospace`; const a = c.measureText(ch).width;
    c.font = `40px "${fam}", serif`; const b = c.measureText(ch).width;
    return Math.abs(a - b) < 0.01;
  }

  async function analyzeFont(buf, opts = {}) {
    const ot = opts.skipOT ? { subsets: [], feats: [], axes: [] } : otInfo(buf);
    const fam = '__glifo' + (++uid);
    const face = new FontFace(fam, buf);
    await face.load();
    document.fonts.add(face);
    try {
      const feat = analyzeLoaded(fam, ot);
      const out = { name: ot.name, style: ot.style, designer: ot.designer, feat: feat.feat, sig: feat.sig, ot: {
        feats: ot.feats, axes: ot.axes, subsets: ot.subsets, glyphs: ot.glyphs, weightClass: ot.weightClass } };
      return out;
    } finally { document.fonts.delete(face); }
  }

  function analyzeLoaded(fam, ot) {
    const need = 'aegRksQyHIOx0l1nod';
    const latin = [...'aHOxno'].every(ch => hasGlyph(fam, ch, ot));
    const f = {};
    if (!latin) return { feat: { latin: false }, sig: null };
    const g = {};
    for (const ch of new Set([...need, ...'47$it'])) g[ch] = hasGlyph(fam, ch, ot) ? glyph(fam, ch) : null;
    const c = ctx();
    c.font = `${FS}px "${fam}"`;
    const adv = ch => c.measureText(ch).width;

    // digits
    if (g['0']) { f.zero = zeroForm(g['0']); if (g.O) f.zO = +(g['0'].w / g.O.w).toFixed(3); }
    if (g['1']) { const o = oneForm(g['1']); f.oneFlag = o.flag; f.oneBase = o.base; }
    if (g['4']) f.four = holes(g['4']).length ? 'closed' : 'open';
    if (g['7']) f.seven = sevenBar(g['7']);
    if (g['0'] && g.H) f.numStyle = g['0'].h / g.H.h < 0.86 ? 'oldstyle' : 'lining';
    if ([...'0123456789'].every(ch => hasGlyph(fam, ch, ot))) {
      const ws = [...'0123456789'].map(adv), mn = Math.min(...ws), mx = Math.max(...ws);
      f.tabular = (mx - mn) / mx < 0.01;
    }
    if (g.$) f.dollar = dollarForm(g.$);
    // letters
    if (g.l) f.l = lForm(g.l);
    if (g.I) { f.I = capIForm(g.I); f.serif = serifKind(g.I); }
    if (g.a) f.a = aForm(g.a);
    if (g.g) f.g = gForm(g.g);
    if (g.y) f.y = yForm(g.y);
    if (g.t) f.t = tForm(g.t);
    if (g.Q && g.O) f.Q = qForm(g.Q, g.O);
    if (g.i) f.dot = tittle(g.i);
    // structure
    if (g.x && g.H) f.xh = +(g.x.h / g.H.h).toFixed(3);
    if (g.d && g.x) f.asc = +(g.d.top / g.x.top).toFixed(3);
    if (g.n && g.x) {
      const s = stemMedian(g.n, 0.45, 0.75);
      f.wt = +(s / g.x.h).toFixed(3);
    }
    if (g.o) { const ct = contrastO(g.o); if (ct != null) f.ct = +ct.toFixed(3); f.round = +(g.o.w / g.o.h).toFixed(3); }
    if (g.x && g.H) f.wd = +((adv('n') / g.x.h + adv('H') / g.H.h) / 2).toFixed(3);
    const gc = hasGlyph(fam, 'c', ot) ? glyph(fam, 'c') : null;
    if (gc) f.ap = +apertureC(gc).toFixed(3);
    f.mono = Math.abs(adv('i') - adv('M')) < 0.5 && Math.abs(adv('l') - adv('W')) < 0.5;
    f.latin = true;
    // decorative / textured / outline / stencil / guide-line fonts: glyph data unreliable
    const ni = x => x ? inks(x).length : 1, nh = x => x ? holes(x).length : 0;
    const guides = g.x && g.o && g.x.w > 1.3 * adv('x') + 3 && g.o.w > 1.3 * adv('o') + 3;
    if (ni(g.o) > 1 || ni(g.I) > 1 || ni(g.l) > 1 || nh(g.I) >= 2 || nh(g.o) >= 3 || guides) f.decor = true;
    const sig = signature([...'aegRksQy'].map(ch => g[ch]));
    return { feat: f, sig };
  }

  G.GlifoAnalyze = { analyzeFont, otInfo, SIG_GLYPHS, SIG_N };
})(window);
