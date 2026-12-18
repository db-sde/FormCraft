# Haikuform batch 6: fifth set of 20 pages from the owner's keyword file (14 December 2026).
# Reuses the pillar-page layout, scenes and rival profiles read-only; writes to this folder's own out/.
import os, re, sys
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "pillar", "src"))
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "set3", "src"))
import ycommon as B4      # batch 4 rival profiles
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "set4", "src"))
import zcommon as B5      # batch 5 rival profiles (Ninja Forms, Forminator, KoboToolbox...)
import alt
from alt import *          # noqa: F401,F403
import common, lib, registry
ZHERE = os.path.join(os.environ["HF_SEO"], "set5", "src")
lib.OUT = os.environ["SEO_OUT"]
alt.C = C = "14 December 2026"
NEW = " (new)"
HK_PLANS = B4.HK_PLANS
fields = B4.fields
wins = B4.wins
PILLAR = {f"{BASE}/{s}": (t, d) for s, t, d in common.PILLARS}

ZP = [
 (f"{BASE}/youform-alternatives", "Youform alternatives", "Alternatives", "Free builders with payments and no badge sooner."),
 (f"{BASE}/survey123-alternatives", "ArcGIS Survey123 alternatives", "Alternatives", "Field and survey tools without an ArcGIS licence."),
 (f"{BASE}/digioh-alternatives", "Digioh alternatives", "Alternatives", "Pop-ups and lead forms for smaller budgets."),
 (f"{BASE}/formcrafts-alternatives", "FormCrafts alternatives", "Alternatives", "Builders with more free responses."),
 (f"{BASE}/woorise-alternatives", "Woorise alternatives", "Alternatives", "Contest, giveaway and lead form tools."),
 (f"{BASE}/convertflow-alternatives", "ConvertFlow alternatives", "Alternatives", "Pop-ups, quizzes and lead forms compared."),
 (f"{BASE}/webropol-alternatives", "Webropol alternatives", "Alternatives", "Survey tools for universities and public bodies."),
 (f"{BASE}/formtitan-alternatives", "FormTitan alternatives", "Alternatives", "Salesforce forms at lower prices."),
 (f"{BASE}/clickup-forms-alternatives", "ClickUp Forms alternatives", "Alternatives", "Forms with logic that still feed ClickUp."),
 (f"{BASE}/formsort-alternatives", "Formsort alternatives", "Alternatives", "Multi-step flows without per-start pricing."),
 (f"{BASE}/opnform-alternatives", "OpnForm alternatives", "Alternatives", "Open-source and hosted form builders."),
 (f"{BASE}/growform-alternatives", "Growform alternatives", "Alternatives", "Multi-step lead forms without lead caps."),
 (f"{BASE}/heyform-alternatives", "HeyForm alternatives", "Alternatives", "Builders with a free plan and no payment cut."),
 (f"{BASE}/snapforms-alternatives", "Snapforms alternatives", "Alternatives", "Australian and global builders without form caps."),
 (f"{BASE}/activecampaign-forms-alternatives", "ActiveCampaign forms alternatives", "Alternatives", "Better forms that still feed your email lists."),
 (f"{BASE}/monday-workforms-alternatives", "monday WorkForms alternatives", "Alternatives", "Forms with payments and uploads beside monday."),
 (f"{BASE}/everest-forms-alternatives", "Everest Forms alternatives", "Alternatives", "WordPress plugins and hosted builders."),
 (f"{BASE}/jotform-vs-google-forms", "Jotform vs Google Forms", "Guides", "Free and simple against templates and payments."),
 (f"{BASE}/typeform-vs-jotform", "Typeform vs Jotform", "Guides", "Design and flow against breadth and price."),
 (f"{BASE}/fillout-vs-tally", "Fillout vs Tally", "Guides", "Two generous free plans, compared."),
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
        elif r in B5.ZT: p_, (t_, d_) = r, B5.ZT[r]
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

# ---- rival profiles for batch 6 (facts in ../research/prices.md, checked 14 December 2026)
T.update({
 "ArcGIS Survey123": ("ArcGIS Survey123 is Esri's form app for collecting data with a location attached, inside an ArcGIS organization. It comes with ArcGIS user types sold as yearly licences, with no public price list.",
   "Best inside an ArcGIS organization", [("Free plan", "No"), ("Licence", "ArcGIS user type"), ("Offline", "Yes, field app"), ("Maps", "Native ArcGIS")],
   ["Answers land on ArcGIS maps", "Offline field app", "XLSForm for complex surveys"], ["Needs an ArcGIS organization to build", "No public prices", "Uses ArcGIS credits"],
   "your organization already runs ArcGIS and the data belongs on its maps.", f"{BASE}/survey123-alternatives"),
 "QField": ("QField is an open-source field app for QGIS projects, synced through QFieldCloud. The Community plan is free with 100 MB, and paid plans start at €18 per user a month.",
   "Best open-source GIS field app", [("Free plan", "Community, 100 MB"), ("Paid from", "€18 per user a month"), ("Desktop", "QGIS"), ("Offline", "Yes")],
   ["Open source end to end", "Full QGIS projects in the field"], ["Needs QGIS skills to set up", "Small free storage"],
   "your team already maps in QGIS."),
 "Fulcrum": ("Fulcrum is a field data app with maps, photos and offline capture, sold per user. A Capterra listing shows Professional at $43 and Elite at $55 per user a month, with a trial and no free version.",
   "Best commercial GIS form app", [("Free plan", "No (listing)"), ("Paid from", "$43 per user a month (listing)"), ("Offline", "Yes"), ("Rating", "4.7 on Capterra")],
   ["Map-first forms", "Strong offline app"], ["Per-user pricing", "No free plan"],
   "you need map-based inspections without an ArcGIS licence."),
 "Digioh": ("Digioh builds pop-ups, quizzes and preference centres for online stores. Launch is $249 a month and Growth is $749 a month, month to month.",
   "Best managed pop-up service for stores", [("Free plan", "No"), ("Paid from", "$249 a month"), ("Billing", "Month to month"), ("Focus", "E-commerce")],
   ["Managed service and A/B tests", "Quizzes and preference centres"], ["High starting price", "Priced by site traffic"],
   "you run a busy store and want someone to build and test pop-ups for you.", f"{BASE}/digioh-alternatives"),
 "OptinMonster": ("OptinMonster is a pop-up and opt-in tool. Monthly prices run from $21 (1 site, 2,500 pageviews) to $147 (5 sites, 100,000 pageviews); exit intent and badge removal start on Pro at $87.",
   "Best pop-up tool for content sites", [("Free plan", "No"), ("Paid from", "$21 a month monthly"), ("Exit intent", "Pro, $87"), ("Shopify", "Growth, $147")],
   ["Many triggers and targeting rules", "Large template library"], ["Priced by pageviews", "Key features on higher plans"],
   "you want pop-ups across a content site with fine targeting."),
 "Privy": ("Privy is a pop-up, email and SMS tool for Shopify and other stores. Pop-ups alone start at $24 a month by pageviews, email starts at $30 by contacts, and there's a 15-day trial.",
   "Best for small Shopify stores", [("Free plan", "No, 15-day trial"), ("Pop-ups from", "$24 a month"), ("Email from", "$30 a month"), ("Platforms", "Shopify, BigCommerce, Wix")],
   ["Spin-to-win and cart savers", "Email and SMS in the same tool"], ["Paid from the start", "Store-focused"],
   "you sell on Shopify and want pop-ups and emails in one place."),
 "Poptin": ("Poptin is a pop-up and form tool with a free plan for 1,000 visitors a month on one domain. Paid plans billed yearly run from $25 to $119 a month.",
   "Best free pop-up plan", [("Free plan", "1,000 visitors a month"), ("Paid from", "$25 a month yearly"), ("Branding off", "Basic and up"), ("Domains", "1 free")],
   ["Free plan with unlimited pop-ups", "Simple editor"], ["Branding on the free plan", "Priced by visitors"],
   "you want simple pop-ups on a small site for free."),
 "Wisepops": ("Wisepops is a pop-up and on-site messaging tool for larger stores. Since June 2026 plans start at $99 a month ($83 billed yearly) for up to 100,000 pageviews.",
   "Best for larger stores' on-site messages", [("Free plan", "No"), ("Paid from", "$83 a month yearly"), ("Pageviews", "100,000"), ("Extras", "Push, bars, embeds")],
   ["Pop-ups, bars and push in one tool", "Strong targeting"], ["Expensive for small sites", "Priced by pageviews"],
   "you run a large store and want every on-site message in one tool."),
 "Klaviyo forms": ("Klaviyo is an email and SMS platform whose sign-up forms feed its own lists. Its free plan covers 250 active profiles and 500 emails a month; email plans start at $20 a month for 500 profiles.",
   "Best if Klaviyo sends your emails", [("Free plan", "250 profiles"), ("Email from", "$20 a month"), ("Forms", "Pop-up, flyout, embed"), ("Focus", "E-commerce email")],
   ["Sign-ups land straight in Klaviyo", "Good store data"], ["Forms are for sign-ups, not long forms", "Price grows with your list"],
   "Klaviyo already sends your emails and you need sign-up pop-ups."),
 "FormCrafts": ("FormCrafts is a hosted form builder with logic, calculations and save-and-resume on its free plan, which allows 100 responses. Paid plans start at $39 a month for 500 responses.",
   "Best for calculation-heavy forms", [("Free plan", "100 responses"), ("Paid from", "$39 a month"), ("Uploads", "25 MB free"), ("Extra users", "$10 each (listing)")],
   ["Logic and calculations free", "HubSpot marketplace rating 4.8"], ["Small response allowance", "Extra responses cost more"],
   "you build calculators and quotes and your volume is low.", f"{BASE}/formcrafts-alternatives"),
 "Woorise": ("Woorise is a builder for giveaways, contests, quizzes and lead forms. The free plan allows 500 entries a month; paid plans run from $23 to $79 a month, with 20% off yearly.",
   "Best for giveaways and photo contests", [("Free plan", "500 entries a month"), ("Paid from", "$23 a month"), ("Photo contests", "Pro, $39"), ("Custom domain", "Business, $79")],
   ["Contests, quizzes and forms in one tool", "Logic on every plan"], ["No uploads or integrations free", "Entries capped by plan"],
   "you run giveaways and contests more than plain forms.", f"{BASE}/woorise-alternatives"),
 "Gleam": ("Gleam runs competitions, rewards and email capture campaigns, with a free plan and paid tiers named Hobby, Pro, Business and Premium. Its FAQ points to a pricing page for amounts and offers no nonprofit or agency discounts.",
   "Best for viral competitions", [("Free plan", "Yes"), ("Tiers", "Hobby to Premium"), ("Apps", "Competitions, Rewards, Capture, Gallery"), ("Discounts", "None, per FAQ")],
   ["Entry actions across social networks", "Built for viral sharing"], ["Costs rise fast for bigger campaigns", "Not a general form builder"],
   "your campaign lives on social sharing and entry actions."),
 "ConvertFlow": ("ConvertFlow builds pop-ups, quizzes, landing pages and multi-step forms for e-commerce and lead generation. A free plan allows 5 campaigns; paid plans run from $25 to $250 a month billed yearly.",
   "Best for on-site funnels", [("Free plan", "5 campaigns"), ("Paid from", "$25 a month yearly"), ("Branding off", "Prime, $83"), ("Logic and A/B", "Pro, $250")],
   ["Pop-ups, quizzes and pages together", "Personalisation by visitor"], ["Conditional logic only on Pro", "Priced by views"],
   "you want pop-ups, quizzes and landing pages in one funnel tool.", f"{BASE}/convertflow-alternatives"),
 "Leadformly": ("Leadformly makes multi-step lead forms priced by leads: a G2 listing runs from $37 a month for 250 leads to $749 for 15,000, with a 14-day trial.",
   "Best lead-priced form tool", [("Free plan", "No (listing)"), ("Paid from", "$37 a month (listing)"), ("Priced by", "Leads"), ("Trial", "14 days")],
   ["Built for lead forms", "All features on every tier"], ["Every extra lead costs", "No free plan"],
   "you want a done-for-you lead form and your volume is steady."),
 "Webropol": ("Webropol is a Finnish survey and reporting tool, widely used by universities and public bodies in the Nordics. A UK G-Cloud listing shows £395 per licence a year, with data kept in the EEA.",
   "Best for Nordic universities and public bodies", [("Free plan", "No, 14-day trial"), ("Price", "£395 a licence a year (G-Cloud)"), ("Data", "EEA"), ("Since", "2001")],
   ["Branching, quotas and SPSS export", "WCAG 2.1 AA"], ["Priced per licence", "Few English-language reviews"],
   "your institution already licenses it and runs its research on it.", f"{BASE}/webropol-alternatives"),
 "TITAN": ("TITAN, formerly sold as FormTitan, builds Salesforce-connected forms and portals with no database in between. Its Experience Studio starts at $250 a month.",
   "Best for Salesforce portals", [("Free plan", "No, trial"), ("Paid from", "$250 a month"), ("Salesforce", "Native, no middle database"), ("Enterprise", "$2,000 a month")],
   ["Reads and writes Salesforce directly", "Portals and document flows"], ["Expensive for simple forms", "Mostly for Salesforce teams"],
   "Salesforce is the centre of your business and forms must update records directly.", f"{BASE}/formtitan-alternatives"),
 "ClickUp Forms": ("ClickUp Forms are a view inside ClickUp that turns each answer into a task. Free Forever allows one form, and conditional logic and branding removal need Enterprise.",
   "Best for task intake inside ClickUp", [("Free plan", "1 form"), ("Paid from", "$9 per user a month yearly"), ("Logic", "Enterprise"), ("Uploads", "25 MB per file")],
   ["Answers become tasks", "No extra tool"], ["Logic needs Enterprise", "Plain design", "No payments"],
   "the form only feeds ClickUp tasks and stays simple.", f"{BASE}/clickup-forms-alternatives"),
 "Formsort": ("Formsort is a developer-friendly builder for long onboarding and intake flows, used by health and finance companies. It's priced by flow starts: 100 a month free, then Pro at $279 a month for 1,000.",
   "Best for regulated onboarding flows", [("Free plan", "100 starts a month"), ("Paid from", "$279 a month"), ("HIPAA", "Enterprise, with BAA"), ("SOC 2", "Type II")],
   ["Built for long, branching flows", "Strong developer tools"], ["Priced by starts, not completions", "Expensive at volume"],
   "you run a regulated onboarding flow with a developer on the team.", f"{BASE}/formsort-alternatives"),
 "OpnForm": ("OpnForm is an open-source form builder with a hosted version. The hosted free plan allows unlimited forms and submissions with branding; Pro is $25 a month billed yearly.",
   "Best open-source Tally-style builder", [("Free plan", "Unlimited, with branding"), ("Paid from", "$25 a month yearly"), ("Self-host", "Free community edition"), ("Uploads", "10 MB free")],
   ["Open source", "Unlimited free submissions"], ["Branding on free and community editions", "Smaller integration list"],
   "you want an open-source builder you could host yourself later.", f"{BASE}/opnform-alternatives"),
 "Growform": ("Growform makes multi-step lead forms for agencies and lead sellers. Startup is $39.99 a month for 300 leads on one domain, and Agency is $79.99 for 1,000 leads on five.",
   "Best for paid-traffic lead forms", [("Free plan", "No, trial"), ("Paid from", "$39.99 a month"), ("Leads", "300 a month"), ("Domains", "1 on Startup")],
   ["Built for lead quality", "Simple multi-step builder"], ["Lead caps by plan", "No free plan"],
   "you run paid ads to a lead form and want little else.", f"{BASE}/growform-alternatives"),
 "HeyForm": ("HeyForm is an open-source conversational form builder. Its hosted plans start at $15 a month after a 7-day trial, with a 3% fee on payments on Basic, and it's free to self-host.",
   "Best open-source conversational builder", [("Free plan", "Self-host only"), ("Paid from", "$15 a month"), ("Payment fee", "3% on Basic"), ("Responses", "5,000 on Basic")],
   ["Open source", "Typeform-style flow"], ["No free hosted plan", "Payment fee on lower plans"],
   "you want a conversational builder you can host yourself.", f"{BASE}/heyform-alternatives"),
 "Snapforms": ("Snapforms is an Australian form builder for workflows, approvals and PDFs, with data hosted in Australia. Plans start at A$89 a month for 3 forms and 1,000 submissions.",
   "Best for Australian approval workflows", [("Free plan", "No, 30-day trial"), ("Paid from", "A$89 a month"), ("Forms", "3 on Standard"), ("Hosting", "Australia")],
   ["Approvals and PDFs", "Australian hosting and support"], ["Form caps on lower plans", "Expensive for simple forms"],
   "you run approval workflows in Australia and need PDFs.", f"{BASE}/snapforms-alternatives"),
 "ActiveCampaign forms": ("ActiveCampaign's forms are built into its email platform and add sign-ups straight to lists and automations. Starter at $15 a month (1,000 contacts, billed yearly) has standard and inline forms.",
   "Best for simple sign-ups in ActiveCampaign", [("Free plan", "No, 14-day trial"), ("Paid from", "$15 a month yearly"), ("Landing pages", "Plus, $49"), ("Contacts", "1,000 on that price")],
   ["Sign-ups start automations at once", "No extra tool"], ["Basic form fields and design", "No payments or long forms"],
   "your forms are short sign-ups for ActiveCampaign lists.", f"{BASE}/activecampaign-forms-alternatives"),
 "monday WorkForms": ("monday WorkForms turn a monday.com board into a form, with each answer becoming an item. Logic is on every plan, but there are no payments, and branding removal needs Pro.",
   "Best for intake into monday boards", [("Payments", "No"), ("Logic", "All plans (partner)"), ("Branding off", "Pro and Enterprise"), ("Seats from", "$9 a month yearly")],
   ["Answers become board items", "Logic included"], ["No payments", "Priced by monday seats"],
   "the form only feeds a monday board.", f"{BASE}/monday-workforms-alternatives"),
 "Everest Forms": ("Everest Forms is a WordPress plugin with more than 90,000 installs and a 4.9 rating. The free version has 20+ fields but no logic or payments; Pro costs $49 for one site in the first year and $69 after.",
   "Best light WordPress plugin", [("Free version", "Yes, no logic"), ("Pro from", "$49 first year"), ("Renews at", "$69 a year"), ("Hosting", "Your WordPress site")],
   ["Light and simple", "Lifetime option from $199"], ["Logic and payments need Pro", "Renews at full price"],
   "you want a light WordPress plugin for simple contact forms.", f"{BASE}/everest-forms-alternatives"),
})
for _n, _p in [("Youform", f"{BASE}/youform-alternatives")]:
    relink(_n, _p)
