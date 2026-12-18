# Five structurally different homepage designs for Swanand to choose from (round 2).
# Each is a standalone page with its own header, layout, type and components, written from options/v1..v5.html.
# Written to /home-options/1..5 plus a chooser at /home-options (noindex, not in the sitemap).
import os
import json, re
from lib import OUT, SITE, ORG, APP_SCHEMA, e

HERE = os.path.dirname(__file__)
OPTS = [(1, "Pill", "The floating glass pill header is back, with its Product menu, and everything else follows it: pill buttons, pill tabs, pill filters. The hero holds a real three-question form you can answer."),
        (2, "Broadsheet", "The homepage as a newspaper front page: a masthead, columns, a drop cap, numbered chapters, classified-ad templates and a rate card for pricing. Serif headlines on newsprint."),
        (3, "Story scroll", "No top bar: a dark indigo rail on the left (a tab bar at the bottom on phones). A phone stays pinned while the story scrolls past and its screen changes with each chapter. Ends with a plan finder."),
        (4, "Playground", "Bold and friendly in warmer colours: thick outlines, hard shadows, stickers and sticky notes. The hero is a toy: tap question types and your form builds itself."),
        (5, "Night prompt", "Dark and AI-first. The hero types a request and a form builds itself underneath. Glowing tiles, keyboard shortcuts, and a command menu on Cmd K or Ctrl K.")]

def meta(n, name):
    return (f'<meta name="claude:search" content="Haikuform homepage design option {n}, {name}. A full marketing homepage for an online form builder: header, hero, features, use cases, templates, pricing, FAQ and footer.">\n'
            '<meta name="robots" content="noindex">\n<link rel="icon" href="/assets/brand/haikuform-favicon.svg" type="image/svg+xml">')

def optbar(n):
    links = "".join(f'<a href="/home-options/{i}" class="{"on" if i == n else ""}" title="{t}">{i}</a>' for i, t, _ in OPTS)
    return ('<nav class="optbar" aria-label="Homepage options"><span>Option</span>' + links + '<a href="/home-options">All</a></nav>'
            '<style>.optbar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9000;display:flex;gap:4px;align-items:center;background:#17181C;color:#fff;border-radius:999px;padding:6px 6px 6px 14px;font:500 13px/1 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12)}'
            '.optbar a{color:#fff;text-decoration:none;padding:8px 11px;border-radius:999px}.optbar a.on{background:#C93A23}.optbar span{margin-right:4px}'
            '@media(max-width:980px){.optbar{bottom:auto;top:auto;bottom:86px}}</style>')

def write(rel, html):
    fp = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    open(fp, "w").write(html)

def chooser():
    cards = "".join(f'<a href="/home-options/{n}"><span class="n">{n}</span><b>{t}</b><p>{d}</p></a>' for n, t, d in OPTS)
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Five homepage options · Haikuform</title>
<meta name="claude:search" content="Five structurally different homepage designs for Haikuform, an online form builder: Pill, Broadsheet, Story scroll, Playground and Night prompt.">
<meta name="robots" content="noindex"><link rel="icon" href="/assets/brand/haikuform-favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap">
<style>*{{box-sizing:border-box;margin:0;padding:0}}body{{font:16px/1.6 'Zen Kaku Gothic New',system-ui,sans-serif;background:#F4F2EE;color:#17181C;padding:64px 24px}}
.w{{max-width:1100px;margin:0 auto}}h1{{font-size:clamp(2.2rem,5vw,3.6rem);letter-spacing:-.03em;line-height:1.05}}.lede{{color:#5E626B;font-size:1.1rem;margin-top:14px;max-width:60ch}}
.ch{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px;margin-top:36px}}
.ch a{{background:#fff;border-radius:22px;padding:26px;text-decoration:none;color:inherit;border:1px solid #E6E3DD;transition:border-color .15s,transform .15s}}.ch a:hover{{border-color:#C93A23;transform:translateY(-3px)}}
.n{{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:10px;background:#C93A23;color:#fff;font-weight:700;margin-bottom:14px}}.ch b{{display:block;font-size:1.3rem;margin-bottom:6px}}.ch p{{color:#5E626B}}</style></head>
<body><div class="w"><h1>Five homepage options</h1><p class="lede">Each one has its own header, layout, type and sections, not just new colours. Open one, then use the bar at the bottom to flip between them. Option 1 brings back the pill header.</p>
<div class="ch">{cards}</div></div></body></html>'''

HOME_TITLE = "Haikuform: Free Online Form Builder, Unlimited Responses"
HOME_DESC = "Build forms, surveys and quizzes free. Unlimited responses from $15 a month, 0% payment fees and 900+ templates. No code needed."

def home_meta(src):
    strip = lambda x: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", x)).strip()
    faq = [{"@type": "Question", "name": strip(q), "acceptedAnswer": {"@type": "Answer", "text": strip(a)}}
           for q, a in re.findall(r"<details><summary>(.*?)</summary>\s*<p>(.*?)</p>", src, re.S)]
    graph = [ORG, APP_SCHEMA, {"@type": "WebSite", "name": "Haikuform", "url": SITE}]
    if faq: graph.append({"@type": "FAQPage", "mainEntity": faq})
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    return (f'<meta name="description" content="{e(HOME_DESC)}">\n<link rel="canonical" href="{SITE}/">\n'
            '<meta name="robots" content="index,follow,max-image-preview:large">\n'
            f'<meta property="og:type" content="website"><meta property="og:site_name" content="Haikuform">\n'
            f'<meta property="og:title" content="{e(HOME_TITLE)}"><meta property="og:description" content="{e(HOME_DESC)}">\n'
            f'<meta property="og:url" content="{SITE}/"><meta property="og:image" content="{SITE}/assets/brand/haikuform-social-card-1200x630.png">\n'
            '<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#FFFFFF">\n'
            '<link rel="icon" href="/assets/brand/haikuform-favicon.svg" type="image/svg+xml"><link rel="icon" href="/assets/brand/haikuform-favicon.ico" sizes="any">\n'
            '<link rel="apple-touch-icon" href="/assets/brand/haikuform-apple-touch-icon-180.png">\n'
            f'<script type="application/ld+json">{ld}</script>')

def build():
    # The approved Pill design (option 1) is the live homepage.
    v1 = open(os.path.join(HERE, "options", "v1.html")).read()
    h = re.sub(r"<title>.*?</title>", f"<title>{e(HOME_TITLE)}</title>", v1, count=1)
    h = h.replace("%%META%%", home_meta(v1)).replace("%%OPTBAR%%", "")
    assert "%%" not in h
    write("index.html", h)
    for n, name, _ in OPTS:
        s = open(os.path.join(HERE, "options", f"v{n}.html")).read()
        s = s.replace("%%META%%", meta(n, name)).replace("%%OPTBAR%%", optbar(n))
        assert "%%" not in s, n
        write(f"home-options/{n}/index.html", s)
    write("home-options/index.html", chooser())

if __name__ == "__main__":
    build()
