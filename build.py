#!/usr/bin/env python3
"""
Rev.Therapy — The Car Vault: static site generator.

  data/site.json            site settings (links, stats id, vote counter)
  data/cars/*.json          one file per car  ->  /<make>/<slug>/
  data/comparisons/*.json   one file per head-to-head  ->  /compare/<file-name>/

Run:  python3 build.py        (writes everything into _site/)
No extra packages needed — plain Python 3.8+.
"""
import unicodedata
import hashlib, html, json, os, re, shutil, sys
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "_site"
SITE = json.loads((ROOT / "data/site.json").read_text(encoding="utf-8"))
BASE = SITE["base_url"].rstrip("/")
# changes whenever a css/js file changes, so browsers never mix a new page with an old script
ASSET_V = hashlib.md5(b"".join(p.read_bytes() for p in sorted((ROOT / "assets").glob("*.*s*")))).hexdigest()[:8]

# ---------------------------------------------------------------- helpers
def fmt_s(z):
    t = f"{z:.2f}".rstrip("0")
    return t + "0" if t.endswith(".") else t


def e(s):
    return html.escape("" if s is None else str(s), quote=True)

def slugify(s):
    s = "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

def fmt_int(n):
    return f"{int(round(n)):,}"

def fmt_num(n):
    if n is None:
        return None
    return f"{n:g}" if isinstance(n, float) and not float(n).is_integer() else fmt_int(n)

LICENCES = {
    "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
    "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
    "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
    "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
    "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
    "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
}

def commons(file, width=960):
    """Wikimedia Commons thumbnail URL for a file name (no API call needed)."""
    name = file.replace(" ", "_")
    h = hashlib.md5(name.encode("utf-8")).hexdigest()
    enc = quote(name, safe="")
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{enc}/{width}px-{enc}"

def commons_page(file):
    return "https://commons.wikimedia.org/wiki/File:" + quote(file.replace(" ", "_"), safe="(),")

def photo(p, width=960):
    if p.get("url"):  # your own photo hosted anywhere
        return p["url"]
    return commons(p["file"], width)

def credit(p, prefix="Photo: "):
    if not p:
        return ""
    src = p.get("src") or (commons_page(p["file"]) if p.get("file") else "")
    lic = p.get("lic", "")
    lic_html = f'<a href="{e(LICENCES[lic])}" target="_blank" rel="noopener license">{e(lic)}</a>' if lic in LICENCES else e(lic)
    where = f' / <a href="{e(src)}" target="_blank" rel="noopener">Wikimedia Commons</a>' if p.get("file") else ""
    return f'{prefix}{e(p.get("by", ""))}{where}{", " + lic_html if lic else ""}'

def tiktok_id(url):
    m = re.search(r"tiktok\.com/.*/video/(\d+)", url or "")
    return m.group(1) if m else None

def embed_src(url):
    tid = tiktok_id(url)
    if tid:
        return f"https://www.tiktok.com/player/v1/{tid}?music_info=0&description=0&rel=0&native_context_menu=0"
    m = re.search(r"(?:youtube\.com/(?:shorts/|watch\?v=|embed/)|youtu\.be/)([\w-]{11})", url or "")
    if m:
        return f"https://www.youtube.com/embed/{m.group(1)}?rel=0"
    m = re.search(r"instagram\.com/(?:[\w.]+/)?(reel|reels|p|tv)/([\w-]+)", url or "")
    if m:
        return f"https://www.instagram.com/{'p' if m.group(1) == 'p' else 'reel'}/{m.group(2)}/embed/"
    return ""

# ---------------------------------------------------------------- specs
def power(s):
    p = s.get("power") or {}
    if p.get("ps"):
        ps = p["ps"]; main = f"{fmt_int(ps)} PS"; sub = f"{fmt_int(ps * 0.98632)} hp"
    elif p.get("hp"):
        ps = p["hp"] / 0.98632; main = f"{fmt_int(p['hp'])} hp"; sub = f"≈{fmt_int(ps)} PS"
    else:
        return None, None, None
    if p.get("rpm"):
        sub += f" · {p['rpm']} rpm"
    return ps, main, sub

def torque(s):
    t = s.get("torque") or {}
    if t.get("nm"):
        nm = t["nm"]; main = f"{fmt_int(nm)} Nm"; sub = f"{fmt_int(nm * 0.737562)} lb-ft"
    elif t.get("lbft"):
        nm = t["lbft"] / 0.737562; main = f"{fmt_int(t['lbft'])} lb-ft"; sub = f"≈{fmt_int(nm)} Nm"
    else:
        return None, None, None
    if t.get("rpm"):
        sub += f" · {t['rpm']} rpm"
    if t.get("note"):
        sub += f" · {t['note']}"
    return nm, main, sub

def topspeed(s):
    t = s.get("top_speed") or {}
    pre = ">" if t.get("plus") else ""
    if t.get("kmh"):
        k = t["kmh"]
        main, sub = f"{pre}{fmt_int(k)} km/h", f"{pre}{fmt_int(k * 0.621371)} mph"
    elif t.get("mph"):
        k = t["mph"] / 0.621371
        main, sub = f"{pre}{fmt_int(t['mph'])} mph", f"≈{pre}{fmt_int(k)} km/h"
    else:
        return None, None, None
    sub += " · limited" if t.get("limited") else ""
    return k, main, sub

def accel(s):
    z = s.get("zero_to_100")
    return (z, f"{fmt_s(z)} s", "0–100 km/h") if z else (None, None, None)

def accel60(s):
    z = s.get("zero_to_60")
    return f"{fmt_s(z)} s" if z else None

def car_numbers(c):
    s = c["specs"]
    ps, p_main, p_sub = power(s)
    nm, t_main, t_sub = torque(s)
    kmh, v_main, v_sub = topspeed(s)
    z, z_main, z_sub = accel(s)
    return dict(ps=ps, p_main=p_main, p_sub=p_sub, nm=nm, t_main=t_main, t_sub=t_sub,
                kmh=kmh, v_main=v_main, v_sub=v_sub, z=z, z_main=z_main, z60=accel60(s))

# ---------------------------------------------------------------- load data
def load_cars():
    cars = []
    for f in sorted((ROOT / "data/cars").glob("*.json")):
        c = json.loads(f.read_text(encoding="utf-8"))
        c["id"] = f.stem
        c["make_slug"] = slugify(c["make"])
        c["slug"] = c.get("slug") or slugify(c["model"])
        c["url"] = f"/{c['make_slug']}/{c['slug']}/"
        c["name"] = f"{c['make']} {c['model']}"
        c["full"] = c["name"] + (f" ({c['generation']})" if c.get("generation") and not c["generation"].startswith("LP") else "")
        c["n"] = car_numbers(c)
        cars.append(c)
    return cars

def load_comparisons(by_id):
    comps = []
    for f in sorted((ROOT / "data/comparisons").glob("*.json")):
        k = json.loads(f.read_text(encoding="utf-8"))
        if k["a"] not in by_id or k["b"] not in by_id:
            sys.exit(f"Comparison {f.name}: unknown car id '{k['a']}' or '{k['b']}'. Use the car file name without .json")
        k["id"] = f.stem
        k["url"] = f"/compare/{f.stem}/"
        k["A"], k["B"] = by_id[k["a"]], by_id[k["b"]]
        comps.append(k)
    return comps

# ---------------------------------------------------------------- layout
def nav(active=""):
    links = [("Car Vault", "/", "vault"), ("My Garage", "/garage/", "garage"), ("Compare", "/compare/", "compare"),
             ("Garage Lab", SITE["lab_url"], ""), ("Games", SITE["games_url"], ""),
             ("Wallpapers", SITE["walls_url"], ""), ("Videos", SITE["socials"]["instagram"], ""),
             ("Blog", SITE["blog_url"], ""), ("Gear", SITE["gear_url"], "")]
    items = "".join(f'<a href="{e(h)}"{" class=on" if k and k == active else ""}>{e(t)}{"<i class=g-n hidden></i>" if k == "garage" else ""}</a>' for t, h, k in links)
    return (f'<div class="prog"></div><nav class="nav"><div class="wrap">'
            f'<a class="logo" href="{e(SITE["main_site"])}">REV<b>.</b>THERAPY</a>'
            f'<div class="menu">{items}</div>'
            f'<button class="btn sub" type="button" data-sub="{e(SITE["subscribe_url"])}">Subscribe</button>'
            f'<button class="burger" type="button" aria-label="Menu"><i></i><i></i></button></div></nav>')

def footer():
    s = SITE["socials"]
    return (f'<section class="sec follow"><div class="wrap"><div class="kicker">Stay in the loop</div>'
            f'<h2 class="h">New cars land in the Vault every week</h2>'
            f'<p class="lead">Get new pages, comparisons and car stories by email, or follow along on social.</p>'
            f'<div class="row"><button class="btn sub" type="button" data-sub="{e(SITE["subscribe_url"])}">Subscribe</button>'
            f'<a class="btn ghost" href="{e(s["facebook"])}" target="_blank" rel="noopener">Facebook</a>'
            f'<a class="btn ghost" href="{e(s["tiktok"])}" target="_blank" rel="noopener">TikTok</a>'
            f'<a class="btn ghost" href="{e(s["instagram"])}" target="_blank" rel="noopener">Instagram</a></div></div></section>'
            f'<footer class="foot"><div class="wrap"><span>&copy; {date.today().year} Rev.Therapy · The Car Vault</span>'
            f'<span>Specs come from manufacturers and are checked before publishing. Spotted a wrong number? '
            f'<a href="mailto:{e(SITE["contact_email"])}">{e(SITE["contact_email"])}</a></span></div></footer>')

def page(path, title, desc, body, *, image=None, jsonld=None, active="", og_type="website", noindex=False, script=None, own_url=True, og_title=None, og_desc=None):
    # own_url=False: no canonical / og:url. Facebook treats every link with the same og:url as one page and
    # drops the ?query, which would lose the cars in a shared garage.
    canon = BASE + path
    ld = "".join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>' for j in (jsonld or []))
    # a page with its own script (the Garage) keeps its state in the ?query: leave that out of the stats
    umami = (f'<script defer src="https://cloud.umami.is/script.js" data-website-id="{e(SITE["umami_id"])}"{" data-exclude-search=true" if script else ""}></script>'
             if SITE.get("umami_id") else "")
    img = image or ""
    doc = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
{f'<link rel="canonical" href="{e(canon)}">' if own_url else ''}
{'<meta name="robots" content="noindex">' if noindex else ''}
<meta property="og:type" content="{og_type}"><meta property="og:site_name" content="Rev.Therapy">
<meta property="og:title" content="{e(og_title or title)}"><meta property="og:description" content="{e(og_desc or desc)}">
{f'<meta property="og:url" content="{e(canon)}">' if own_url else ''}{f'<meta property="og:image" content="{e(img)}">' if img else ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0d0d0d">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%230d0d0d'/%3E%3Ctext x='32' y='47' font-family='Impact,sans-serif' font-size='44' fill='%23E03E2D' text-anchor='middle'%3ER%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://upload.wikimedia.org">
<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;700&family=Bebas+Neue&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/vault.css?v={ASSET_V}">
{ld}{umami}
</head><body data-vote-api="{e(SITE.get('vote_api', ''))}" data-products="{e(SITE.get('products_js', ''))}" data-gear="{e(json.dumps(SITE.get('gear_picks', [])))}" data-gear-url="{e(SITE['gear_url'])}">
{nav(active)}
<main>{body}</main>
{footer()}
<div class="lb" hidden><button class="lb-x" type="button" aria-label="Close">&times;</button><img alt=""><p></p></div>
<script src="/assets/vault.js?v={ASSET_V}" defer></script>{f'<script src="/assets/{script}?v={ASSET_V}" defer></script>' if script else ""}
</body></html>"""
    dest = OUT / path.strip("/") / "index.html" if path.endswith("/") else OUT / path.lstrip("/")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(doc, encoding="utf-8")

def crumbs_ld(items):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": BASE + u}
                                for i, (n, u) in enumerate(items)]}

def crumbs_html(items):
    parts = [f'<a href="{e(u)}">{e(n)}</a>' for n, u in items[:-1]] + [f"<span>{e(items[-1][0])}</span>"]
    return '<div class="crumbs">' + ' <i>/</i> '.join(parts) + "</div>"

def card(c):
    n = c["n"]
    pool = [(n["p_main"], "Power"), (n["z_main"], "0–100"), (n["z60"], "0–60 mph"), (n["v_main"], "Top speed"),
            (n["t_main"], "Torque"), (c["specs"].get("drivetrain"), "Drive")]
    stats = "".join(f"<span><b>{e(v)}</b>{e(l)}</span>" for v, l in [x for x in pool if x[0]][:3])
    search = f'{c["make"]} {c["model"]} {c.get("generation","")} {c.get("category","")} {" ".join(c.get("tags",[]))}'.lower()
    return (f'<a class="card" href="{e(c["url"])}" data-make="{e(c["make_slug"])}" data-cat="{e(slugify(c.get("category","")))}" data-search="{e(search)}">'
            f'<div class="card-img"><img src="{e(photo(c["hero"], 960))}" alt="{e(c["full"])}" loading="lazy"></div>'
            f'<div class="card-b"><div class="card-k">{e(c["make"])}{" · " + e(c["generation"]) if c.get("generation") else ""} · {e(c["years"])}</div>'
            f'<h3>{e(c["model"])}</h3><div class="card-s">{stats}</div></div></a>')

def comp_card(k):
    return (f'<a class="vs-card" href="{e(k["url"])}"><div class="vs-imgs">'
            f'<img src="{e(photo(k["A"]["hero"], 960))}" alt="{e(k["A"]["full"])}" loading="lazy">'
            f'<img src="{e(photo(k["B"]["hero"], 960))}" alt="{e(k["B"]["full"])}" loading="lazy"><i>VS</i></div>'
            f'<div class="vs-b"><h3>{e(k["title"])}</h3><span class="link">Compare</span></div></a>')

def paras(lst):
    return "".join(f"<p>{e(p)}</p>" for p in (lst or []))

def video_block(videos):
    if not videos:
        return ""
    v = "".join(f'<div class="vid"><iframe data-src="{e(embed_src(x["url"]))}" src="about:blank" title="{e(x["title"])}" '
                f'allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>'
                f'<button class="vid-re" type="button" title="Reload video">↻</button><div class="vid-t">{e(x["title"])}</div></div>'
                for x in videos if embed_src(x["url"]))
    return f'<section class="sec"><div class="wrap"><div class="kicker">Watch</div><h2 class="h">Videos</h2><div class="vids">{v}</div></div></section>'

def wallpaper_block(c):
    w = c.get("wallpaper")
    if not w:
        return ""
    allw = SITE.get("walls_url", "")
    return (f'<section class="sec"><div class="wrap wp"><a class="wp-phone" href="{e(w["page"])}" target="_blank" rel="noopener" data-wall="{e(w["name"])}">'
            f'<img src="{e(w["img"])}" alt="{e(w["name"])}: {e(c["full"])} phone wallpaper" loading="lazy"></a>'
            f'<div><div class="kicker">Free 4K wallpaper</div><h2 class="h">{e(w["name"])}</h2>'
            f'<p class="lead">{e(w.get("text", ""))} Made for your phone\'s lock screen, free to download.</p>'
            f'<div class="row"><a class="btn" href="{e(w["page"])}" target="_blank" rel="noopener" data-wall="{e(w["name"])}">&#8595; Get it free</a>'
            + (f'<a class="btn ghost" href="{e(allw)}" target="_blank" rel="noopener">All wallpapers</a>' if allw else "") +
            '</div></div></div></section>')

def lab_block(c):
    """Forced-induction cars link to the matching Garage Lab explainer (picked from the engine text)."""
    eng = (c["specs"].get("engine") or "").lower()
    lab = SITE["lab_url"].rstrip("/")
    if "supercharged" in eng:
        url, text = "/turbo-vs-supercharger/", "Turbo vs supercharger: what's the difference?"
    elif "turbo" in eng:
        url, text = "/how-does-a-turbocharger-work/", "How does a turbocharger actually work?"
    else:
        return ""
    return (f'<a class="labx" href="{e(lab + url)}" data-umami-event="lab-open"><small>Garage Lab · animated explainer</small>'
            f'<b>{e(text)}</b><i>&rarr;</i></a>')

def gear_block():
    return ('<section class="sec gear-sec" hidden><div class="wrap"><div class="sechead"><div><div class="kicker">Garage gear</div>'
            '<h2 class="h">Keep yours sharp</h2></div><a class="link" href="' + e(SITE["gear_url"]) + '">All gear</a></div>'
            '<div class="gear"></div><p class="disc">As an Amazon Associate, Rev.Therapy earns from qualifying purchases. It costs you nothing extra.</p></div></section>')

# ---------------------------------------------------------------- car page
SPEC_ROWS = [
    ("Manufacturer", lambda c, n: c["make"]),
    ("Model", lambda c, n: c["model"]),
    ("Generation", lambda c, n: c.get("generation")),
    ("Production", lambda c, n: c.get("years")),
    ("Body", lambda c, n: c.get("body")),
    ("Engine", lambda c, n: c["specs"].get("engine")),
    ("Displacement", lambda c, n: f'{fmt_num(c["specs"]["displacement_cc"])} cc' if c["specs"].get("displacement_cc") else None),
    ("Power", lambda c, n: (n["p_main"], n["p_sub"]) if n["p_main"] else None),
    ("Torque", lambda c, n: (n["t_main"], n["t_sub"]) if n["t_main"] else None),
    ("Redline", lambda c, n: c["specs"].get("redline")),
    ("0–100 km/h", lambda c, n: n["z_main"]),
    ("0–60 mph", lambda c, n: n["z60"]),
    ("Top speed", lambda c, n: (n["v_main"], n["v_sub"]) if n["v_main"] else None),
    ("Transmission", lambda c, n: c["specs"].get("transmission")),
    ("Drivetrain", lambda c, n: c["specs"].get("drivetrain")),
    ("Layout", lambda c, n: c["specs"].get("layout")),
    ("Weight", lambda c, n: f'{fmt_int(c["specs"]["weight_kg"])} kg{" (" + c["specs"]["weight_note"] + ")" if c["specs"].get("weight_note") else ""}' if c["specs"].get("weight_kg") else None),
]
ALWAYS = {"0–100 km/h", "Top speed", "Power", "Torque"}

def spec_table(c):
    rows = []
    for label, fn in SPEC_ROWS:
        v = fn(c, c["n"])
        if not v:
            if label in ALWAYS:
                rows.append(f'<tr><th>{e(label)}</th><td class="na">—</td></tr>')
            continue
        if isinstance(v, tuple):
            rows.append(f'<tr><th>{e(label)}</th><td><b>{e(v[0])}</b><small>{e(v[1])}</small></td></tr>')
        else:
            rows.append(f'<tr><th>{e(label)}</th><td>{e(v)}</td></tr>')
    return f'<table class="specs">{"".join(rows)}</table>'

def car_page(c, cars, comps):
    n = c["n"]
    path = c["url"]
    make_url = f'/{c["make_slug"]}/'
    crumbs = [("Car Vault", "/"), (c["make"], make_url), (c["model"], path)]
    hero_img = photo(c["hero"], 1920)
    quick = "".join(f'<div><b>{e(v)}</b><span>{e(l)}</span></div>' for v, l in
                    [(n["p_main"] or "—", "Power"), (n["t_main"] or "—", "Torque"),
                     (n["z_main"] or n["z60"] or "—", "0–100 km/h" if n["z_main"] or not n["z60"] else "0–60 mph"),
                     (n["v_main"] or "—", "Top speed")])
    variants = ""
    if c.get("variants"):
        def vname(v):
            return f'<a href="{e(v["link"])}">{e(v["name"])}</a>' if v.get("link") else e(v["name"])
        rows = "".join(f'<tr><td>{vname(v)}</td><td>{e(v.get("years", ""))}</td><td><b>{e(v.get("power", ""))}</b></td>'
                       f'<td>{e(v.get("note", ""))}</td></tr>' for v in c["variants"])
        variants = (f'<section class="sec"><div class="wrap"><div class="kicker">Line-up</div><h2 class="h">Generations &amp; variants</h2>'
                    f'<div class="tbl"><table class="var"><thead><tr><th>Version</th><th>Years</th><th>Power</th><th>Notes</th></tr></thead><tbody>{rows}</tbody></table></div></div></section>')
    gallery = ""
    pics = [c["hero"]] + c.get("gallery", [])
    if len(pics) > 1:
        cols = 3 if len(pics) in (3, 6) else 2
        g = "".join(f'<figure><button type="button" class="zoom" data-full="{e(photo(p, 1920))}" data-cap="{e(credit(p))}">'
                    f'<img src="{e(photo(p, 960))}" alt="{e(c["full"])} photo {i + 1}" loading="lazy"></button>'
                    f'<figcaption>{credit(p)}</figcaption></figure>' for i, p in enumerate(pics))
        gallery = f'<section class="sec"><div class="wrap"><div class="kicker">Photos</div><h2 class="h">Gallery</h2><div class="gal" style="--n:{cols}">{g}</div></div></section>'
    facts = ""
    if c.get("facts"):
        f = "".join(f'<div class="fact"><i>{i + 1:02d}</i><h3>{e(x["title"])}</h3><p>{e(x["text"])}</p></div>' for i, x in enumerate(c["facts"]))
        facts = f'<section class="sec"><div class="wrap"><div class="kicker">Did you know</div><h2 class="h">Interesting facts</h2><div class="facts">{f}</div></div></section>'
    my_comps = [k for k in comps if c["id"] in (k["a"], k["b"])]
    others = [x for x in cars if x["id"] != c["id"]]
    options = "".join(f'<option value="{e(x["id"])}">{e(x["full"])}</option>' for x in others)
    comp_html = "".join(comp_card(k) for k in my_comps)
    grid = f'<div class="vs-grid">{comp_html}</div>' if comp_html else ""
    comps_sec = (f'<section class="sec"><div class="wrap"><div class="kicker">Head to head</div><h2 class="h">Compare the {e(c["model"])}</h2>'
                 f'{grid}'
                 f'<form class="pick" action="/compare/" method="get"><input type="hidden" name="a" value="{e(c["id"])}">'
                 f'<label>Compare with <select name="b">{options}</select></label><button class="btn" type="submit">Compare</button></form></div></section>')
    same = [x for x in others if x["make"] == c["make"]]
    more = (same + [x for x in others if x not in same])[:3]
    more_sec = (f'<section class="sec"><div class="wrap"><div class="sechead"><div><div class="kicker">Keep exploring</div><h2 class="h">More from the Vault</h2></div>'
                f'<a class="link" href="/">All cars</a></div><div class="cards">{"".join(card(x) for x in more)}</div></div></section>')
    arts = ""
    if c.get("articles"):
        a = "".join(f'<li><a href="{e(x["url"])}">{e(x["title"])}</a></li>' for x in c["articles"])
        arts = f'<section class="sec"><div class="wrap"><div class="kicker">Read more</div><h2 class="h">Related articles</h2><ul class="arts">{a}</ul></div></section>'
    sources = "".join(f'<li><a href="{e(s["url"])}" target="_blank" rel="noopener">{e(s["label"])}</a></li>' for s in c.get("sources", []))
    body = f"""
<header class="hero" style="--img:url('{e(hero_img)}')">
  <div class="wrap">{crumbs_html(crumbs)}
    <div class="kicker">{e(c["make"])}{" · " + e(c["generation"]) if c.get("generation") else ""} · {e(c["years"])}</div>
    <h1 class="h">{e(c["make"])} <span>{e(c["model"])}</span></h1>
    <p class="tag">{e(c.get("tagline", ""))}</p>
    <div class="quick">{quick}</div>
    <div class="row"><button class="btn" type="button" data-garage="{e(c["id"])}">+ Add to my Garage</button><a class="btn ghost" href="#specs">Full specs</a><a class="btn ghost" href="/compare/?a={e(c["id"])}">Compare</a></div>
  </div>
  <div class="hero-cred">{credit(c["hero"])}</div>
</header>
<section class="sec" id="specs"><div class="wrap two">
  <div><div class="kicker">Data sheet</div><h2 class="h">Specifications</h2>{spec_table(c)}
    <p class="note">{e(c.get("spec_note", ""))} <span>Imperial figures marked ≈ are converted. — means no official figure we could verify.</span></p></div>
  <div class="side"><div class="kicker">Overview</div><h2 class="h">The story</h2>{paras(c.get("overview"))}</div>
</div></section>
<section class="sec"><div class="wrap narrow"><div class="kicker">Under the skin</div><h2 class="h">Performance &amp; engineering</h2>{paras(c.get("engineering"))}{lab_block(c)}</div></section>
{variants}{video_block(c.get("videos"))}{gallery}{wallpaper_block(c)}{facts}{comps_sec}{arts}{gear_block()}{more_sec}
<section class="sec src"><div class="wrap narrow"><div class="kicker">Sources</div><h2 class="h">Where the numbers come from</h2>
<ul>{sources}</ul><p class="note">Last checked {e(c.get("updated", ""))}. Figures can differ between markets and model years.</p></div></section>"""
    desc_bits = [x for x in [c["specs"].get("engine"), n["p_main"], f'0–100 km/h in {n["z_main"]}' if n["z_main"] else None, n["v_main"]] if x]
    desc = f'{c["full"]}, {c["years"]}: {", ".join(desc_bits)}. Full specs, history, variants, photos and facts.'
    title = f'{c["full"]} Specs, Performance & History | The Car Vault'
    vehicle = {"@type": "Car", "name": c["full"], "brand": {"@type": "Brand", "name": c["make"]},
               "model": c["model"], "bodyType": c.get("body"), "driveWheelConfiguration": c["specs"].get("drivetrain"),
               "vehicleTransmission": c["specs"].get("transmission"), "image": photo(c["hero"], 1280)}
    if c["specs"].get("engine"):
        vehicle["vehicleEngine"] = {"@type": "EngineSpecification", "name": c["specs"]["engine"]}
    if c.get("year_start"):
        vehicle["productionDate"] = str(c["year_start"])
    article = {"@context": "https://schema.org", "@type": "Article", "headline": f'{c["full"]}: specs, history and facts',
               "description": desc, "image": [photo(c["hero"], 1280)], "dateModified": c.get("updated"),
               "author": {"@type": "Organization", "name": "Rev.Therapy", "url": SITE["main_site"]},
               "publisher": {"@type": "Organization", "name": "Rev.Therapy", "url": SITE["main_site"]},
               "mainEntityOfPage": BASE + path, "about": vehicle}
    page(path, title, desc, body, image=photo(c["hero"], 1280), jsonld=[crumbs_ld(crumbs), article], og_type="article")

# ---------------------------------------------------------------- comparison page
CMP_ROWS = [  # label, key in numbers, better ("hi"/"lo"/None)
    ("Power", "ps", "p_main", "hi"), ("Torque", "nm", "t_main", "hi"),
    ("0–100 km/h", "z", "z_main", "lo"), ("Top speed", "kmh", "v_main", "hi"),
]

def cmp_table(A, B):
    rows = []
    for label, key, disp, better in CMP_ROWS:
        a, b = A["n"][key], B["n"][key]
        wa = wb = ""
        if a and b and better and abs(a - b) > 1e-6:
            if (a > b) == (better == "hi"):
                wa = " win"
            else:
                wb = " win"
        rows.append(f'<tr><td class="ca{wa}">{e(A["n"][disp] or "—")}</td><th>{e(label)}</th><td class="cb{wb}">{e(B["n"][disp] or "—")}</td></tr>')
    for label, fn in [("Engine", lambda c: c["specs"].get("engine")), ("Transmission", lambda c: c["specs"].get("transmission")),
                      ("Drivetrain", lambda c: c["specs"].get("drivetrain")), ("Layout", lambda c: c["specs"].get("layout")),
                      ("Production", lambda c: c.get("years"))]:
        rows.append(f'<tr><td class="ca">{e(fn(A) or "—")}</td><th>{e(label)}</th><td class="cb">{e(fn(B) or "—")}</td></tr>')
    return ('<table class="cmp"><thead><tr><th class="ca">' + e(A["full"]) + '</th><th></th><th class="cb">' + e(B["full"]) +
            '</th></tr></thead><tbody>' + "".join(rows) + "</tbody></table>")

def vote_block(vid, A, B, question):
    return (f'<div class="vote" data-vote="{e(vid)}"><div class="kicker">Your call</div><h2 class="h">{e(question)}</h2>'
            f'<div class="vote-row"><button type="button" data-side="a"><img src="{e(photo(A["hero"], 960))}" alt=""><b>{e(A["full"])}</b>'
            f'<span class="pct"></span><i class="bar"></i></button><span class="vs">VS</span>'
            f'<button type="button" data-side="b"><img src="{e(photo(B["hero"], 960))}" alt=""><b>{e(B["full"])}</b>'
            f'<span class="pct"></span><i class="bar"></i></button></div><p class="vote-note">Tap a car to vote. One vote per visitor.</p></div>')

def battle_video(k):
    src = embed_src(k.get("video", ""))
    if not src:
        return ""
    return (f'<div class="vid"><iframe data-src="{e(src)}" src="about:blank" title="{e(k["title"])}" '
            f'allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>'
            f'<button class="vid-re" type="button" title="Reload video">↻</button><div class="vid-t">Press play</div></div>')

def comparison_page(k, comps):
    A, B = k["A"], k["B"]
    crumbs = [("Car Vault", "/"), ("Compare", "/compare/"), (k["title"], k["url"])]
    lists = (f'<div class="wins"><div><h3>Where the {e(A["model"])} wins</h3><ul>{"".join(f"<li>{e(x)}</li>" for x in k.get("a_wins", []))}</ul>'
             f'<a class="link" href="{e(A["url"])}">{e(A["model"])} full specs</a></div>'
             f'<div><h3>Where the {e(B["model"])} wins</h3><ul>{"".join(f"<li>{e(x)}</li>" for x in k.get("b_wins", []))}</ul>'
             f'<a class="link" href="{e(B["url"])}">{e(B["model"])} full specs</a></div></div>')
    more = [x for x in comps if x["id"] != k["id"]][:3]
    body = f"""
<header class="vs-hero"><div class="vs-pics"><div style="--img:url('{e(photo(A["hero"], 1920))}')"></div><div style="--img:url('{e(photo(B["hero"], 1920))}')"></div><i>VS</i></div>
<div class="wrap">{crumbs_html(crumbs)}<div class="kicker">Head to head</div><h1 class="h">{e(A["full"])} <span>vs</span> {e(B["full"])}</h1>
<div class="intro">{paras(k.get("intro"))}</div></div></header>
<section class="sec"><div class="wrap{" battle" if k.get("video") else ""}">{battle_video(k)}{vote_block(k.get("vote_id") or k["id"], A, B, k.get("question", "Which one would you take?"))}</div></section>
<section class="sec"><div class="wrap"><div class="kicker">By the numbers</div><h2 class="h">Spec comparison</h2>{cmp_table(A, B)}
<p class="note">Highlighted = better number. Figures are the base versions described on each car's page. — means no official figure.</p></div></section>
<section class="sec"><div class="wrap">{lists}</div></section>
<section class="sec"><div class="wrap narrow"><div class="kicker">Our take</div><h2 class="h">The verdict</h2>{paras(k.get("verdict"))}</div></section>
<section class="sec"><div class="wrap"><div class="sechead"><div><div class="kicker">More battles</div><h2 class="h">Other comparisons</h2></div><a class="link" href="/compare/">Build your own</a></div>
<div class="vs-grid">{"".join(comp_card(x) for x in more)}</div></div></section>
<p class="credits wrap">Photos: {credit(A["hero"], "")} · {credit(B["hero"], "")}</p>"""
    desc = f'{A["full"]} vs {B["full"]}: power, torque, 0–100 km/h and top speed side by side, where each one wins, our verdict and your vote.'
    art = {"@context": "https://schema.org", "@type": "Article", "headline": k["title"], "description": desc,
           "image": [photo(A["hero"], 1280), photo(B["hero"], 1280)], "dateModified": k.get("updated"),
           "author": {"@type": "Organization", "name": "Rev.Therapy"}, "publisher": {"@type": "Organization", "name": "Rev.Therapy"},
           "mainEntityOfPage": BASE + k["url"]}
    page(k["url"], f'{k["title"]}: Specs & Verdict | The Car Vault', desc, body, image=photo(A["hero"], 1280),
         jsonld=[crumbs_ld(crumbs), art], active="compare", og_type="article")

# ---------------------------------------------------------------- compare tool, index, make pages
def compare_tool(cars, comps):
    opts = "".join(f'<option value="{e(c["id"])}">{e(c["full"])}</option>' for c in cars)
    body = f"""
<header class="page-hero"><div class="wrap">{crumbs_html([("Car Vault", "/"), ("Compare", "/compare/")])}<div class="kicker">Comparison tool</div>
<h1 class="h">Compare <span>any two cars</span></h1><p class="tag">Pick two cars from the Vault and see them side by side. Every result has its own link you can share.</p>
<form class="pick big" id="cmp-form"><label>Car A <select name="a">{opts}</select></label><span class="vs">VS</span>
<label>Car B <select name="b">{opts}</select></label></form></div></header>
<section class="sec"><div class="wrap" id="cmp-out"><p class="note">Choose two cars above.</p></div></section>
<section class="sec"><div class="wrap"><div class="kicker">Editor's picks</div><h2 class="h">Popular comparisons</h2>
<div class="vs-grid">{"".join(comp_card(k) for k in comps)}</div></div></section>"""
    page("/compare/", "Compare Cars Side by Side: Specs & Votes | The Car Vault",
         "Pick any two cars from the Rev.Therapy Car Vault and compare power, torque, 0–100 km/h, top speed and more side by side. Share the result and vote.",
         body, image=photo(cars[0]["hero"], 1280), active="compare")

# Shared garages: the link goes to /garage/<budget>/<car id>/?d=..., where the car is the most expensive one in the
# garage. Facebook can't run scripts, so each of these pages is the same Garage with its own preview title and text.
# The preview picture is the row of cars with "You have $1M. Build your garage.", one per budget (Anthony's choice, 23 Dec 2026).
# The budget keys are also in assets/garage.js (SHARE_KEYS): keep the two in step.
GARAGE_TITLES = {"250k": "I had $250K. Here's my garage.", "1m": "I had $1M. Here's my garage.", "5m": "I had $5M. Here's my garage.",
                 "any": "No budget. Here's my dream garage.", "own": "Not a dream. This is my garage."}

GARAGE_IMAGES = {"250k": "garage-share-250k.jpg", "1m": "garage-share.jpg", "5m": "garage-share-5m.jpg", "any": "garage-share-any.jpg", "own": "garage-share-any.jpg"}

def garage_page(cars):
    """/garage/ : the visitor's own collection. assets/garage.js draws it from /cars.json.
    Saved on the visitor's device, and also written in the page address so a link can carry a garage."""
    n = len(cars)
    body = f"""
<header class="page-hero g-top"><div class="wrap">{crumbs_html([("Car Vault", "/"), ("My Garage", "/garage/")])}
<div class="g-head"><div><h1 class="h" id="g-title">My <span>Garage</span></h1>
<p class="tag" id="g-tag">Pick your dream cars from the Vault, stay on budget, then show it to your friends.</p></div>
<div class="row" id="g-main"></div></div>
<div id="g-panel" aria-live="polite"></div></div></header>
<section class="g-body"><div class="wrap">
<div class="g-pick" id="g-pick" hidden>
<div class="search"><input type="search" id="g-q" placeholder="Porsche, V12, SUV, Japan…" aria-label="Search the {n} cars in the Vault" autocomplete="off"><span id="g-count">{n} cars</span></div>
<div class="chips" id="g-chips"></div><div id="g-results"></div></div>
<div class="g-stats" id="g-stats"></div>
<div class="g-budget" id="g-budget"></div>
<div class="g-bar" id="g-bar"></div>
<div class="g-cars" id="g-cars"><p class="note">Opening the garage…</p></div>
<p class="note">Values are rough market estimates, not offers or valuations. Your garage is saved on this device only. To open it on another one, use your share link.</p>
<details class="g-credits"><summary>Photo credits</summary><p id="g-credits"></p></details>
<noscript><p class="note">The Garage needs JavaScript. You can still <a href="/">browse all {n} cars</a>.</p></noscript>
</div></section>
<dialog class="g-cmp" id="g-cmp" aria-labelledby="g-cmp-t"></dialog>
<div class="g-dock" id="g-dock" hidden></div>
<div class="g-toast" id="g-toast" role="status"></div>"""
    ld = {"@context": "https://schema.org", "@type": "WebApplication", "name": "My Garage", "url": BASE + "/garage/",
          "applicationCategory": "EntertainmentApplication", "operatingSystem": "Any", "browserRequirements": "Requires JavaScript",
          "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
          "publisher": {"@type": "Organization", "name": "Rev.Therapy", "url": SITE["main_site"]}}
    page("/garage/", "Dream Garage Builder: What Would You Buy? | The Car Vault",
         f"Build your dream garage from {n} real cars. Pick a budget of $250K, $1M or $5M, see the total power and value, then share it with your friends.",
         body, image=BASE + "/assets/garage-share.jpg", jsonld=[ld], active="garage", script="garage.js", own_url=False)
    for c in cars:
        if not price_usd(c):
            continue
        for key, t in GARAGE_TITLES.items():
            page(f"/garage/{key}/{c['id']}/", "A shared garage | The Car Vault", "A dream garage built in the Rev.Therapy Car Vault.", body,
                 image=f"{BASE}/assets/{GARAGE_IMAGES[key]}", active="garage", script="garage.js", noindex=True, own_url=False, og_title=t,
                 og_desc=f"Star of the garage: the {c['name']}. Think you can do better? Build yours from {n} real cars.")

def index_page(cars, comps):
    # Brand filter: the 8 brands with the most cars as chips, every brand in an A-Z panel (real links, so it works without JS too)
    n_by = {}
    for c in cars:
        n_by[(c["make"], c["make_slug"])] = n_by.get((c["make"], c["make_slug"]), 0) + 1
    makes = sorted(n_by, key=lambda m: m[0].lower())
    top = sorted(makes, key=lambda m: -n_by[m])[:8]
    chips = ('<button type="button" class="chip on" data-make="">All</button>' + "".join(
        f'<button type="button" class="chip" data-make="{e(s)}">{e(m)}</button>' for m, s in top)
        + f'<button type="button" class="chip more" id="more" aria-expanded="false" aria-controls="brands"><span data-all="All {len(makes)} brands">All {len(makes)} brands</span></button>')
    brands = "".join(f'<a href="/{e(s)}/" data-make="{e(s)}">{e(m)}<small>{n_by[(m, s)]}</small></a>' for m, s in makes)
    feat = cars[0]
    body = f"""
<header class="page-hero vault-hero"><div class="wrap"><div class="kicker">Rev.Therapy presents</div>
<h1 class="h">The Car <span>Vault</span></h1>
<p class="tag">Every car gets a permanent page: checked specs, the story behind it, variants, photos, our videos and head-to-head comparisons.</p>
<div class="search"><input type="search" id="q" placeholder="Search a car, a brand, an engine…" aria-label="Search the Vault"><span id="count">{len(cars)} cars</span></div>
<div class="chips" id="makes">{chips}</div><div class="brands" id="brands" hidden>{brands}</div></div></header>
<section class="sec"><div class="wrap"><div class="cards" id="grid">{"".join(card(c) for c in cars)}</div>
<p class="note empty" hidden>No car matches that search yet. Tell us which one to add: <a href="mailto:{e(SITE["contact_email"])}">{e(SITE["contact_email"])}</a></p></div></section>
<section class="sec"><div class="wrap"><div class="sechead"><div><div class="kicker">Head to head</div><h2 class="h">Comparisons</h2></div>
<a class="link" href="/compare/">Compare any two</a></div><div class="vs-grid">{"".join(comp_card(k) for k in comps)}</div></div></section>
{gear_block()}"""
    ld = {"@context": "https://schema.org", "@type": "CollectionPage", "name": "The Car Vault", "url": BASE + "/",
          "hasPart": [{"@type": "WebPage", "name": c["full"], "url": BASE + c["url"]} for c in cars]}
    page("/", "The Car Vault: Car Specs, History & Comparisons | Rev.Therapy",
         f"Checked specs, history, variants and photos for {len(cars)} performance cars, from the Nissan GT-R to the Ferrari 812 Superfast, plus side-by-side comparisons.",
         body, image=photo(feat["hero"], 1280), jsonld=[ld], active="vault")

def make_pages(cars, comps):
    out = []
    for make, slug in sorted({(c["make"], c["make_slug"]) for c in cars}):
        mine = [c for c in cars if c["make_slug"] == slug]
        ks = [k for k in comps if k["A"]["make_slug"] == slug or k["B"]["make_slug"] == slug]
        crumbs = [("Car Vault", "/"), (make, f"/{slug}/")]
        body = (f'<header class="page-hero"><div class="wrap">{crumbs_html(crumbs)}<div class="kicker">Make</div>'
                f'<h1 class="h">{e(make)} <span>in the Vault</span></h1><p class="tag">{len(mine)} {e(make)} model{"s" if len(mine) > 1 else ""} with checked specs, history and photos.</p></div></header>'
                f'<section class="sec"><div class="wrap"><div class="cards">{"".join(card(c) for c in mine)}</div></div></section>'
                + (f'<section class="sec"><div class="wrap"><div class="kicker">Head to head</div><h2 class="h">{e(make)} comparisons</h2><div class="vs-grid">{"".join(comp_card(k) for k in ks)}</div></div></section>' if ks else ""))
        page(f"/{slug}/", f"{make} Models: Specs, History & Comparisons | The Car Vault",
             f"{make} cars in the Rev.Therapy Car Vault: " + ", ".join(c["model"] for c in mine) + ". Specs, history, photos and comparisons.",
             body, image=photo(mine[0]["hero"], 1280), jsonld=[crumbs_ld(crumbs)], active="vault")
        out.append(f"/{slug}/")
    return out

# Canonical class keys for filtering (Dream Garage, Guess The Car). The free-text
# `category` stays the display label; `class` is the stable key features filter on.
# Add new categories here as the Vault grows — unmapped ones fall back to a slug and warn.
CATEGORY_CLASS = {
    "hybrid hypercar": "hypercar", "v12 hypercar": "hypercar", "v10 hypercar": "hypercar",
    "w16 hypercar": "hypercar", "electric hypercar": "hypercar", "twin-turbo hypercar": "hypercar",
    "supercar": "supercar", "v10 supercar": "supercar", "v12 supercar": "supercar",
    "twin-turbo supercar": "supercar", "track-focused supercar": "supercar", "flat-12 supercar": "supercar", "hybrid supercar": "supercar", "off-roader": "suv",
    "sports car": "sports-car", "sports coupe": "sports-car", "track car": "sports-car",
    "muscle car": "muscle", "sports saloon": "saloon", "grand tourer": "gt", "super suv": "suv",
    "performance suv": "suv", "hot hatch": "hot-hatch", "performance estate": "estate", "electric grand tourer": "gt",
    "pickup truck": "pickup", "compact pickup truck": "pickup", "compact suv": "suv", "family suv": "suv", "electric suv": "suv",
    "electric sports saloon": "saloon", "luxury saloon": "saloon", "racing sports car": "sports-car", "pre-war grand tourer": "gt", "classic cruiser": "classic", "classic economy car": "classic", "classic saloon": "classic", "rally homologation special": "sports-car", "family car": "family", "family saloon": "family", "city car": "city", "electric city car": "city",
}
_unmapped_cats = set()

def car_class(c):
    cat = (c.get("category") or "").strip().lower()
    if not cat:
        return None
    if cat in CATEGORY_CLASS:
        return CATEGORY_CLASS[cat]
    _unmapped_cats.add(c.get("category"))
    return slugify(cat)

# Engine configuration (V8, V12, Flat-6…) for the "guess from engine" quiz mode.
# Prefer an explicit specs.config, else read it off the tags, else leave it blank.
_CONFIG_TAGS = {"v6": "V6", "v8": "V8", "v10": "V10", "v12": "V12",
                "inline-six": "Inline-6", "flat-6": "Flat-6", "flat-six": "Flat-6"}

def engine_config(c):
    explicit = c["specs"].get("config")
    if explicit:
        return explicit
    for t in c.get("tags", []):
        key = t.strip().lower()
        if key in _CONFIG_TAGS:
            return _CONFIG_TAGS[key]
    # fall back to the engine description: "V8", "inline-six", "flat-six"…
    eng = (c["specs"].get("engine") or "").lower()
    m = re.search(r"\bv(6|8|10|12)\b", eng)
    if m:
        return "V" + m.group(1)
    if "inline-six" in eng or "straight-six" in eng or "inline-6" in eng:
        return "Inline-6"
    if "flat-six" in eng or "flat-6" in eng:
        return "Flat-6"
    return None

def price_eur(c):
    # Optional estimated market value. Null-safe: a car with no value just omits it,
    # so missing data never breaks a feature or shows an invented number.
    v = c.get("value") or {}
    return v.get("eur")

def price_usd(c):
    """Dollars, for the Garage. A real dollar figure in the file (value.usd) wins; otherwise the euro
    estimate is converted with eur_usd from data/site.json and rounded to 3 digits."""
    v = c.get("value") or {}
    if v.get("usd"):
        return v["usd"]
    if not v.get("eur"):
        return None
    n = v["eur"] * SITE["eur_usd"]
    step = 10 ** max(0, len(str(int(n))) - 3)
    return int(round(n / step) * step)

def data_json(cars, comps):
    rows = []
    for c in cars:
        n, s = c["n"], c["specs"]
        rows.append({"id": c["id"], "name": c["full"], "make": c["make"], "model": c["model"], "url": c["url"], "years": c.get("years"),
                     "img": photo(c["hero"], 960), "engine": s.get("engine"), "transmission": s.get("transmission"),
                     "drivetrain": s.get("drivetrain"), "layout": s.get("layout"),
                     "ps": n["ps"], "hp": int(round((s.get("power") or {}).get("hp") or n["ps"] * 0.98632)), "power": n["p_main"], "nm": n["nm"], "torque": n["t_main"],
                     "z": n["z"], "zero100": n["z_main"], "kmh": n["kmh"], "top": n["v_main"],
                     # feature-facing fields (Dream Garage / Guess The Car):
                     "category": c.get("category"), "class": car_class(c), "config": engine_config(c),
                     "origin": c.get("origin"), "body": c.get("body"), "tags": c.get("tags", []),
                     "year_start": c.get("year_start"), "price_eur": price_eur(c), "price_usd": price_usd(c),
                     "gen": c.get("generation"), "photo_by": ", ".join(x for x in (c["hero"].get("by"), c["hero"].get("lic")) if x)})
    pairs = {f'{k["a"]}|{k["b"]}': {"url": k["url"], "vote": k.get("vote_id") or k["id"]} for k in comps}
    (OUT / "cars.json").write_text(json.dumps({"cars": rows, "comparisons": pairs}, ensure_ascii=False), encoding="utf-8")
    if _unmapped_cats:
        print(f"  note: {len(_unmapped_cats)} category(ies) not in CATEGORY_CLASS, using slug fallback: {sorted(_unmapped_cats)}")

def not_found(cars):
    body = (f'<header class="page-hero"><div class="wrap"><div class="kicker">404</div><h1 class="h">Wrong <span>turn</span></h1>'
            f'<p class="tag">That page isn\'t in the Vault. Try one of these instead.</p></div></header>'
            f'<section class="sec"><div class="wrap"><div class="cards">{"".join(card(c) for c in cars[:6])}</div></div></section>')
    # a shared garage whose star car left the Vault still opens, without that car
    body += '<script>if(location.pathname.indexOf("/garage/")===0)location.replace("/garage/"+location.search)</script>'
    page("/404.html", "Page not found | The Car Vault", "This page isn't in the Car Vault.", body, noindex=True)

def sitemap(urls):
    today = date.today().isoformat()
    items = "".join(f"<url><loc>{e(BASE + u)}</loc><lastmod>{e(d or today)}</lastmod></url>" for u, d in urls)
    (OUT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{items}</urlset>', encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {BASE}/sitemap.xml\n", encoding="utf-8")

# ---------------------------------------------------------------- checks
REQUIRED = ["make", "model", "years", "tagline", "specs", "hero", "overview", "sources"]

def check(cars):
    errors, ids = [], set()
    for c in cars:
        for k in REQUIRED:
            if not c.get(k):
                errors.append(f'{c["id"]}.json: missing "{k}"')
        if c["url"] in ids:
            errors.append(f'{c["id"]}.json: two cars use the same address {c["url"]}')
        ids.add(c["url"])
        if not c["n"]["p_main"]:
            errors.append(f'{c["id"]}.json: specs.power needs "ps" or "hp"')
        for p in [c.get("hero")] + c.get("gallery", []):
            if p and not (p.get("file") or p.get("url")):
                errors.append(f'{c["id"]}.json: a photo needs "file" (Wikimedia Commons) or "url"')
            if p and p.get("file") and not p.get("lic"):
                errors.append(f'{c["id"]}.json: photo "{p["file"]}" needs its licence ("lic")')
    if errors:
        print("\n".join("ERROR  " + x for x in errors))
        sys.exit(1)

# ---------------------------------------------------------------- main
def main():
    cars = load_cars()
    check(cars)
    cars.sort(key=lambda c: (c["make"], c.get("year_start", 0)))
    by_id = {c["id"]: c for c in cars}
    comps = load_comparisons(by_id)
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    shutil.copytree(ROOT / "assets", OUT / "assets")
    if (ROOT / "CNAME").exists():
        shutil.copy(ROOT / "CNAME", OUT / "CNAME")
    (OUT / ".nojekyll").write_text("")
    index_page(cars, comps)
    for c in cars:
        car_page(c, cars, comps)
    for k in comps:
        comparison_page(k, comps)
    compare_tool(cars, comps)
    garage_page(cars)
    makes = make_pages(cars, comps)
    data_json(cars, comps)
    not_found(cars)
    urls = [("/", None), ("/garage/", None), ("/compare/", None)] + [(m, None) for m in makes] + \
           [(c["url"], c.get("updated")) for c in cars] + [(k["url"], k.get("updated")) for k in comps]
    sitemap(urls)
    print(f"Built {len(cars)} car pages, {len(comps)} comparisons, {len(makes)} make pages -> {OUT}")

if __name__ == "__main__":
    main()
