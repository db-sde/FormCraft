# Haikuform pillar pages: shared layout and scenes.
# Imports the site generator's lib.py read-only and writes to this folder's own out/.
import os, re, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
SITE_SRC = os.environ["HF_SITE"]
sys.path.insert(0, SITE_SRC)
import lib
from lib import e, ic, SIGNUP, SITE, UPDATED, UPDATED_ISO, faq_schema, crumbs_html, scene_build, scene_phone, scene_responses, scene_ai, scene_logic, steps, appbar
lib.OUT = os.environ["SEO_OUT"]
OUT = lib.OUT
PRICES_CHECKED = "12 December 2026"
BASE = "/guides"

def tbd(t): return f'<mark class="tbd">[{e(t)}]</mark>'

def table(head, rows, hl=1, caption=""):
    th = "".join(f'<th{" class=hl" if i == hl else ""}>{h}</th>' for i, h in enumerate(head))
    tr = "".join("<tr>" + "".join(f'<td{" class=hl" if i == hl else ""}>{c}</td>' for i, c in enumerate(r)) + "</tr>" for r in rows)
    cap = f"<caption>{caption}</caption>" if caption else ""
    return f'<div class="table-wrap" tabindex="0"><table>{cap}<thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>'

def callout(title, text, kind=""):
    return f'<div class="callout {kind}"><b>{title}</b>{text}</div>'

def ul(items): return "<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>"
def ol(items): return '<ol class="doc-steps">' + "".join(f"<li>{i}</li>" for i in items) + "</ol>"

def src(name, url):
    return f'<a href="{url}" rel="nofollow noopener" target="_blank">{e(name)}</a>'

ABOUT = {}

def tool(rank, name, best, facts, pros, cons, verdict, us=False, link=None, about=""):
    about = about or ABOUT.get(name, "")
    fx = "".join(f"<div><small>{e(k)}</small><b>{v}</b></div>" for k, v in facts)
    pr = "".join(f"<li>{p}</li>" for p in pros)
    co = "".join(f"<li>{c}</li>" for c in cons)
    sid = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    nm = f'<a href="{link}">{e(name)}</a>' if link else e(name)
    return f'''<div class="pp-tool{' us' if us else ''}" id="tool-{sid}"><div class="pp-tool-head"><span class="pp-rank">{rank}</span><h3>{nm}</h3><span class="badge">{best}</span></div>
{f'<p class="pp-about">{about}</p>' if about else ''}<div class="pp-facts">{fx}</div>
<div class="pp-pc"><div><h4>Good</h4><ul class="pp-pros">{pr}</ul></div><div><h4>Watch out for</h4><ul class="pp-cons">{co}</ul></div></div>
<p class="pp-verdict"><b>Pick it if</b> {verdict}</p></div>'''

def figure(scene_html): return f'<div class="pp-fig">{scene_html}</div>'

# ------------------------------------------------------------------ new scenes (960x600 stage, scaled by site CSS)
def _cap(cap): return f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ""

def scene_phone_custom(panels, label, cap=None):
    """Four phone screens shown in turn, using the site's phone scene styles."""
    p = "".join(f'<div class="pq p{i+1}{" done" if i == 3 else ""}">{h}</div>' for i, h in enumerate(panels))
    return f'''<figure class="sfit-phone"><div class="scene sc-phone" style="aspect-ratio:auto;background:none;border:0;box-shadow:none;overflow:visible" role="img" aria-label="{e(label)}">
<div class="phone"><div class="notch"></div><div class="scr"><div class="pbar"></div>{p}<div class="pfoot"><i>↑</i><b>OK ✓</b></div></div></div></div>{_cap(cap)}</figure>'''

def q(n, text, inner=""): return f'<div class="qn">{n} →</div><div class="qt">{text}</div>{inner}'
def opts(*items, pick=None):
    return "".join(f'<div class="opt"{" style=\"border-color:var(--red);background:var(--red-tint)\"" if i == pick else ""}><span class="k">{"ABCDEF"[i]}</span>{t}</div>' for i, t in enumerate(items))
def field(text): return f'<div class="field"><span class="typing" style="--w:{len(text)+1}ch">{e(text)}</span></div>'
def done(title, sub): return f'<div class="tick">✓</div><div class="qt">{title}</div><p class="small muted">{sub}</p>'

def scene_bars(title, rows, label, note="", unit=""):
    """Animated horizontal bars. rows = [(name, value, shown_text, highlight)]."""
    mx = max(r[1] for r in rows) or 1
    bars = "".join(f'<div class="pb-row{" us" if r[3] else ""}" style="--d:{i*0.35:.2f}s"><span class="pb-name">{e(r[0])}</span><span class="pb-track"><i style="--w:{max(r[1]/mx*100, 1.5):.1f}%"></i></span><b class="pb-val">{e(r[2])}</b></div>' for i, r in enumerate(rows))
    return f'''<figure class="sfit"><div class="scene pp-bars" role="img" aria-label="{e(label)}">
<div class="pb-card"><div class="pb-title">{e(title)}</div>{bars}{f'<div class="pb-note">{e(note)}</div>' if note else ''}</div></div></figure>'''

def scene_split(cap=None):
    """Classic page form vs one question at a time."""
    rows = "".join(f'<div class="ps-f"><small>{e(l)}</small><span></span></div>' for l in ["Full name", "Work email", "Company", "Team size", "Budget", "Timeline", "What do you need?", "How did you hear about us?"])
    return f'''<figure class="sfit"><div class="scene pp-split" role="img" aria-label="A classic form showing every field at once, next to a conversational form showing one question at a time">
<div class="ps-col"><div class="ps-h">Classic form</div><div class="ps-page"><div class="ps-scroll">{rows}<div class="ps-btn">Submit</div></div></div><div class="ps-tag">Every field at once</div></div>
<div class="ps-col"><div class="ps-h">Conversational form</div><div class="ps-page conv">
<div class="ps-q q1"><small>1 →</small><b>What's your name?</b><div class="ps-in">Sam Lee</div></div>
<div class="ps-q q2"><small>2 →</small><b>Nice to meet you, Sam. How big is your team?</b><div class="ps-ch"><i>1 to 10</i><i class="pk">11 to 50</i><i>51+</i></div></div>
<div class="ps-q q3"><small>3 →</small><b>What's your budget?</b><div class="ps-ch"><i>Under $5k</i><i class="pk">$5k to $20k</i></div></div>
<div class="ps-q q4 last"><div class="ps-tick">✓</div><b>Thanks, Sam. Pick a time to talk.</b></div>
<div class="ps-prog"><i></i></div></div><div class="ps-tag">One question at a time</div></div>
</div>{_cap(cap)}</figure>'''

def scene_funnel(stages, label, note="", cap=None):
    """stages = [(name, pct_text, width_pct)]"""
    s = "".join(f'<div class="pf-st" style="--w:{w}%;--d:{i*0.6:.1f}s"><span class="pf-bar"><b>{e(n)}</b><em>{e(p)}</em></span></div>' for i, (n, p, w) in enumerate(stages))
    return f'''<figure class="sfit"><div class="scene pp-funnel" role="img" aria-label="{e(label)}"><div class="pf-card">{s}{f'<div class="pb-note">{e(note)}</div>' if note else ''}</div></div>{_cap(cap)}</figure>'''

def scene_route(form_title, fields, dests, cap=None):
    """A submitted form sends one response to several places. dests=[(icon,name,line)]"""
    fl = "".join(f'<div class="pr-f"><small>{e(k)}</small><span>{e(v)}</span></div>' for k, v in fields)
    ds = "".join(f'<div class="pr-d d{i+1}">{ic(a)}<div><b>{e(n)}</b><small>{e(l)}</small></div></div>' for i, (a, n, l) in enumerate(dests))
    return f'''<figure class="sfit"><div class="scene pp-route" role="img" aria-label="A form response sent to {e(", ".join(d[1] for d in dests))}">
<div class="pr-form"><div class="pr-t">{e(form_title)}</div>{fl}<div class="pr-btn">Submit</div></div>
<svg class="pr-lines" viewBox="0 0 960 600" preserveAspectRatio="none" aria-hidden="true"><path d="M430 300 C 520 300, 520 140, 600 140"/><path d="M430 300 L 600 300"/><path d="M430 300 C 520 300, 520 460, 600 460"/></svg>
<span class="pr-dot a"></span><span class="pr-dot b"></span><span class="pr-dot c"></span>
<div class="pr-dests">{ds}</div></div>{_cap(cap)}</figure>'''

def scene_site_embed(kind="popup", cap=None, head="Need a quote? It takes a minute.", q1="What do you need?", o=("A new website", "A redesign", "Just advice")):
    o_ = "".join(f'<i{" class=pk" if i == 1 else ""}>{e(t)}</i>' for i, t in enumerate(o))
    return f'''<figure class="sfit"><div class="scene pp-embed {kind}" role="img" aria-label="A Haikuform form opening as a {kind} on a website">
<div class="pe-browser"><div class="pe-bar"><span></span><span></span><span></span><em>yourstudio.com</em></div>
<div class="pe-site"><div class="pe-nav"><b>Your Studio</b><i></i><i></i><i></i></div><div class="pe-hero"><div class="pe-h1"></div><div class="pe-h2"></div><div class="pe-h2 s"></div></div><div class="pe-grid"><i></i><i></i><i></i></div></div>
<div class="pe-form"><div class="pe-x">×</div><small>1 →</small><b>{e(head)}</b><p>{e(q1)}</p><div class="ps-ch">{o_}</div><span class="pe-ok">OK ✓</span></div>
<span class="cursor pe-cur"></span></div></div>{_cap(cap)}</figure>'''

def scene_checklist(title, items, label, cap=None):
    """A checklist that ticks itself off, item by item."""
    li = "".join(f'<li style="--d:{i*0.55:.2f}s"><span class="pk-box">✓</span><span>{t}</span></li>' for i, t in enumerate(items))
    return f'''<figure class="sfit"><div class="scene pp-check" role="img" aria-label="{e(label)}"><div class="pk-card"><div class="pb-title">{e(title)}</div><ul>{li}</ul></div></div>{_cap(cap)}</figure>'''

# ------------------------------------------------------------------ page writer
PILLARS = []  # (slug, short title, summary) registered by each content module

def words_of(html):
    t = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", html)
    t = re.sub(r'<figure[\s\S]*?</figure>', " ", t)
    t = re.sub(r"<[^>]+>", " ", t)
    t = re.sub(r"&[a-z#0-9]+;", " ", t)
    return len(re.findall(r"[A-Za-z0-9$₹%][\w$₹%,.'’/+-]*", t))

STATS = {}

def nav_html(active):
    return '<nav class="docs-nav" aria-label="Form guides"><a href="/guides" style="font-weight:700">All guides</a><h5>Form guides</h5>' + "".join(
        f'<a href="{BASE}/{s}"{" class=on aria-current=page" if s == active else ""}>{e(t)}</a>' for s, t, _ in PILLARS) + '<h5>More</h5><a href="/templates">Templates</a><a href="/compare">Comparisons</a><a href="/glossary">Glossary</a></nav>'

def pillar(slug, title, desc, h1, lede, answer, body, faq, kind="Guide", items=None, related=(), lede_scene=""):
    path = f"{BASE}/{slug}"
    crumbs = [("Guides", "/guides"), (h1 if len(h1) < 60 else title.split(" | ")[0], path)]
    toc = []
    def rep(m):
        t = re.sub(r"<[^>]+>", "", m.group(1)); sid = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60]
        toc.append((sid, t)); return f'<h2 id="{sid}">{m.group(1)}</h2>'
    body = re.sub(r"<h2>(.*?)</h2>", rep, body)
    faqh = '<h2 id="questions">Questions people ask</h2>' + "".join(f'<details class="pp-faq"><summary>{e(qq)}</summary><p>{a}</p></details>' for qq, a in faq)
    toc.append(("questions", "Questions people ask"))
    tocs = '<aside class="docs-toc" aria-label="On this page"><h5>On this page</h5>' + "".join(f'<a href="#{i}">{e(t)}</a>' for i, t in toc) + "</aside>"
    rel = ""
    if related:
        R = {s: (t, d) for s, t, d in PILLARS}
        rel = '<h2 class="pp-rel-h">Keep reading</h2><div class="grid g2">' + "".join(f'<a class="card card-link" href="{BASE}/{r}"><h3>{e(R[r][0])}</h3><p>{e(R[r][1])}</p></a>' for r in related if r in R) + "</div>"
    ctab = f'<div class="pp-cta"><h2 class="pp-cta-h">Build it in Haikuform, free</h2><p>Unlimited forms, all 30 question types, logic, payments and bookings on the Free plan. Paid plans start at $15 a month, billed yearly.</p><div class="btns"><a class="btn btn-red" href="{SIGNUP}">Start free</a><a class="btn btn-line" href="/templates">Browse 900+ templates</a></div></div>'
    article_inner = f'''{crumbs_html(crumbs)}<span class="eyebrow">{e(kind)}</span><h1>{h1}</h1><p class="lede">{lede}</p>
<p class="pp-by">By the Haikuform team · Updated {UPDATED} · {{READ}} min read</p>
<div class="pp-answer"><b>Short answer</b><p>{answer}</p></div>{lede_scene}{body}{faqh}{rel}{ctab}'''
    n = words_of(article_inner)
    article_inner = article_inner.replace("{READ}", str(max(1, round(n / 230))))
    STATS[slug] = n
    main = f'<div class="docs help pp">{nav_html(slug)}<article class="doc">{article_inner}</article>{tocs}</div>'
    schema = [{"@type": "Article", "headline": h1 if "<" not in h1 else re.sub(r"<[^>]+>", "", h1), "description": desc, "dateModified": UPDATED_ISO,
               "datePublished": UPDATED_ISO, "publisher": {"@id": SITE + "/#org"}, "author": {"@id": SITE + "/#org"}, "mainEntityOfPage": SITE + path}]
    if items:
        schema.append({"@type": "ItemList", "name": re.sub(r"<[^>]+>", "", h1), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n_} for i, n_ in enumerate(items)]})
    fp = lib.page(path, title, desc, main, crumbs=crumbs, faq=faq, schema=schema, priority=0.7)
    s = open(fp).read().replace('<link rel="stylesheet" href="/assets/site.css">', '<link rel="stylesheet" href="/assets/site.css">\n<link rel="stylesheet" href="/assets/pillar.css">')
    open(fp, "w").write(s)
    return fp
