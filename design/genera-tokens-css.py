import json, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
light, dark = [], []
for t in d['color']['tokens']:
    v = t['value']
    if isinstance(v, str):
        ref = v.strip('{}')
        v = {'light': f"var(--{ref})", 'dark': f"var(--{ref})"}
    light.append(f"  --{t['name']}: {v['light']};")
    dark.append(f"  --{t['name']}: {v['dark']};")
for t in d['shadow']['tokens']:
    light.append(f"  --{t['name']}: {t['value']['light']};")
    dark.append(f"  --{t['name']}: {t['value']['dark']};")
common = []
fam = d['type']['families']
for k, v in fam.items():
    common.append(f"  --font-{k}: {v};")
for g in d['type']['groups']:
    for s in g['styles']:
        n = s['name']
        common.append(f"  --{n}-size: {s['fontSize']};")
        common.append(f"  --{n}-line: {s['lineHeight']};")
        common.append(f"  --{n}-weight: {s['fontWeight']};")
        if s.get('letterSpacing'):
            common.append(f"  --{n}-tracking: {s['letterSpacing']};")
        common.append(f"  --{n}-family: var(--font-{g['family']});")
for sec in ['spacing', 'radius', 'size']:
    for t in d[sec]['tokens']:
        common.append(f"  --{t['name']}: {t['value']};")
css = f"""/* Registro chiaro: variabili CSS generate da tokens.json. Non modificare a mano. */
:root {{
{chr(10).join(common)}
}}

/* Tema chiaro (predefinito) */
:root, [data-theme="light"] {{
  color-scheme: light;
{chr(10).join(light)}
}}

/* Tema scuro: segue il sistema se l'utente non ha scelto */
@media (prefers-color-scheme: dark) {{
  :root:not([data-theme="light"]) {{
    color-scheme: dark;
{chr(10).join('  '+l for l in dark)}
  }}
}}

/* Tema scuro scelto con il pulsante */
[data-theme="dark"] {{
  color-scheme: dark;
{chr(10).join(dark)}
}}
"""
open(out, 'w').write(css)
print(len(css.splitlines()), 'righe')
