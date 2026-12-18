# Haikuform batch 5: fourth set of 20 pages from the owner's keyword file (13 December 2026).
# Reuses the pillar-page layout, scenes and rival profiles read-only; writes to this folder's own out/.
import os, re, sys
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "pillar", "src"))
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "set3", "src"))
import ycommon as B4      # batch 4 rival profiles (Gravity Forms, WPForms, plugins...) are added to T
import alt
from alt import *          # noqa: F401,F403
import common, lib, registry
ZHERE = os.path.join(os.environ["HF_SEO"], "set4", "src")
lib.OUT = os.environ["SEO_OUT"]
alt.C = C = "13 December 2026"
NEW = " (new)"
HK_PLANS = B4.HK_PLANS
fields = B4.fields
wins = B4.wins
PILLAR = {f"{BASE}/{s}": (t, d) for s, t, d in common.PILLARS}

ZP = [
 (f"{BASE}/ninja-forms-alternatives", "Ninja Forms alternatives", "Alternatives", "Plugins and hosted builders without add-on bundles."),
 (f"{BASE}/fluent-forms-alternatives", "Fluent Forms alternatives", "Alternatives", "Other WordPress plugins and hosted builders."),
 (f"{BASE}/formidable-forms-alternatives", "Formidable Forms alternatives", "Alternatives", "Calculators and forms with less to learn."),
 (f"{BASE}/forminator-alternatives", "Forminator alternatives", "Alternatives", "Plugins without a WPMU DEV membership."),
 (f"{BASE}/kobotoolbox-alternatives", "KoboToolbox alternatives", "Alternatives", "Field data tools for teams that aren't nonprofits."),
 (f"{BASE}/fastfield-alternatives", "FastField alternatives", "Alternatives", "Mobile forms without per-seat pricing."),
 (f"{BASE}/hubspot-forms-alternatives", "HubSpot Forms alternatives", "Alternatives", "Better forms that still send leads to HubSpot."),
 (f"{BASE}/emailmeform-alternatives", "EmailMeForm alternatives", "Alternatives", "Builders with bigger free plans and public limits."),
 (f"{BASE}/opinion-stage-alternatives", "Opinion Stage alternatives", "Alternatives", "Quiz and poll makers with bigger free plans."),
 (f"{BASE}/formbricks-alternatives", "Formbricks alternatives", "Alternatives", "Hosted survey tools with public prices."),
 (f"{BASE}/machform-alternatives", "MachForm alternatives", "Alternatives", "Hosted and self-hosted form builders."),
 (f"{BASE}/aidaform-alternatives", "AidaForm alternatives", "Alternatives", "Builders with more free responses."),
 (f"{BASE}/formester-alternatives", "Formester alternatives", "Alternatives", "Free builders with logic included."),
 (f"{BASE}/surveyhero-alternatives", "SurveyHero alternatives", "Alternatives", "Survey tools without a 30-day limit."),
 (f"{BASE}/formaloo-alternatives", "Formaloo alternatives", "Alternatives", "Simpler form builders and no-code databases."),
 (f"{BASE}/google-forms-conditional-logic", "Google Forms conditional logic", "Guides", "Send people to sections based on answers."),
 (f"{BASE}/embed-google-form-wordpress", "Embed a Google Form in WordPress", "Guides", "Embed code, sizing and the catches."),
 ("/education-lead-generation", "Education lead generation", "Guides", "Turn enquiries into applications and enrolments."),
 (f"{BASE}/form-analytics", "Form analytics", "Guides", "Measure views, starts, drop-off and completions."),
 (f"{BASE}/typeform-vs-tally", "Typeform vs Tally", "Guides", "Design and analytics against a big free plan."),
]
ZT = {p: (t, d) for p, t, g, d in ZP}
STATS = {}

def nav(active):
    out = '<nav class="docs-nav" aria-label="Guides"><a href="/guides" style="font-weight:700">All guides</a>'
    for grp in ["Alternatives", "Guides"]:
        out += f"<h5>{grp}</h5>" + "".join(f'<a href="{p}"{" class=on aria-current=page" if p == active else ""}>{e(t)}</a>' for p, t, g, _ in ZP if g == grp)
    return out + '<h5>More</h5><a href="/templates">Templates</a><a href="/compare">Comparisons</a><a href="/glossary">Glossary</a></nav>'

def fields(rows):
    return table(["Question", "Type", "Why ask it"], [(f"<b>{a}</b>", b, c) for a, b, c in rows], hl=-1)

def wins(them, theirs, ours):
    return f'''<div class="grid g2" style="margin:24px 0"><div class="card"><span class="eyebrow" style="color:var(--muted)">Where {them} wins</span><p style="margin-top:8px">{theirs}</p></div>
<div class="card" style="border-color:var(--red)"><span class="eyebrow">Where Haikuform wins</span><p style="margin-top:8px">{ours}</p></div></div>'''

def ypage(path, crumb, title, desc, h1, lede, answer, body, faq, kind, related=(), lede_scene="", items=None):
    gname, gpath = crumb
    crumbs = ([(gname, gpath)] if gname else []) + [(ZT[path][0], path)]
    toc = []
    def rep(m):
        t = re.sub(r"<[^>]+>", "", m.group(1)); sid = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60]
        toc.append((sid, t)); return f'<h2 id="{sid}">{m.group(1)}</h2>'
    body = re.sub(r"<h2>(.*?)</h2>", rep, body)
    faqh = '<h2 id="questions">Questions people ask</h2>' + "".join(f'<details class="pp-faq"><summary>{e(qq)}</summary><p>{a}</p></details>' for qq, a in faq)
    toc.append(("questions", "Questions people ask"))
    tocs = '<aside class="docs-toc" aria-label="On this page"><h5>On this page</h5>' + "".join(f'<a href="#{i}">{e(t)}</a>' for i, t in toc) + "</aside>"
    cards_ = []
    for r in related:
        if isinstance(r, tuple): p_, t_, d_ = r
        elif r in ZT: p_, (t_, d_) = r, ZT[r]
        elif r in B4.YT: p_, (t_, d_) = r, B4.YT[r]
        elif r in PILLAR: p_, (t_, d_) = r, PILLAR[r]
        elif f"{BASE}/{r}" in PILLAR: p_, (t_, d_) = f"{BASE}/{r}", PILLAR[f"{BASE}/{r}"]
        else: raise KeyError(r)
        cards_.append(f'<a class="card card-link" href="{p_}"><h3>{e(t_)}</h3><p>{e(d_)}</p></a>')
    rel = ('<h2 class="pp-rel-h">Keep reading</h2><div class="grid g2">' + "".join(cards_) + "</div>") if cards_ else ""
    ctab = f'<div class="pp-cta"><h2 class="pp-cta-h">Build it in Haikuform, free</h2><p>Unlimited forms, all 30 question types, logic, payments and bookings on the Free plan. Paid plans start at $15 a month, billed yearly.</p><div class="btns"><a class="btn btn-red" href="{SIGNUP}">Start free</a><a class="btn btn-line" href="/templates">Browse 900+ templates</a></div></div>'
    inner = f'''{crumbs_html(crumbs)}<span class="eyebrow">{e(kind)}</span><h1>{h1}</h1><p class="lede">{lede}</p>
<p class="pp-by">By the Haikuform team · Updated {UPDATED} · {{READ}} min read</p>
<div class="pp-answer"><b>Short answer</b><p>{answer}</p></div>{lede_scene}{body}{faqh}{rel}{ctab}'''
    n = words_of(inner)
    inner = inner.replace("{READ}", str(max(1, round(n / 230))))
    STATS[path] = n
    main = f'<div class="docs help pp">{nav(path)}<article class="doc">{inner}</article>{tocs}</div>'
    sch = [{"@type": "Article", "headline": re.sub(r"<[^>]+>", "", h1), "description": desc, "dateModified": UPDATED_ISO, "datePublished": UPDATED_ISO,
            "publisher": {"@id": SITE + "/#org"}, "author": {"@id": SITE + "/#org"}, "mainEntityOfPage": SITE + path}]
    if items:
        sch.append({"@type": "ItemList", "name": re.sub(r"<[^>]+>", "", h1), "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n_} for i, n_ in enumerate(items)]})
    fp = lib.page(path, title, desc, main, crumbs=crumbs, faq=faq, schema=sch, priority=0.7)
    s = open(fp).read().replace('<link rel="stylesheet" href="/assets/site.css">', '<link rel="stylesheet" href="/assets/site.css">\n<link rel="stylesheet" href="/assets/pillar.css">')
    open(fp, "w").write(s)
    return fp

G = ("Guides", "/guides")
def alt_page(slug, *a, **k):
    return ypage(f"{BASE}/{slug}", G, *a, kind=k.pop("kind", "Comparison"), **k)


def relink(name, path):
    a = list(T[name]) + [None] * (7 - len(T[name]))
    a[6] = path; T[name] = tuple(a[:7])

# ---- rival profiles for batch 5 (facts in ../research/prices.md)
T.update({
 "Ninja Forms": ("Ninja Forms has a free core plugin with 31 field types, calculations and unlimited forms and submissions. Conditional logic, file uploads, multi-step forms, payments and save-and-resume are add-ons, sold in yearly bundles: Plus $99 for 3 sites, Pro $199 for 20 sites and Elite $499 for unlimited sites at regular prices, with a lower first year.",
   "Best modular WordPress plugin", [("Free version", "Yes, core"), ("Paid from", "$99 a year regular"), ("Logic", "Add-on"), ("Hosting", "Your WordPress site")],
   ["Free core with calculations", "Buy only the add-ons you need"], ["Conditional logic and uploads aren't in the free plugin", "Renewals at full price", "Plain default styling"],
   "you only need one or two add-ons on top of a free plugin.", f"{BASE}/ninja-forms-alternatives"),
 "Fluent Forms": ("Fluent Forms is a fast WordPress plugin with more than 800,000 active installs. The free version includes conditional logic and Stripe payments, with a 1.9% fee on Stripe. Pro unlocks every feature on every licence: $79 a year for one site, $159 for five and $299 for unlimited sites at regular prices, or lifetime licences from $349.",
   "Best value WordPress plugin", [("Free version", "Yes, with logic"), ("Paid from", "$79 a year regular"), ("Lifetime", "From $349"), ("Hosting", "Your WordPress site")],
   ["Generous free version", "All Pro features on every licence", "Lifetime option"], ["Tied to WordPress", "File uploads and multi-step need Pro", "1.9% Stripe fee on the free version"],
   "you want a lot of plugin for little money on WordPress.", f"{BASE}/fluent-forms-alternatives"),
 "Formidable Forms": ("Formidable Forms is a WordPress plugin known for calculations and for showing entries as pages, tables and calendars on your site. The free Lite plugin takes payments with a 3% fee, but conditional logic and calculations need a licence: Basic $79 a year, Plus $199, Business $399 and Elite $599 at regular prices, with half off the first year.",
   "Best for calculators and data apps in WordPress", [("Free version", "Lite"), ("Paid from", "$79 a year regular"), ("Logic", "Basic and up"), ("Hosting", "Your WordPress site")],
   ["Strong calculations", "Display entries on your site with Views"], ["More to learn than simpler plugins", "Views need Plus, quizzes and surveys need Business"],
   "you build calculators or directories inside WordPress.", f"{BASE}/formidable-forms-alternatives"),
 "Forminator": ("Forminator is a free WordPress plugin from WPMU DEV with more than 600,000 active installs. The free version is unusually full: conditional logic, Stripe and PayPal, quizzes, polls and calculations. Pro features such as e-signatures and Stripe subscriptions come only with a WPMU DEV plan, listed from $50 a year for one site.",
   "Best free all-in-one WordPress plugin", [("Free version", "Yes, generous"), ("Pro", "WPMU DEV plan"), ("Pro from", "$50 a year, 1 site (listed)"), ("Hosting", "Your WordPress site")],
   ["Payments, quizzes and polls free", "Logic and calculations free"], ["Pro is tied to a WPMU DEV membership", "Heavier than single-purpose plugins", "Styling takes work"],
   "you want quizzes, polls and payments free inside WordPress.", f"{BASE}/forminator-alternatives"),
 "KoboToolbox": ("KoboToolbox is a data collection tool from a nonprofit, built for humanitarian, development and research field work, with an Android app that works offline. Its free Community plan is for nonprofits, government and humanitarian groups only, with 5,000 submissions a month. Other users pay, from about $21 to $25 a month for 1,000 submissions, as we read its pricing page.",
   "Best for humanitarian field surveys", [("Free plan", "Nonprofits only"), ("Paid from", "About $21 a month"), ("Offline", "Yes, Android app"), ("Built on", "Open-source ODK")],
   ["Proven in hard field conditions", "Free for eligible nonprofits", "XLSForm and open standards"], ["For-profits and personal use pay", "Builder feels technical", "Little design or branding control"],
   "you're a nonprofit or researcher collecting data offline in the field.", f"{BASE}/kobotoolbox-alternatives"),
 "ODK": ("ODK is open-source software for offline field data collection, and KoboToolbox is built on it. You can host ODK Central yourself for free, or pay for ODK Cloud: Standard is $199 a month for 10,000 submissions and Professional is $499 a month for 25,000.",
   "Best open-source field data tool", [("Self-hosted", "Free"), ("Cloud from", "$199 a month"), ("Submissions", "10,000 a month"), ("Offline", "Yes, Collect app")],
   ["Free to self-host", "Strong offline app with GPS and media"], ["Hosting it yourself needs technical skills", "Cloud plans cost more than most form builders"],
   "you need offline survey tools and can host them, or have a funded programme."),
 "SurveyCTO": ("SurveyCTO is a field survey platform used by researchers and evaluation teams, with offline collection and built-in encryption. A free community plan allows 10 forms and 200 submissions a month. Basic is $257 a month billed yearly for 5,000 submissions.",
   "Best for encrypted research surveys", [("Free plan", "200 submissions a month"), ("Paid from", "$257 a month yearly"), ("Offline", "Yes"), ("Encryption", "Included")],
   ["Encryption and data quality checks", "Built for research teams"], ["Expensive for small teams", "Small free plan"],
   "you run research surveys where data security is the first concern."),
 "FastField": ("FastField, now part of Quickbase, makes mobile forms for field teams: inspections, work orders and checklists, with offline capture, photos and barcode scans. It charges per seat: Core is $24 and Pro is $36 per seat a month, with up to 20% off yearly. Enterprise is by quote.",
   "Best for field inspections with a crew", [("Free plan", "No"), ("Paid from", "$24 per seat a month"), ("Offline", "Yes"), ("Owner", "Quickbase")],
   ["Built for field work", "Offline photos, scans and GPS stamps"], ["Per-seat pricing grows with the crew", "Less suited to public web forms"],
   "your crews fill inspections and work orders on phones in the field.", f"{BASE}/fastfield-alternatives"),
 "HubSpot Forms": ("HubSpot's form builder is free with HubSpot's free CRM and sends every submission into a contact record. Free forms carry HubSpot branding. HubSpot's own forms page lists conditional logic, dependent fields, form shortening and multi-step forms among premium features, and Marketing Hub Professional starts at $800 a month with a $3,000 onboarding fee.",
   "Best if HubSpot is your CRM and forms are simple", [("Free", "With HubSpot CRM"), ("Branding", "On free forms"), ("Logic", "Paid tiers"), ("Pro from", "$800 a month + onboarding")],
   ["Leads land straight in the CRM", "Free to start"], ["Conditional logic and multi-step need paid tiers", "Plain design", "Big jump to Professional"],
   "your forms are short and your whole team already works in HubSpot.", f"{BASE}/hubspot-forms-alternatives"),
 "EmailMeForm": ("EmailMeForm is a long-running hosted form builder with payments, file uploads and HIPAA options on higher plans. Its own pricing page didn't load for us; a Capterra listing shows a free version and paid plans of $35, $60 and $100 a month, with Agency by quote, and reviewers rate it 4.6 out of 5.",
   "Best for older business workflows", [("Free plan", "Yes (listing)"), ("Paid from", "$35 a month (listing)"), ("HIPAA", "Higher plans"), ("Rating", "4.6 on Capterra")],
   ["Reliable and easy to use, say reviewers", "Payments and uploads"], ["Limited design control, say reviewers", "Limits not shown on the listing"],
   "you already run older workflows on it and they work.", f"{BASE}/emailmeform-alternatives"),
 "Opinion Stage": ("Opinion Stage makes quizzes, polls, surveys and forms, often embedded in publishers' articles. The free plan allows 25 responses a month and 2 users. Pro is $25 a month billed yearly for 1,000 responses, and removing Opinion Stage branding needs Business at $79 a month billed yearly.",
   "Best for polls in articles", [("Free plan", "25 responses a month"), ("Paid from", "$25 a month yearly"), ("Branding off", "Business, $79"), ("Users", "2 free")],
   ["Polls and quizzes in one tool", "AI quiz creation"], ["Very small free plan", "Branding removal costs $79 a month"],
   "you publish polls and quizzes inside articles.", f"{BASE}/opinion-stage-alternatives"),
 "Formbricks": ("Formbricks is an open-source survey and feedback tool. The Community Edition is free to host yourself under the AGPLv3 licence, with unlimited seats. Its paid Experience Suite is sold by quote as a yearly licence, priced by responses and workspaces, and its managed cloud is listed as coming soon.",
   "Best open-source feedback tool", [("Self-hosted", "Free, AGPLv3"), ("Paid", "By quote"), ("Seats", "Unlimited"), ("Cloud", "Listed as coming soon")],
   ["Open source and self-hostable", "In-app and website surveys"], ["No public prices for paid plans", "Self-hosting needs a server and upkeep"],
   "you want open-source in-product surveys and can host them.", f"{BASE}/formbricks-alternatives"),
 "MachForm": ("MachForm is a PHP form builder you install on your own server for a one-time fee: $99 for 1 site, $199 for 10 and $499 for unlimited sites, each with a year of updates and support. It also has a hosted cloud version from $15 a month for 2,000 entries.",
   "Best one-time licence on your own server", [("Self-hosted", "One-time from $99"), ("Updates", "1 year, then $29 a year"), ("Cloud from", "$15 a month"), ("Entries", "Unlimited self-hosted")],
   ["Pay once, unlimited forms and entries", "Your own database"], ["You run the server, PHP and security", "Dated look"],
   "you have a server and want to pay once.", f"{BASE}/machform-alternatives"),
 "AidaForm": ("AidaForm is a hosted builder for forms, quizzes, surveys and order forms. The free plan allows 100 responses a month and shows results in real time for one hour only. Logic jumps need Starter at $12 a month billed yearly, and file uploads, e-signatures and logo removal need Expert at $24.",
   "Best for simple order forms", [("Free plan", "100 a month"), ("Paid from", "$12 a month yearly"), ("Logic", "Starter and up"), ("Logo off", "Expert, $24")],
   ["Unlimited storage on every plan", "Order forms and quizzes"], ["No logic on the free plan", "Uploads and e-signatures need Expert"],
   "you need simple order or quiz forms at a low price.", f"{BASE}/aidaform-alternatives"),
 "Formester": ("Formester is a hosted builder with unlimited responses on its free plan, plus quiz scoring, payments and e-signatures. Conditional logic and branding removal need Personal at $12 a month billed yearly, and team seats, translations and scheduling need Business at $45.",
   "Best for unlimited free responses", [("Free plan", "Unlimited responses"), ("Paid from", "$12 a month yearly"), ("Logic", "Personal and up"), ("Seats", "25 on Business")],
   ["Unlimited responses free", "Payments and e-signatures free"], ["No conditional logic on the free plan", "100 MB of uploads free"],
   "you need many responses on simple forms for free.", f"{BASE}/formester-alternatives"),
 "SurveyHero": ("SurveyHero is a Swiss survey tool with unlimited surveys and responses on its free plan, but each free survey stays open for 30 days after its first response, and branching and exports are paid. Professional is $25 a month billed yearly; skip logic and branding removal need Business at $45.",
   "Best for students and short surveys", [("Free plan", "30 days per survey"), ("Paid from", "$25 a month yearly"), ("Logic", "Business, $45"), ("Students", "Free account")],
   ["Unlimited responses", "Free for students, half price for educators"], ["Free surveys close after 30 days", "Logic needs Business"],
   "you're a student or run short surveys that close quickly.", f"{BASE}/surveyhero-alternatives"),
 "Formaloo": ("Formaloo mixes forms with a no-code database, portals and AI agents. The free plan has unlimited forms and submissions for one seat, with 1 GB of storage. Branding removal, payments, PDFs and webhooks need Pro at $29 a month, and team features need Business at $99 for 5 seats.",
   "Best for forms plus portals and records", [("Free plan", "Unlimited, 1 seat"), ("Paid from", "$29 a month"), ("Business", "$99, 5 seats"), ("Extras", "Portals, AI agents")],
   ["Forms, data tables and portals together", "Unlimited submissions"], ["Payments and branding removal need Pro", "More to learn than a plain form builder"],
   "you want forms, records and a client portal in one tool.", f"{BASE}/formaloo-alternatives"),
})
for _n, _p in [("Tally", "/compare/tally"), ("Typeform", "/compare/typeform")]:
    relink(_n, _p)

def ht(name):
    """Profile summary table row helper: (name, best, first two facts)."""
    a = T[name]; return a
