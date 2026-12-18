# Haikuform: 20 non-pillar SEO pages (compare, templates, industries, glossary, tools).
# Reuses the pillar-page layout, scenes and rival profiles read-only; writes to this folder's own out/.
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.environ["HF_SEO"], "pillar", "src"))
from alt import *          # noqa: F401,F403  (common helpers, scenes, rival profiles T, card, hk)
import common, lib
XHERE = os.path.dirname(os.path.abspath(__file__))
lib.OUT = os.environ["SEO_OUT"]

XP = [  # (path, short title, group, summary)
 ("/compare/wpforms", "Haikuform vs WPForms", "Compare", "A hosted form builder vs a WordPress plugin."),
 ("/compare/forms-app", "Haikuform vs forms.app", "Compare", "Two low-cost builders compared on limits and style."),
 ("/compare/heyflow", "Haikuform vs Heyflow", "Compare", "A form builder vs a funnel builder for paid ads."),
 ("/compare/microsoft-forms", "Haikuform vs Microsoft Forms", "Compare", "When Microsoft 365's free forms stop being enough."),
 ("/compare/surveymonkey", "Haikuform vs SurveyMonkey", "Compare", "Surveys without per-response charges."),
 ("/enquiry-form-template", "Enquiry form template", "Templates", "Enquiry and inquiry forms that route each request."),
 ("/course-enquiry-form", "Course enquiry form", "Templates", "Course enquiry forms for institutes and trainers."),
 ("/lead-generation-form-template", "Lead generation form template", "Templates", "Lead forms that qualify and book the call."),
 ("/volunteer-sign-up-form", "Volunteer sign-up form", "Templates", "Volunteer forms with shifts, skills and limits."),
 ("/360-feedback-form", "360 feedback form", "Templates", "Anonymous 360 reviews with reports per person."),
 ("/industries/agencies", "Marketing agencies", "Industries", "Client workspaces, white-label forms and briefs."),
 ("/industries/coaches", "Coaches", "Industries", "Applications, intake, paid sessions and check-ins."),
 ("/industries/salons-spas", "Salons and spas", "Industries", "Bookings, consultations, consent and reviews."),
 ("/industries/home-services", "Home services", "Industries", "Quote requests with photos, bookings and deposits."),
 ("/glossary/multi-step-form", "Multi-step form", "Glossary", "A form split into short steps with progress."),
 ("/glossary/form-abandonment", "Form abandonment", "Glossary", "When people start a form and leave."),
 ("/glossary/answer-piping", "Answer piping", "Glossary", "Reusing an earlier answer later in the form."),
 ("/glossary/likert-scale", "Likert scale", "Glossary", "Agree-to-disagree questions and how to read them."),
 ("/tools/csat-calculator", "CSAT calculator", "Free tools", "Work out your customer satisfaction score."),
 ("/tools/margin-of-error-calculator", "Margin of error calculator", "Free tools", "How precise is your survey result?"),
]
XT = {p: (t, d) for p, t, g, d in XP}
STATS = {}

def nav(active):
    out = '<nav class="docs-nav" aria-label="More pages"><a href="/guides" style="font-weight:700">All guides</a>'
    for grp in ["Compare", "Templates", "Industries", "Glossary", "Free tools"]:
        out += f"<h5>{grp}</h5>" + "".join(f'<a href="{p}"{" class=on aria-current=page" if p == active else ""}>{e(t)}</a>' for p, t, g, _ in XP if g == grp)
    return out + "</nav>"

def wins(them, theirs, ours):
    return f'''<div class="grid g2" style="margin:24px 0"><div class="card"><span class="eyebrow" style="color:var(--muted)">Where {them} wins</span><p style="margin-top:8px">{theirs}</p></div>
<div class="card" style="border-color:var(--red)"><span class="eyebrow">Where Haikuform wins</span><p style="margin-top:8px">{ours}</p></div></div>'''

def fields(rows):
    """Template field list: rows = [(field, type, why)]"""
    return table(["Question", "Type", "Why ask it"], [(f"<b>{a}</b>", b, c) for a, b, c in rows], hl=-1)

def xpage(path, group_crumb, title, desc, h1, lede, answer, body, faq, kind, related=(), lede_scene="", schema=None, tail=""):
    gname, gpath = group_crumb
    crumbs = ([(gname, gpath)] if gname else []) + [(XT[path][0], path)]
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
        cards_ = []
        for r in related:
            if r in XT: cards_.append(f'<a class="card card-link" href="{r}"><h3>{e(XT[r][0])}</h3><p>{e(XT[r][1])}</p></a>')
            elif isinstance(r, tuple): cards_.append(f'<a class="card card-link" href="{r[0]}"><h3>{e(r[1])}</h3><p>{e(r[2])}</p></a>')
        rel = '<h2 class="pp-rel-h">Keep reading</h2><div class="grid g2">' + "".join(cards_) + "</div>"
    ctab = f'<div class="pp-cta"><h2 class="pp-cta-h">Build it in Haikuform, free</h2><p>Unlimited forms, all 30 question types, logic, payments and bookings on the Free plan. Paid plans start at $15 a month, billed yearly.</p><div class="btns"><a class="btn btn-red" href="{SIGNUP}">Start free</a><a class="btn btn-line" href="/templates">Browse 900+ templates</a></div></div>'
    inner = f'''{crumbs_html(crumbs)}<span class="eyebrow">{e(kind)}</span><h1>{h1}</h1><p class="lede">{lede}</p>
<p class="pp-by">By the Haikuform team · Updated {UPDATED} · {{READ}} min read</p>
<div class="pp-answer"><b>Short answer</b><p>{answer}</p></div>{lede_scene}{body}{faqh}{rel}{ctab}'''
    n = words_of(inner)
    inner = inner.replace("{READ}", str(max(1, round(n / 230))))
    STATS[path] = n
    main = f'<div class="docs help pp">{nav(path)}<article class="doc">{inner}</article>{tocs}</div>{tail}'
    sch = [{"@type": "Article", "headline": re.sub(r"<[^>]+>", "", h1), "description": desc, "dateModified": UPDATED_ISO, "datePublished": UPDATED_ISO,
            "publisher": {"@id": SITE + "/#org"}, "author": {"@id": SITE + "/#org"}, "mainEntityOfPage": SITE + path}] + (schema or [])
    fp = lib.page(path, title, desc, main, crumbs=crumbs, faq=faq, schema=sch, priority=0.7)
    s = open(fp).read().replace('<link rel="stylesheet" href="/assets/site.css">', '<link rel="stylesheet" href="/assets/site.css">\n<link rel="stylesheet" href="/assets/pillar.css">')
    open(fp, "w").write(s)
    return fp

# Haikuform plan facts used across pages (from the site's pricing page)
HK_PLANS = table(["Plan", "Price, billed yearly", "Monthly billing", "What it adds"], [
    ("<b>Free</b>", "$0", "$0", "Unlimited forms, all 30 question types, logic, payments with 0% Haikuform fee, bookings, fair use 5,000 responses a month"),
    ("<b>Starter</b>", "$15 a month", "$19 a month", "Badge removed, custom domain, 3 seats, unfinished responses, HubSpot, Mailchimp, Airtable and Notion"),
    ("<b>Pro</b>", "$39 a month", "$49 a month", "10 seats, A/B tests, cross-tabs, AI insights and lead scores, Salesforce, Zoho CRM and Pipedrive"),
    ("<b>Business</b>", "$69 a month", "$89 a month", "Unlimited seats, SAML SSO and SCIM, audit log, data retention rules"),
    ("<b>Agency</b>", "$119 a month", "$149 a month", "Your workspace plus 10 client workspaces, client logins, full white-label, shared brand kit"),
], hl=-1, caption=f"Haikuform prices in US dollars, before tax, from Haikuform's pricing page on {C}.")
