# Links the merged SEO pages and the website pages to each other (batch 7, 16 Dec 2026).
# Runs after every page is written to out/ and before preview_copy(): it edits the HTML in place.
#   1. Hubs (/guides, /compare, /glossary, /industries, /tools, /use-cases, /templates) list the new pages.
#   2. Site pages get a "Related guides" block, mapped by hand in SITE2SEO.
#   3. Template category pages and every template page get guides for that kind of form (CAT2SEO).
#   4. Every SEO page gets a "Related on Haikuform" block of site pages, picked by keyword (KEYS).
import os, re, html

OUT = None
SEO = [l.strip() for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "seo", "urls.txt")) if l.strip()]

def esc(s): return html.escape(s, quote=True)
def path(u): return os.path.join(OUT, u.strip("/"), "index.html") if u != "/" else os.path.join(OUT, "index.html")
def read(u): return open(path(u), encoding="utf-8").read()
def write(u, h): open(path(u), "w", encoding="utf-8").write(h)
def exists(u): return os.path.exists(path(u))

# ------------------------------------------------------------ short titles and blurbs
INFO = {}
def strip(s): return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()
def first_sentence(s, n=110):
    s = strip(s); m = re.match(r"(.{20,}?[.!?])(\s|$)", s)
    s = m.group(1) if m else s
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0].rstrip(",;:") + "…"

def collect():
    # Short titles come from the SEO pages' own "Keep reading" cards; the rest from each page's H1 and description.
    for u in SEO:
        h = read(u)
        for m in re.finditer(r'<a class="card card-link" href="([^"]+)"><h3>(.*?)</h3><p>(.*?)</p></a>', h):
            if m.group(1) in SEO and m.group(1) not in INFO:
                INFO[m.group(1)] = (strip(m.group(2)), strip(m.group(3)))
    for u in list(SEO) + list(SITE_TITLES):
        if u in INFO or not exists(u): continue
        h = read(u)
        h1 = strip(re.search(r"<h1[^>]*>(.*?)</h1>", h, re.S).group(1))
        d = re.search(r'name="description" content="([^"]*)"', h)
        h1 = re.sub(r"^The best (.+?) alternatives in \d{4}$", r"\1 alternatives", h1)
        h1 = re.sub(r"\s+in \d{4}(?= alternatives|$)", "", h1)
        h1 = re.sub(r":.*$", "", h1) if len(h1) > 48 else h1
        INFO[u] = (SITE_TITLES.get(u) or h1, first_sentence(d.group(1) if d else ""))

def card(u):
    t, p = INFO[u]
    return f'<a class="card card-link" href="{u}"><h3>{esc(t)}</h3><p>{esc(p)}</p></a>'

def block(eyebrow, h2, urls, cols=3):
    urls = [u for u in urls if u in INFO]
    if not urls: return ""
    return (f'<section class="sec-tight seo-rel"><div class="wrap"><div class="sec-head"><span class="eyebrow">{eyebrow}</span><h2>{h2}</h2></div>'
            f'<div class="grid g{cols}">{"".join(card(u) for u in urls)}</div></div></section>')

CTA = '<section class="sec-tight"><div class="wrap"><div class="cta-band">'
def insert_before_cta(h, chunk):
    i = h.rfind(CTA)
    if i < 0: i = h.rfind("</main>")
    return h[:i] + chunk + h[i:]

# ------------------------------------------------------------ groups of SEO pages
def is_alt(u): return u.endswith("-alternatives")
def is_vs(u): return "-vs-" in u
BEST = ["/guides/best-online-form-builders", "/guides/best-free-form-builders", "/no-code-form-builder", "/guides/online-quiz-makers", "/guides/wordpress-form-builders"]
USE = ["/lead-capture-form", "/lead-generation-form-template", "/enquiry-form-template", "/course-enquiry-form", "/student-counselling-form",
       "/education-lead-generation", "/volunteer-sign-up-form", "/360-feedback-form"]

# ------------------------------------------------------------ site page -> SEO pages
SITE2SEO = {
 "/compare/typeform": ["/guides/typeform-alternatives", "/guides/typeform-vs-google-forms", "/guides/typeform-vs-jotform", "/guides/typeform-vs-tally", "/guides/typeform-vs-jotform-vs-google-forms", "/guides/conversational-forms"],
 "/compare/jotform": ["/guides/jotform-alternatives", "/guides/jotform-vs-google-forms", "/guides/typeform-vs-jotform", "/guides/typeform-vs-jotform-vs-google-forms"],
 "/compare/google-forms": ["/compare/microsoft-forms", "/guides/google-forms-alternatives", "/guides/google-forms-vs-microsoft-forms", "/guides/jotform-vs-google-forms", "/guides/typeform-vs-google-forms", "/guides/google-forms-conditional-logic", "/guides/google-forms-payments"],
 "/compare/tally": ["/guides/tally-alternatives", "/guides/typeform-vs-tally", "/guides/fillout-vs-tally"],
 "/compare/youform": ["/guides/youform-alternatives", "/guides/best-free-form-builders", "/guides/heyform-alternatives"],
 "/form-builder": ["/compare/forms-app"] + BEST[:3] + ["/guides/conversational-forms", "/guides/conditional-logic-forms", "/glossary/multi-step-form"],
 "/ai-form-builder": ["/no-code-form-builder", "/guides/best-online-form-builders", "/guides/best-free-form-builders"],
 "/features": ["/guides/conditional-logic-forms", "/guides/form-analytics", "/glossary/answer-piping"],
 "/quiz-maker": ["/guides/online-quiz-makers", "/guides/scoreapp-alternatives", "/guides/interact-alternatives", "/guides/opinion-stage-alternatives"],
 "/survey-maker": ["/compare/surveymonkey", "/guides/surveymonkey-alternatives", "/guides/qualtrics-alternatives", "/glossary/likert-scale", "/tools/margin-of-error-calculator", "/tools/csat-calculator", "/360-feedback-form"],
 "/lead-generation": ["/compare/heyflow", "/guides/lead-generation-form-examples", "/guides/lead-qualification-questions", "/lead-capture-form", "/lead-generation-form-template", "/guides/demo-request-form", "/guides/utm-tracking-forms"],
 "/event-registration": ["/guides/booking-form", "/volunteer-sign-up-form", "/guides/order-form-template"],
 "/customer-feedback": ["/360-feedback-form", "/tools/csat-calculator", "/glossary/likert-scale", "/guides/form-conversion-rate-benchmarks"],
 "/client-intake": ["/guides/client-intake-questionnaire", "/guides/client-onboarding-questionnaire", "/guides/quote-request-form", "/industries/agencies", "/industries/coaches"],
 "/onboarding": ["/guides/client-onboarding-questionnaire", "/guides/client-intake-questionnaire"],
 "/applications": ["/guides/job-application-form-template", "/guides/admission-enquiry-form", "/volunteer-sign-up-form"],
 "/pricing": ["/guides/best-free-form-builders", "/guides/best-online-form-builders"],
 "/integrations/hubspot": ["/guides/hubspot-forms-alternatives", "/guides/lead-qualification-questions", "/guides/demo-request-form"],
 "/integrations/zoho-crm": ["/guides/zoho-forms-alternatives", "/guides/lead-qualification-questions"],
 "/integrations/notion": ["/guides/notion-forms-alternatives"],
 "/integrations/airtable": ["/guides/airtable-forms-alternatives"],
 "/integrations/payments": ["/guides/google-forms-payments", "/guides/order-form-template"],
 "/integrations/stripe": ["/guides/google-forms-payments", "/guides/order-form-template"],
 "/integrations/razorpay": ["/guides/google-forms-payments", "/guides/order-form-template"],
 "/integrations/google-sheets": ["/guides/google-forms-alternatives", "/guides/form-analytics"],
 "/integrations/google-calendar": ["/guides/booking-form"],
 "/industries/education": ["/guides/admission-enquiry-form", "/student-counselling-form", "/course-enquiry-form", "/education-lead-generation"],
 "/industries/hr": ["/guides/job-application-form-template", "/360-feedback-form"],
 "/industries/professional-services": ["/guides/client-intake-questionnaire", "/guides/quote-request-form", "/industries/agencies"],
 "/industries/saas": ["/guides/demo-request-form", "/guides/form-analytics", "/guides/lead-qualification-questions"],
 "/industries/hospitality": ["/guides/booking-form", "/guides/order-form-template", "/industries/salons-spas"],
 "/industries/healthcare": ["/guides/booking-form", "/guides/client-intake-questionnaire"],
 "/industries/nonprofits": ["/volunteer-sign-up-form"],
 "/industries/real-estate": ["/lead-capture-form", "/guides/lead-generation-form-examples"],
 "/glossary/conditional-logic": ["/guides/conditional-logic-forms", "/guides/google-forms-conditional-logic"],
 "/glossary/conversational-form": ["/guides/conversational-forms", "/glossary/multi-step-form"],
 "/glossary/completion-rate": ["/guides/form-conversion-rate-benchmarks", "/glossary/form-abandonment", "/guides/form-analytics"],
 "/glossary/lead-qualification": ["/guides/lead-qualification-questions"],
 "/glossary/hidden-fields": ["/guides/utm-tracking-forms", "/glossary/answer-piping"],
 "/glossary/opinion-scale": ["/glossary/likert-scale"],
 "/glossary/net-promoter-score": ["/tools/csat-calculator"],
 "/guides/completion-rate": ["/guides/form-conversion-rate-benchmarks", "/glossary/form-abandonment", "/guides/form-analytics", "/glossary/multi-step-form"],
 "/guides/lead-form": ["/guides/lead-generation-form-examples", "/guides/lead-qualification-questions", "/lead-capture-form"],
 "/guides/survey-questions": ["/glossary/likert-scale", "/tools/margin-of-error-calculator"],
 "/guides/nps-survey": ["/tools/csat-calculator"],
 "/guides/razorpay-upi-payments": ["/guides/google-forms-payments", "/guides/order-form-template"],
 "/guides/google-sheets-guide": ["/guides/google-forms-alternatives"],
 "/help/conditional-logic": ["/guides/conditional-logic-forms"],
 "/help/embed-a-form": ["/compare/wpforms", "/guides/embed-google-form-wordpress", "/guides/wordpress-form-builders"],
 "/help/collect-payments": ["/guides/google-forms-payments", "/guides/order-form-template"],
 "/help/take-bookings": ["/guides/booking-form"],
 "/help/unfinished-responses": ["/glossary/form-abandonment"],
 "/help/question-types": ["/glossary/likert-scale", "/glossary/multi-step-form"],
 "/tools/nps-calculator": ["/tools/csat-calculator"],
 "/tools/sample-size-calculator": ["/tools/margin-of-error-calculator"],
 "/tools/survey-question-generator": ["/glossary/likert-scale", "/360-feedback-form"],
 "/tools/form-generator": ["/no-code-form-builder"],
}

# ------------------------------------------------------------ template category -> SEO pages
CAT2SEO = {
 "lead-generation": ["/guides/lead-generation-form-examples", "/lead-capture-form", "/lead-generation-form-template", "/guides/lead-qualification-questions"],
 "sales-quotes": ["/guides/quote-request-form", "/guides/demo-request-form", "/industries/home-services"],
 "contact-website": ["/guides/contact-form-template", "/enquiry-form-template"],
 "customer-support": ["/guides/contact-form-template", "/tools/csat-calculator"],
 "orders-payments": ["/guides/order-form-template", "/guides/google-forms-payments"],
 "bookings": ["/guides/booking-form", "/industries/salons-spas", "/industries/coaches"],
 "hr-recruiting": ["/guides/job-application-form-template", "/360-feedback-form"],
 "applications": ["/guides/job-application-form-template", "/guides/admission-enquiry-form"],
 "education": ["/guides/admission-enquiry-form", "/course-enquiry-form", "/student-counselling-form", "/education-lead-generation"],
 "agencies-freelancers": ["/guides/client-intake-questionnaire", "/guides/client-onboarding-questionnaire", "/industries/agencies"],
 "employee-engagement": ["/360-feedback-form", "/glossary/likert-scale"],
 "customer-feedback": ["/tools/csat-calculator", "/glossary/likert-scale", "/guides/form-conversion-rate-benchmarks"],
 "market-research": ["/tools/margin-of-error-calculator", "/glossary/likert-scale", "/guides/surveymonkey-alternatives"],
 "nonprofit": ["/volunteer-sign-up-form"],
 "events": ["/guides/booking-form", "/volunteer-sign-up-form"],
 "trivia-quizzes": ["/guides/online-quiz-makers"],
 "personality-quizzes": ["/guides/online-quiz-makers", "/guides/scoreapp-alternatives"],
 "polls-voting": ["/glossary/likert-scale"],
 "health-wellness": ["/guides/booking-form", "/guides/client-intake-questionnaire"],
 "hospitality-retail": ["/industries/salons-spas", "/guides/booking-form", "/guides/order-form-template"],
 "product-saas": ["/guides/demo-request-form", "/guides/form-analytics"],
 "real-estate": ["/lead-capture-form", "/guides/lead-generation-form-examples"],
}

# ------------------------------------------------------------ SEO page -> site pages (by keyword in its URL)
SURVEY = "surveymonkey qualtrics alchemer questionpro smartsurvey surveysparrow survio surveyhero limesurvey survey123 kobotoolbox webropol formbricks".split()
QUIZ = "quiz interact scoreapp opinion-stage involve-me".split()
LEAD = "lead heyflow growform convertflow digioh formsort feathery hubspot activecampaign utm demo-request".split()
WP = "wordpress gravity ninja formidable forminator fluent everest contact-form-7 wpforms woorise".split()
KEYS = [
 (["typeform"], ["/compare/typeform"]), (["jotform"], ["/compare/jotform"]), (["google-form"], ["/compare/google-forms"]),
 (["tally"], ["/compare/tally"]), (["youform"], ["/compare/youform"]),
 (SURVEY + ["360", "likert", "margin-of-error"], ["/survey-maker", "/templates/market-research"]),
 (QUIZ, ["/quiz-maker", "/templates/personality-quizzes"]),
 (LEAD + ["enquiry", "capture"], ["/lead-generation", "/templates/lead-generation"]),
 (["hubspot"], ["/integrations/hubspot"]), (["zoho"], ["/integrations/zoho-crm"]),
 (["notion"], ["/integrations/notion"]), (["airtable"], ["/integrations/airtable"]),
 (["smartsheet", "monday", "clickup"], ["/integrations"]),
 (["payment", "order", "paperform", "cognito", "123formbuilder", "emailmeform"], ["/integrations/payments", "/templates/orders-payments"]),
 (["booking", "coaches", "salons", "home-services"], ["/help/take-bookings", "/templates/bookings"]),
 (["conditional-logic", "formsort", "answer-piping"], ["/help/conditional-logic", "/glossary/conditional-logic"]),
 (["conversational", "multi-step"], ["/glossary/conversational-form", "/form-builder"]),
 (WP, ["/help/embed-a-form"]), (["file-upload"], ["/help/question-types"]),
 (["analytics", "benchmarks", "abandonment"], ["/glossary/completion-rate", "/guides/completion-rate", "/help/unfinished-responses"]),
 (["job-application"], ["/templates/hr-recruiting", "/applications"]),
 (["admission", "course", "student", "education"], ["/industries/education", "/templates/education"]),
 (["client-intake", "client-onboarding", "coaches"], ["/client-intake", "/onboarding", "/templates/agencies-freelancers"]),
 (["quote", "home-services"], ["/templates/sales-quotes"]),
 (["contact-form", "enquiry-form"], ["/templates/contact-website"]),
 (["360", "csat"], ["/customer-feedback", "/templates/employee-engagement"]),
 (["likert", "answer-piping", "multi-step"], ["/help/question-types"]),
 (["margin-of-error"], ["/tools/sample-size-calculator"]), (["csat"], ["/tools/nps-calculator"]),
 (["volunteer"], ["/industries/nonprofits", "/templates/nonprofit"]),
 (["agencies"], ["/industries/professional-services", "/templates/agencies-freelancers"]),
 (["salons"], ["/industries/hospitality"]),
 (["utm"], ["/glossary/hidden-fields"]), (["qualification", "lead-generation"], ["/glossary/lead-qualification"]),
 (["free", "best-"], ["/pricing"]), (["no-code"], ["/form-builder", "/ai-form-builder"]),
 (["microsoft-forms", "fillout", "heyform", "formaloo", "opnform"], ["/form-builder"]),
]
DEFAULTS = ["/form-builder", "/templates", "/compare", "/pricing", "/features"]

SITE_TITLES = {
 "/form-builder": "Online form builder", "/ai-form-builder": "AI form builder", "/survey-maker": "Survey maker", "/quiz-maker": "Quiz maker",
 "/lead-generation": "Lead generation forms", "/customer-feedback": "Customer feedback forms", "/client-intake": "Client intake forms",
 "/onboarding": "Onboarding forms", "/applications": "Application forms", "/templates": "900+ free templates", "/compare": "All comparisons",
 "/pricing": "Pricing", "/features": "All features", "/integrations": "All integrations",
}

def site_links(u, h):
    art = h[h.find("<article"):h.find('<div class="pp-cta">')]
    have = set(re.findall(r'href="(/[^"#?]*)"', art))
    key = u.rsplit("/", 1)[-1] if u.count("/") > 1 else u.strip("/")
    out = []
    for words, links in KEYS:
        if any(w in key for w in words):
            for l in links:
                if l not in out and l != u: out.append(l)
    fresh = [l for l in out if l not in have]
    picked = (fresh + [l for l in out if l in have])[:5]
    for d in DEFAULTS:
        if len(picked) >= 6: break
        if d not in picked and d not in have: picked.append(d)
    for d in DEFAULTS:
        if len(picked) >= 4: break
        if d not in picked: picked.append(d)
    return [l for l in picked if exists(l)][:6]

# ------------------------------------------------------------ site titles for "Related on Haikuform"
def site_info(u):
    if u in INFO: return INFO[u]
    h = read(u)
    h1 = strip(re.search(r"<h1[^>]*>(.*?)</h1>", h, re.S).group(1))
    d = re.search(r'name="description" content="([^"]*)"', h)
    t = SITE_TITLES.get(u)
    if not t:
        t = h1 if len(h1) <= 48 else re.split(r"[:,.]", h1)[0]
        if u.startswith("/compare/"): t = "Haikuform vs " + u.split("/")[-1].replace("-", " ").title().replace("Google Forms", "Google Forms")
        if u.startswith("/templates/"): t = re.sub(r"^\d+\+?\s*", "", t)
    INFO[u] = (t, first_sentence(d.group(1) if d else ""))
    return INFO[u]

def seo_pages():
    n = 0
    for u in SEO:
        h = read(u)
        links = site_links(u, h)
        for l in links: site_info(l)
        rel = ('<h2 class="pp-rel-h" id="on-haikuform">Related on Haikuform</h2><div class="grid g2">' + "".join(card(l) for l in links) + "</div>")
        i = h.find('<div class="pp-cta">')
        h = h[:i] + rel + h[i:]
        # the on-page contents list, when it has a "Keep reading" entry, gets this one too
        write(u, h); n += len(links)
    return n

# ------------------------------------------------------------ hubs
def az(urls):
    items = sorted(urls, key=lambda u: INFO[u][0].lower())
    return '<ul class="az-list">' + "".join(f'<li><a href="{u}">{esc(INFO[u][0].replace(" alternatives", ""))}</a></li>' for u in items) + "</ul>"

def hub_guides():
    h = read("/guides")
    alts = [u for u in SEO if is_alt(u)]
    vs = [u for u in SEO if is_vs(u)]
    howto = [u for u in SEO if u.startswith("/guides/") and not is_alt(u) and not is_vs(u) and u not in BEST]
    chunk = (block("Choosing a tool", "Compare form builders", BEST + vs)
             + f'<section class="sec-tight seo-rel" id="alternatives"><div class="wrap"><div class="sec-head"><span class="eyebrow">Alternatives</span><h2>Alternatives to {len(alts)} form and survey tools</h2><p>Each guide compares the tool with Haikuform and other options on price, limits and features, with figures from each company\'s own pages.</p></div>{az(alts)}</div></section>'
             + block("How-to guides", "Build better forms", howto)
             + block("By use case", "Forms for common jobs", USE))
    h = insert_before_cta(h, chunk)
    h = h.replace("Practical, step-by-step guides to getting more and better responses.",
                  f"Practical guides to better forms, honest comparisons of {len(alts) + len(vs) + len(BEST)} form tools, and step-by-step how-tos.")
    write("/guides", h)

def hub_compare():
    h = read("/compare")
    new = [u for u in SEO if u.startswith("/compare/")]
    cards_ = "".join(card(u) for u in new)
    marker = '<section class="sec-tight"><div class="wrap"><div class="grid g3">'
    i = h.find(marker); j = h.find("</div></div></section>", i)
    h = h[:j] + cards_ + h[j:]
    vs = [u for u in SEO if is_vs(u)]
    chunk = block("Head to head", "Other tools compared with each other", vs) + \
        '<section class="sec-tight"><div class="wrap"><p class="lede">Looking to switch from a tool not listed here? See <a href="/guides#alternatives">alternatives to ' + str(len([u for u in SEO if is_alt(u)])) + ' form and survey tools</a>.</p></div></section>'
    h = insert_before_cta(h, chunk)
    write("/compare", h)

def hub_add(hub, prefix, grid_marker):
    h = read(hub)
    new = [u for u in SEO if u.startswith(prefix)]
    i = h.find(grid_marker)
    if i < 0: raise SystemExit(f"seo_links: no grid on {hub}")
    j = h.find("</div></div></section>", i)
    h = h[:j] + "".join(card(u) for u in new) + h[j:]
    write(hub, h)
    return new

def glossary_more(new):
    # every glossary term page lists the other terms; add the new ones
    for d in os.listdir(os.path.join(OUT, "glossary")):
        u = "/glossary/" + d
        if not exists(u) or u in SEO: continue
        h = read(u)
        k = h.find('<p class="glossary-more">')
        if k < 0: continue
        e_ = h.find("</p>", k)
        h = h[:e_] + "".join(f'<a href="{n}">{esc(INFO[n][0])}</a>' for n in new) + h[e_:]
        write(u, h)

def hub_usecases():
    h = read("/use-cases")
    write("/use-cases", insert_before_cta(h, block("Guides", "Guides for these forms", USE + ["/guides/booking-form", "/guides/order-form-template", "/guides/job-application-form-template", "/guides/client-intake-questionnaire"], 4)))

def hub_templates():
    h = read("/templates")
    picks = ["/guides/lead-generation-form-examples", "/guides/contact-form-template", "/guides/order-form-template", "/guides/booking-form",
             "/guides/job-application-form-template", "/guides/quote-request-form", "/guides/client-intake-questionnaire", "/360-feedback-form"]
    write("/templates", insert_before_cta(h, block("Guides", "How to build the most-used forms", picks, 4)))

# ------------------------------------------------------------ site pages and templates
def site_pages():
    n = 0
    for u, targets in SITE2SEO.items():
        if not exists(u): continue
        h = read(u)
        title = "Related guides" if not u.startswith("/guides/") else "More guides on this"
        write(u, insert_before_cta(h, block("Read next", title, targets)))
        n += len(targets)
    return n

ASIDE = re.compile(r'(<a class="arrow-link" href="/templates/([a-z0-9-]+)">All [^<]+ templates</a></p></div>)(</aside>)')
def template_pages():
    n = 0
    tdir = os.path.join(OUT, "templates")
    for cat in os.listdir(tdir):
        if cat not in CAT2SEO: continue
        u = "/templates/" + cat
        h = read(u)
        write(u, insert_before_cta(h, block("Guides", "Guides for these forms", CAT2SEO[cat]))); n += 1
        lis = "".join(f'<li><a href="{g}">{esc(INFO[g][0])}</a></li>' for g in CAT2SEO[cat][:3])
        for d in os.listdir(os.path.join(tdir, cat)):
            v = f"{u}/{d}"
            if not exists(v): continue
            h = read(v); m = ASIDE.search(h)
            if not m: continue
            h = h[:m.end(1)] + f'<div class="card" style="margin-top:16px"><h3>Guides for this form</h3><ul style="padding-left:1.1em;margin:0">{lis}</ul></div>' + h[m.end(1):]
            write(v, h); n += 1
    return n

def run(out):
    global OUT
    OUT = out
    for targets in list(SITE2SEO.values()) + list(CAT2SEO.values()):
        for t in targets: assert t in SEO, t
    collect()
    hub_guides(); hub_compare(); hub_usecases(); hub_templates()
    glossary_more(hub_add("/glossary", "/glossary/", '<section class="sec-tight"><div class="wrap"><div class="grid g4">'))
    hub_add("/industries", "/industries/", '<section style="padding-top:0"><div class="wrap"><div class="grid')
    hub_add("/tools", "/tools/", '<section class="sec-tight"><div class="wrap"><div class="grid g4">')
    a = site_pages(); b = template_pages(); c = seo_pages()
    print(f"seo_links: {a} site-to-guide links on {len(SITE2SEO)} pages, guides on {b} template pages, {c} guide-to-site links on {len(SEO)} SEO pages")
