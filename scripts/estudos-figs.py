#!/usr/bin/env python3
"""Gerador de figuras para os cursos do Estudos.

Uso:
  python3 scripts/estudos-figs.py apply <curso>     aplica scripts/figs/<curso>.json em estudos/data/<curso>.json
  python3 scripts/estudos-figs.py check <curso[@parte]>  valida a especificacao sem gravar
  python3 scripts/estudos-figs.py sheet <curso[@parte]> [n] gera /tmp/figs-<curso[@parte]>-<n>.html (12 licoes por pagina) para revisao visual

Especificacao (scripts/figs/<curso>.json): { "<id da licao>": { "alt": "descricao curta", "strip": [ {"i": "icone", "t": "rotulo", "hl": true} ],
   "extra": { "flow": ["a","b"] } | { "grid": {"h": ["col1","col2"], "r": [["a","b"]], "hl": [[linha, coluna]]} } | { "layers": [ {"t": "titulo", "rows": ["a","b"], "hl": [1]} ] } } }
As figuras sao inseridas no inicio da licao e marcadas para que a aplicacao seja repetivel.
"""
import json, re, sys, html, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'estudos', 'data')
SPEC = os.path.join(ROOT, 'scripts', 'figs')

S = 'stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"'
def sh(c, f='none'): return f'fill="{f}" stroke="{c}" {S}'
EXTRA = {
 'globe': f'<circle cx="24" cy="24" r="16" {sh("#0e7490","#cffafe")}/><ellipse cx="24" cy="24" rx="7" ry="16" {sh("#0e7490")}/><path d="M8,24 H40 M10,15 H38 M10,33 H38" {sh("#0e7490")}/>',
 'wifi': f'<path d="M8,19 Q24,5 40,19 M14,26 Q24,17 34,26 M19.5,32 Q24,28 28.5,32" {sh("#1d4ed8")}/><circle cx="24" cy="38" r="2.6" fill="#1d4ed8"/>',
 'book': f'<path d="M24,12 Q14,8 6,11 V37 Q14,34 24,38 Q34,34 42,37 V11 Q34,8 24,12 Z" {sh("#7c3aed","#ede9fe")}/><path d="M24,12 V38" {sh("#7c3aed")}/>',
 'speech': f'<path d="M7,10 H41 V32 H22 L13,40 V32 H7 Z" {sh("#0f766e","#ccfbf1")}/><path d="M14,18 H34 M14,25 H28" {sh("#0f766e")}/>',
 'clock': f'<circle cx="24" cy="24" r="16" {sh("#b45309","#fef3c7")}/><path d="M24,13 V24 L32,29" {sh("#b45309")}/>',
 'check': f'<circle cx="24" cy="24" r="16" {sh("#15803d","#dcfce7")}/><path d="M16,25 L22,31 L33,18" {sh("#15803d")}/>',
 'cross': f'<circle cx="24" cy="24" r="16" {sh("#b91c1c","#fee2e2")}/><path d="M17,17 L31,31 M31,17 L17,31" {sh("#b91c1c")}/>',
 'mail': f'<rect x="6" y="11" width="36" height="26" rx="3" {sh("#1d4ed8","#dbeafe")}/><path d="M7,13 L24,27 L41,13" {sh("#1d4ed8")}/>',
 'folder': f'<path d="M6,13 H19 L23,18 H42 V38 H6 Z" {sh("#a16207","#fef9c3")}/>',
 'network': f'<circle cx="24" cy="12" r="5" {sh("#047857","#d1fae5")}/><circle cx="11" cy="35" r="5" {sh("#047857","#d1fae5")}/><circle cx="37" cy="35" r="5" {sh("#047857","#d1fae5")}/><path d="M21,16.5 L13.5,30.5 M27,16.5 L34.5,30.5 M16,35 H32" {sh("#047857")}/>',
 'monitor': f'<rect x="6" y="9" width="36" height="25" rx="2" {sh("#334155","#e2e8f0")}/><path d="M18,41 H30 M24,34 V41" {sh("#334155")}/>',
 'phone': f'<rect x="14" y="5" width="20" height="38" rx="4" {sh("#4338ca","#e0e7ff")}/><path d="M21,37 H27" {sh("#4338ca")}/>',
 'calendar': f'<rect x="7" y="10" width="34" height="30" rx="3" {sh("#be123c","#ffe4e6")}/><path d="M7,19 H41 M16,6 V13 M32,6 V13" {sh("#be123c")}/><path d="M15,26 H19 M22,26 H26 M29,26 H33 M15,32 H19 M22,32 H26" {sh("#be123c")}/>',
 'pencil': f'<path d="M9,39 L11,30 L32,9 L39,16 L18,37 Z M28,13 L35,20" {sh("#b45309","#fef3c7")}/>',
 'bulb': f'<path d="M24,6 A11,11 0 0 1 31,26 C29,28 29,30 29,33 H19 C19,30 19,28 17,26 A11,11 0 0 1 24,6 Z" {sh("#ca8a04","#fef9c3")}/><path d="M19,38 H29 M21,42 H27" {sh("#ca8a04")}/>',
 'people': f'<circle cx="17" cy="17" r="6" {sh("#6d28d9","#ede9fe")}/><path d="M5,38 C5,29 11,26 17,26 C23,26 29,29 29,38 Z" {sh("#6d28d9","#ede9fe")}/><circle cx="33" cy="19" r="5" {sh("#7c3aed","#f5f3ff")}/><path d="M31,27 C38,26 43,30 43,38 H33" {sh("#7c3aed")}/>',
 'flag': f'<path d="M12,42 V8 M12,9 H36 L31,17 L36,25 H12" {sh("#c2410c","#ffedd5")}/>',
 'swap': f'<path d="M8,17 H36 M30,10 L37,17 L30,24 M40,32 H12 M18,25 L11,32 L18,39" {sh("#0369a1")}/>',
 'tag': f'<path d="M6,24 L24,6 H40 V22 L22,40 Z" {sh("#0f766e","#ccfbf1")}/><circle cx="32" cy="14" r="2.6" fill="#0f766e"/>',
 'terminal': f'<rect x="5" y="9" width="38" height="30" rx="3" {sh("#1f2937","#111827")}/><path d="M12,19 L19,24 L12,29" {sh("#4ade80")}/><path d="M23,30 H33" {sh("#e5e7eb")}/>',
 'cable': f'<path d="M6,34 C16,34 16,14 26,14 H34" {sh("#475569")}/><rect x="34" y="9" width="9" height="10" rx="1.5" {sh("#475569","#e2e8f0")}/><rect x="3" y="29" width="8" height="10" rx="1.5" {sh("#475569","#e2e8f0")}/>',
 'money': f'<rect x="5" y="12" width="38" height="24" rx="3" {sh("#15803d","#dcfce7")}/><circle cx="24" cy="24" r="6" {sh("#15803d")}/><path d="M10,18 V18 M38,30 V30" {sh("#15803d")}/>',
 'scale': f'<path d="M24,8 V40 M12,40 H36 M9,14 H39 M9,14 L4,26 H14 Z M39,14 L34,26 H44 Z" {sh("#92400e","#fef3c7")}/>',
}
ICONS = {**json.load(open(os.path.join(SPEC, 'icons-base.json'))), **EXTRA}
INK = '#1b2a3a'; BLUE = '#1f5fa8'

def esc(s): return html.escape(str(s), quote=True)

def wrap(label, lim):
    if len(label) <= lim: return [label]
    ws = label.split(' '); a = ''; 
    for i, w in enumerate(ws):
        if len((a + ' ' + w).strip()) > lim and a: return [a, ' '.join(ws[i:])[:lim + 3]]
        a = (a + ' ' + w).strip()
    return [a]

def strip(items, alt):
    n = len(items); W = 700; cw = W / n; lim = max(10, int(cw / 6.6))
    two = any(len(wrap(it['t'], lim)) > 1 for it in items)
    H = 118 + (14 if two else 0)
    p = [f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg" font-family="DejaVu Sans, sans-serif" role="img" aria-label="{esc(alt)}">',
         f'<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="{BLUE}"/></marker></defs>']
    for k in range(n - 1):
        x1 = (k + .5) * cw + 40; x2 = (k + 1.5) * cw - 40
        if x2 - x1 > 10: p.append(f'<line x1="{x1:.1f}" y1="38" x2="{x2:.1f}" y2="38" stroke="{BLUE}" stroke-width="1.8" marker-end="url(#ah)"/>')
    for k, it in enumerate(items):
        cx = (k + .5) * cw
        if it.get('hl'): p.append(f'<rect x="{cx-36:.1f}" y="2" width="72" height="72" rx="12" fill="#fde9a8" stroke="#c99a1a"/>')
        p.append(f'<g transform="translate({cx-31.2:.1f},8) scale(1.3)">{ICONS[it["i"]]}</g>')
        for j, ln in enumerate(wrap(it['t'], lim)):
            p.append(f'<text x="{cx:.1f}" y="{88 + 14*j}" text-anchor="middle" font-size="11.5" font-weight="bold" fill="{INK}">{esc(ln)}</text>')
    p.append('</svg>')
    return '<div class="fig" data-g="1">' + ''.join(p) + '</div>'

def extra(e):
    if 'flow' in e:
        parts = []
        for k, t in enumerate(e['flow']):
            hl = ''; 
            if isinstance(t, dict): hl = ' hl' if t.get('hl') else ''; t = t['t']
            if k: parts.append('<span class="fa">&#9654;</span>')
            parts.append(f'<span class="fb{hl}">{esc(t)}</span>')
        return '<div class="fig" data-g="1"><div class="flow">' + ''.join(parts) + '</div></div>'
    if 'grid' in e:
        g = e['grid']; hl = {tuple(x) for x in g.get('hl', [])}
        h = '<tr>' + ''.join(f'<th>{esc(c)}</th>' for c in g['h']) + '</tr>'
        r = ''.join('<tr>' + ''.join(f'<td{" class=\"hl\"" if (i, j) in hl else ""}>{esc(c)}</td>' for j, c in enumerate(row)) + '</tr>' for i, row in enumerate(g['r']))
        return f'<div class="fig" data-g="1"><table class="grid">{h}{r}</table></div>'
    if 'layers' in e:
        cols = ''
        for L in e['layers']:
            hl = set(L.get('hl', []))
            cols += '<div class="stk"><div class="st">' + esc(L['t']) + '</div>' + ''.join(f'<div class="sl{" hl" if i in hl else ""}">{esc(x)}</div>' for i, x in enumerate(L['rows'])) + '</div>'
        return f'<div class="fig" data-g="1"><div class="stacks">{cols}</div></div>'
    raise ValueError('extra desconhecido')

def build(spec):
    out = strip(spec['strip'], spec.get('alt') or 'Diagrama da licao')
    if spec.get('extra'): out += extra(spec['extra'])
    return out

def problems(spec, u=None):
    pr = []
    st = spec.get('strip') or []
    if not 2 <= len(st) <= 6: pr.append('strip deve ter de 2 a 6 itens')
    for it in st:
        if it.get('i') not in ICONS: pr.append('icone desconhecido: %s' % it.get('i'))
        if not it.get('t') or len(it['t']) > 34: pr.append('rotulo vazio ou longo: %s' % it.get('t'))
    e = spec.get('extra')
    if e:
        if 'flow' in e and not 2 <= len(e['flow']) <= 7: pr.append('flow: 2 a 7 itens')
        if 'grid' in e:
            g = e['grid']
            if any(len(r) != len(g['h']) for r in g['r']): pr.append('grid: linhas com numero de colunas diferente')
            if not 2 <= len(g['r']) <= 8: pr.append('grid: 2 a 8 linhas')
        if 'layers' in e and not 2 <= len(e['layers']) <= 3: pr.append('layers: 2 ou 3 colunas')
    if not spec.get('alt'): pr.append('alt ausente')
    return pr

FIG = re.compile(r'^(?:<div class="fig" data-g="1">.*?</div>(?=<div class="fig" data-g="1">|<div class="callout|<h4|<p|<div class="flow|$))+', re.S)
def strip_old(h):
    # remove figuras geradas anteriormente (marcadas com data-g) no inicio da licao
    while h.startswith('<div class="fig" data-g="1">'):
        i = h.find('</svg></div>') if h.startswith('<div class="fig" data-g="1"><svg') else -1
        if i >= 0: h = h[i + len('</svg></div>'):]; continue
        # figuras nao-svg: terminam no fim do bloco fig (conta divs)
        depth = 0; j = 0
        for m in re.finditer(r'<div\b|</div>', h):
            depth += 1 if m.group(0) == '<div' else -1
            if depth == 0: j = m.end(); break
        h = h[j:]
    return h

def load(c): return json.load(open(os.path.join(DATA, c + '.json'), encoding='utf-8'))

def main():
    cmd, arg = sys.argv[1], sys.argv[2]; course = arg.split('@')[0]
    d = load(course)
    if cmd == 'apply' and '@' not in arg:
        spec = {}
        for fn in sorted(os.listdir(SPEC)):
            if fn == course + '.json' or fn.startswith(course + '@'): spec.update(json.load(open(os.path.join(SPEC, fn), encoding='utf-8')))
    else: spec = json.load(open(os.path.join(SPEC, arg + '.json'), encoding='utf-8'))
    units = {u['id']: u for m in d['modules'] for u in m['units']}
    bad = 0
    for uid, s in spec.items():
        if uid not in units: print('licao inexistente:', uid); bad += 1; continue
        for p in problems(s): print(uid, p); bad += 1
    cover = len([u for u in units if u in spec])
    print(f'{course}: {cover}/{len(units)} licoes com figura; {bad} problemas')
    if cmd == 'check': sys.exit(1 if bad else 0)
    if bad: sys.exit(1)
    if cmd == 'apply':
        for uid, s in spec.items():
            u = units[uid]; u['html'] = build(s) + strip_old(u['html'])
        pth = os.path.join(DATA, course + '.json'); compact = not open(pth, encoding='utf-8').read(3).startswith('{\n')
        with open(pth, 'w', encoding='utf-8') as f:
            if compact: json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
            else: json.dump(d, f, ensure_ascii=False, indent=1)
        print('gravado')
    if cmd == 'sheet':
        k = int(sys.argv[3]) if len(sys.argv) > 3 else 0
        ids = [u for u in units if u in spec][k*12:(k+1)*12]
        css = open(os.path.join(ROOT, 'estudos', 'estudos.css')).read()
        body = ''.join(f'<h4>{esc(units[i]["title"])} ({i})</h4>' + build(spec[i]) for i in ids)
        open(f'/tmp/figs-{arg}-{k}.html', 'w').write(f'<html><head><meta charset="utf-8"><style>{css}body{{padding:10px;max-width:760px;margin:auto;background:#000;color:#eee}}</style></head><body>{body}</body></html>')

if __name__ == '__main__': main()
