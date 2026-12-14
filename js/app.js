/* Glifo — app */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = id => `<svg class="i"><use href="#i-${id}"/></svg>`;
const nf = n => n.toLocaleString('it-IT');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ================= storage ================= */
const DB = {
  db: null,
  open() {
    return new Promise(res => {
      let r;
      try { r = indexedDB.open('glifo', 1); } catch (e) { return res(null); }
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('custom', { keyPath: 'id' }); };
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => res(null);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      if (!this.db) return res(undefined);
      try {
        const t = this.db.transaction(store, mode), q = fn(t.objectStore(store));
        t.oncomplete = () => res(q && q.result);
        t.onerror = () => rej(t.error);
      } catch (e) { rej(e); }
    });
  },
  get(k) { return this.tx('kv', 'readonly', s => s.get(k)).catch(() => undefined); },
  set(k, v) { return this.tx('kv', 'readwrite', s => s.put(v, k)).catch(() => toast('Salvataggio non riuscito')); },
  all() { return this.tx('custom', 'readonly', s => s.getAll()).catch(() => []); },
  put(o) { return this.tx('custom', 'readwrite', s => s.put(o)); },
  del(id) { return this.tx('custom', 'readwrite', s => s.delete(id)); }
};
const timers = {};
function persist(k) {
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => {
    const v = { fav: [...S.fav], cols: S.cols, notes: S.notes, saved: S.saved, over: S.over, compare: S.compare,
      prefs: S.prefs, filters: S.F, sort: S.sort }[k];
    DB.set(k, v);
  }, 250);
}

/* ================= state ================= */
const S = {
  fonts: [], byKey: new Map(), results: [], shown: 0,
  F: null, q: '', sort: 'name', simRef: null, simAlpha: 0.5, setFilter: null, favOnly: false,
  prefs: { text: '', preset: 'frase', size: 34, theme: 'auto', cmpText: 'Rag 0O 1lI ag', cmpSize: 44, cmpMode: 'side', ovA: null, ovB: null },
  fav: new Set(), cols: {}, notes: {}, saved: [], over: {}, compare: [],
  st: null, sigLoaded: false, openSecs: new Set(['Cifre', 'Lettere']), expand: {}, view: 'explore'
};

/* ================= vocab ================= */
const PRESETS = [
  ['frase', 'Frase', 'Quel vituperabile xenofobo zelante assaggia il whisky ed esclama: alleluja!'],
  ['ambigui', 'Ambigui', '0O o 1lI| rn m 5S 8B 2Z 6b 9g'],
  ['cifre', 'Cifre', '0123456789 €$%&@#'],
  ['alfabeto', 'Alfabeto', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz'],
  ['nome', 'Nome del font', null]
];
const CAT = [['sans', 'Sans serif'], ['serif', 'Serif'], ['display', 'Display'], ['hand', 'Scrittura a mano'], ['mono', 'Monospace']];
const SUBL = { latin: 'Latino', 'latin-ext': 'Latino esteso', vietnamese: 'Vietnamita', cyrillic: 'Cirillico', 'cyrillic-ext': 'Cirillico esteso',
  greek: 'Greco', 'greek-ext': 'Greco esteso', math: 'Matematica', symbols: 'Simboli', symbols2: 'Simboli 2', japanese: 'Giapponese', devanagari: 'Devanagari',
  hebrew: 'Ebraico', arabic: 'Arabo', korean: 'Coreano', thai: 'Thai', khmer: 'Khmer', telugu: 'Telugu', tamil: 'Tamil', 'chinese-traditional': 'Cinese tradizionale',
  'chinese-simplified': 'Cinese semplificato', 'chinese-hongkong': 'Cinese (Hong Kong)', gujarati: 'Gujarati', bengali: 'Bengalese', kannada: 'Kannada', gurmukhi: 'Gurmukhi',
  sinhala: 'Singalese', malayalam: 'Malayalam', emoji: 'Emoji', ethiopic: 'Etiope', lao: 'Lao', armenian: 'Armeno', georgian: 'Georgiano', oriya: 'Oriya', syriac: 'Siriaco',
  braille: 'Braille', cherokee: 'Cherokee', myanmar: 'Birmano', tifinagh: 'Tifinagh', music: 'Musica' };
const AXL = { wght: 'Peso (wght)', wdth: 'Larghezza (wdth)', opsz: 'Dimensione ottica (opsz)', slnt: 'Inclinazione (slnt)', ital: 'Corsivo (ital)', GRAD: 'Grado (GRAD)',
  CASL: 'Casual (CASL)', MONO: 'Mono (MONO)', SOFT: 'Morbidezza (SOFT)', WONK: 'Wonky (WONK)', CRSV: 'Corsivo (CRSV)', ROND: 'Arrotondamento (ROND)', FILL: 'Riempimento (FILL)' };
const FTL = { zero: 'Zero barrato alternativo', tnum: 'Cifre tabulari', pnum: 'Cifre proporzionali', onum: 'Cifre old-style', lnum: 'Cifre allineate', smcp: 'Maiuscoletto',
  c2sc: 'Maiuscole → maiuscoletto', liga: 'Legature standard', dlig: 'Legature discrezionali', hlig: 'Legature storiche', clig: 'Legature contestuali',
  calt: 'Alternative contestuali', salt: 'Alternative stilistiche', swsh: 'Svolazzi (swash)', frac: 'Frazioni', afrc: 'Frazioni alternative', sups: 'Apici', subs: 'Pedici',
  sinf: 'Inferiori scientifici', ordn: 'Ordinali', case: 'Forme per maiuscole', numr: 'Numeratori', dnom: 'Denominatori', cpsp: 'Spaziatura maiuscole',
  hist: 'Forme storiche', titl: 'Forme per titoli', ornm: 'Ornamenti', rclt: 'Alternative obbligatorie', unic: 'Unicase', pcap: 'Petite caps', c2pc: 'Maiuscole → petite caps' };
const FT_SKIP = new Set('vert vrt2 vkna fwid hwid pwid twid qwid palt halt vpal vhal jp78 jp83 jp90 jp04 nlck expt trad smpl hngl ljmo vjmo tjmo ruby pkna hkna vkrn'.split(' '));
const ftLabel = t => FTL[t] || (/^ss\d\d$/.test(t) ? 'Set stilistico ' + (+t.slice(2)) : /^cv\d\d$/.test(t) ? 'Variante carattere ' + (+t.slice(2)) : t);

const NUMK = ['xh', 'asc', 'wt', 'ct', 'wd', 'round', 'ap', 'zO'];
const CATK = ['zero', 'l', 'I', 'serif', 'a', 'g', 'y', 't', 'Q', 'dot', 'four', 'numStyle', 'dollar', 'seven', 'oneFlag', 'oneBase', 'mono'];

const nst = F => F.ax.some(a => a[0] === 'wght') ? '10' : (() => { const n = F.w.length + F.wi.length; return n >= 10 ? '10' : n >= 5 ? '5' : n >= 2 ? '2' : '1'; })();
const era = F => F.src === 'u' ? 'u' : F.y < 2015 ? 'a' : F.y < 2020 ? 'b' : F.y < 2023 ? 'c' : 'd';

const SECTIONS = [
  { t: 'Generale', g: [
    { k: 'src', l: 'Origine', type: 'multi', get: F => F.src, o: [['g', 'Google Fonts'], ['u', 'I miei font']] },
    { k: 'c', l: 'Categoria', type: 'multi', get: F => F.c, o: CAT },
    { k: 'serif', l: 'Grazie', type: 'multi', fk: 'serif', glyph: 'I', o: [['none', 'Senza grazie'], ['hair', 'Grazie sottili (filiformi)'], ['regular', 'Grazie classiche'], ['slab', 'Grazie squadrate (slab)']] },
    { k: 'mono', l: 'Monospace', type: 'tri', fk: 'mono', noDecor: true },
    { k: 'decor', l: 'Font decorativi', type: 'decor' }
  ] },
  { t: 'Cifre', g: [
    { k: 'zero', l: 'Zero', type: 'multi', fk: 'zero', glyph: '0', o: [['plain', 'Vuoto'], ['slashed', 'Barrato diagonale'], ['dotted', 'Con punto'], ['barred', 'Con barra dritta'], ['other', 'Altra forma']] },
    { k: 'zeroAlt', l: 'Zero barrato come alternativa OpenType', type: 'tri', get: F => F.ft.includes('zero') },
    { k: 'zO', l: 'Larghezza dello zero rispetto alla O', type: 'bin', fk: 'zO', glyph: '0O', o: ['molto più stretto', 'più stretto', 'poco più stretto', 'simile', 'uguale o più largo'] },
    { k: 'oneFlag', l: '1 con bandierina', type: 'tri', fk: 'oneFlag', glyph: '1' },
    { k: 'oneBase', l: '1 con base', type: 'tri', fk: 'oneBase', glyph: '1' },
    { k: 'four', l: '4', type: 'multi', fk: 'four', glyph: '4', o: [['open', 'Aperto in alto'], ['closed', 'Chiuso (triangolo)']] },
    { k: 'seven', l: '7 con trattino', type: 'tri', fk: 'seven', glyph: '7' },
    { k: 'numStyle', l: 'Stile delle cifre', type: 'multi', fk: 'numStyle', glyph: '39', o: [['lining', 'Allineate (alte come le maiuscole)'], ['oldstyle', 'Old-style (salgono e scendono)']] },
    { k: 'tabular', l: 'Cifre a larghezza fissa (tabulari)', type: 'tri', fk: 'tabular', noDecor: true },
    { k: 'dollar', l: 'Simbolo del dollaro', type: 'multi', fk: 'dollar', glyph: '$', o: [['single', 'Una linea'], ['double', 'Due linee'], ['none', 'Linea che non attraversa']] }
  ] },
  { t: 'Lettere', g: [
    { k: 'l', l: 'l minuscola', type: 'multi', fk: 'l', glyph: 'l', o: [['plain', 'Asta dritta'], ['tail', 'Coda curva in basso'], ['serif', 'Con grazie'], ['flag', 'Solo bandierina in alto'], ['curved', 'Asta curva'], ['loop', 'Con occhiello'], ['other', 'Altra forma']] },
    { k: 'I', l: 'I maiuscola', type: 'multi', fk: 'I', glyph: 'I', o: [['plain', 'Asta semplice'], ['serif', 'Con grazie o barre']] },
    { k: 'a', l: 'a minuscola', type: 'multi', fk: 'a', glyph: 'a', o: [['double', 'A due piani'], ['single', 'A un piano (tonda)'], ['other', 'Altra forma']] },
    { k: 'g', l: 'g minuscola', type: 'multi', fk: 'g', glyph: 'g', o: [['single', 'A un piano'], ['double', 'A due piani (occhiali)'], ['other', 'Altra forma']] },
    { k: 'y', l: 'y minuscola', type: 'multi', fk: 'y', glyph: 'y', o: [['straight', 'Coda dritta'], ['curved', 'Coda curva'], ['loop', 'Coda ad anello'], ['other', 'Altra forma']] },
    { k: 't', l: 't minuscola', type: 'multi', fk: 't', glyph: 't', o: [['hook', 'Piede curvo'], ['straight', 'Piede dritto']] },
    { k: 'Q', l: 'Q maiuscola', type: 'multi', fk: 'Q', glyph: 'Q', o: [['attached', 'Coda attaccata'], ['crossing', 'Coda che entra nella O'], ['detached', 'Coda staccata']] },
    { k: 'dot', l: 'Puntino di i e j', type: 'multi', fk: 'dot', glyph: 'i', o: [['round', 'Tondo'], ['square', 'Quadrato'], ['other', 'Altra forma'], ['none', 'Unito o assente']] }
  ] },
  { t: 'Proporzioni e forma', g: [
    { k: 'xh', l: 'Altezza x', d: 'minuscole rispetto alle maiuscole', type: 'bin', fk: 'xh', glyph: 'Hx', o: ['molto bassa', 'bassa', 'media', 'alta', 'molto alta'] },
    { k: 'asc', l: 'Ascendenti', d: 'altezza di d rispetto a x', type: 'bin', fk: 'asc', glyph: 'dx', o: ['molto corti', 'corti', 'medi', 'lunghi', 'molto lunghi'] },
    { k: 'wt', l: 'Spessore delle aste', type: 'bin', fk: 'wt', glyph: 'n', o: ['molto sottile', 'sottile', 'normale', 'spesso', 'molto spesso'] },
    { k: 'ct', l: 'Contrasto', d: 'differenza tra tratti spessi e sottili', type: 'bin', fk: 'ct', glyph: 'o', o: ['nessuno', 'basso', 'medio', 'alto', 'molto alto'] },
    { k: 'wd', l: 'Larghezza', type: 'bin', fk: 'wd', glyph: 'H', o: ['molto stretta', 'stretta', 'normale', 'larga', 'molto larga'] },
    { k: 'round', l: 'Forma della o', type: 'bin', fk: 'round', glyph: 'o', o: ['molto ovale', 'ovale', 'media', 'rotonda', 'circolare o larga'] },
    { k: 'ap', l: 'Apertura', d: 'quanto è aperta la c', type: 'bin', fk: 'ap', glyph: 'c', o: ['molto chiusa', 'chiusa', 'media', 'aperta', 'molto aperta'] }
  ] },
  { t: 'Tecnico', g: [
    { k: 'var', l: 'Font variabile', type: 'tri', get: F => F.ax.length > 0 },
    { k: 'axes', l: 'Assi variabili', d: 'deve averli tutti', type: 'all', get: F => F.ax.map(a => a[0]), lab: t => AXL[t] || t },
    { k: 'ital', l: 'Corsivo disponibile', type: 'tri', get: F => F.wi.length > 0 || F.ax.some(a => a[0] === 'slnt' || a[0] === 'ital') },
    { k: 'nst', l: 'Numero di stili', type: 'multi', get: nst, o: [['1', '1'], ['2', '2–4'], ['5', '5–9'], ['10', '10 o più / variabile']] },
    { k: 'sub', l: 'Alfabeti e lingue', d: 'deve supportarli tutti', type: 'all', get: F => F.sub, lab: t => SUBL[t] || t },
    { k: 'ft', l: 'Funzioni OpenType', d: 'deve averle tutte', type: 'all', get: F => F.ft, lab: ftLabel },
    { k: 'li', l: 'Licenza', type: 'multi', get: F => F.li, o: [['OFL', 'SIL Open Font License'], ['APACHE2', 'Apache 2.0'], ['UFL', 'Ubuntu Font License'], ['CUSTOM', 'Font personale']] },
    { k: 'era', l: 'Aggiunto a Google Fonts', type: 'multi', get: era, o: [['a', 'prima del 2015'], ['b', '2015–2019'], ['c', '2020–2022'], ['d', 'dal 2023'], ['u', 'Font personale']] }
  ] }
];
const GROUPS = SECTIONS.flatMap(s => s.g.map(g => Object.assign(g, { sec: s.t })));
GROUPS.forEach(g => {
  if (!g.get) g.get = g.type === 'bin' ? F => F.bins[g.fk] : F => F.f[g.fk];
  g.isGlyph = !!g.fk && !g.noDecor;
});
const G = Object.fromEntries(GROUPS.map(g => [g.k, g]));

function blankFilters() {
  const f = { decor: false };
  for (const g of GROUPS) if (g.type !== 'decor') f[g.k] = g.type === 'tri' ? null : [];
  return f;
}
const isActive = (g, v) => g.type === 'tri' ? v === true || v === false : Array.isArray(v) && v.length > 0;
function test(g, F, v) {
  const x = g.get(F);
  if (g.type === 'tri') return x !== undefined && x !== null && !!x === v;
  if (g.type === 'all') return Array.isArray(x) && v.every(t => x.includes(t));
  return v.includes(x);
}
function glyphActive(skip) { return GROUPS.some(g => g.isGlyph && g.k !== skip && isActive(g, S.F[g.k])); }
function matches(F, skip) {
  if (S.q) { const q = S.q; if (!F._s.includes(q)) return false; }
  if (S.setFilter && !S.setFilter.keys.has(F.key)) return false;
  for (const g of GROUPS) {
    if (g.k === skip || g.type === 'decor') continue;
    const v = S.F[g.k];
    if (isActive(g, v) && !test(g, F, v)) return false;
  }
  if (F.f.decor && !S.F.decor && glyphActive(skip)) return false;
  return true;
}
const activeCount = () => GROUPS.reduce((n, g) => n + (g.type !== 'decor' && isActive(g, S.F[g.k]) ? (g.type === 'tri' ? 1 : S.F[g.k].length) : 0), 0);

/* ================= data prep ================= */
function prep(o, src) {
  const F = Object.assign({ src, wi: [], ax: [], sub: [], ft: [], w: [400] }, o);
  F.key = src === 'g' ? F.n : 'u:' + F.id;
  F.f0 = F.f || {};
  F.ft = (F.ft || []).filter(t => !FT_SKIP.has(t));
  const wa = F.ax.find(a => a[0] === 'wght');
  F.dw = wa ? Math.round(clamp(400, wa[1], wa[2])) : (F.w.length ? F.w.reduce((b, w) => Math.abs(w - 400) < Math.abs(b - 400) ? w : b, F.w[0]) : 400);
  F.css = src === 'g' ? `'${F.n.replace(/'/g, "\\'")}', ${F.c === 'mono' ? 'monospace' : 'sans-serif'}` : `'u-${F.id}', sans-serif`;
  F._s = (F.n + ' ' + (F.d || '')).toLowerCase();
  return F;
}
function applyOver(F) {
  F.f = Object.assign({}, F.f0, S.over[F.key] || {});
  F.bins = {};
  if (S.st) for (const k of NUMK) {
    const v = F.f[k]; if (v == null) continue;
    const c = S.st.cuts[k]; let b = 0; while (b < 4 && v > c[b]) b++; F.bins[k] = b;
  }
}
function quant(a, q) { return a[Math.min(a.length - 1, Math.floor(a.length * q))]; }
function buildStats() {
  const base = S.fonts.filter(F => F.src === 'g' && F.f0.latin && !F.f0.decor);
  const st = { cuts: {}, scale: {}, pct: {} };
  for (const k of NUMK) {
    const v = base.map(F => F.f0[k]).filter(x => x != null).sort((a, b) => a - b);
    st.cuts[k] = [0.2, 0.4, 0.6, 0.8].map(q => quant(v, q));
    st.scale[k] = Math.max(1e-3, quant(v, 0.95) - quant(v, 0.05));
    st.pct[k] = v;
  }
  st.visMed = 1; st.featMed = 1;
  S.st = st;
}
function pctOf(k, v) {
  const a = S.st.pct[k]; let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; }
  return lo / a.length;
}

/* ================= similarity ================= */
function sigArr(F) {
  if (F._sa || !F.sg) return F._sa || null;
  const b = atob(F.sg), a = new Uint8Array(b.length * 2);
  for (let i = 0; i < b.length; i++) { const v = b.charCodeAt(i); a[2 * i] = v >> 4; a[2 * i + 1] = v & 15; }
  return (F._sa = a);
}
function visD(A, B) {
  const a = sigArr(A), b = sigArr(B); if (!a || !b) return null;
  let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / (a.length * 15);
}
function featD(A, B) {
  let s = 0, n = 0;
  for (const k of NUMK) { const a = A.f[k], b = B.f[k]; if (a != null && b != null) { s += Math.min(1, Math.abs(a - b) / S.st.scale[k]); n++; } }
  let m = 0, c = 0;
  for (const k of CATK) { const a = A.f[k], b = B.f[k]; if (a != null && b != null) { c++; if (a !== b) m++; } }
  return 0.5 * (n ? s / n : 0.6) + 0.5 * (c ? m / c : 0.6) + (A.c !== B.c ? 0.08 : 0);
}
function dist(A, B, alpha) {
  const f = featD(A, B) / S.st.featMed, v0 = visD(A, B);
  return v0 == null ? f : alpha * (v0 / S.st.visMed) + (1 - alpha) * f;
}
function calibrate() {
  const base = S.fonts.filter(F => F.sg && F.f.latin && !F.f.decor && F.src === 'g');
  const vs = [], fs = []; let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 700 && base.length > 2; i++) {
    const A = base[Math.floor(rnd() * base.length)], B = base[Math.floor(rnd() * base.length)];
    if (A === B) continue; vs.push(visD(A, B)); fs.push(featD(A, B));
  }
  vs.sort((a, b) => a - b); fs.sort((a, b) => a - b);
  S.st.visMed = quant(vs, 0.5) || 1; S.st.featMed = quant(fs, 0.5) || 1;
}
let sigPromise = null;
function loadSig() {
  if (!sigPromise) sigPromise = fetch('data/sig.json').then(r => r.json()).then(j => {
    for (const F of S.fonts) if (F.src === 'g' && j[F.n]) F.sg = j[F.n];
    S.sigLoaded = true; calibrate();
  }).catch(() => { sigPromise = null; toast('Non riesco a caricare i dati di somiglianza'); });
  return sigPromise;
}
const simCache = new Map();
function distancesFrom(R) {
  const id = R.key + '|' + S.simAlpha;
  if (!simCache.has(id)) { const m = new Map(); for (const F of S.fonts) if (F !== R) m.set(F.key, dist(R, F, S.simAlpha)); simCache.clear(); simCache.set(id, m); }
  return simCache.get(id);
}

/* ================= fonts loading ================= */
const loadedCSS = new Set();
function famParam(F) { return encodeURIComponent(F.n).replace(/%20/g, '+'); }
function gfURL(F, full) {
  let spec;
  const wa = F.ax.find(a => a[0] === 'wght');
  if (!full) spec = 'wght@' + F.dw;
  else {
    const r = wa ? [Math.round(wa[1]) + '..' + Math.round(wa[2])] : null;
    const nw = r || (F.w.length ? F.w : [F.dw]), iw = F.wi.length ? (r || F.wi) : [];
    spec = iw.length ? 'ital,wght@' + [...nw.map(w => '0,' + w), ...iw.map(w => '1,' + w)].join(';') : 'wght@' + nw.join(';');
  }
  return `https://fonts.googleapis.com/css2?family=${famParam(F)}:${spec}&display=swap`;
}
function loadFont(F, full) {
  if (!F) return;
  if (F.src === 'u') return ensureFace(F);
  const href = gfURL(F, full);
  if (loadedCSS.has(href)) return;
  loadedCSS.add(href);
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.crossOrigin = 'anonymous'; l.href = href;
  l.onerror = () => { if (full) loadFont(F, false); else rawFallback(F); };
  document.head.appendChild(l);
}
function rawFallback(F) {
  if (F._raw || !F.p) return; F._raw = 1;
  const url = 'https://raw.githubusercontent.com/google/fonts/main/' + F.p.split('/').map(encodeURIComponent).join('/');
  new FontFace(F.n, `url(${url})`).load().then(f => document.fonts.add(f)).catch(() => {});
}
function ensureFace(F) {
  if (F._face || !F.buf) return;
  F._face = new FontFace('u-' + F.id, F.buf.slice(0));
  F._face.load().then(f => document.fonts.add(f)).catch(() => toast('Non riesco a mostrare ' + F.n));
}

/* ================= UI helpers ================= */
let toastT;
function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2600);
}
const catLabel = c => (CAT.find(x => x[0] === c) || [, c])[1];
function metaLine(F) {
  const n = F.ax.some(a => a[0] === 'wght') ? 'variabile' : (F.w.length + F.wi.length) + ' stili';
  return [catLabel(F.c), n, F.d].filter(Boolean).join(' · ');
}
function previewText(F) {
  if (S.prefs.preset === 'nome') return F.n;
  if (S.prefs.preset && S.prefs.preset !== 'custom') return PRESETS.find(p => p[0] === S.prefs.preset)[2];
  return S.prefs.text || PRESETS[0][2];
}
function dialog(html, onReady) {
  const d = $('#dlg'); d.onclose = null; d.onchange = null; d.returnValue = ''; d.innerHTML = html; d.showModal(); onReady && onReady(d);
  return d;
}

/* ================= overlays + back button ================= */
const OV = [];
function pushOv(id, data) { OV.push({ id, data }); history.pushState({ ov: OV.length }, ''); showTop(); }
function showTop() {
  $('#filters').classList.add('hidden'); $('#detail').classList.add('hidden');
  const t = OV[OV.length - 1];
  document.body.style.overflow = t ? 'hidden' : '';
  if (!t) return;
  $('#' + t.id).classList.remove('hidden');
  if (t.id === 'detail') renderDetail(t.data);
  if (t.id === 'filters') renderFilters();
}
window.addEventListener('popstate', () => {
  if (!OV.length) return;
  const t = OV.pop();
  if (t.id === 'filters') compute();
  showTop();
});
const closeOv = () => history.back();
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeOv(); });

/* ================= explore ================= */
function compute() {
  let r = S.fonts.filter(F => matches(F, null) && (!S.favOnly || S.fav.has(F.key)));
  const by = S.sort;
  if (by === 'sim' && S.simRef && S.sigLoaded) {
    const R = S.byKey.get(S.simRef), d = distancesFrom(R);
    r = r.filter(F => F !== R); r.sort((a, b) => d.get(a.key) - d.get(b.key)); if (R && matches(R, null)) r.unshift(R);
  } else if (by === 'new') r.sort((a, b) => (b.src === 'u') - (a.src === 'u') || b.y - a.y || a.n.localeCompare(b.n));
  else if (by === 'styles') r.sort((a, b) => nstN(b) - nstN(a) || a.n.localeCompare(b.n));
  else if (by === 'glyphs') r.sort((a, b) => (b.gl || 0) - (a.gl || 0));
  else r.sort((a, b) => a.n.localeCompare(b.n, 'it'));
  S.results = r; S.shown = 0;
  $('#count').textContent = nf(r.length);
  const n = activeCount(); const b = $('#fBadge'); b.textContent = n; b.classList.toggle('hidden', !n);
  const so = $('#sort'); so.value = by; so.querySelector('[value=sim]').disabled = !S.simRef;
  renderActives(); renderBanners();
  $('#list').innerHTML = r.length ? '' : '<div class="empty">Nessun font corrisponde a questa combinazione.<br>Prova a togliere un filtro.</div>';
  more();
}
const nstN = F => F.ax.length ? 100 + F.ax.length : F.w.length + F.wi.length;
function cardHTML(F) {
  const inC = S.compare.includes(F.key);
  return `<article class="card" data-k="${esc(F.key)}"><div class="ch">
    <button class="nm" data-act="open"><b>${esc(F.n)}${F.src === 'u' ? '<span class="tag">mio</span>' : ''}${F.f.decor ? '<span class="tag">decorativo</span>' : ''}</b><small>${esc(metaLine(F))}</small></button>
    <button class="ibtn fav" data-act="fav" aria-pressed="${S.fav.has(F.key)}" aria-label="Preferito">${ic('star')}</button>
    <button class="ibtn cmp" data-act="cmp" aria-pressed="${inC}" aria-label="Confronta">${ic(inC ? 'check' : 'plus')}</button>
  </div><div class="pv" data-act="open" style="font-family:${esc(F.css)};font-weight:${F.dw}">${esc(previewText(F))}</div></article>`;
}
const cardIO = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { loadFont(S.byKey.get(e.target.dataset.k)); cardIO.unobserve(e.target); }
}, { rootMargin: '300px' });
function more() {
  const list = $('#list'), from = S.shown, to = Math.min(S.results.length, from + 40);
  if (from >= to) return;
  list.insertAdjacentHTML('beforeend', S.results.slice(from, to).map(cardHTML).join(''));
  S.shown = to;
  $$('.card:not([data-o])', list).forEach(c => { c.dataset.o = 1; cardIO.observe(c); });
}
new IntersectionObserver(es => { if (es[0].isIntersecting && S.view === 'explore') more(); }, { rootMargin: '800px' }).observe($('#more'));

function chipLabel(g, val) {
  if (g.type === 'tri') return `${g.l}: ${val ? 'sì' : 'no'}`;
  if (g.type === 'bin') return `${g.l}: ${g.o[val]}`;
  if (g.type === 'all') return g.lab(val);
  const o = g.o.find(x => x[0] === val); return `${g.l}: ${o ? o[1] : val}`;
}
function renderActives() {
  const out = [];
  for (const g of GROUPS) {
    if (g.type === 'decor') continue;
    const v = S.F[g.k]; if (!isActive(g, v)) continue;
    if (g.type === 'tri') out.push([g.k, '', chipLabel(g, v)]);
    else for (const x of v) out.push([g.k, x, chipLabel(g, x)]);
  }
  $('#actives').innerHTML = out.map(([k, x, l]) => `<button class="achip" data-rm="${esc(k)}" data-v="${esc(x)}">${esc(l)}${ic('x')}</button>`).join('');
}
function renderBanners() {
  const b = [];
  if (S.sort === 'sim' && S.simRef) { const R = S.byKey.get(S.simRef); if (R) b.push(['sim', `Ordinati per somiglianza a <b>${esc(R.n)}</b>`]); }
  if (S.setFilter) b.push(['set', `Raccolta: <b>${esc(S.setFilter.label)}</b>`]);
  if (S.favOnly) b.push(['fav', 'Solo <b>preferiti</b>']);
  $('#banners').innerHTML = b.map(([k, h]) => `<div class="banner"><span>${h}</span><button class="ibtn" data-ban="${k}" aria-label="Rimuovi">${ic('x')}</button></div>`).join('');
}
$('#actives').addEventListener('click', e => {
  const c = e.target.closest('[data-rm]'); if (!c) return;
  const g = G[c.dataset.rm];
  if (g.type === 'tri') S.F[g.k] = null;
  else { const v = g.type === 'bin' ? +c.dataset.v : c.dataset.v; S.F[g.k] = S.F[g.k].filter(x => x !== v); }
  persist('filters'); compute();
});
$('#banners').addEventListener('click', e => {
  const c = e.target.closest('[data-ban]'); if (!c) return;
  const k = c.dataset.ban;
  if (k === 'sim') { S.simRef = null; S.sort = 'name'; persist('sort'); }
  if (k === 'set') S.setFilter = null;
  if (k === 'fav') S.favOnly = false;
  compute();
});
$('#list').addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const F = S.byKey.get(a.closest('[data-k]').dataset.k); if (!F) return;
  const act = a.dataset.act;
  if (act === 'open') pushOv('detail', F.key);
  if (act === 'fav') { toggleFav(F); a.setAttribute('aria-pressed', S.fav.has(F.key)); }
  if (act === 'cmp') { toggleCmp(F); const on = S.compare.includes(F.key); a.setAttribute('aria-pressed', on); a.innerHTML = ic(on ? 'check' : 'plus'); }
});
function toggleFav(F) { S.fav.has(F.key) ? S.fav.delete(F.key) : S.fav.add(F.key); persist('fav'); }
function toggleCmp(F) {
  const i = S.compare.indexOf(F.key);
  if (i >= 0) S.compare.splice(i, 1);
  else { if (S.compare.length >= 8) return toast('Puoi confrontare al massimo 8 font'); S.compare.push(F.key); toast(`${F.n} aggiunto al confronto`); }
  persist('compare'); updateCBadge();
}
function updateCBadge() { const b = $('#cBadge'); b.textContent = S.compare.length; b.classList.toggle('hidden', !S.compare.length); }

/* search + preview controls */
let qT;
$('#q').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); compute(); }, 150); });
function renderPresets() {
  $('#presets').innerHTML = PRESETS.map(p => `<button class="pill" data-p="${p[0]}" aria-pressed="${S.prefs.preset === p[0]}">${p[1]}</button>`).join('');
}
$('#presets').addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  S.prefs.preset = b.dataset.p; $('#pvText').value = ''; persist('prefs'); renderPresets(); refreshPreviews();
});
$('#pvText').addEventListener('input', e => {
  S.prefs.text = e.target.value; S.prefs.preset = e.target.value ? 'custom' : 'frase';
  persist('prefs'); renderPresets(); refreshPreviews();
});
$('#pvSize').addEventListener('input', e => { S.prefs.size = +e.target.value; $('#list').style.setProperty('--ps', S.prefs.size + 'px'); persist('prefs'); });
function refreshPreviews() { $$('#list .card').forEach(c => { const F = S.byKey.get(c.dataset.k); if (F) c.querySelector('.pv').textContent = previewText(F); }); }
$('#sort').addEventListener('change', e => { S.sort = e.target.value; persist('sort'); if (S.sort === 'sim') loadSig().then(compute); else compute(); });

/* tabs */
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
function setView(v) {
  S.view = v;
  $$('#tabs button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#v-explore').classList.toggle('hidden', v !== 'explore');
  $('#v-compare').classList.toggle('hidden', v !== 'compare');
  $('#v-library').classList.toggle('hidden', v !== 'library');
  $('#top').classList.toggle('hidden', v !== 'explore');
  if (v === 'compare') renderCompare();
  if (v === 'library') renderLibrary();
  window.scrollTo(0, 0);
}

/* ================= filters panel ================= */
const PREFERRED = ['Roboto', 'Inter', 'Lora', 'Fira Code', 'Source Code Pro', 'IBM Plex Mono', 'Poppins', 'Ubuntu', 'Atkinson Hyperlegible', 'Roboto Mono',
  'EB Garamond', 'Playfair Display', 'Roboto Slab', 'Montserrat', 'Jost', 'Space Mono', 'Courier Prime', 'Inconsolata', 'JetBrains Mono', 'Open Sans',
  'Merriweather', 'PT Serif', 'Nunito', 'Quicksand', 'Comfortaa', 'Lexend', 'DM Sans', 'DM Mono', 'Raleway', 'Oswald', 'Bitter', 'Zilla Slab', 'Arvo',
  'Old Standard TT', 'Lobster', 'Pacifico', 'Dancing Script', 'Caveat', 'Libre Baskerville', 'Crimson Text', 'Cormorant Garamond', 'Work Sans', 'Manrope',
  'Rubik', 'Karla', 'Barlow', 'Josefin Sans', 'Questrial', 'Didact Gothic', 'Red Hat Mono', 'Anonymous Pro', 'Share Tech Mono', 'Sometype Mono', 'Reddit Mono',
  'Mali', 'Patrick Hand', 'Shantell Sans', 'Allerta', 'Noto Sans JP', 'Space Grotesk', 'Outfit', 'Archivo', 'Bodoni Moda', 'Abril Fatface', 'Alfa Slab One'];
const repCache = {};
function rep(g, val) {
  const id = g.k + '|' + val;
  if (id in repCache) return repCache[id];
  const ok = F => F.src === 'g' && F.f0.latin && !F.f0.decor && (g.type === 'tri' ? g.get(F) === val : g.get(F) === val);
  let r = PREFERRED.map(n => S.byKey.get(n)).find(F => F && ok(F));
  if (!r) r = S.fonts.find(F => ok(F) && (F.c === 'sans' || F.c === 'serif' || F.c === 'mono')) || S.fonts.find(ok);
  return (repCache[id] = r || null);
}
function facet(g) {
  const base = S.fonts.filter(F => matches(F, g.k) && (!S.favOnly || S.fav.has(F.key)));
  const cnt = new Map();
  if (g.type === 'all') {
    const cur = S.F[g.k], b2 = cur.length ? base.filter(F => test(g, F, cur)) : base;
    for (const F of b2) for (const t of new Set(g.get(F))) cnt.set(t, (cnt.get(t) || 0) + 1);
  } else {
    for (const F of base) { if (F.f.decor && !S.F.decor && g.isGlyph) continue; let x = g.get(F); if (g.type === 'tri') { if (x == null) continue; x = !!x; } cnt.set(x, (cnt.get(x) || 0) + 1); }
  }
  return cnt;
}
function chip(g, val, label, count, pressed) {
  let gs = '';
  if (g.glyph && val !== null) {
    const r = rep(g, val);
    if (r) { loadFont(r); gs = `<span class="gs" style="font-family:${esc(r.css)}" aria-hidden="true">${esc(g.glyph)}</span>`; }
  }
  return `<button class="chip${gs ? '' : ' np'}" data-g="${g.k}" data-v="${esc(String(val))}" aria-pressed="${pressed}" ${!count && !pressed ? 'disabled' : ''}>${gs}<span>${esc(label)} <span class="c">${nf(count || 0)}</span></span></button>`;
}
function groupHTML(g) {
  const v = S.F[g.k];
  if (g.type === 'decor') {
    return `<div class="grp"><label class="toggle"><input type="checkbox" id="fDecor" ${S.F.decor ? 'checked' : ''}> Includi i font decorativi (texture, contorno, stencil, righe guida) nei filtri sui caratteri</label>
    <p class="muted">In questi font l'analisi automatica è poco affidabile, quindi di solito restano fuori quando filtri per forma delle lettere.</p></div>`;
  }
  const cnt = facet(g);
  let chips;
  if (g.type === 'tri') chips = [[true, 'Sì'], [false, 'No']].map(([x, l]) => chip(g, x, l, cnt.get(x), v === x)).join('');
  else if (g.type === 'bin') chips = g.o.map((l, i) => chip(g, i, l, cnt.get(i), v.includes(i))).join('');
  else if (g.type === 'all') {
    let opts = [...cnt.entries()].filter(([t, n]) => n >= 2 || v.includes(t)).sort((a, b) => b[1] - a[1]);
    for (const t of v) if (!cnt.has(t)) opts.unshift([t, 0]);
    const lim = S.expand[g.k] ? 999 : 14, extra = opts.length - lim;
    chips = opts.slice(0, lim).map(([t, n]) => chip(g, t, g.lab(t), n, v.includes(t))).join('') +
      (extra > 0 ? `<button class="chip np" data-more="${g.k}">Mostra altri ${extra}</button>` : '');
  } else chips = g.o.filter(([x]) => cnt.get(x) || v.includes(x) || g.k === 'src').map(([x, l]) => chip(g, x, l, cnt.get(x), v.includes(x))).join('');
  return `<div class="grp"><div class="glab">${esc(g.l)}${g.d ? ` <small>· ${esc(g.d)}</small>` : ''}</div><div class="chips">${chips}</div></div>`;
}
function renderFilters() {
  const body = $('#fBody'), top = body.scrollTop;
  body.innerHTML = SECTIONS.map(s => {
    const n = s.g.reduce((a, g) => a + (g.type !== 'decor' && isActive(g, S.F[g.k]) ? 1 : 0), 0);
    return `<details class="sec" data-sec="${esc(s.t)}" ${S.openSecs.has(s.t) ? 'open' : ''}><summary>${esc(s.t)}${n ? `<span class="n">${n}</span>` : ''}</summary>${S.openSecs.has(s.t) ? s.g.map(groupHTML).join('') : ''}</details>`;
  }).join('') + `<p class="muted" style="margin-top:16px">Le caratteristiche dei glifi sono rilevate automaticamente: se trovi un errore, correggilo dalla scheda del font.</p>`;
  body.scrollTop = top;
  const n = S.fonts.filter(F => matches(F, null) && (!S.favOnly || S.fav.has(F.key))).length;
  $('#fShow').textContent = `Mostra ${nf(n)} font`;
}
$('#openFilters').addEventListener('click', () => pushOv('filters'));
$('#fBody').addEventListener('toggle', e => {
  const d = e.target; if (!d.dataset || !d.dataset.sec) return;
  const was = S.openSecs.has(d.dataset.sec);
  if (d.open === was) return;
  d.open ? S.openSecs.add(d.dataset.sec) : S.openSecs.delete(d.dataset.sec);
  renderFilters();
}, true);
$('#fBody').addEventListener('click', e => {
  const m = e.target.closest('[data-more]');
  if (m) { S.expand[m.dataset.more] = 1; renderFilters(); return; }
  const c = e.target.closest('.chip[data-g]'); if (!c) return;
  const g = G[c.dataset.g]; let v = c.dataset.v;
  if (g.type === 'tri') { v = v === 'true'; S.F[g.k] = S.F[g.k] === v ? null : v; }
  else { if (g.type === 'bin') v = +v; const a = S.F[g.k]; S.F[g.k] = a.includes(v) ? a.filter(x => x !== v) : [...a, v]; }
  persist('filters'); renderFilters();
});
$('#fBody').addEventListener('change', e => { if (e.target.id === 'fDecor') { S.F.decor = e.target.checked; persist('filters'); renderFilters(); } });
$('#fReset').addEventListener('click', () => { S.F = blankFilters(); persist('filters'); renderFilters(); });
$('#fSave').addEventListener('click', () => {
  if (!activeCount()) return toast('Imposta almeno un filtro');
  dialog(`<form method="dialog"><h3>Salva ricerca</h3><input type="text" id="sName" placeholder="Nome, es. Mono leggibili">
    <div class="btns" style="margin-top:12px;justify-content:flex-end"><button class="btn ghost sm" value="no">Annulla</button><button class="btn acc sm" value="ok">Salva</button></div></form>`, d => {
    $('#sName', d).focus();
    d.onclose = () => {
      const name = $('#sName', d)?.value.trim();
      if (d.returnValue === 'ok' && name) {
        S.saved = S.saved.filter(s => s.name !== name);
        S.saved.unshift({ name, filters: JSON.parse(JSON.stringify(S.F)), q: S.q, date: Date.now() });
        persist('saved'); toast('Ricerca salvata in Raccolte');
      }
    };
  });
});

/* ================= detail ================= */
const DGLYPHS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&@$€%?!'];
const AMB = new Set([...'0O1lIagyQt4i7$']);
const dstate = {};
function featRows(F) {
  const rows = [];
  for (const g of GROUPS) {
    if (!g.fk) continue;
    const cur = F.f[g.fk], edited = S.over[F.key] && g.fk in S.over[F.key];
    let ctrl;
    if (g.type === 'bin') {
      if (cur == null) { ctrl = '<span class="muted">—</span>'; }
      else { const p = Math.round(pctOf(g.fk, cur) * 100); ctrl = `<div style="display:flex;gap:8px;align-items:center"><div class="meter" style="flex:1"><i style="width:${p}%"></i></div><span style="font-size:13px;min-width:92px">${esc(g.o[F.bins[g.fk]])}</span></div>`; }
    } else {
      const opts = g.type === 'tri' ? [['true', 'Sì'], ['false', 'No']] : g.o;
      const cv = cur == null ? '' : String(cur);
      ctrl = `<select data-fk="${g.fk}" class="${edited ? 'ed' : ''}" aria-label="${esc(g.l)}"><option value="">— non rilevato</option>${opts.map(([x, l]) => `<option value="${esc(String(x))}" ${String(x) === cv ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    }
    const can = cur != null;
    rows.push(`<tr><td>${esc(g.l)}</td><td><div style="display:flex;align-items:center">${'<div style="flex:1">' + ctrl + '</div>'}${can ? `<button class="addf ibtn" data-addf="${g.k}" aria-label="Aggiungi come filtro">${ic('filter')}</button>` : ''}</div></td></tr>`);
  }
  return rows.join('');
}
function renderDetail(key) {
  const F = S.byKey.get(key), el = $('#detail');
  if (!F) { el.innerHTML = `<div class="ovh"><button class="ibtn" data-close>${ic('back')}</button><h2>Font non trovato</h2></div>`; return; }
  loadFont(F, true);
  const st = dstate[key] || (dstate[key] = { w: F.dw, it: false, size: 56 });
  const wa = F.ax.find(a => a[0] === 'wght');
  const ws = wa ? null : (F.w.length ? F.w : [F.dw]);
  const inC = S.compare.includes(F.key);
  const style = `font-family:${esc(F.css)};font-weight:${st.w};font-style:${st.it ? 'italic' : 'normal'}`;
  el.innerHTML = `
  <div class="ovh"><button class="ibtn" data-close aria-label="Indietro">${ic('back')}</button><h2>${esc(F.n)}</h2>
    <button class="ibtn fav" data-dact="fav" aria-pressed="${S.fav.has(F.key)}" aria-label="Preferito">${ic('star')}</button>
    <button class="ibtn" data-dact="col" aria-label="Aggiungi a una raccolta">${ic('col')}</button>
    <button class="ibtn cmp" data-dact="cmp" aria-pressed="${inC}" aria-label="Confronta">${ic(inC ? 'check' : 'plus')}</button></div>
  <div class="ovb" id="dBody">
    <p class="muted" style="margin:0">${esc(metaLine(F))}</p>
    <div class="dpv" id="dPv" contenteditable="true" spellcheck="false" style="${style};--ds:${st.size}px">${esc(st.text || previewText(F))}</div>
    <div class="ctrls">
      <span>Dimensione</span><input type="range" id="dSize" min="16" max="160" value="${st.size}"><output>${st.size}</output>
      ${wa ? `<span>Peso</span><input type="range" id="dW" min="${Math.round(wa[1])}" max="${Math.round(wa[2])}" value="${st.w}"><output>${st.w}</output>` :
      ws.length > 1 ? `<span>Peso</span><input type="range" id="dWi" min="0" max="${ws.length - 1}" value="${Math.max(0, ws.indexOf(st.w))}"><output>${st.w}</output>` : ''}
    </div>
    ${F.wi.length || F.ax.some(a => a[0] === 'slnt' || a[0] === 'ital') ? `<label class="toggle"><input type="checkbox" id="dIt" ${st.it ? 'checked' : ''}> Corsivo</label>` : ''}
    <h3>Glifi</h3>
    <div class="ggrid" id="dGrid" style="${style}">${DGLYPHS.map(c => `<div class="${AMB.has(c) ? 'hl' : ''}">${esc(c)}</div>`).join('')}</div>
    <h3>Caratteristiche rilevate</h3>
    <p class="muted" style="margin-top:0">Calcolate dalla forma dei glifi. Se un valore è sbagliato correggilo: la correzione vale anche nei filtri. Il pulsante accanto aggiunge il valore ai filtri.</p>
    ${F.f.decor ? '<p class="banner"><span>Font decorativo: i valori potrebbero essere imprecisi.</span></p>' : ''}
    ${F.f.latin === false ? '<p class="muted">Questo font non contiene l\'alfabeto latino di base, quindi non ha caratteristiche dei glifi.</p>' : `<table class="ft">${featRows(F)}</table>`}
    <div class="btns" style="margin-top:12px"><button class="btn sm ghost" data-dact="usefilters">${ic('filter')}Usa tutte come filtri</button>
      ${S.over[F.key] ? `<button class="btn sm ghost" data-dact="resetover">Ripristina valori rilevati</button>` : ''}</div>
    <h3>Font simili</h3>
    <div class="ctrls" style="grid-template-columns:auto 1fr auto"><span>Caratteristiche</span><input type="range" id="dAlpha" min="0" max="100" value="${Math.round(S.simAlpha * 100)}" aria-label="Peso forma visiva contro caratteristiche"><span>Forma</span></div>
    <label class="toggle"><input type="checkbox" id="dSimF" ${S.simFiltered ? 'checked' : ''}> Solo tra i risultati dei filtri attuali</label>
    <div class="sim" id="dSim"><p class="muted">Calcolo…</p></div>
    <div class="btns" style="margin-top:10px"><button class="btn sm ghost" data-dact="simall">${ic('sim')}Ordina tutto il catalogo per somiglianza</button></div>
    <h3>Tecnico</h3>
    <dl class="kv">
      <dt>Categoria</dt><dd>${esc(catLabel(F.c))}</dd>
      ${F.d ? `<dt>Designer</dt><dd>${esc(F.d)}</dd>` : ''}
      <dt>Origine</dt><dd>${F.src === 'g' ? 'Google Fonts' + (F.y ? ', dal ' + F.y : '') : 'Font personale'}</dd>
      <dt>Licenza</dt><dd>${esc(F.li === 'CUSTOM' ? '—' : F.li)}</dd>
      <dt>Pesi</dt><dd>${wa ? `variabile ${Math.round(wa[1])}–${Math.round(wa[2])}` : esc(F.w.join(', '))}${F.wi.length ? ' · corsivo' : ''}</dd>
      ${F.ax.length ? `<dt>Assi</dt><dd>${F.ax.map(a => esc(`${AXL[a[0]] || a[0]} ${+a[1].toFixed(1)}–${+a[2].toFixed(1)}`)).join('<br>')}</dd>` : ''}
      ${F.gl ? `<dt>Glifi</dt><dd>${nf(F.gl)}</dd>` : ''}
    </dl>
    ${F.sub.length ? `<h3>Alfabeti</h3><div class="tags">${F.sub.map(s => `<span>${esc(SUBL[s] || s)}</span>`).join('')}</div>` : ''}
    ${F.ft.length ? `<h3>Funzioni OpenType</h3><div class="tags">${F.ft.map(t => `<span title="${esc(t)}">${esc(ftLabel(t))}</span>`).join('')}</div>` : ''}
    <h3>Nota</h3>
    <textarea id="dNote" placeholder="Un appunto su questo font: dove usarlo, cosa ti piace…">${esc(S.notes[F.key] || '')}</textarea>
    <div class="btns" style="margin-top:16px">
      ${F.src === 'g' ? `<a class="btn ghost sm" href="https://fonts.google.com/specimen/${famParam(F)}" target="_blank" rel="noopener">Apri su Google Fonts</a>` : `<button class="btn ghost sm" data-dact="delcustom">${ic('trash')}Elimina questo font</button>`}
    </div>
  </div>`;
  $('#dBody').scrollTop = 0;
  renderSim(F);
}
async function renderSim(F) {
  const box = $('#dSim'); if (!box) return;
  if (!S.sigLoaded) { await loadSig(); if (!$('#dSim')) return; }
  const pool = (S.simFiltered ? S.results : S.fonts).filter(x => x !== F && (x.f.latin !== false));
  const d = distancesFrom(F);
  const top = pool.map(x => [x, d.get(x.key)]).sort((a, b) => a[1] - b[1]).slice(0, 24);
  if (!top.length) { box.innerHTML = '<p class="muted">Nessun font da confrontare.</p>'; return; }
  box.innerHTML = top.map(([x, dd]) => {
    loadFont(x);
    const p = Math.round(clamp(1 - dd / 2, 0, 1) * 100);
    return `<button class="simc" data-sim="${esc(x.key)}"><span class="s" style="font-family:${esc(x.css)};font-weight:${x.dw}">Rag 0l</span><span class="m"><b>${esc(x.n)}</b><small class="muted">${p}% simile</small><div class="meter"><i style="width:${p}%"></i></div></span></button>`;
  }).join('');
}
const detailEl = $('#detail');
detailEl.addEventListener('click', e => {
  const key = OV[OV.length - 1]?.data, F = S.byKey.get(key); if (!F) return;
  const s = e.target.closest('[data-sim]');
  if (s) { pushOv('detail', s.dataset.sim); return; }
  const af = e.target.closest('[data-addf]');
  if (af) { addFilterFrom(F, G[af.dataset.addf]); return; }
  const a = e.target.closest('[data-dact]'); if (!a) return;
  const act = a.dataset.dact;
  if (act === 'fav') { toggleFav(F); a.setAttribute('aria-pressed', S.fav.has(F.key)); }
  if (act === 'cmp') { toggleCmp(F); const on = S.compare.includes(F.key); a.setAttribute('aria-pressed', on); a.innerHTML = ic(on ? 'check' : 'plus'); }
  if (act === 'col') collectionsDialog(F);
  if (act === 'usefilters') {
    for (const g of GROUPS) {
      if (!g.isGlyph || g.type === 'bin') continue;
      const v = g.get(F); if (v == null) continue;
      S.F[g.k] = g.type === 'tri' ? !!v : [v];
    }
    persist('filters'); toast('Filtri impostati con le caratteristiche di ' + F.n);
    backToExplore();
  }
  if (act === 'resetover') { delete S.over[F.key]; persist('over'); applyOver(F); simCache.clear(); renderDetail(F.key); }
  if (act === 'simall') { S.simRef = F.key; S.sort = 'sim'; persist('sort'); loadSig().then(() => backToExplore()); }
  if (act === 'delcustom') deleteCustom(F);
});
function backToExplore() {
  const n = OV.length; OV.length = 0; showTop(); setView('explore'); compute();
  if (n) history.go(-n);
}
function addFilterFrom(F, g) {
  const v = g.get(F); if (v == null) return;
  if (g.type === 'tri') S.F[g.k] = !!v;
  else if (!S.F[g.k].includes(v)) S.F[g.k] = [...S.F[g.k], v];
  persist('filters'); compute(); toast('Filtro aggiunto: ' + chipLabel(g, g.type === 'tri' ? !!v : v));
}
detailEl.addEventListener('input', e => {
  const key = OV[OV.length - 1]?.data, F = S.byKey.get(key); if (!F) return;
  const st = dstate[key], t = e.target;
  const apply = () => { for (const el of [$('#dPv'), $('#dGrid')]) { el.style.fontWeight = st.w; el.style.fontStyle = st.it ? 'italic' : 'normal'; } };
  if (t.id === 'dSize') { st.size = +t.value; $('#dPv').style.setProperty('--ds', st.size + 'px'); t.nextElementSibling.value = st.size; }
  if (t.id === 'dW') { st.w = +t.value; t.nextElementSibling.value = st.w; apply(); }
  if (t.id === 'dWi') { const ws = F.w.length ? F.w : [F.dw]; st.w = ws[+t.value]; t.nextElementSibling.value = st.w; apply(); }
  if (t.id === 'dPv') st.text = t.textContent;
  if (t.id === 'dNote') { const v = t.value.trim(); if (v) S.notes[F.key] = t.value; else delete S.notes[F.key]; persist('notes'); }
  if (t.id === 'dAlpha') { clearTimeout(timers.alpha); timers.alpha = setTimeout(() => { S.simAlpha = +t.value / 100; renderSim(F); if (S.sort === 'sim') compute(); }, 120); }
});
detailEl.addEventListener('change', e => {
  const key = OV[OV.length - 1]?.data, F = S.byKey.get(key); if (!F) return;
  const t = e.target, st = dstate[key];
  if (t.id === 'dIt') { st.it = t.checked; for (const el of [$('#dPv'), $('#dGrid')]) el.style.fontStyle = st.it ? 'italic' : 'normal'; }
  if (t.id === 'dSimF') { S.simFiltered = t.checked; renderSim(F); }
  if (t.dataset.fk) {
    const fk = t.dataset.fk, g = GROUPS.find(x => x.fk === fk);
    let v = t.value === '' ? null : g.type === 'tri' ? t.value === 'true' : t.value;
    const o = S.over[F.key] || (S.over[F.key] = {});
    if (v === (F.f0[fk] ?? null)) delete o[fk]; else o[fk] = v;
    if (!Object.keys(o).length) delete S.over[F.key];
    persist('over'); applyOver(F); simCache.clear();
    t.classList.toggle('ed', !!(S.over[F.key] && fk in S.over[F.key]));
    toast('Correzione salvata');
  }
});

/* ================= collections ================= */
function collectionsDialog(F) {
  const names = Object.keys(S.cols).sort((a, b) => a.localeCompare(b, 'it'));
  dialog(`<form method="dialog"><h3>Raccolte</h3><p class="muted" style="margin-top:0">${esc(F.n)}</p>
    <div id="colList">${names.map(n => `<label class="toggle"><input type="checkbox" data-col="${esc(n)}" ${S.cols[n].includes(F.key) ? 'checked' : ''}> ${esc(n)} <span class="muted">(${S.cols[n].length})</span></label>`).join('') || '<p class="muted">Non hai ancora raccolte.</p>'}</div>
    <div class="row" style="margin-top:10px"><input type="text" id="newCol" placeholder="Nuova raccolta"><button type="button" class="btn sm acc" id="addCol">Crea</button></div>
    <div class="btns" style="margin-top:14px;justify-content:flex-end"><button class="btn sm" value="ok">Fatto</button></div></form>`, d => {
    d.onchange = e => {
      const n = e.target.dataset.col; if (!n) return;
      const a = S.cols[n]; S.cols[n] = e.target.checked ? [...new Set([...a, F.key])] : a.filter(k => k !== F.key); persist('cols');
    };
    $('#addCol', d).onclick = () => {
      const n = $('#newCol', d).value.trim(); if (!n) return;
      S.cols[n] = [...new Set([...(S.cols[n] || []), F.key])]; persist('cols'); toast(`Aggiunto a «${n}»`); d.close();
    };
  });
}

/* ================= compare ================= */
function cmpFonts() { return S.compare.map(k => S.byKey.get(k)).filter(Boolean); }
function renderCompare() {
  const v = $('#v-compare'), fs = cmpFonts(), P = S.prefs;
  fs.forEach(F => loadFont(F, false));
  if (!fs.length) { v.innerHTML = `<h2>Confronta</h2><p class="muted">Aggiungi font con il pulsante + nella lista o nella scheda di un font. Puoi confrontarne fino a 8.</p><button class="btn acc" data-go="explore">Vai a Esplora</button>`; return; }
  const modes = [['side', 'Affiancati'], ['over', 'Sovrapposti'], ['grid', 'Glifi']];
  v.innerHTML = `<h2>Confronta</h2>
    <div class="tray">${fs.map(F => `<button class="achip" data-unc="${esc(F.key)}">${esc(F.n)}${ic('x')}</button>`).join('')}</div>
    <div class="seg" role="group">${modes.map(([k, l]) => `<button data-mode="${k}" aria-pressed="${P.cmpMode === k}">${l}</button>`).join('')}</div>
    <div class="pvbar" style="margin:12px 0"><input type="text" id="cText" value="${esc(P.cmpText)}" aria-label="Testo da confrontare"><label class="size"><input type="range" id="cSize" min="16" max="160" value="${P.cmpSize}" aria-label="Dimensione"></label></div>
    <div id="cOut"></div>`;
  renderCmpOut();
}
function renderCmpOut() {
  const out = $('#cOut'); if (!out) return;
  const fs = cmpFonts(), P = S.prefs, txt = P.cmpText || 'Rag 0O 1lI';
  out.style.setProperty('--cs', P.cmpSize + 'px'); out.style.setProperty('--gs', Math.min(P.cmpSize, 64) + 'px');
  if (P.cmpMode === 'side') {
    out.innerHTML = `<div class="cmpwrap">${fs.map(F => `<div class="crow"><small><span>${esc(F.n)}</span><span>${esc(catLabel(F.c))}</span></small><div class="t" style="font-family:${esc(F.css)};font-weight:${F.dw}">${esc(txt)}</div></div>`).join('')}</div>`;
  } else if (P.cmpMode === 'over') {
    if (fs.length < 2) { out.innerHTML = '<p class="muted">Aggiungi almeno due font per sovrapporli.</p>'; return; }
    const A = S.byKey.get(P.ovA) && S.compare.includes(P.ovA) ? P.ovA : fs[0].key;
    const B = S.byKey.get(P.ovB) && S.compare.includes(P.ovB) && P.ovB !== A ? P.ovB : fs.find(f => f.key !== A).key;
    const opt = sel => fs.map(F => `<option value="${esc(F.key)}" ${F.key === sel ? 'selected' : ''}>${esc(F.n)}</option>`).join('');
    out.innerHTML = `<div class="selrow"><select id="ovA" aria-label="Primo font">${opt(A)}</select><select id="ovB" aria-label="Secondo font">${opt(B)}</select></div>
      <div class="legend"><span>${esc(S.byKey.get(A).n)}</span><span class="lb">${esc(S.byKey.get(B).n)}</span></div>
      <canvas id="ovC" style="width:100%;border:1px solid var(--line);border-radius:12px;display:block"></canvas>
      <p class="muted">Le due scritte sono allineate sulla linea di base, così vedi subito le differenze di proporzioni e forma.</p>`;
    drawOverlay(S.byKey.get(A), S.byKey.get(B), txt);
  } else {
    const chars = [...new Set([...txt.replace(/\s/g, '')])].slice(0, 30);
    const cols = fs.slice(0, window.innerWidth < 500 ? 4 : 8);
    out.innerHTML = `${fs.length > cols.length ? `<p class="muted">Sullo schermo stretto mostro i primi ${cols.length} font.</p>` : ''}
      <table class="gtab"><thead><tr><th style="width:34px"></th>${cols.map(F => `<th>${esc(F.n)}</th>`).join('')}</tr></thead>
      <tbody>${chars.map(c => `<tr><td class="k">${esc(c)}</td>${cols.map(F => `<td style="font-family:${esc(F.css)};font-weight:${F.dw}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
}
async function drawOverlay(A, B, txt) {
  const c = $('#ovC'); if (!c) return;
  const dpr = window.devicePixelRatio || 1, W = c.clientWidth, size = S.prefs.cmpSize;
  const fa = `${A.dw} ${size}px ${A.css}`, fb = `${B.dw} ${size}px ${B.css}`;
  try { await Promise.all([document.fonts.load(fa, txt), document.fonts.load(fb, txt)]); } catch (e) {}
  if (!$('#ovC')) return;
  const x = c.getContext('2d');
  const wOf = t => { x.font = fa; const a = x.measureText(t).width; x.font = fb; return Math.max(a, x.measureText(t).width); };
  const maxW = W - 24;
  let s = size, lines;
  for (;;) { // a capo sulle parole; se una parola non entra, riduco
    const k = s / size, words = txt.split(/\s+/).filter(Boolean); lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (!cur || wOf(t) * k <= maxW) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    const widest = Math.max(...lines.map(l => wOf(l) * k), 1);
    if (widest <= maxW || s < 12) break;
    s = Math.max(11, s * maxW / widest);
  }
  const lh = s * 1.45, H = Math.round(lh * lines.length + s * 0.5 + 16);
  c.width = W * dpr; c.height = H * dpr; c.style.height = H + 'px';
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const col = v => { const e = document.createElement('i'); e.style.color = `var(${v})`; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const cA = col('--acc'), cB = col('--b'), cL = col('--line');
  lines.forEach((l, i) => {
    const base = 8 + s * 1.1 + i * lh;
    x.globalAlpha = 1; x.strokeStyle = cL; x.lineWidth = 1;
    x.beginPath(); x.moveTo(0, Math.round(base) + .5); x.lineTo(W, Math.round(base) + .5); x.stroke();
    x.globalAlpha = .72;
    x.font = `${A.dw} ${s}px ${A.css}`; x.fillStyle = cA; x.fillText(l, 12, base);
    x.font = `${B.dw} ${s}px ${B.css}`; x.fillStyle = cB; x.fillText(l, 12, base);
  });
}
$('#v-compare').addEventListener('click', e => {
  const u = e.target.closest('[data-unc]');
  if (u) { S.compare = S.compare.filter(k => k !== u.dataset.unc); persist('compare'); updateCBadge(); renderCompare(); return; }
  const m = e.target.closest('[data-mode]');
  if (m) { S.prefs.cmpMode = m.dataset.mode; persist('prefs'); renderCompare(); }
  const go = e.target.closest('[data-go]'); if (go) setView(go.dataset.go);
});
$('#v-compare').addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cText') { S.prefs.cmpText = t.value; persist('prefs'); clearTimeout(timers.ct); timers.ct = setTimeout(renderCmpOut, 150); }
  if (t.id === 'cSize') { S.prefs.cmpSize = +t.value; persist('prefs'); clearTimeout(timers.cs); timers.cs = setTimeout(renderCmpOut, 60); }
});
$('#v-compare').addEventListener('change', e => {
  if (e.target.id === 'ovA') { S.prefs.ovA = e.target.value; persist('prefs'); renderCmpOut(); }
  if (e.target.id === 'ovB') { S.prefs.ovB = e.target.value; persist('prefs'); renderCmpOut(); }
});
document.fonts.addEventListener('loadingdone', () => { if (S.view === 'compare' && S.prefs.cmpMode === 'over') { clearTimeout(timers.ov); timers.ov = setTimeout(renderCmpOut, 200); } });

/* ================= library ================= */
function filterSummary(f) {
  const parts = [];
  for (const g of GROUPS) { if (g.type === 'decor') continue; const v = f[g.k]; if (!isActive(g, v)) continue; parts.push(g.type === 'tri' ? chipLabel(g, v) : v.map(x => chipLabel(g, x)).join(', ')); }
  return parts.join(' · ');
}
function renderLibrary() {
  const v = $('#v-library'), customs = S.fonts.filter(F => F.src === 'u');
  const cols = Object.keys(S.cols).sort((a, b) => a.localeCompare(b, 'it'));
  const notes = Object.keys(S.notes).map(k => S.byKey.get(k)).filter(Boolean);
  const theme = S.prefs.theme || 'auto';
  v.innerHTML = `<h2>Raccolte</h2>
  <h3>Preferiti</h3>
  <div class="li"><div><b>${nf(S.fav.size)} font preferiti</b><small>Tocca la stella su un font per aggiungerlo</small></div>${S.fav.size ? '<button class="btn sm ghost" data-lib="fav">Mostra</button>' : ''}</div>
  <h3>Raccolte</h3>
  ${cols.map(n => `<div class="li"><div><b>${esc(n)}</b><small>${nf(S.cols[n].length)} font</small></div><button class="btn sm ghost" data-lib="col" data-n="${esc(n)}">Apri</button><button class="ibtn" data-lib="delcol" data-n="${esc(n)}" aria-label="Elimina raccolta">${ic('trash')}</button></div>`).join('') || '<p class="muted">Crea una raccolta dalla scheda di un font, con il pulsante segnalibro.</p>'}
  <h3>Ricerche salvate</h3>
  ${S.saved.map((s, i) => `<div class="li"><div><b>${esc(s.name)}</b><small>${esc(filterSummary(s.filters) || 'nessun filtro')}</small></div><button class="btn sm ghost" data-lib="apply" data-i="${i}">Applica</button><button class="ibtn" data-lib="delsaved" data-i="${i}" aria-label="Elimina ricerca">${ic('trash')}</button></div>`).join('') || '<p class="muted">Nel pannello Filtri usa «Salva ricerca» per riusare una combinazione.</p>'}
  <h3>I miei font</h3>
  <p class="muted" style="margin-top:0">Carica file TTF, OTF, WOFF o WOFF2. Vengono analizzati sul telefono e salvati solo qui.</p>
  <div class="btns"><button class="btn acc" data-lib="upload">${ic('up')}Carica font</button></div>
  <div id="upProg"></div>
  ${customs.map(F => `<div class="li"><div><b style="font-family:${esc(F.css)};font-size:20px">${esc(F.n)}</b><small>${esc(catLabel(F.c))} · aggiunto il ${new Date(F.added).toLocaleDateString('it-IT')}</small></div><button class="btn sm ghost" data-lib="open" data-k="${esc(F.key)}">Apri</button></div>`).join('')}
  ${notes.length ? `<h3>Note</h3>${notes.map(F => `<div class="li"><div><b>${esc(F.n)}</b><small>${esc(S.notes[F.key].slice(0, 90))}</small></div><button class="btn sm ghost" data-lib="open" data-k="${esc(F.key)}">Apri</button></div>`).join('')}` : ''}
  <h3>Backup</h3>
  <p class="muted" style="margin-top:0">Esporta preferiti, raccolte, note, ricerche e correzioni in un file. Importandolo su un altro telefono ritrovi tutto.</p>
  <label class="toggle"><input type="checkbox" id="expFonts" checked> Includi i miei font nel file</label>
  <div class="btns"><button class="btn ghost" data-lib="export">${ic('down')}Esporta</button><button class="btn ghost" data-lib="import">${ic('up')}Importa</button></div>
  <h3>Aspetto</h3>
  <div class="seg" role="group">${[['auto', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']].map(([k, l]) => `<button data-th="${k}" aria-pressed="${theme === k}">${l}</button>`).join('')}</div>
  <p class="muted" style="margin-top:22px">Catalogo: ${nf(S.fonts.filter(F => F.src === 'g').length)} famiglie Google Fonts, analizzate a dicembre 2026. I font si scaricano da Google quando li guardi e restano disponibili anche offline.</p>`;
  customs.forEach(F => ensureFace(F));
}
$('#v-library').addEventListener('click', async e => {
  const th = e.target.closest('[data-th]');
  if (th) { setTheme(th.dataset.th); renderLibrary(); return; }
  const b = e.target.closest('[data-lib]'); if (!b) return;
  const a = b.dataset.lib;
  const clearSearch = () => { S.F = blankFilters(); persist('filters'); S.q = ''; $('#q').value = ''; };
  if (a === 'fav') { clearSearch(); S.favOnly = true; S.setFilter = null; setView('explore'); compute(); }
  if (a === 'col') { clearSearch(); const n = b.dataset.n; S.setFilter = { label: n, keys: new Set(S.cols[n]) }; S.favOnly = false; setView('explore'); compute(); }
  if (a === 'delcol') confirmDlg(`Eliminare la raccolta «${b.dataset.n}»? I font restano nel catalogo.`, () => { delete S.cols[b.dataset.n]; persist('cols'); renderLibrary(); });
  if (a === 'apply') { const s = S.saved[+b.dataset.i]; S.F = Object.assign(blankFilters(), JSON.parse(JSON.stringify(s.filters))); S.q = s.q || ''; $('#q').value = S.q; S.setFilter = null; S.favOnly = false; persist('filters'); setView('explore'); compute(); }
  if (a === 'delsaved') { S.saved.splice(+b.dataset.i, 1); persist('saved'); renderLibrary(); }
  if (a === 'upload') $('#fontFile').click();
  if (a === 'open') pushOv('detail', b.dataset.k);
  if (a === 'export') exportData($('#expFonts').checked);
  if (a === 'import') $('#importFile').click();
});
function confirmDlg(msg, ok) {
  dialog(`<form method="dialog"><h3>Confermi?</h3><p>${esc(msg)}</p><div class="btns" style="justify-content:flex-end"><button class="btn sm ghost" value="no">Annulla</button><button class="btn sm" value="ok">Elimina</button></div></form>`,
    d => { d.onclose = () => { if (d.returnValue === 'ok') ok(); }; });
}
function setTheme(t) {
  S.prefs.theme = t; persist('prefs');
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  try { localStorage.setItem('glifo-theme', t); } catch (e) {}
}

/* ================= custom fonts ================= */
let otPromise;
function loadOpentype() {
  if (window.opentype) return Promise.resolve();
  return otPromise || (otPromise = new Promise((res) => { const s = document.createElement('script'); s.src = 'vendor/opentype.min.js'; s.onload = res; s.onerror = res; document.head.appendChild(s); }));
}
function guessCat(feat, name) {
  if (feat.mono) return 'mono';
  if (/script|hand|brush/i.test(name)) return 'hand';
  if (feat.serif && feat.serif !== 'none') return 'serif';
  return 'sans';
}
async function addCustom(buf, fileName, extra) {
  await loadOpentype();
  const r = extra && extra.feat ? extra : await GlifoAnalyze.analyzeFont(buf);
  const name = (extra && extra.name) || r.name || fileName.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ');
  const id = (extra && extra.id) || Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ot = r.ot || {};
  const rec = { id, name, buf, feat: r.feat || {}, sig: r.sig || null, ot, cat: (extra && extra.cat) || guessCat(r.feat || {}, name), designer: r.designer || null, added: (extra && extra.added) || Date.now() };
  await DB.put(rec);
  return addCustomRec(rec);
}
function addCustomRec(rec) {
  const ot = rec.ot || {};
  const F = prep({ id: rec.id, n: rec.name, c: rec.cat, d: rec.designer, li: 'CUSTOM', y: new Date(rec.added).getFullYear(), w: [ot.weightClass || 400], wi: [],
    ax: ot.axes || [], sub: ot.subsets || [], ft: ot.feats || [], gl: ot.glyphs || 0, f: rec.feat, sg: rec.sig, buf: rec.buf, added: rec.added, ot }, 'u');
  F.dw = F.ax.find(a => a[0] === 'wght') ? F.dw : 400;
  const old = S.byKey.get(F.key); if (old) S.fonts.splice(S.fonts.indexOf(old), 1);
  S.fonts.push(F); S.byKey.set(F.key, F); applyOver(F); simCache.clear();
  return F;
}
$('#fontFile').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  const prog = $('#upProg');
  let done = 0, ok = 0;
  for (const f of files) {
    if (prog) prog.innerHTML = `<p class="muted">Analizzo ${esc(f.name)} (${done + 1} di ${files.length})…</p><div class="prog"><i style="width:${Math.round(done / files.length * 100)}%"></i></div>`;
    try { await addCustom(await f.arrayBuffer(), f.name); ok++; } catch (err) { toast(`${f.name}: file non leggibile come font`); }
    done++;
  }
  toast(ok === 1 ? 'Font aggiunto' : `${ok} font aggiunti`);
  if (S.view === 'library') renderLibrary();
  compute();
});
function deleteCustom(F) {
  confirmDlg(`Eliminare «${F.n}» dai tuoi font?`, async () => {
    await DB.del(F.id);
    S.fonts.splice(S.fonts.indexOf(F), 1); S.byKey.delete(F.key); S.fav.delete(F.key); S.compare = S.compare.filter(k => k !== F.key);
    persist('fav'); persist('compare'); updateCBadge(); simCache.clear();
    backToExplore(); toast('Font eliminato');
  });
}

/* ================= export / import ================= */
function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
function exportData(withFonts) {
  const data = { app: 'glifo', version: 1, date: new Date().toISOString(), fav: [...S.fav], cols: S.cols, notes: S.notes, saved: S.saved, over: S.over, compare: S.compare, prefs: S.prefs };
  if (withFonts) data.custom = S.fonts.filter(F => F.src === 'u').map(F => ({ id: F.id, name: F.n, cat: F.c, designer: F.d, added: F.added, feat: F.f0, sig: F.sg, ot: F.ot, data: b64(F.buf) }));
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a'), d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `glifo-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Backup esportato');
}
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); if (d.app !== 'glifo') throw 0; } catch (err) { return toast('Questo file non è un backup di Glifo'); }
  (d.fav || []).forEach(k => S.fav.add(k));
  for (const [n, a] of Object.entries(d.cols || {})) S.cols[n] = [...new Set([...(S.cols[n] || []), ...a])];
  Object.assign(S.notes, d.notes || {});
  for (const s of d.saved || []) if (!S.saved.some(x => x.name === s.name)) S.saved.push(s);
  for (const [k, o] of Object.entries(d.over || {})) S.over[k] = Object.assign(S.over[k] || {}, o);
  let n = 0;
  for (const c of d.custom || []) {
    try { await addCustom(unb64(c.data), c.name, { id: c.id, name: c.name, cat: c.cat, added: c.added, feat: c.feat, sig: c.sig, ot: c.ot, designer: c.designer }); n++; } catch (err) {}
  }
  ['fav', 'cols', 'notes', 'saved', 'over'].forEach(persist);
  S.fonts.forEach(applyOver);
  toast(`Backup importato${n ? `, ${n} font personali` : ''}`);
  renderLibrary(); compute();
});

/* ================= init ================= */
async function init() {
  await DB.open();
  const kv = {};
  for (const k of ['prefs', 'fav', 'cols', 'notes', 'saved', 'over', 'compare', 'filters', 'sort']) kv[k] = await DB.get(k);
  if (kv.prefs) Object.assign(S.prefs, kv.prefs);
  S.fav = new Set(kv.fav || []); S.cols = kv.cols || {}; S.notes = kv.notes || {}; S.saved = kv.saved || []; S.over = kv.over || {}; S.compare = kv.compare || [];
  S.F = Object.assign(blankFilters(), kv.filters || {});
  for (const g of GROUPS) if (g.type !== 'decor' && g.type !== 'tri' && !Array.isArray(S.F[g.k])) S.F[g.k] = [];
  S.sort = kv.sort === 'sim' ? 'name' : (kv.sort || 'name');
  if (S.prefs.theme && S.prefs.theme !== 'auto') document.documentElement.dataset.theme = S.prefs.theme;
  $('#pvText').value = S.prefs.preset === 'custom' ? S.prefs.text : '';
  $('#pvSize').value = S.prefs.size; $('#list').style.setProperty('--ps', S.prefs.size + 'px');
  renderPresets();

  let data;
  try { data = await (await fetch('data/fonts.json')).json(); }
  catch (e) { $('#list').innerHTML = '<div class="empty">Non riesco a caricare il catalogo. Controlla la connessione e riapri l\'app.</div>'; return; }
  S.fonts = data.map(o => prep(o, 'g'));
  S.fonts.forEach(F => S.byKey.set(F.key, F));
  buildStats();
  S.fonts.forEach(applyOver);
  for (const rec of (await DB.all()) || []) { try { addCustomRec(rec); } catch (e) {} }
  S.compare = S.compare.filter(k => S.byKey.has(k));
  updateCBadge();
  compute();
  setTimeout(loadSig, 1200);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
init();
})();
