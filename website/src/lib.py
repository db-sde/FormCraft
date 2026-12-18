# Haikuform site generator: shared layout, navigation, schema and UI scenes.
import json, os, html as H

SITE = "https://www.haikuform.com"
ENTITY = "AgentReady Labs Pvt Ltd"
EMAIL = "hello@haikuform.com"
UPDATED = "December 2026"
UPDATED_ISO = "2026-12-11"
SIGNUP = "/signup"   # app route: dev points these at the live app
LOGIN = "/login"
AEO = ("Haikuform is an online form builder for conversational forms, surveys and quizzes, "
       "with unlimited responses from $15 a month and 0% payment fees.")
# The app's build (scripts/build-website.ts) sets SITE_OUT to a scratch folder.
OUT = os.environ.get("SITE_OUT") or os.path.join(os.path.dirname(__file__), "out")
PAGES = []  # every page written, for the sitemap

def e(s):
    return H.escape(str(s), quote=True)

# ---------------------------------------------------------------- icons
_IC = {
 "build": '<path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
 "spark": '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
 "logic": '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M8.5 6H12a3 3 0 0 1 3 3v.5M8.5 18H12a3 3 0 0 0 3-3v-.5"/>',
 "chart": '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
 "plug": '<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0V7zM12 16v5"/>',
 "pay": '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
 "cal": '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 3v3M16 3v3"/>',
 "brush": '<path d="M14.5 4.5l5 5-8 8H6.5v-5z"/><path d="M4 20c1.5 0 2.5-1 2.5-2.5"/>',
 "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
 "lock": '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
 "users": '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
 "bell": '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
 "file": '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
 "phone": '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
 "quiz": '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
 "survey": '<path d="M5 4h14v16H5z"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>',
 "code": '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
 "shield": '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
 "mail": '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
 "grid": '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
 "bolt": '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
 "check": '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 "heart": '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.5 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
 "flag": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 "search": '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 "book": '<path d="M4 4.5h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H4zM20 4.5h-6a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2h6z"/>',
 "chat": '<path d="M4 5h16v11H9l-5 4z"/>',
 "upload": '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>',
 "eye": '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 "star": '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 "tag": '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
 "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 "map": '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
 "layers": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
 "pen": '<path d="M3 21c3-1 5-3 7-6l7-7a2.1 2.1 0 0 0-3-3l-7 7c-3 2-5 4-6 7z"/>',
 "wand": '<path d="M4 20L15 9M14 4v2M19 9h2M17.5 5.5l1.5-1.5M10 4.5L11 6M18 13l1.5 1"/>',
}
def ic(name, cls="icon"):
    p = _IC.get(name, _IC["spark"])
    return f'<span class="{cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{p}</svg></span>'

CHEV = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'

# ---------------------------------------------------------------- navigation
NAV = [
 ("Product", [
   ("Form Builder", "/form-builder", "Conversational forms in minutes"),
   ("AI Form Builder", "/ai-form-builder", "Describe it, get a draft"),
   ("Survey Maker", "/survey-maker", "NPS, CSAT and feedback"),
   ("Quiz Maker", "/quiz-maker", "Scored quizzes and outcomes"),
   ("Features", "/features", "Everything Haikuform does"),
   ("Integrations", "/integrations", "Sheets, Slack, CRMs and webhooks"),
   ("Templates", "/templates", "Start from a proven form"),
 ]),
 ("Solutions", [
   ("Use cases", "/use-cases", "Forms for every job"),
   ("Lead generation", "/lead-generation", "Capture and qualify leads"),
   ("Customer feedback", "/customer-feedback", "NPS, CSAT and reviews"),
   ("Client intake", "/client-intake", "Onboard new clients cleanly"),
   ("Event registration", "/event-registration", "Sign-ups, tickets and RSVPs"),
   ("Industries", "/industries", "Built for your field"),
   ("Enterprise", "/enterprise", "SSO, SCIM and audit logs"),
 ]),
 ("Resources", [
   ("Customers", "/customers", "Stories from teams like yours"),
   ("Guides", "/guides", "How to build better forms"),
   ("Help Centre", "/help", "Answers and how-tos"),
   ("Developers", "/developers", "API, webhooks and embeds"),
   ("Changelog", "/changelog", "What shipped lately"),
   ("Status", "/status", "Uptime and incidents"),
 ]),
]
FOOT = [
 ("Product", [("Form Builder","/form-builder"),("AI Form Builder","/ai-form-builder"),("Survey Maker","/survey-maker"),("Quiz Maker","/quiz-maker"),("Features","/features"),("Templates","/templates"),("Integrations","/integrations"),("Pricing","/pricing")]),
 ("Solutions", [("Lead Generation","/lead-generation"),("Customer Feedback","/customer-feedback"),("Client Intake","/client-intake"),("Applications","/applications"),("Event Registration","/event-registration"),("Onboarding","/onboarding"),("Industries","/industries"),("Enterprise","/enterprise")]),
 ("Resources", [("Customers","/customers"),("Guides","/guides"),("Glossary","/glossary"),("Free Tools","/tools"),("Help Centre","/help"),("Developers","/developers"),("Status","/status"),("Changelog","/changelog")]),
 ("Compare", [("vs Typeform","/compare/typeform"),("vs Jotform","/compare/jotform"),("vs Google Forms","/compare/google-forms"),("vs Tally","/compare/tally"),("vs Youform","/compare/youform"),("Alternatives guides","/guides#alternatives"),("All comparisons","/compare")]),
 ("Company", [("About","/about"),("Contact","/contact"),("Careers","/careers"),("Partners","/partners"),("Press","/press")]),
 ("Trust", [("Security","/security"),("Trust Centre","/trust"),("Data Residency","/data-residency"),("Accessibility","/accessibility"),("AI at Haikuform","/ai")]),
]
LEGAL = [("Privacy","/legal/privacy"),("Terms","/legal/terms"),("DPA","/legal/dpa"),("Cookies","/legal/cookies"),("Cookie Settings","/legal/cookies#settings"),("Acceptable Use","/legal/acceptable-use"),("Subprocessors","/legal/subprocessors"),("Data Retention","/legal/data-retention"),("GDPR","/legal/gdpr"),("California Privacy","/legal/california-privacy"),("India Privacy","/legal/india-privacy"),("Billing","/legal/billing"),("Refunds","/legal/refunds"),("Report Abuse","/report-abuse"),("Copyright","/legal/copyright")]

MEGA = [("▤","Form builder","/form-builder","One question at a time, or classic"),
 ("⑂","Logic and branching","/features#logic","Show the right next question"),
 ("▥","Responses and insights","/features#responses","Table, summary and drop-off"),
 ("⊞","Integrations","/integrations","Sheets, Slack, webhooks and more"),
 ("₹","Payments","/features#payments","Stripe, Razorpay and PayPal"),
 ("◷","Bookings","/features#payments","Let people pick a time slot"),
 ("↗","Share and embed","/features#sharing","Link, QR code or on your site"),
 ("✦","AI form writer","/ai-form-builder","Describe it, get a first draft")]
DRAWER = [("Product", [("Form builder","/form-builder"),("AI form builder","/ai-form-builder"),("Survey maker","/survey-maker"),("Quiz maker","/quiz-maker"),("Features","/features"),("Integrations","/integrations")]),
 ("Explore", [("Templates","/templates"),("Use cases","/use-cases"),("Industries","/industries"),("Pricing","/pricing")]),
 ("Resources", [("Help centre","/help"),("Guides","/guides"),("Developers","/developers"),("Changelog","/changelog")])]

def header():
    tiles = "".join(f'<a class="ph-feat" href="{u}"><i aria-hidden="true">{i}</i><span><b>{e(t)}</b><small>{e(d)}</small></span></a>' for i, t, u, d in MEGA)
    more = "".join(f'<div class="ph-more"><b>{h}</b>{"".join(f"<a href={chr(34)}{u}{chr(34)}>{e(t)}</a>" for t, u in links)}</div>' for h, links in DRAWER[1:])
    drawer = "".join(f'<p class="ph-dh">{h}</p>' + "".join(f'<a href="{u}">{e(t)}</a>' for t, u in links) for h, links in DRAWER)
    return f'''<header class="ph" id="ph">
<div class="ph-pill">
<a href="/" class="ph-logo" aria-label="Haikuform home"><img src="/assets/brand/haikuform-lockup-horizontal.svg" alt="Haikuform" width="158" height="30"></a>
<div class="ph-right">
<nav class="ph-links" aria-label="Main"><button class="ph-nl ph-dd" id="ph-dd" aria-expanded="false" aria-controls="ph-mega">Product<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><a class="ph-nl" href="/templates">Templates</a><a class="ph-nl" href="/use-cases">Use cases</a><a class="ph-nl" href="/pricing">Pricing</a></nav>
<a class="ph-login" href="{LOGIN}">Log in</a><a class="ph-cta" href="{SIGNUP}">Start free</a>
<button class="ph-burger" id="ph-burger" aria-label="Open menu" aria-expanded="false" aria-controls="ph-drawer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
</div></div>
<div class="ph-mega" id="ph-mega"><div class="ph-panel">
<div><div class="ph-mh"><span>What you can build</span><a href="/features">See every feature →</a></div><div class="ph-fg">{tiles}</div></div>
<div class="ph-side">{more}</div>
</div></div>
</header>
<div class="ph-dim" id="ph-dim"></div>
<nav class="ph-drawer" id="ph-drawer" aria-label="Menu"><button class="ph-x" id="ph-x" aria-label="Close menu">×</button>{drawer}<div class="ph-end"><a class="btn btn-line" href="{LOGIN}">Log in</a><a class="btn btn-red" href="{SIGNUP}">Start free</a></div></nav>'''

def footer():
    cols = "".join(f'<div class="foot-col"><h4>{h}</h4><ul>{"".join(f"<li><a href={chr(34)}{u}{chr(34)}>{e(t)}</a></li>" for t,u in links)}</ul></div>' for h, links in FOOT)
    legal = "".join(f'<a href="{u}">{e(t)}</a>' for t, u in LEGAL)
    return f'''<footer class="site-footer"><div class="wrap">
<div class="foot-top">
<div class="foot-brand"><img src="/assets/brand/haikuform-lockup-horizontal.svg" alt="Haikuform" width="158" height="30" loading="lazy">
<p>The online form builder people actually enjoy filling in.</p>
<form class="news" action="/api/newsletter" method="post"><label class="sr" for="nl">Email for product updates</label><input id="nl" type="email" name="email" placeholder="Product updates, about once a month" autocomplete="email"><button class="btn btn-ink btn-sm" type="submit">Subscribe</button></form>
<p class="small" style="margin-top:14px"><a href="mailto:{EMAIL}">{EMAIL}</a></p></div>
{cols}</div>
<nav class="foot-legal" aria-label="Legal">{legal}</nav>
<p class="foot-bottom">© <span id="yr">2026</span> {ENTITY}. Haikuform runs on Supabase and Vercel in Sydney, Australia. Both providers hold SOC 2 Type 2 attestations for their infrastructure; Haikuform has not completed its own SOC 2 audit.</p>
</div></footer>'''

# ---------------------------------------------------------------- schema
ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "Haikuform", "legalName": ENTITY,
       "url": SITE, "logo": SITE + "/assets/brand/haikuform-favicon.svg", "email": EMAIL,
       "description": AEO}
APP_SCHEMA = {"@type": "SoftwareApplication", "name": "Haikuform", "applicationCategory": "BusinessApplication",
       "operatingSystem": "Web", "url": SITE, "description": AEO, "publisher": {"@id": SITE + "/#org"},
       "offers": [{"@type": "Offer", "name": "Free", "price": "0", "priceCurrency": "USD"},
                  {"@type": "Offer", "name": "Starter", "price": "15", "priceCurrency": "USD",
                   "description": "Per month, billed yearly"}]}

def crumbs_html(crumbs):
    if not crumbs: return ""
    parts = ['<li><a href="/">Home</a></li>'] + [
        (f'<li><a href="{u}">{e(n)}</a></li>' if i < len(crumbs) - 1 else f'<li aria-current="page">{e(n)}</li>')
        for i, (n, u) in enumerate(crumbs)]
    return f'<nav class="crumbs" aria-label="Breadcrumb"><ol>{"".join(parts)}</ol></nav>'

def crumbs_schema(crumbs):
    items = [{"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"}]
    for i, (n, u) in enumerate(crumbs):
        items.append({"@type": "ListItem", "position": i + 2, "name": n, "item": SITE + u})
    return {"@type": "BreadcrumbList", "itemListElement": items}

def faq_html(items, title="Questions people ask"):
    qs = "".join(f'<details><summary>{e(q)}</summary><p>{a}</p></details>' for q, a in items)
    return f'<section id="faq"><div class="wrap"><div class="sec-head center"><h2>{e(title)}</h2></div><div class="faq">{qs}</div></div></section>'

def faq_schema(items):
    import re
    strip = lambda s: re.sub(r"<[^>]+>", "", s)
    return {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q,
            "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in items]}

# ---------------------------------------------------------------- page writer
def page(path, title, desc, body, crumbs=None, faq=None, schema=None, priority=0.6,
         noindex=False, og_type="website", main_class=""):
    crumbs = crumbs or []
    graph = [ORG] + (schema or [])
    if crumbs: graph.append(crumbs_schema(crumbs))
    if faq: graph.append(faq_schema(faq))
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    canon = SITE + (path if path != "/" else "/")
    robots = '<meta name="robots" content="noindex">' if noindex else '<meta name="robots" content="index,follow,max-image-preview:large">'
    doc = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{canon}">
{robots}
<meta property="og:type" content="{og_type}"><meta property="og:site_name" content="Haikuform">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canon}"><meta property="og:image" content="{SITE}/assets/brand/haikuform-social-card-1200x630.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="/assets/brand/haikuform-favicon.svg" type="image/svg+xml"><link rel="icon" href="/assets/brand/haikuform-favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/assets/brand/haikuform-apple-touch-icon-180.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap">
<link rel="stylesheet" href="/assets/site.css">
{'<link rel="stylesheet" href="/assets/cards.css">' if 'hfc-tile' in body else ''}
<script type="application/ld+json">{ld}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
{header()}
<main id="main" class="{main_class}">
{body}
</main>
{footer()}
<script src="/assets/site.js" defer></script>
{'<script src="/assets/try.js" defer></script>' if 'data-try' in body else ''}
</body>
</html>
'''
    rel = "index.html" if path == "/" else path.strip("/") + "/index.html"
    if path == "/404": rel = "404.html"
    fp = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    with open(fp, "w") as f: f.write(doc)
    if not noindex: PAGES.append((path, priority))
    return fp

# ---------------------------------------------------------------- reusable blocks
def hero(eyebrow, h1, lede, primary=("Start free", SIGNUP), secondary=None, under="Free plan for good. No card needed.", crumbs=None, center=True, extra=""):
    btns = f'<a class="btn btn-red" href="{primary[1]}">{e(primary[0])}</a>'
    if secondary: btns += f'<a class="btn btn-line" href="{secondary[1]}">{e(secondary[0])}</a>'
    eb = f'<span class="eyebrow">{eyebrow}</span><br>' if eyebrow else ""
    cls = "page-hero center" if center else "page-hero"
    return f'''<section class="{cls}"><div class="wrap">{crumbs_html(crumbs or [])}{eb}
<h1>{h1}</h1><p class="lede">{lede}</p><div class="btns">{btns}</div>{f'<p class="under-cta">{under}</p>' if under else ''}{extra}</div></section>'''

def cta(h="Your first form takes about two minutes.", p="Free for good. Unlimited responses from $15 a month.", btn=("Start building for free", SIGNUP), alt=("See pricing", "/pricing")):
    return f'''<section class="sec-tight"><div class="wrap"><div class="cta-band"><h2>{e(h)}</h2><p>{e(p)}</p>
<div class="btns"><a class="btn btn-red" href="{btn[1]}">{e(btn[0])}</a><a class="btn btn-line" href="{alt[1]}">{e(alt[0])}</a></div></div></div></section>'''

def sec_head(eyebrow, h2, p="", center=False):
    return f'<div class="sec-head{" center" if center else ""}">{f"<span class={chr(34)}eyebrow{chr(34)}>{eyebrow}</span>" if eyebrow else ""}<h2>{h2}</h2>{f"<p>{p}</p>" if p else ""}</div>'

def cards(items, cols=3, link=False):
    out = []
    for it in items:
        icon, h3, p = it[0], it[1], it[2]
        href = it[3] if len(it) > 3 else None
        inner = f'{ic(icon) if icon else ""}<h3>{h3}</h3><p>{p}</p>'
        if href: out.append(f'<a class="card card-link" href="{href}">{inner}</a>')
        else: out.append(f'<div class="card">{inner}</div>')
    return f'<div class="grid g{cols}">{"".join(out)}</div>'

def updated_line():
    return f'<p class="updated">Updated {UPDATED}</p>'

def placeholder_note(text):
    return f'<div class="callout red"><b>Before publishing</b>{text}</div>'

# ---------------------------------------------------------------- UI scenes
def steps(labels):
    return '<div class="sc-steps" aria-hidden="true">' + "".join(f'<i class="s{i+1}">{i+1} {e(l)}</i>' for i, l in enumerate(labels)) + '</div>'

def appbar(title, tab="Build"):
    tabs = "".join(f'<b class="{"on" if t == tab else ""}">{t}</b>' for t in ["Build", "Responses", "Integrations", "Settings"])
    return f'<div class="app-bar"><span class="m"><i></i><i></i><i></i></span><span class="ttl">{e(title)}</span><span class="saved">Saved</span><span class="app-tabs">{tabs}</span><span class="app-pub">Publish</span></div>'

def scene_build(title="Customer feedback", q="How did we do today?", opts=("Loved it", "It was fine", "Not great"), cap=None):
    w = len(q) + 1
    o = "".join(f'<div class="opt o{i+1}"><span class="k">{"ABC"[i]}</span>{e(t)}</div>' for i, t in enumerate(opts))
    return f'''<figure class="sfit"><div class="scene sc-build" role="img" aria-label="Haikuform builder: adding a question, a logic rule and a theme, then publishing">
<div class="app">{appbar(title)}
<div class="app-body three">
<div class="side"><h6>QUESTIONS</h6>
<div class="qi"><span class="ic">1</span>What's your name?</div>
<div class="qi"><span class="ic">2</span>Your email</div>
<div class="qi new-q on"><span class="ic">3</span>{e(q)}</div>
<div class="addq">+ Add question</div>
<h6 style="margin-top:14px">ENDINGS</h6><div class="qi"><span class="ic">✓</span>Thank you</div>
<div class="qi"><span class="ic">⇢</span>Logic</div><div class="qi"><span class="ic">◐</span>Design</div></div>
<div class="canvas"><div class="formcard"><div class="qn">3 →</div><div class="qt"><span class="typing" style="--w:{w}ch">{e(q)}</span></div>{o}<span class="okbtn">OK ✓</span></div></div>
<div class="panelR"><div class="lab">Question type</div><div class="sel">Multiple choice ▾</div>
<div class="tog">Required <i></i></div><div class="tog">Ask once per person <i></i></div><div class="tog">Fill from the link <i></i></div>
<div class="lab" style="margin-top:10px">Logic</div><div class="sel">If answer is… ▾</div></div>
</div></div>
<div class="logic-pop"><b>LOGIC RULE</b><div class="rule">If <em>{e(q[:18])}…</em> is <em>{e(opts[-1])}</em></div><div class="rule">then go to <em>Tell us more</em></div></div>
<div class="themes"><i></i><i></i><i></i><i></i></div>
<div class="toast"><span class="dot"></span>Published. Link copied</div>
<span class="cursor"></span>
</div>{steps(["Add a question", "Add logic", "Pick a theme", "Publish"])}{f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ''}</figure>'''

def scene_phone(kind="feedback", cap=None):
    if kind == "booking":
        p1 = '<div class="qn">1 →</div><div class="qt">What do you need help with?</div><div class="opt"><span class="k">A</span>New project</div><div class="opt" style="border-color:var(--red);background:var(--red-tint)"><span class="k">B</span>A quick question</div>'
        p2 = '<div class="qn">2 →</div><div class="qt">Your email</div><div class="field"><span class="typing" style="--w:15ch">sam@studio.com</span></div>'
        p3 = '<div class="qn">3 →</div><div class="qt">Pick a time</div><p class="small muted" style="margin:0 0 8px">Thu 18 Dec</p><div class="slots"><i>10:00</i><i class="pick">11:30</i><i>14:00</i><i>16:30</i></div>'
        p4 = '<div class="tick">✓</div><div class="qt">Booked for Thu 11:30</div><p class="small muted">A calendar invite is on its way.</p>'
    elif kind == "payment":
        p1 = '<div class="qn">1 →</div><div class="qt">Which workshop?</div><div class="opt" style="border-color:var(--red);background:var(--red-tint)"><span class="k">A</span>Design basics · ₹2,000</div><div class="opt"><span class="k">B</span>Advanced · ₹3,500</div>'
        p2 = '<div class="qn">2 →</div><div class="qt">Name on the ticket</div><div class="field"><span class="typing" style="--w:12ch">Priya Rao</span></div>'
        p3 = '<div class="qn">3 →</div><div class="qt">Pay to confirm</div><div class="paybox"><div class="row"><span>Design basics</span><span>₹2,000</span></div><div class="row"><span>Coupon EARLY10</span><span>−₹200</span></div><div class="row tot"><span>Total</span><span>₹1,800</span></div><div class="upi"><i>UPI</i><i>Card</i><i>Net banking</i></div></div>'
        p4 = '<div class="tick">✓</div><div class="qt">You\'re in, Priya</div><p class="small muted">Your receipt is in your inbox.</p>'
    else:
        p1 = '<div class="qn">1 →</div><div class="qt">How likely are you to recommend us to a friend?</div><div class="nps"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i class="pick">9</i><i>10</i></div>'
        p2 = '<div class="qn">2 →</div><div class="qt">Great! What do you love most?</div><div class="field"><span class="typing" style="--w:16ch">The quick setup</span></div>'
        p3 = '<div class="qn">3 →</div><div class="qt">Can we follow up?</div><div class="slots"><i class="pick">Yes, please</i><i>No thanks</i></div>'
        p4 = '<div class="tick">✓</div><div class="qt">Thanks for your time</div><p class="small muted">Your answers are saved.</p>'
    return f'''<figure class="sfit-phone"><div class="scene sc-phone" style="aspect-ratio:auto;background:none;border:0;box-shadow:none;overflow:visible" role="img" aria-label="A person answering a Haikuform form on a phone, one question at a time">
<div class="phone"><div class="notch"></div><div class="scr"><div class="pbar"></div>
<div class="pq p1">{p1}</div><div class="pq p2">{p2}</div><div class="pq p3">{p3}</div><div class="pq p4 done">{p4}</div>
<div class="pfoot"><i>↑</i><b>OK ✓</b></div></div></div></div>{f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ''}</figure>'''

def scene_responses(title="Customer feedback", cap=None):
    return f'''<figure class="sfit"><div class="scene sc-resp" role="img" aria-label="Haikuform responses dashboard: totals, a chart, new answers arriving and an AI summary">
<div class="app">{appbar(title, "Responses")}
<div class="app-body"><div class="dash">
<div class="kpi"><small>Responses</small><b>1,284</b> <span class="up">+18%</span></div>
<div class="kpi"><small>Completion rate</small><b>87%</b> <span class="up">+6 pts</span></div>
<div class="kpi"><small>NPS</small><b>62</b> <span class="up">+4</span></div>
<div class="chart"><small>ANSWERS BY SCORE</small><div class="bars"><i style="--h:92%"></i><i style="--h:74%"></i><i style="--h:55%"></i><i style="--h:30%"></i><i style="--h:16%"></i></div></div>
<div class="feed"><small>LATEST</small>
<div class="r"><span class="av">AK</span>Scored 9 · "Fast setup"</div>
<div class="r new"><span class="av">JM</span>Scored 10 · "Love the themes"</div>
<div class="r new"><span class="av">RS</span>Scored 7 · "Wish it had…"</div></div>
<div class="ai-sum"><span class="spark">✦ AI summary</span><span>Most people praise the quick setup. Three ask for a dark theme. Sentiment is 81% positive this week.</span></div>
</div></div></div>
</div>{steps(["See totals", "Watch answers arrive", "Read the AI summary"])}{f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ''}</figure>'''

def scene_ai(prompt=("A registration form for a two-day design", "workshop, with dietary needs and a", "payment of ₹2,000."), qs=None, cap=None):
    qs = qs or [("Aa", "Your full name"), ("@", "Your email"), ("☰", "Which day will you attend?"), ("✓", "Any dietary needs?"), ("₹", "Pay ₹2,000 to confirm"), ("✍", "Anything we should know?")]
    lines = "".join(f'<span class="tline">{e(l)}</span>' for l in prompt)
    dq = "".join(f'<div class="dq{" edit" if i == 3 else ""}"><span class="ic">{e(a)}</span>{e(b)}</div>' for i, (a, b) in enumerate(qs))
    return f'''<figure class="sfit"><div class="scene sc-ai" role="img" aria-label="Haikuform AI form builder turning a one-line description into a draft form">
<div class="app">{appbar("New form", "Build")}
<div class="app-body"><div class="ai-wrap">
<div><div class="prompt"><small>✦ DESCRIBE YOUR FORM</small>{lines}</div><span class="gen">✦ Generate form</span></div>
<div><div class="ai-load"><div class="shimmer"></div><div class="shimmer" style="width:80%"></div><div class="shimmer" style="width:90%"></div></div><div class="draft">{dq}</div></div>
</div></div></div>
</div>{steps(["Describe it", "Generate", "Edit anything"])}{f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ''}</figure>'''

def scene_logic(cap=None):
    return f'''<figure class="sfit"><div class="scene sc-logic" role="img" aria-label="Haikuform visual logic map: answers route people down different paths">
<div class="app">{appbar("Lead qualifier", "Build")}
<div class="app-body"><div class="map">
<svg viewBox="0 0 100 62" preserveAspectRatio="none"><path class="go" d="M33 16 C 45 16, 40 12, 52 10"/><path d="M33 16 C 45 16, 40 34, 52 34"/><path class="go" d="M82 12 C 90 20, 86 46, 72 50"/><path d="M82 36 C 86 40, 84 46, 72 50"/></svg>
<div class="node hot" style="left:4%;top:16%"><small>Q3 · MULTIPLE CHOICE</small>What's your budget?</div>
<div class="node hot2" style="left:53%;top:6%"><small>IF OVER $5K</small>Book a call with sales</div>
<div class="node" style="left:53%;top:48%"><small>IF UNDER $5K</small>Send the self-serve guide</div>
<div class="node hot3" style="left:36%;top:74%;width:34%"><small>ENDING</small>Thanks, {{{{name}}}}. We'll be in touch.</div>
</div></div></div>
</div>{steps(["Ask", "Branch", "End in the right place"])}{f'<figcaption class="scene-cap">{cap}</figcaption>' if cap else ''}</figure>'''

def write_text(rel, text):
    fp = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    with open(fp, "w") as f: f.write(text)
