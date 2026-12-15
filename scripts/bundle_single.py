"""Packs each build into one self-contained HTML file (v1.34), for sharing as a page.

    npm run bundle        (builds both, then runs this)
    python3 scripts/bundle_single.py [out-dir]

Writes two-by-two-live.html (from dist-live/) and two-by-two-testing.html (from
dist-testing/) into out-dir (default: dist-single/). Scripts, styles and the
animal picture atlas are inlined.
"""
import base64, glob, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out_dir = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(root, 'dist-single')
os.makedirs(out_dir, exist_ok=True)

for build in ('live', 'testing'):
    dist = os.path.join(root, f'dist-{build}')
    html = open(os.path.join(dist, 'index.html')).read()
    js = open(glob.glob(os.path.join(dist, 'assets', 'index-*.js'))[0]).read()
    css = open(glob.glob(os.path.join(dist, 'assets', 'index-*.css'))[0]).read()
    png = glob.glob(os.path.join(dist, 'assets', 'animals-*.png'))[0]
    uri = 'data:image/png;base64,' + base64.b64encode(open(png, 'rb').read()).decode()
    name = os.path.basename(png)
    assert name in js
    js = re.sub(r'(["\'`])[^"\'`]*' + re.escape(name) + r'\1', lambda m: m.group(1) + uri + m.group(1), js)
    js = js.replace('</script', '<\\/script')
    html = re.sub(r'<script type="module" crossorigin src="[^"]+"></script>', '', html)
    html = re.sub(r'<link rel="stylesheet" crossorigin href="[^"]+">', lambda m: '<style>' + css + '</style>', html)
    html = html.replace('</body>', '<script type="module">' + js + '</script></body>')
    path = os.path.join(out_dir, f'two-by-two-{build}.html')
    open(path, 'w').write(html)
    print(path, len(html))
