"""Rigenera data/fonts.json e data/sig.json da una copia del repository google/fonts.

Uso (dalla cartella del progetto, serve Python 3 con playwright installato):
  git clone --depth 1 --filter=blob:none --sparse https://github.com/google/fonts ../gf
  python tools/aggiorna_indice.py ../gf
Lo script scarica solo i METADATA e un file "Regular" per famiglia, poi analizza
ogni font in Chromium con lo stesso codice usato dall'app (js/analyze.js).
"""
import json, os, re, glob, sys, subprocess, time, functools, threading, http.server, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GF = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '..', 'gf'))

def git(*a): subprocess.run(['git', '-C', GF, *a], check=True)

def read_meta():
    out = []
    for p in sorted(glob.glob(os.path.join(GF, '*', '*', 'METADATA.pb'))):
        t = open(p, encoding='utf-8').read()
        one = lambda k: (re.search(r'^%s: "(.*)"' % k, t, re.M) or [None, None])[1]
        fonts = []
        for b in re.findall(r'^fonts \{(.*?)^\}', t, re.M | re.S):
            g = lambda k: (re.search(r'%s: "?([^"\n]*)"?' % k, b) or [None, None])[1]
            fonts.append({'style': g('style'), 'weight': int(g('weight') or 400), 'file': g('filename')})
        if not fonts: continue
        axes = [[re.search(r'tag: "(.*)"', b).group(1), float(re.search(r'min_value: ([-\d.]+)', b).group(1)),
                 float(re.search(r'max_value: ([-\d.]+)', b).group(1))] for b in re.findall(r'^axes \{(.*?)^\}', t, re.M | re.S)]
        norm = [f for f in fonts if f['style'] == 'normal'] or fonts
        reg = min(norm, key=lambda f: abs(f['weight'] - 400))
        out.append({'n': one('name'), 'dir': os.path.relpath(os.path.dirname(p), GF), 'des': one('designer'), 'lic': one('license'),
                    'cat': one('category'), 'stroke': one('stroke'), 'cls': re.findall(r'^classifications: "(.*)"', t, re.M),
                    'date': one('date_added'), 'script': one('primary_script'),
                    'w': sorted({f['weight'] for f in fonts if f['style'] != 'italic'}), 'wi': sorted({f['weight'] for f in fonts if f['style'] == 'italic'}),
                    'ax': axes, 'sub': [s for s in re.findall(r'^subsets: "(.*)"', t, re.M) if s != 'menu'], 'file': reg['file']})
    return out

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def main():
    git('sparse-checkout', 'init', '--no-cone')
    open(os.path.join(GF, '.git', 'info', 'sparse-checkout'), 'w').write('/*/*/METADATA.pb\n'); git('checkout', 'HEAD')
    meta = read_meta()
    pats = ['/*/*/METADATA.pb'] + ['/' + m['dir'] + '/' + m['file'].replace('[', '\\[').replace(']', '\\]') for m in meta]
    open(os.path.join(GF, '.git', 'info', 'sparse-checkout'), 'w').write('\n'.join(pats) + '\n'); git('checkout', 'HEAD')
    # server: /app -> progetto, /gf -> font
    os.makedirs('/tmp/glifo-srv', exist_ok=True)
    for name, tgt in (('app', ROOT), ('gf', GF)):
        l = os.path.join('/tmp/glifo-srv', name)
        if not os.path.exists(l): os.symlink(tgt, l)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), functools.partial(H, directory='/tmp/glifo-srv'))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    raw = {}
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(); pg.goto('http://127.0.0.1:8799/app/tools/build.html')
        for i in range(0, len(meta), 25):
            urls = [['/gf/' + urllib.parse.quote(m['dir'] + '/' + m['file']), m['n']] for m in meta[i:i + 25]]
            raw.update(pg.evaluate('''async (urls)=>{const out={};for(const [u,n] of urls){try{const b=await (await fetch(u)).arrayBuffer();out[n]=await GlifoAnalyze.analyzeFont(b);}catch(e){out[n]={err:String(e)}}}return out}''', urls))
            print(f'{min(i + 25, len(meta))}/{len(meta)}', flush=True)
        b.close()
    srv.shutdown()
    CAT = {'SANS_SERIF': 'sans', 'SERIF': 'serif', 'DISPLAY': 'display', 'HANDWRITING': 'hand', 'MONOSPACE': 'mono'}
    SKIP = set('kern mark mkmk ccmp locl aalt rvrn init medi fina isol rlig abvm blwm abvs blws pres psts akhn half haln nukt vatu cjct rphf blwf pstf abvf pref rkrf curs dist size'.split())
    fonts, sig = [], {}
    for m in meta:
        r = raw.get(m['n'], {}); f = r.get('feat') or {}; ot = r.get('ot') or {}
        for k in ('xh', 'asc', 'wt', 'ct', 'round', 'wd', 'ap', 'zO'):
            if k in f and (f[k] is None or f[k] < 0 or f[k] > 4): f.pop(k)
        o = {'n': m['n'], 'c': CAT.get(m['cat'], 'display'), 'd': m['des'], 'li': m['lic'], 'y': int((m['date'] or '2010')[:4]),
             'w': m['w'] or m['wi'], 'wi': m['wi'], 'ax': m['ax'], 'sub': m['sub'], 'ft': [t for t in (ot.get('feats') or []) if t not in SKIP],
             'gl': ot.get('glyphs', 0), 'f': f, 'p': m['dir'] + '/' + m['file']}
        if m['stroke']: o['st'] = m['stroke'].lower()
        if m['cls']: o['cl'] = [c.lower() for c in m['cls']]
        if m['script']: o['sc'] = m['script']
        fonts.append(o)
        if r.get('sig'): sig[m['n']] = r['sig']
    json.dump(fonts, open(os.path.join(ROOT, 'data', 'fonts.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump(sig, open(os.path.join(ROOT, 'data', 'sig.json'), 'w'), separators=(',', ':'))
    print('Fatto:', len(fonts), 'famiglie. Ricordati di cambiare la versione in sw.js (glifo-v1 -> glifo-v2).')

if __name__ == '__main__':
    main()
