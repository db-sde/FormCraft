# Haikuform batch 4: 20 pages from the owner's keyword file (13 December 2026).
# Reuses the pillar-page layout, scenes and rival profiles read-only; writes to this folder's own out/.
import os, re, sys
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "pillar", "src"))
import alt
from alt import *          # noqa: F401,F403  (common helpers, scenes, rival profiles T, card, hk)
import common, lib, registry
YHERE = os.path.join(os.environ["HF_SEO"], "set3", "src")
lib.OUT = os.environ["SEO_OUT"]
alt.C = C = "12 to 13 December 2026"   # how_chosen() reads alt.C

PILLAR = {f"{BASE}/{s}": (t, d) for s, t, d in common.PILLARS}

YP = [  # (path, short title, group, summary)
 (f"{BASE}/alchemer-alternatives", "Alchemer alternatives", "Alternatives", "Survey tools with a free plan and simpler pricing."),
 (f"{BASE}/formsite-alternatives", "Formsite alternatives", "Alternatives", "Builders without per-form result caps."),
 (f"{BASE}/gravity-forms-alternatives", "Gravity Forms alternatives", "Alternatives", "WordPress plugins and hosted builders compared."),
 (f"{BASE}/goformz-alternatives", "GoFormz and GoCanvas alternatives", "Alternatives", "Mobile and field forms without a big contract."),
 (f"{BASE}/questionpro-alternatives", "QuestionPro alternatives", "Alternatives", "Survey tools priced for small teams."),
 (f"{BASE}/feathery-alternatives", "Feathery alternatives", "Alternatives", "Form builders with public prices."),
 (f"{BASE}/formassembly-alternatives", "FormAssembly alternatives", "Alternatives", "Salesforce-ready forms without a sales call."),
 (f"{BASE}/surveysparrow-alternatives", "SurveySparrow alternatives", "Alternatives", "Chat-style surveys with bigger free plans."),
 (f"{BASE}/123formbuilder-alternatives", "123FormBuilder alternatives", "Alternatives", "Builders with more free forms and fields."),
 (f"{BASE}/involve-me-alternatives", "involve.me alternatives", "Alternatives", "Quiz, calculator and funnel builders compared."),
 (f"{BASE}/interact-alternatives", "Interact alternatives", "Alternatives", "Lead quiz makers not priced by leads."),
 (f"{BASE}/limesurvey-alternatives", "LimeSurvey alternatives", "Alternatives", "Hosted survey tools without server upkeep."),
 (f"{BASE}/smartsheet-forms-alternatives", "Smartsheet forms alternatives", "Alternatives", "Forms with logic and design outside the sheet."),
 (f"{BASE}/contact-form-7-alternatives", "Contact Form 7 alternatives", "Alternatives", "Forms that save entries and stop spam."),
 (f"{BASE}/smartsurvey-alternatives", "SmartSurvey alternatives", "Alternatives", "UK survey tools and cheaper options."),
 ("/no-code-form-builder", "No-code form builder", "Guides", "Build logic, payments and workflows without code."),
 ("/lead-capture-form", "Lead capture form", "Guides", "Fields, layouts and examples that win leads."),
 (f"{BASE}/typeform-vs-google-forms", "Typeform vs Google Forms", "Guides", "Design and price against free and simple."),
 (f"{BASE}/utm-tracking-forms", "UTM tracking in forms", "Guides", "Save campaign source with every response."),
 ("/student-counselling-form", "Student counselling form", "Guides", "Counselling request and career forms for schools."),
]
YT = {p: (t, d) for p, t, g, d in YP}
STATS = {}

# ---- extra rival profiles (facts in ../research/prices.md)
T.update({
 "Formsite": ("Formsite is a long-running hosted form builder. After a 14-day Professional trial, accounts drop to a free level of 5 forms and 10 results per form. Paid plans start at $21 a month, or $249.95 a year, for 5 forms and 500 results per form, and payment integrations are listed as a Pro feature.",
   "Best for many payment gateways", [("Free level", "5 forms, 10 results each"), ("Paid from", "$21 a month"), ("Results", "Capped per form"), ("Gateways", "PayPal, Stripe and more")],
   ["PayPal, Braintree, Authorize.net and Stripe", "Purchase orders on yearly plans"], ["Results are capped per form, not per month", "Tiny free level after the trial", "Extra users cost $10 a month each"],
   "your forms are steady, low-volume business forms and you need a specific payment gateway.", f"{BASE}/formsite-alternatives"),
 "Gravity Forms": ("Gravity Forms is a premium WordPress plugin with no free version or trial. Basic is $59 a year for one site. Stripe and PayPal add-ons come with Pro at $159 for 3 sites, and conversational forms, partial entries and surveys need Elite at $259.",
   "Best for developers on WordPress", [("Free version", "No, demo only"), ("Paid from", "$59 a year, 1 site"), ("Payments", "Pro and up"), ("Hosting", "Your WordPress site")],
   ["Deep add-on library and developer hooks", "Entries stay in your WordPress database"], ["No free version", "Conversational forms only on Elite", "You look after updates, hosting and spam"],
   "you build WordPress sites for a living and want full control in code.", f"{BASE}/gravity-forms-alternatives"),
 "WPForms": ("WPForms is the best-known drag-and-drop form plugin for WordPress. WPForms Lite is free on wordpress.org. Paid licences list at $99 to $599 a year, with a discount in the first year, and renewals at the full price.",
   "Best beginner WordPress plugin", [("Free version", "WPForms Lite"), ("Paid from", "$99 a year list"), ("First year", "Discounted"), ("Hosting", "Your WordPress site")],
   ["Friendly builder and many templates", "Large free version"], ["Payments and many add-ons need a paid licence", "Renewals at full price"],
   "you want an easy plugin and your forms only live on one WordPress site.", "/compare/wpforms"),
 "Formidable Forms": ("Formidable Forms is a WordPress plugin known for calculations and for showing entries as pages and tables on your site. A free plugin exists; paid licences run from $79 to $599 a year at regular prices, with a lower first-year price.",
   "Best for calculators and data apps in WordPress", [("Free version", "Yes"), ("Paid from", "$79 a year regular"), ("Strength", "Calculations, views"), ("Hosting", "Your WordPress site")],
   ["Strong calculations", "Display entries on your site"], ["More to learn than simpler plugins", "Advanced features need higher licences"],
   "you build calculators or directories inside WordPress."),
 "Fluent Forms": ("Fluent Forms is a fast WordPress plugin with a generous free version and a conversational form style. Paid licences run from $79 a year for one site to $299 for unlimited sites at regular prices.",
   "Best value WordPress plugin", [("Free version", "Yes"), ("Paid from", "$79 a year regular"), ("Style", "Classic or conversational"), ("Hosting", "Your WordPress site")],
   ["Generous free version", "Conversational style included"], ["Tied to WordPress", "Some integrations are paid"],
   "you want a lot of plugin for little money on WordPress."),
 "Ninja Forms": ("Ninja Forms has a free core plugin and sells add-ons in yearly bundles: Plus $99, Pro $199 and Elite $499 at regular prices.",
   "Best modular WordPress plugin", [("Free version", "Yes, core"), ("Paid from", "$99 a year regular"), ("Model", "Add-on bundles"), ("Hosting", "Your WordPress site")],
   ["Free core and pick-what-you-need add-ons"], ["Costs rise as you add features", "Dated look without styling"],
   "you only need one or two add-ons on top of a free plugin."),
 "Contact Form 7": ("Contact Form 7 is a free WordPress plugin with more than 10 million active installs. It emails each submission to you but, in its own words, doesn't save the submitted messages; you need its sister plugin Flamingo for that. Logic, redirects and payments come from third-party add-ons.",
   "Best free plugin for a simple contact form", [("Cost", "Free"), ("Installs", "10 million+"), ("Saves entries", "Only with Flamingo"), ("Builder", "Tag-based markup")],
   ["Free and very widely used", "Lightweight"], ["No drag-and-drop builder", "Doesn't store entries by itself", "Logic and payments need add-ons"],
   "you need one simple contact form and are happy editing form tags.", f"{BASE}/contact-form-7-alternatives"),
 "GoFormz": ("GoFormz turns paper and PDF forms into digital forms for field teams. Its Starter plan is $499 a month billed monthly, or $4,999 a year, for up to 10 users and 30 templates. Enterprise is by quote.",
   "Best for exact copies of PDF forms", [("Free plan", "No, sales-led"), ("Paid from", "$499 a month"), ("Users", "Up to 10 on Starter"), ("Templates", "30 on Starter")],
   ["Fills your existing PDF layouts", "Built for field teams"], ["High starting price", "Public forms are pay-per-use on Starter"],
   "your teams must fill exact copies of existing paper or PDF forms.", f"{BASE}/goformz-alternatives"),
 "GoCanvas": ("GoCanvas makes mobile forms and checklists for field, inspection and safety teams. It charges per user, billed yearly, with a minimum of 3 users, and doesn't charge per submission. A Capterra listing shows plans from $29 to $49 per user a month.",
   "Best for inspection checklists", [("Free plan", "Trial only"), ("Paid from", "About $29 per user (listing)"), ("Minimum", "3 users"), ("Billing", "Yearly")],
   ["Built for field work and inspections", "No charge per submission"], ["3-user minimum billed yearly", "Prices not on its own site"],
   "you run inspections or safety checks with crews in the field.", f"{BASE}/goformz-alternatives"),
 "Feathery": ("Feathery began as a flexible form builder and now sells AI data intake for financial services and insurance. Pricing is by quote, after a time-boxed pilot, and it says it is SOC 2 Type II, HIPAA and GDPR compliant.",
   "Best for regulated finance and insurance intake", [("Free plan", "Not listed"), ("Pricing", "By quote"), ("Start", "Paid pilot"), ("Focus", "AI data intake")],
   ["Deep workflows and document reading", "Security reviews for regulated firms"], ["No public prices", "More than most teams need for everyday forms"],
   "you're a finance or insurance firm automating intake with a sales-led project.", f"{BASE}/feathery-alternatives"),
 "FormAssembly": ("FormAssembly is built for Salesforce teams. Prices are by quote. The Collect plan allows 1 admin, 1 standard user and 12,000 responses a year with FormAssembly branding, and connectors such as Salesforce are added per connection.",
   "Best for complex Salesforce data", [("Free plan", "Trial on Collect"), ("Pricing", "By quote"), ("Responses", "12,000 a year on Collect"), ("Salesforce", "Paid connector")],
   ["Deep Salesforce read and write", "Government cloud option"], ["No public prices", "Connectors cost extra", "Branding on the entry plan"],
   "your forms read and write many Salesforce objects and you have an admin to run it.", f"{BASE}/formassembly-alternatives"),
 "SurveySparrow": ("SurveySparrow makes chat-style surveys, NPS and 360 feedback tools. Its free plan is very small (the pricing page lists 75 responses a quarter), the only price shown is $49 per user a month billed yearly, and the higher plans are by quote.",
   "Best for chat-style CX surveys", [("Free plan", "75 a quarter"), ("Price shown", "$49 per user a month"), ("Higher plans", "By quote"), ("Trial", "14 days")],
   ["Chat-style surveys and CX tools", "Recurring and 360 surveys"], ["Small free plan", "Most prices need a sales call"],
   "you want an all-in-one CX suite and can negotiate a quote.", f"{BASE}/surveysparrow-alternatives"),
 "123FormBuilder": ("123FormBuilder is a long-standing drag-and-drop builder that offers HIPAA on Enterprise. Its free plan allows 5 forms, 100 submissions and 10 fields per form. A Capterra listing shows paid plans from $37 per user a month.",
   "Best for HIPAA on a quote", [("Free plan", "5 forms, 100 submissions"), ("Fields", "10 per form free"), ("Paid from", "$37 per user (listing)"), ("HIPAA", "Enterprise")],
   ["Conditional logic on the free plan", "Long track record"], ["Only 10 fields per free form", "Per-user prices add up"],
   "you need HIPAA forms and expect to talk to sales.", f"{BASE}/123formbuilder-alternatives"),
 "LimeSurvey": ("LimeSurvey is open source. You can host the Community Edition yourself, or pay for LimeSurvey Cloud: Basic is $39 a month for 1,000 responses a month, Expert is $432 a year for 10,000 responses a year, and Business is $769 a year for 50,000.",
   "Best open-source survey tool", [("Self-hosted", "Community Edition"), ("Cloud from", "$39 a month"), ("Responses", "1,000 a month on Basic"), ("Checkout", "In euros")],
   ["Free to self-host with full control", "Powerful logic for research"], ["Dated, technical builder", "Self-hosting needs a server and updates"],
   "you run academic research and can host it, or need its advanced logic.", f"{BASE}/limesurvey-alternatives"),
 "Smartsheet Forms": ("Smartsheet forms come with every Smartsheet plan and add a row to a sheet. Pro is $9 per member a month billed yearly ($12 monthly), but conditional logic needs Business at $19 per member, with at least 3 members.",
   "Best inside Smartsheet", [("Cost", "In every plan"), ("Logic", "Business and up"), ("Business", "$19 per member, 3+"), ("Payments", "No")],
   ["Answers land straight in your sheet", "Unlimited forms"], ["Logic needs Business", "Limited design", "No payments"],
   "the form only feeds a Smartsheet workflow your team already runs.", f"{BASE}/smartsheet-forms-alternatives"),
 "SmartSurvey": ("SmartSurvey is a UK survey tool used widely by councils and charities. The free plan allows 100 responses a month and 15 questions per survey. Advanced is GBP 70 a month billed yearly (GBP 90 monthly), and Growth is GBP 100 per user a month billed yearly, all excluding VAT.",
   "Best UK-based survey company", [("Free plan", "100 a month, 15 questions"), ("Paid from", "GBP 70 a month yearly"), ("Prices", "Exclude VAT"), ("Trial", "14 days")],
   ["UK company used by public bodies", "Email invites and panels on paid plans"], ["Small free plan", "Growth is priced per user"],
   "you're a UK public body or charity that wants a UK supplier.", f"{BASE}/smartsurvey-alternatives"),
 "Zoho Survey": ("Zoho Survey suits teams already on Zoho. The free plan allows unlimited surveys with 10 questions and 100 responses per survey for one user.",
   "Best for Zoho users", [("Free plan", "10 questions, 100 responses"), ("Users", "1 free"), ("Suite", "Zoho"), ("Paid", "Yearly saves up to 35%")],
   ["Works with Zoho CRM and Desk"], ["Small free plan", "Prices hard to find"],
   "you already run your business on Zoho."),
 "Sogolytics": ("Sogolytics, formerly SoGoSurvey, is a survey and experience platform for larger teams.", "Best for enterprise CX", [("Focus", "Enterprise surveys")], ["Research and CX features"], ["Check prices with sales"], "you want an enterprise survey suite."),
})
for _n in ("Formidable Forms", "Fluent Forms", "Ninja Forms", "Zoho Survey", "Sogolytics"):
    pass

def nav(active):
    out = '<nav class="docs-nav" aria-label="Guides"><a href="/guides" style="font-weight:700">All guides</a>'
    for grp in ["Alternatives", "Guides"]:
        out += f"<h5>{grp}</h5>" + "".join(f'<a href="{p}"{" class=on aria-current=page" if p == active else ""}>{e(t)}</a>' for p, t, g, _ in YP if g == grp)
    return out + '<h5>More</h5><a href="/templates">Templates</a><a href="/compare">Comparisons</a><a href="/glossary">Glossary</a></nav>'

def fields(rows):
    return table(["Question", "Type", "Why ask it"], [(f"<b>{a}</b>", b, c) for a, b, c in rows], hl=-1)

def wins(them, theirs, ours):
    return f'''<div class="grid g2" style="margin:24px 0"><div class="card"><span class="eyebrow" style="color:var(--muted)">Where {them} wins</span><p style="margin-top:8px">{theirs}</p></div>
<div class="card" style="border-color:var(--red)"><span class="eyebrow">Where Haikuform wins</span><p style="margin-top:8px">{ours}</p></div></div>'''

def ypage(path, crumb, title, desc, h1, lede, answer, body, faq, kind, related=(), lede_scene="", items=None):
    gname, gpath = crumb
    crumbs = ([(gname, gpath)] if gname else []) + [(YT[path][0], path)]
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
        elif r in YT: p_, (t_, d_) = r, YT[r]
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
for _n, _p in [("Alchemer", f"{BASE}/alchemer-alternatives"), ("QuestionPro", f"{BASE}/questionpro-alternatives"),
               ("Interact", f"{BASE}/interact-alternatives"), ("involve.me", f"{BASE}/involve-me-alternatives")]:
    relink(_n, _p)

NEW = " (new)"
HK_PLANS = table(["Haikuform plan", "Price a month", "Responses (fair use)", "Seats"], [
    ("Free", "$0", "5,000 a month", "1"),
    ("Starter", "$15 yearly, $19 monthly", "10,000 a month", "3"),
    ("Pro", "$39 yearly, $49 monthly", "25,000 a month", "10"),
    ("Business", "$69 yearly, $89 monthly", "50,000 a month", "Unlimited"),
    ("Agency", "$119 yearly, $149 monthly", "150,000 shared", "Unlimited"),
], hl=-1, caption="From Haikuform's pricing page. Every plan has unlimited forms and all 30 question types.")
