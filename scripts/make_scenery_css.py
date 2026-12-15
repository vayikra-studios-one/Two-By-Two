"""Writes the themed level backdrops (v1.14) as CSS built from small SVG tiles.
Usage: python3 scripts/make_scenery_css.py src/game/ui/scenery.css"""
from urllib.parse import quote

def svg(w, h, body):
    s = f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}' viewBox='0 0 {w} {h}' preserveAspectRatio='none'>{body}</svg>"
    return "url(\"data:image/svg+xml," + quote(s, safe=" =:/',()") + "\")"

# Rolling hills (two tones), 600 wide.
hills_far = svg(600, 160, "<path d='M0 90 C80 40 170 40 250 80 S420 130 480 70 S570 40 600 90 V160 H0Z' fill='#7fae6a'/>")
hills_near = svg(500, 120, "<path d='M0 70 C70 30 160 30 230 60 S380 100 440 55 S490 40 500 70 V120 H0Z' fill='#5d9450'/>"
    + "".join(f"<circle cx='{x}' cy='{y}' r='3' fill='{c}'/>" for x, y, c in [(40,78,'#fff3a6'),(95,64,'#ffc2d6'),(150,80,'#fff'),(210,66,'#fff3a6'),(275,88,'#ffc2d6'),(330,92,'#fff'),(395,80,'#fff3a6'),(455,70,'#ffc2d6')]))
cloud = svg(900, 200, "<g fill='#ffffff' fill-opacity='0.55'><ellipse cx='150' cy='70' rx='90' ry='26'/><ellipse cx='200' cy='55' rx='55' ry='28'/><ellipse cx='610' cy='120' rx='110' ry='24'/><ellipse cx='660' cy='104' rx='60' ry='26'/></g>")
storm_cloud = svg(900, 220, "<g fill='#2a343b' fill-opacity='0.85'><ellipse cx='120' cy='60' rx='160' ry='50'/><ellipse cx='300' cy='40' rx='140' ry='45'/><ellipse cx='520' cy='70' rx='170' ry='55'/><ellipse cx='760' cy='45' rx='160' ry='50'/></g><g fill='#3e4a52' fill-opacity='0.7'><ellipse cx='220' cy='110' rx='150' ry='34'/><ellipse cx='640' cy='120' rx='170' ry='36'/></g>")
ararat = svg(1000, 300, "<path d='M0 300 L160 190 L260 230 L420 70 L470 52 L520 72 L700 210 L800 170 L1000 300Z' fill='#5d6f86'/>"
    "<path d='M420 70 L470 52 L520 72 L560 105 L530 98 L505 112 L480 96 L455 114 L430 98 L392 104Z' fill='#f4f6fb'/>")
range_near = svg(700, 200, "<path d='M0 200 L0 120 L90 60 L170 120 L260 50 L360 130 L450 80 L560 140 L640 90 L700 120 L700 200Z' fill='#3e4b5f'/>")
pines = svg(240, 170, "<g fill='#1d2338'>"
    + "".join(f"<path d='M{x} {170-h} L{x+w/2} 170 L{x-w/2} 170Z'/><path d='M{x} {170-h*0.75} L{x+w*0.62} {170-h*0.2} L{x-w*0.62} {170-h*0.2}Z'/>" for x, h, w in [(30,120,46),(85,150,54),(140,100,40),(190,135,50),(235,110,44)])
    + "</g>")
pines_far = svg(260, 130, "<g fill='#2f3157'>"
    + "".join(f"<path d='M{x} {130-h} L{x+w/2} 130 L{x-w/2} 130Z'/>" for x, h, w in [(20,80,36),(70,105,40),(125,70,32),(175,95,38),(225,85,36)])
    + "</g>")
hedge = svg(300, 140, "<g fill='#2d4a26'>" + "".join(f"<circle cx='{x}' cy='{y}' r='{r}'/>" for x, y, r in [(20,100,40),(70,85,45),(130,95,42),(185,80,48),(245,92,44),(300,100,40),(0,100,40)]) + "<rect y='100' width='300' height='40'/></g>"
    + "<g fill='#7a9b4a'>" + "".join(f"<path d='M{x} {y} l5 -9 l5 9z'/>" for x, y in [(40,70),(110,62),(170,55),(230,66),(275,74)]) + "</g>")
hedge_far = svg(300, 110, "<g fill='#41613a'>" + "".join(f"<circle cx='{x}' cy='{y}' r='{r}'/>" for x, y, r in [(10,80,34),(65,70,40),(130,78,36),(190,66,42),(250,76,38),(300,80,34)]) + "<rect y='80' width='300' height='30'/></g>")
acacia = svg(700, 200, "<g fill='#3b1d1a'><path d='M0 170 Q350 150 700 170 V200 H0Z'/>"
    "<path d='M180 172 L186 120 L160 96 L166 94 L190 114 L196 90 L202 90 L198 118 L226 100 L230 104 L200 126 L196 172Z'/>"
    "<ellipse cx='194' cy='88' rx='62' ry='13'/><ellipse cx='160' cy='94' rx='30' ry='9'/><ellipse cx='228' cy='98' rx='28' ry='8'/>"
    "<path d='M520 172 L524 140 L506 126 L510 124 L526 136 L530 122 L534 122 L532 140 L536 172Z'/><ellipse cx='526' cy='120' rx='34' ry='8'/>"
    + "".join(f"<path d='M{x} 172 l3 -14 l3 14z'/>" for x in range(20, 700, 37)) + "</g>")
waves_far = svg(400, 60, "<path d='M0 30 Q50 10 100 30 T200 30 T300 30 T400 30 V60 H0Z' fill='#2f7f84' fill-opacity='0.7'/>")
waves_near = svg(300, 60, "<path d='M0 28 Q37 8 75 28 T150 28 T225 28 T300 28 V60 H0Z' fill='#1c5a66'/><path d='M0 28 Q37 8 75 28 T150 28 T225 28 T300 28' fill='none' stroke='#cfeff0' stroke-opacity='0.35' stroke-width='3'/>")
# Rain (v1.21 seamless, v1.23 random-looking). Three layers of rain at different
# depths: far (small, faint, slow), middle and near (long, bright, fast). Each
# layer is a big tile of randomly placed streaks. A tile's width and height are in
# the same ratio as the streaks' slant (6 across for every 22 down), so one loop of
# a layer slides it exactly one tile along the slant and it joins up seamlessly.
# The layers loop 5, 11 and 10 times in 33 s (6.6 s, 3 s and 3.3 s each). Those
# counts share no common factor, so the three only line up again after the full
# 33 s: until then the rain never looks the same twice, and at 33 s the whole
# pattern meets its start and carries on seamlessly.
import random as _r
SLANT = 6 / 22
RAIN_LOOP_S = 33
RAIN_LAYERS = [
    # name, tile height, streak length, stroke width, opacity, drops, loops per 33 s
    ("far", 1210, 14, 1.1, 0.22, 150, 5),
    ("mid", 880, 22, 1.6, 0.32, 120, 11),
    ("near", 1540, 34, 2.2, 0.42, 95, 10),
]


def rain_tile(height: int, length: int, width: float, opacity: float, drops: int, seed: int) -> tuple[str, int]:
    w = round(height * SLANT)
    rng = _r.Random(seed)
    dx, dy = length * SLANT, length
    lines = []
    for _ in range(drops):
        # Anywhere in the tile, kept off its edges so no streak is cut where tiles meet.
        x = rng.uniform(dx + 3, w - 3)
        y = rng.uniform(3, height - dy - 3)
        k = rng.uniform(0.7, 1.15)  # some drops a little shorter or longer
        o = opacity * rng.uniform(0.65, 1.15)
        lines.append(f"<line x1='{x:.1f}' y1='{y:.1f}' x2='{x - dx * k:.1f}' y2='{y + dy * k:.1f}' stroke-opacity='{o:.2f}'/>")
    body = f"<g stroke='#cfe3ef' stroke-width='{width}' stroke-linecap='round'>" + "".join(lines) + "</g>"
    return svg(w, height, body), w


RAIN = {}
for i, (name, h, length, width, op, n, loops) in enumerate(RAIN_LAYERS):
    url, w = rain_tile(h, length, width, op, n, seed=23 + i)
    RAIN[name] = {"url": url, "w": w, "h": h, "dur": round(RAIN_LOOP_S / loops, 4)}
fireflies = svg(400, 300, "".join(f"<circle cx='{x}' cy='{y}' r='{r}' fill='#ffe98a' fill-opacity='{o}'/>" for x, y, r, o in [(40,60,2.2,.9),(130,170,1.6,.7),(220,90,2,.8),(300,210,1.8,.8),(360,120,2.4,.9),(90,250,1.5,.6),(250,30,1.4,.6)]))
stars = svg(500, 260, "".join(f"<circle cx='{x}' cy='{y}' r='{r}' fill='#fff' fill-opacity='{o}'/>" for x, y, r, o in [(30,40,1.2,.8),(90,110,0.9,.6),(160,30,1.4,.9),(230,80,1,.7),(300,20,1.1,.8),(350,140,0.8,.5),(420,60,1.3,.9),(470,120,1,.6),(60,180,0.8,.5),(270,190,0.9,.5)]))
birds = svg(500, 200, "<g fill='none' stroke='#26323a' stroke-width='2.2' stroke-linecap='round'>" + "".join(f"<path d='M{x} {y} q7 -7 14 0 q7 -7 14 0'/>" for x, y in [(80,60),(130,85),(360,40)]) + "</g>")

rain_keyframes = "\n".join(
    f"@keyframes sc-rain-{n} {{{{ from {{{{ transform: translate(0, -{r['h']}px); }}}} to {{{{ transform: translate(-{r['w']}px, 0); }}}} }}}}".replace("{{", "{").replace("}}", "}")
    for n, r in RAIN.items()
)
_rain_sel = {"far": ".sc-rain::before", "mid": ".sc-fx::before", "near": ".sc-rain::after"}
# Home (v1.37): only the far and near rain, fainter: a light shower.
home_rain = "#scenery[data-theme='home'] .sc-rain { display: block; }\n" + "\n".join(
    f"#scenery[data-theme='home'] {_rain_sel[n]} {{ left: 0; top: 0; width: calc(100% + {r['w']}px); height: calc(100% + {r['h']}px); "
    f"background: {r['url']} repeat 0 0 / {r['w']}px {r['h']}px; opacity: 0.5; animation: sc-rain-{n} {r['dur'] * 1.25:.4f}s linear infinite; }}"
    for n, r in RAIN.items() if n != "mid"
)
rain_layers = "#scenery[data-theme='storm'] .sc-rain { display: block; }\n" + "\n".join(
    f"#scenery[data-theme='storm'] {_rain_sel[n]} {{ left: 0; top: 0; width: calc(100% + {r['w']}px); height: calc(100% + {r['h']}px); "
    f"background: {r['url']} repeat 0 0 / {r['w']}px {r['h']}px; animation: sc-rain-{n} {r['dur']}s linear infinite; }}"
    for n, r in RAIN.items()
)

css = f"""/* ---------- Level scenery (v1.14) ----------
   Each level names a theme (levels/*.json "theme"); the Ui sets it on #scenery.
   Layers: the element's own background is the sky; .sc-far and .sc-near are
   repeating silhouettes along the bottom; .sc-fx holds weather and life
   (clouds, rain, fireflies, stars), moved with transforms only so it stays cheap.
   Generated by scripts/make_scenery_css.py (python3 scripts/make_scenery_css.py src/game/ui/scenery.css) — edit that, not this file. */
#scenery {{
  position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none;
  background: transparent; transition: opacity 0.6s;
}}
#scenery > div {{ position: absolute; left: 0; right: 0; bottom: 0; pointer-events: none; }}
#scenery .sc-rain {{ top: 0; display: none; }}
#scenery .sc-rain::before, #scenery .sc-rain::after {{ content: ''; position: absolute; }}
#scenery .sc-far {{ height: 34%; background-repeat: repeat-x; background-position: bottom left; }}
#scenery .sc-near {{ height: 22%; background-repeat: repeat-x; background-position: bottom left; }}
#scenery .sc-fx {{ top: 0; }}
#scenery .sc-fx::before, #scenery .sc-fx::after {{ content: ''; position: absolute; }}
#scenery:not([data-theme]) > div, #scenery[data-theme='sea'] > div {{ display: none; }}
/* Keep the top bar readable over any sky. */
#hud {{ background: linear-gradient(180deg, rgba(10, 20, 28, 0.45), rgba(10, 20, 28, 0)); }}

/* Drifting clouds: a wide strip that slides one tile width and repeats. */
@keyframes sc-drift {{ from {{ transform: translateX(0); }} to {{ transform: translateX(-900px); }} }}
@keyframes sc-slide-300 {{ from {{ transform: translateX(0); }} to {{ transform: translateX(-300px); }} }}
@keyframes sc-slide-400 {{ from {{ transform: translateX(0); }} to {{ transform: translateX(-400px); }} }}
{rain_keyframes}
@keyframes sc-flicker {{ 0%, 100% {{ opacity: 0.25; }} 50% {{ opacity: 1; }} }}
@keyframes sc-flash {{ 0%, 93%, 100% {{ opacity: 0; }} 94% {{ opacity: 0.22; }} 95% {{ opacity: 0.04; }} 96.5% {{ opacity: 0.16; }} }}
@keyframes sc-bob {{ 0%, 100% {{ transform: translateY(0); }} 50% {{ transform: translateY(6px); }} }}

/* Meadow: dawn sky, rolling hills with flowers, white clouds. */
#scenery[data-theme='meadow'] {{ background: linear-gradient(180deg, #24607a 0%, #5fa5b8 40%, #cfe2c0 70%, #f3dba4 100%); }}
#scenery[data-theme='meadow'] .sc-far {{ background-image: {hills_far}; background-size: 600px 100%; }}
#scenery[data-theme='meadow'] .sc-near {{ background-image: {hills_near}; background-size: 500px 100%; }}
#scenery[data-theme='meadow'] .sc-fx::before {{ left: 0; top: 6%; width: calc(100% + 900px); height: 200px; background: {cloud} repeat-x 0 0 / 900px 200px; animation: sc-drift 140s linear infinite; }}

/* Mountain: evening over Ararat, snow on the peak. */
#scenery[data-theme='mountain'] {{ background: linear-gradient(180deg, #1f3550 0%, #4f6f92 45%, #c9b5a0 80%, #e8c8a0 100%); }}
#scenery[data-theme='mountain'] .sc-far {{ height: 46%; background-image: {ararat}; background-size: 1000px 100%; background-position: calc(50% - 360px) bottom; background-repeat: no-repeat; }}
#scenery[data-theme='mountain'] .sc-near {{ background-image: {range_near}; background-size: 700px 100%; }}
#scenery[data-theme='mountain'] .sc-fx::before {{ left: 0; top: 4%; width: calc(100% + 900px); height: 200px; background: {cloud} repeat-x 0 0 / 900px 200px; opacity: 0.6; animation: sc-drift 180s linear infinite; }}

/* Forest: dusk among the pines, a moon, stars and fireflies (wolf country). */
#scenery[data-theme='forest'] {{ background: linear-gradient(180deg, #161a33 0%, #2f2f5c 45%, #6b4a6e 75%, #a8667a 100%); }}
#scenery[data-theme='forest'] .sc-far {{ height: 30%; background-image: {pines_far}; background-size: 260px 100%; }}
#scenery[data-theme='forest'] .sc-near {{ height: 26%; background-image: {pines}; background-size: 240px 100%; }}
#scenery[data-theme='forest'] .sc-fx {{ background: {stars} repeat 0 0 / 500px 260px; }}
#scenery[data-theme='forest'] .sc-fx::before {{ right: 12%; top: 9%; width: 54px; height: 54px; border-radius: 50%; background: radial-gradient(circle at 40% 40%, #fffbe6, #f3e3b0 60%, #e0c98a); box-shadow: 0 0 40px 10px rgba(255, 240, 190, 0.25); }}
#scenery[data-theme='forest'] .sc-fx::after {{ left: 0; right: 0; bottom: 4%; height: 40%; background: {fireflies} repeat 0 0 / 400px 300px; animation: sc-flicker 3.2s ease-in-out infinite; }}

/* Bramble: a green evening behind thorny hedges, glowing seeds drifting. */
#scenery[data-theme='bramble'] {{ background: linear-gradient(180deg, #1d3328 0%, #3f6448 45%, #93a66a 80%, #d6c48a 100%); }}
#scenery[data-theme='bramble'] .sc-far {{ height: 28%; background-image: {hedge_far}; background-size: 300px 100%; }}
#scenery[data-theme='bramble'] .sc-near {{ height: 24%; background-image: {hedge}; background-size: 300px 100%; }}
#scenery[data-theme='bramble'] .sc-fx::after {{ left: 0; right: 0; bottom: 8%; height: 50%; background: {fireflies} repeat 0 0 / 400px 300px; filter: hue-rotate(40deg); animation: sc-flicker 4.4s ease-in-out infinite; }}

/* Savanna: sunset, a low sun and acacia trees (the lions' country). */
#scenery[data-theme='savanna'] {{ background: linear-gradient(180deg, #2c1a3a 0%, #7a3049 35%, #d0623f 65%, #f2a65a 100%); }}
#scenery[data-theme='savanna'] .sc-fx::before {{ left: 14%; bottom: 16%; width: 140px; height: 140px; margin-left: -70px; border-radius: 50%; background: radial-gradient(circle, #ffe6a0 0%, #ffb35c 55%, rgba(255, 140, 70, 0) 72%); }}
#scenery[data-theme='savanna'] .sc-near {{ height: 26%; background-image: {acacia}; background-size: 700px 100%; }}

/* Storm: heavy clouds, slanting rain and the odd distant flash (the rain begins). */
#scenery[data-theme='storm'] {{ background: linear-gradient(180deg, #11181d 0%, #26323a 45%, #3d4b53 80%, #4f5d63 100%); }}
#scenery[data-theme='storm'] .sc-far {{ top: 0; bottom: auto; height: 220px; background-image: {storm_cloud}; background-size: 900px 220px; width: calc(100% + 900px); animation: sc-drift 90s linear infinite; }}
#scenery[data-theme='storm'] .sc-near {{ height: 14%; background-image: {waves_near}; background-size: 300px 100%; width: calc(100% + 300px); animation: sc-slide-300 9s linear infinite; opacity: 0.8; }}
{rain_layers}
#scenery[data-theme='storm'] .sc-fx::after {{ inset: 0; background: #e8f2ff; opacity: 0; animation: sc-flash 11s linear infinite; }}

/* Home (v1.37): the start screen. A gently rolling sea under a light shower: the
   storm's clouds and rain, softer, with no lightning. v1.38: no ark (the menu has
   its own), and a brighter sky. */
#scenery[data-theme='home'] {{ background: linear-gradient(180deg, #5b7d8e 0%, #7fa0ad 45%, #a9c0c6 78%, #c4d4d4 100%); }}
#scenery[data-theme='home'] .sc-far {{ top: 0; bottom: auto; height: 220px; background-image: {storm_cloud}; background-size: 900px 220px; width: calc(100% + 900px); opacity: 0.35; animation: sc-drift 140s linear infinite; }}
#scenery[data-theme='home'] .sc-near {{ height: 16%; background-image: {waves_far}; background-size: 400px 100%; width: calc(100% + 400px); opacity: 0.75; animation: sc-slide-400 18s linear infinite; }}
#scenery[data-theme='home'] .sc-fx::after {{ left: 0; bottom: 0; height: 10%; width: calc(100% + 300px); background: {waves_near} repeat-x 0 0 / 300px 100%; animation: sc-slide-300 11s linear infinite reverse; }}
{home_rain}

/* Flood: open water under a clearing sky, the swell rolling by, birds far off. */
#scenery[data-theme='flood'] {{ background: linear-gradient(180deg, #1b4656 0%, #3f7c88 40%, #8fb9b4 70%, #c9dccf 100%); }}
#scenery[data-theme='flood'] .sc-far {{ height: 22%; background-image: {waves_far}; background-size: 400px 100%; width: calc(100% + 400px); animation: sc-slide-400 16s linear infinite; }}
#scenery[data-theme='flood'] .sc-near {{ height: 13%; background-image: {waves_near}; background-size: 300px 100%; width: calc(100% + 300px); animation: sc-slide-300 10s linear infinite reverse; }}
#scenery[data-theme='flood'] .sc-fx {{ background: {birds} no-repeat 8% 12% / 500px 200px; animation: sc-bob 6s ease-in-out infinite; }}
#scenery[data-theme='flood'] .sc-fx::before {{ left: 0; top: 5%; width: calc(100% + 900px); height: 200px; background: {cloud} repeat-x 0 0 / 900px 200px; opacity: 0.8; animation: sc-drift 160s linear infinite; }}

@media (prefers-reduced-motion: reduce) {{
  #scenery *, #scenery *::before, #scenery *::after {{ animation: none !important; }}
}}
"""
import sys
open(sys.argv[1], 'w').write(css)
print(len(css))
