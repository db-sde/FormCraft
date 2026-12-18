# Launch pages: home, form builder, AI form builder, features, pricing.
import json, os
from lib import *

HERE = os.path.dirname(os.path.abspath(__file__))
TPL_DIR = os.path.join(HERE, "data", "templates-v2")
CARDS = json.load(open(os.path.join(HERE, "data", "card-map.json")))["cards"]
CAT = json.load(open(os.path.join(TPL_DIR, "catalog.json")))
TEMPLATES = CAT["templates"]
CATEGORIES = CAT["categories"]

QTYPES = [
 ("Text and contact", ["Short text", "Long text", "Email", "Phone", "Website", "Number", "Contact info"]),
 ("Choice", ["Multiple choice", "Checkboxes", "Dropdown", "Yes / no", "Picture choice", "Ranking", "Matrix"]),
 ("Scales", ["Rating", "Opinion scale", "Net Promoter Score", "Slider"]),
 ("Dates and places", ["Date", "Time", "Date and time", "Date range", "Address with suggestions"]),
 ("Files and media", ["File upload with camera", "Signature", "Video answer", "Audio answer"]),
 ("Actions", ["Payment and products", "Booking", "Repeating group", "Consent"]),
 ("Layout", ["Welcome screen", "Statement", "Page break", "Multi-column rows"]),
]

def tpl_card(t, compact=False):
    # Card picture comes from card-map.json (one per template); styles in /assets/cards.css.
    kind = {"form": "Form", "quiz": "Quiz", "poll": "Poll", "survey": "Survey"}.get(t["kind"], t["kind"].title())
    search = e((t["title"] + " " + t["description"] + " " + " ".join(t.get("tags", []))).lower())
    card = CARDS.get(t["slug"])
    thumb = card["html"] if card else f'<div class="hfc-pv hfc-bg-silk hfc-fr-flat"><div class="hfc-card"><b>{e(t["title"])}</b></div></div>'
    return f'''<a class="card card-link tpl hfc-tile" href="/templates/{t["category"]}/{t["slug"]}" data-tpl="{search}" data-card="{e(card["type"]) if card else "none"}">
{thumb}
<div class="body"><h3>{e(t["title"])}</h3><p class="muted">{e(t["description"])}</p>
<div class="meta"><span class="badge">{kind}</span><span class="badge">{t["questions"]} questions</span><span class="badge">{t["estimated_minutes"]} min</span>{'<span class="badge ind">Logic</span>' if t.get("has_logic") else ''}</div></div></a>'''

def featured_templates(n=6, cats=None):
    pool = [t for t in TEMPLATES if t.get("featured") and (not cats or t["category"] in cats)]
    seen, out = set(), []
    for t in pool:
        if t["category"] in seen and len(seen) < n: continue
        seen.add(t["category"]); out.append(t)
        if len(out) == n: break
    for t in pool:
        if len(out) >= n: break
        if t not in out: out.append(t)
    return out

def tpl_grid(ts):
    return '<div class="grid g3">' + "".join(tpl_card(t) for t in ts) + '</div>'

INTEGRATIONS = ["Google Sheets", "Slack", "HubSpot", "Salesforce", "Zoho CRM", "Pipedrive", "Airtable", "Notion", "Mailchimp", "Google Drive",
                "Google Calendar", "Stripe", "Razorpay", "PayPal", "n8n", "Webhooks", "Microsoft Teams", "WhatsApp", "Discord",
                "WordPress", "Meta Conversions API", "Google Analytics", "Microsoft 365", "Dropbox", "OneDrive", "Box"]

def integ_grid(names=INTEGRATIONS):
    return '<div class="grid g4">' + "".join(f'<div class="card" style="padding:18px 20px;display:flex;align-items:center;gap:12px"><span class="icon" style="margin:0;width:34px;height:34px;font-weight:700;font-size:.9rem">{e(n[0])}</span><b>{e(n)}</b></div>' for n in names) + '</div>'

USES = ["Lead capture", "NPS surveys", "Client intake", "Event registration", "Job applications", "Quizzes", "Order forms", "Bookings",
        "Feedback", "Waitlists", "Quote requests", "Course sign-ups", "Donations", "Onboarding", "Polls", "Contact forms"]

def marquee(words=USES):
    s = "".join(f"<span>{e(w)}</span>" for w in words)
    return f'<div class="marquee" aria-hidden="true"><div class="marquee-track">{s}{s}</div></div>'

def tabs_block(items):
    tabs = "".join(f'<button class="tab" role="tab" aria-selected="{"true" if i == 0 else "false"}"><b>{e(t)}</b><span>{d}</span><span class="bar"></span></button>' for i, (t, d, _) in enumerate(items))
    panels = "".join(f'<div class="panel" role="tabpanel"{"" if i == 0 else " hidden"}>{sc}</div>' for i, (_, _, sc) in enumerate(items))
    return f'<div class="split" data-tabs><div><div class="tabs" role="tablist">{tabs}</div></div><div class="panels">{panels}</div></div>'

# ====================================================================== HOME
def home():
    faq = [
     ("Is Haikuform really free?", "Yes. The Free plan has no time limit and needs no card. It includes all 30 question types, logic, payments, bookings and unlimited responses, with a fair-use review above 5,000 responses a month."),
     ("What does Haikuform cost when I grow?", "Starter is $15 a month billed yearly ($19 monthly). Pro is $39, Business is $69 and Agency is $119 a month billed yearly. <a href=\"/pricing\">Compare plans</a>."),
     ("Can I take payments without extra fees?", "Yes. Connect your own Stripe, Razorpay or PayPal account. Haikuform takes 0% of each payment on every plan; your provider's normal fees apply."),
     ("Where is my data stored?", "By default in Sydney, Australia, on Supabase and Vercel, which hold SOC 2 Type 2 attestations for their infrastructure. See <a href=\"/data-residency\">data residency</a>."),
     ("Can I move my forms from Google Forms or Typeform?", "Yes. Paste a link and Haikuform imports the questions, so you can restyle and publish in minutes."),
     ("Do you have an AI form builder?", "Yes. Describe the form you need and the <a href=\"/ai-form-builder\">AI form builder</a> writes a draft you can edit. AI credits are included from Starter."),
    ]
    use_cases = [
     ("bolt", "Lead generation", "Ask a few friendly questions, score the answers and send hot leads straight to your CRM.", "/lead-generation"),
     ("heart", "Customer feedback", "NPS, CSAT and reviews that people finish, with AI summaries of what they said.", "/customer-feedback"),
     ("file", "Client intake", "Collect details, files and signatures before the first call, in one tidy form.", "/client-intake"),
     ("cal", "Event registration", "Tickets, sessions, dietary needs and payment, with reminders that go out on their own.", "/event-registration"),
     ("quiz", "Quizzes", "Scored quizzes, personality outcomes and product finders that people share.", "/quiz-maker"),
     ("survey", "Surveys", "Research and employee surveys with logic, cross-tabs and drop-off charts.", "/survey-maker"),
    ]
    body = f'''
<section class="hero"><div class="wrap center">
<a class="pill-note" href="/pricing#agency"><i>New</i>Agency plan: one login for 10 client workspaces →</a>
<h1>The online form builder people <span class="hl">actually enjoy</span> filling in</h1>
<p class="lede">Build forms, surveys and quizzes free. Ask one question at a time, add logic, take payments and bookings, and get unlimited responses from $15 a month with 0% payment fees.</p>
<div class="btns"><a class="btn btn-red" href="{SIGNUP}">Start building for free</a><a class="btn btn-line" href="/templates">Browse 900+ templates</a></div>
<p class="under-cta">Free plan for good. No card needed.</p>
<div class="hero-visual split" style="gap:28px;text-align:left">{scene_build()}{scene_phone("feedback")}</div>
<p class="updated" style="margin-top:22px">{AEO} Updated {UPDATED}.</p>
</div></section>
<section class="sec-tight" style="padding-top:8px">{marquee()}</section>
<section class="sec-tight"><div class="wrap"><div class="stats">
<div><b>30</b><span>question types, payments and bookings included</span></div>
<div><b>900+</b><span>free form templates to start from</span></div>
<div><b>0%</b><span>Haikuform fee on payments, on every plan</span></div>
<div><b>$15</b><span>a month for unlimited responses</span></div></div></div></section>

<section><div class="wrap">{sec_head("<b>[01]</b> Use cases", "One form builder for every job", "Pick the job. Haikuform gives you a template, the right question types and the integrations to finish it.")}
{cards(use_cases, 3)}<p style="margin-top:24px"><a class="arrow-link" href="/use-cases">See all use cases</a></p></div></section>

<section class="sec-silk"><div class="wrap">{sec_head("<b>[02]</b> How it works", "Build it in minutes. Watch it work.", "Every scene below is the real Haikuform builder.")}
{tabs_block([
 ("Build without code", "Pick from 30 question types, drag to reorder and type straight onto the form.", scene_build("Workshop sign-up", "Which day will you attend?", ("Saturday", "Sunday", "Both days"))),
 ("Logic you can read", "Rules read like sentences, and the flow map shows every path at a glance.", scene_logic()),
 ("Draft it with AI", "Describe the form in a sentence and edit the draft it writes.", scene_ai()),
 ("See every answer", "Totals, charts, unfinished answers and an AI summary of what people said.", scene_responses()),
])}</div></section>

<section><div class="wrap split">
<div>{sec_head("<b>[03]</b> Payments and bookings", "One form instead of three tools")}
<p class="lede">Take a payment through your own Stripe, Razorpay or PayPal account with 0% Haikuform fee. Let people pick a time with built-in booking. Ask for a signature, a file or a short video answer in the same flow.</p>
<ul class="checks"><li>UPI, cards and net banking in India; cards and wallets worldwide</li><li>Coupons, product totals, deposits and pay-later links</li><li>Recurring payments for memberships and classes, coming after launch</li><li>Bookings synced with Google Calendar, with reminders</li></ul>
<p><a class="arrow-link" href="/features#payments">Payments and bookings</a></p></div>
<div>{scene_phone("payment", "A ticket form with a coupon and UPI checkout")}</div></div></section>

<section class="sec-silk"><div class="wrap">{sec_head("<b>[04]</b> Question types", "30 ways to ask a question", "From a short text answer to a payment, in the same form.", True)}
<div class="filters" style="justify-content:center">{"".join(f'<span class="chip">{e(q)}</span>' for g in QTYPES for q in g[1])}</div>
<p class="center"><a class="arrow-link" href="/form-builder#question-types">See every question type</a></p></div></section>

<section><div class="wrap">{sec_head("<b>[05]</b> Templates", "Start from a form that already works", "900+ free templates for leads, feedback, events, HR, education and more. Every one is ready to publish.")}
{tpl_grid(featured_templates(6))}<p style="margin-top:24px"><a class="arrow-link" href="/templates">Browse all templates</a></p></div></section>

<section class="sec-ink"><div class="wrap split">
<div>{sec_head("<b>[06]</b> Design", "Your brand, not ours")}
<p>66 themes, 1,959 fonts or your own, custom CSS and a custom domain. Remove the Haikuform badge from Starter. On Agency, every client gets their own logo, colours and login, with no trace of Haikuform.</p>
<div class="btns" style="margin-top:20px"><a class="btn btn-red" href="/features#design">Design features</a></div></div>
<div class="grid g2">{"".join(f'<div class="card" style="padding:20px"><div style="height:8px;width:40%;border-radius:4px;background:{c};margin-bottom:14px"></div><b style="color:#fff">{n}</b><p class="small">{f}</p></div>' for n, c, f in [("Paper", "#C93A23", "Zen Kaku Gothic New"), ("Indigo", "#1E3A5F", "Inter"), ("Forest", "#1A6B43", "Lora"), ("Night", "#E8E9EC", "Space Grotesk")])}</div>
</div></section>

<section><div class="wrap">{sec_head("<b>[07]</b> Integrations", "Send responses where your team already works", "Google Sheets, Slack, webhooks and the API on every plan. CRMs, email tools and calendars from Starter.")}
{integ_grid(INTEGRATIONS[:16])}<p style="margin-top:24px"><a class="arrow-link" href="/integrations">See all integrations</a></p></div></section>

<section class="sec-silk"><div class="wrap split">
<div>{sec_head("<b>[08]</b> Security", "Straight answers about your data")}
<p class="lede">Your data is stored in Sydney, Australia, on Supabase and Vercel, which hold SOC 2 Type 2 attestations for their infrastructure. Traffic is encrypted, integration secrets get an extra layer of AES-256-GCM encryption, and teams get SAML SSO, SCIM and audit logs. We say plainly what we don't have yet, too.</p>
<p><a class="arrow-link" href="/security">Read our security page</a></p></div>
{cards([("shield", "Two-factor sign-in", "On every plan, for every member."), ("lock", "SSO and SCIM", "SAML single sign-on and user sync on Business."), ("eye", "Audit log", "Who changed what, and when."), ("clock", "Data retention", "Delete responses on a schedule you set.")], 2)}
</div></section>

<section><div class="wrap">{sec_head("<b>[09]</b> Customers", "Teams using Haikuform", "", True)}
<div class="grid g3">{"".join('<div class="card" style="border-style:dashed"><p>[Customer quote, used with written permission]</p><p class="small" style="margin-top:16px"><b>[Name]</b>, [Role], [Company]</p></div>' for _ in range(3))}</div>
<p class="center small muted" style="margin-top:16px">Placeholders: add real quotes only with each customer's written permission.</p></div></section>

<section class="sec-silk"><div class="wrap center">{sec_head("<b>[10]</b> Pricing", "Free to start. $15 a month when you grow.", "Free has every question type, logic, payments and unlimited responses. Starter removes our badge and adds a custom domain, unfinished responses and AI drafting.", True)}
<div class="btns"><a class="btn btn-ink" href="/pricing">Compare plans</a></div></div></section>
{faq_html(faq)}
{cta()}'''
    page("/", "Haikuform: Free Online Form Builder, Unlimited Responses",
         "Build forms, surveys and quizzes free. Unlimited responses from $15 a month, 0% payment fees and 900+ templates. No code needed.",
         body, faq=faq, schema=[APP_SCHEMA, {"@type": "WebSite", "name": "Haikuform", "url": SITE}], priority=1.0)

# ====================================================================== FORM BUILDER
def form_builder():
    faq = [
     ("Is the Haikuform form builder free?", "Yes. You can build unlimited forms with all 30 question types, logic and payments on the Free plan, and collect unlimited responses within fair use."),
     ("Do I need to code to build a form?", "No. You type questions straight onto the form, drag to reorder and pick settings from menus. If you want more control, you can add custom CSS or your own HTML and JavaScript blocks."),
     ("Can respondents save and finish later?", "Yes. Answers save as people go, and they can come back to the same link to finish. You can also see unfinished responses from Starter."),
     ("How large can uploaded files be?", "Up to 10 MB per file on Free, 50 MB on Starter and 100 MB on Pro, Business and Agency. Storage per plan runs from 1 GB to 500 GB."),
     ("Can I embed a form on my website?", "Yes: inline, popup, slide-in, side tab, full page or a button, with delay, scroll and exit-intent triggers. There's a WordPress plugin too."),
     ("Can I build multi-page or classic forms?", "Yes. Show one question at a time, or switch to classic pages with several questions and multi-column rows per page."),
    ]
    steps5 = [("build", "Add your questions", "Pick from 30 question types or start from one of 900+ templates. Drag to reorder."),
              ("logic", "Add logic", "Skip what doesn't apply, branch to different paths, calculate totals and score quizzes."),
              ("brush", "Make it yours", "Choose a theme, colours and font. Add your logo, custom CSS and your own domain."),
              ("globe", "Share it", "Send the link, show a QR code or embed it on your site as a popup or a button."),
              ("chart", "Watch responses arrive", "See each answer, a summary per question and where people stop. Export any time.")]
    qtable = "".join(f'<tr><td><b>{g}</b></td><td>{", ".join(qs)}</td></tr>' for g, qs in QTYPES)
    body = f'''
{hero("Form builder", "A free form builder that needs no code", "Haikuform's free form builder lets you build online forms people finish: one question at a time, with logic, payments, bookings and file uploads, and unlimited responses on every plan.", ("Build a form free", SIGNUP), ("Start from a template", "/templates"), crumbs=[("Form Builder", "/form-builder")])}
<section style="padding-top:8px"><div class="wrap">{scene_build("Contact us", "What can we help you with?", ("A new project", "Pricing", "Something else"), "Add a question, a logic rule and a theme, then publish. Recorded from the real builder.")}</div></section>
<section class="sec-silk"><div class="wrap">{sec_head("How it works", "How do you build a form with Haikuform?", "Five steps, about two minutes for your first form.")}
<div class="grid" style="grid-template-columns:repeat(5,1fr)" >{"".join(f'<div class="card"><span class="num">0{i+1}</span><h3>{t}</h3><p>{p}</p></div>' for i, (_, t, p) in enumerate(steps5))}</div></div></section>
<section id="question-types"><div class="wrap">{sec_head("Question types", "Which question types can I use?", "30 types, all on the Free plan, including payments and bookings.")}
<div class="table-wrap" tabindex="0"><table><thead><tr><th>Group</th><th>Question types</th></tr></thead><tbody>{qtable}</tbody></table></div></div></section>
<section class="sec-silk"><div class="wrap split rev"><div>{scene_logic("The flow map shows every path through the form.")}</div><div>{sec_head("Logic", "Logic you can read")}
<p class="lede">Rules read like sentences: "If Budget is over $5,000, go to Book a call." Branch to different paths, show and hide questions, calculate prices and scores, pipe earlier answers into later questions and set default values.</p>
<ul class="checks"><li>Jump rules, show/hide, required-if and page logic</li><li>Variables, formulas and calculator fields</li><li>Hidden fields, UTM capture and prefill from the link</li><li>Look up data from an outside API mid-form</li></ul></div></div></section>
<section><div class="wrap split"><div>{sec_head("Design", "Your colours, your font, your form")}
<p class="lede">66 themes, 1,959 fonts, uploaded fonts and custom CSS. Add a video or GIF to any question, a background image and your logo. Remove the Haikuform badge and publish on your own domain from Starter.</p>
<p><a class="arrow-link" href="/features#design">All design features</a></p></div><div>{scene_phone("booking", "A booking form on a phone")}</div></div></section>
<section class="sec-silk"><div class="wrap">{sec_head("Sharing", "Share it anywhere")}
{cards([("globe", "Links and QR codes", "A clean link with your own slug, a QR code and a link preview for social posts."),
        ("code", "Embeds and WordPress", "Inline, popup, slide-in, side tab and button embeds, plus a WordPress plugin."),
        ("lock", "Control who answers", "Passwords, close dates, open dates, response limits, CAPTCHA and duplicate blocking."),
        ("globe", "Many languages", "Forms in several languages with right-to-left support and AI translation."),
        ("phone", "Built for thumbs", "Big tap targets, no pinch-zooming and answers that save as people go."),
        ("users", "Kiosk mode", "Run a form on a tablet at an event or front desk, resetting after each person.")], 3)}</div></section>
<section><div class="wrap split rev"><div>{scene_responses("Contact us", "Responses, charts and an AI summary in one place.")}</div><div>{sec_head("Responses", "Every answer in one place")}
<p class="lede">See completed and unfinished answers, a summary for each question, drop-off by question and cross-tabs. Mark a status, assign a teammate, add comments, export to CSV, Excel or PDF, or share a results report.</p>
<p><a class="arrow-link" href="/features#responses">Response features</a></p></div></div></section>
<section class="sec-silk"><div class="wrap">{sec_head("Templates", "Popular form templates")}{tpl_grid(featured_templates(6, ["contact-website", "events", "hr-recruiting", "customer-feedback", "lead-generation", "orders-payments"]))}</div></section>
{faq_html(faq)}
{cta("Build your first form in about two minutes.", btn=("Build a form free", SIGNUP))}'''
    page("/form-builder", "Free Form Builder, No Code Needed | Haikuform",
         "Haikuform's free form builder needs no code. 30 question types, logic, payments and bookings, with unlimited responses and 900+ templates to start from.",
         body, crumbs=[("Form Builder", "/form-builder")], faq=faq, schema=[APP_SCHEMA], priority=0.9)

# ====================================================================== AI FORM BUILDER
def ai_form_builder():
    faq = [
     ("How does the AI form builder work?", "You describe the form in a sentence or two. Haikuform's AI picks question types, writes the wording and adds logic where it fits. You review and edit every question before you publish."),
     ("Is the AI form builder free?", "AI drafting uses AI credits, which are included from Starter (100 a month), Pro (1,000), Business (2,000) and Agency (4,000 shared)."),
     ("Does Haikuform train AI on my responses?", "No. Your forms and responses are not used to train AI models. Read <a href=\"/ai\">AI at Haikuform</a> for which providers we use and what they receive."),
     ("Can the AI edit an existing form?", "Yes. Ask it to shorten a form, change the tone, add a question or translate it, and it proposes the change for you to accept."),
     ("What else can the AI do?", "It can review a form for unclear wording, ask a smart follow-up question, summarise and tag responses, score leads and read sentiment."),
    ]
    prompts = ["A job application for a junior designer with a portfolio upload", "An NPS survey that asks detractors what went wrong",
               "A quote request for a cleaning company with price by room count", "A 10-question quiz on world capitals with a score at the end",
               "Client intake for a law firm, with a signature and file upload", "A waitlist for a new app that asks how people heard about us"]
    body = f'''
{hero("AI form builder", "Describe your form and the AI form builder writes it", "Tell Haikuform's AI form builder who the form is for and what you need to know. It writes the questions, picks the right types and adds logic. You edit, style and publish.", ("Build with AI", SIGNUP), ("See prompt ideas", "#prompts"), "AI credits included from the Starter plan.", crumbs=[("AI Form Builder", "/ai-form-builder")])}
<section style="padding-top:8px"><div class="wrap">{scene_ai(cap="One sentence in, a full draft out. Every question stays editable.")}</div></section>
<section class="sec-silk"><div class="wrap">{sec_head("How it works", "How does the AI form builder work?")}
{cards([("chat", "1. Describe it", "“A registration form for a two-day workshop, with dietary needs and a ₹2,000 payment.”"),
        ("spark", "2. Review the draft", "Question types, wording, required fields and logic, ready in seconds."),
        ("build", "3. Make it yours", "Edit anything, ask the AI for changes, pick a theme and publish.")], 3)}</div></section>
<section id="prompts"><div class="wrap">{sec_head("Prompt ideas", "What can I ask the AI to build?")}
<div class="grid g3">{"".join(f'<div class="card"><span class="num">PROMPT</span><p style="color:var(--ink);font-weight:500">“{e(p)}”</p></div>' for p in prompts)}</div></div></section>
<section class="sec-silk"><div class="wrap">{sec_head("AI features", "AI that drafts. You decide.")}
{cards([("wand", "Edit with AI", "Ask for a shorter form, a friendlier tone or three more questions, and accept the change you like."),
        ("eye", "AI review", "Flags unclear wording, double questions and missing answer options before you publish."),
        ("chat", "AI follow-up question", "Asks one smart follow-up based on what the person just said."),
        ("globe", "AI translation", "Translates your whole form, endings and emails into another language in one go."),
        ("chart", "AI response insights", "Summaries, tags, sentiment and themes across every response."),
        ("bolt", "AI lead scores", "Scores each lead from their answers so sales calls the right people first."),
        ("chat", "Chat-style AI forms", "Let people answer in a conversation while the AI fills in your form fields."),
        ("shield", "Your data stays yours", "We don't train AI models on your forms or responses.")], 4)}</div></section>
<section><div class="wrap split"><div>{sec_head("Insights", "Read a thousand answers in a minute")}<p class="lede">AI response insights group what people said into themes, tag each answer and show sentiment over time, so you know what to fix first.</p><p><a class="arrow-link" href="/pricing">AI credits by plan</a></p></div><div>{scene_responses("Customer feedback")}</div></div></section>
{faq_html(faq)}
{cta("Describe your first form.", btn=("Build with AI", SIGNUP))}'''
    page("/ai-form-builder", "AI Form Builder: Describe It, Get a Form | Haikuform",
         "Describe your form in a sentence and Haikuform's AI form builder writes the questions, picks types and adds logic. Edit everything, then publish.",
         body, crumbs=[("AI Form Builder", "/ai-form-builder")], faq=faq, schema=[APP_SCHEMA], priority=0.9)

# ====================================================================== FEATURES
N = '<span class="badge new">New</span>'
SOON = '<span class="badge">After launch</span>'
FEATURES = [
 ("build", "building", "Building", [
   "Blank, template or AI draft", "900+ templates and save as template", "Import from Google Forms, Typeform and more " + N, "Undo, redo and version history",
   "Preview with a logic trace", "Build on your phone", "Shared question blocks", "Edit with AI and AI review", "Trash with restore " + N,
   "Multi-column rows " + N, "Hide a question on the live form " + N, "Custom HTML and JavaScript blocks " + N, "Real-time co-editing " + N]),
 ("grid", "question-types", "Question types", [
   "30 question types on every plan", "Payment, products and booking", "Signature, file upload with camera", "Video and audio answers",
   "Matrix, ranking and picture choice", "Address with suggestions", "Repeating groups", "Slider " + N, "Switch, checkbox and multiselect " + N,
   "Dependent dropdowns " + N, "GPS location and map pin " + N, "Barcode and QR scan " + N, "Choices filled from Sheets or Airtable " + N]),
 ("logic", "logic", "Logic and calculations", [
   "Jump rules and show/hide", "Required-if and page logic " + N, "Variables, formulas and scores", "Calculator fields", "Quiz scoring and answer review",
   "Personality quiz outcomes " + N, "Multiple endings", "Piping earlier answers " + N, "Default values " + N, "Hidden fields, UTM and prefill",
   "Random question groups", "Adaptive assessments", "External API lookup mid-form", "Visual flow map", "Per-option limits " + N]),
 ("brush", "design", "Design and branding", [
   "66 themes and brand themes", "1,959 fonts and uploaded fonts", "Custom CSS", "Video or GIF on any question " + N, "Media embeds from 17 services " + N,
   "Ending page touches " + N, "One question or classic pages", "Many languages with RTL", "AI auto-translation " + N, "Shared brand kit for agencies " + N,
   "Full white-label " + N, "Remove the Haikuform badge"]),
 ("globe", "sharing", "Sharing and publishing", [
   "Links, slugs and QR codes", "Inline, popup, slide-in, side tab and button embeds", "Delay, scroll and exit-intent triggers " + N, "WordPress plugin " + N,
   "Custom domains", "Passwords and response limits", "Open and close on set dates " + N, "CAPTCHA and duplicate blocking " + N, "Restrict by country " + N,
   "Kiosk mode", "Save and resume", "A/B tests", "Test mode " + N, "Form landing pages " + N]),
 ("phone", "respondent", "For the people filling in", [
   "Accessible by keyboard and screen reader", "Answers save as they go", "Review before submit", "Edit answers after submitting " + N,
   "Email OTP and phone OTP verification " + N, "Email and phone validation " + N, "Confirmation emails", "Respondent portals " + N, "Works offline in the mobile app " + N]),
 ("chart", "responses", "Responses and analytics", [
   "Table, filters and saved views", "Status, assignee and comments", "Summary charts and drop-off per question", "Cross-tabs and significance tests " + N,
   "Leads list", "CSV, Excel and PDF exports", "Shareable results reports " + N, "AI summaries, tags, sentiment and lead scores", "Lead enrichment " + N,
   "Recurring surveys " + N, "360 feedback reports"]),
 ("bolt", "workflows", "Workflows and automation", [
   "Notification rules and digests", "Custom email templates", "Approval steps " + N, "Visual automation builder " + N, "E-signature workflows " + N,
   "Documents generated from templates " + N, "Fillable PDFs " + N, "Abandoned-form recovery emails " + N, "Custom SMTP sender " + N]),
 ("pay", "payments", "Payments and bookings", [
   "Stripe, Razorpay and PayPal " + N, "0% Haikuform fee", "Coupons, totals and deposits", "Pay-later links and refunds", "Recurring payments " + SOON,
   "Tax on payments " + N, "Square, Mollie, PayU and Authorize.Net " + N, "Booking types and team hosts", "Google Calendar sync and reminders"]),
 ("plug", "integrations", "Integrations", [
   "Signed webhooks and REST API", "Google Sheets and Google Drive", "HubSpot, Salesforce, Zoho CRM and Pipedrive", "Airtable, Notion and Mailchimp",
   "Zapier and Make apps " + SOON, "n8n", "Slack, Microsoft Teams, WhatsApp and Discord alerts " + N, "Microsoft 365 " + N, "Dropbox, OneDrive, Box and your own S3 " + N,
   "Pixels and Meta Conversions API", "MCP connector for AI assistants " + SOON, "In-app SDK " + N]),
 ("users", "teams", "Teams and agencies", [
   "Roles and per-member permissions", "Folders and workspaces", "Client workspaces with client logins " + N, "Agency billing for 10+ clients " + N,
   "SAML SSO and SCIM", "Audit log", "Data retention rules", "Privacy and GDPR request tools", "Encrypted forms " + N, "Mobile apps " + N]),
]

def features():
    nav = "".join(f'<a class="chip" href="#{a}">{e(t)}</a>' for _, a, t, _ in FEATURES)
    blocks = []
    for icon, anchor, title, items in FEATURES:
        lis = "".join(f"<li>{i}</li>" for i in items)
        blocks.append(f'<div class="card" id="{anchor}">{ic(icon)}<h3>{e(title)}</h3><ul class="checks small">{lis}</ul></div>')
    faq = [
     ("Which features are on the Free plan?", "All 30 question types, logic, calculations, payments with 0% fee, bookings, embeds and unlimited responses within fair use. <a href=\"/pricing\">Compare plans</a> for what each paid plan adds."),
     ("What does the New label mean?", "Features marked New shipped in December 2026. The <a href=\"/changelog\">changelog</a> lists each release."),
     ("Does Haikuform work for agencies?", "Yes. The Agency plan gives you your own workspace plus 10 client workspaces, client logins, a shared brand kit and full white-label."),
    ]
    body = f'''
{hero("Features", "Every Haikuform feature in one place", "Haikuform's features cover building, logic, design, sharing, payments, bookings, responses, automation and teams. Most are on the Free plan.", ("Start free", SIGNUP), ("Compare plans", "/pricing"), crumbs=[("Features", "/features")])}
<section style="padding-top:0"><div class="wrap"><div class="filters" style="justify-content:center">{nav}</div>
<div style="margin-top:12px;display:grid;gap:48px">{scene_build()}{scene_responses()}</div></div></section>
<section class="sec-silk" style="padding-top:64px"><div class="wrap"><div class="grid g3">{"".join(blocks)}</div>
<p class="small muted" style="margin-top:20px">Plan limits apply to some features. See <a href="/pricing#compare">the plan comparison</a>.</p></div></section>
{faq_html(faq)}
{cta()}'''
    page("/features", "Form Builder Features: Logic, Payments, AI | Haikuform",
         "All Haikuform features: 30 question types, logic and calculations, payments with 0% fees, bookings, AI drafting and insights, integrations and team tools.",
         body, crumbs=[("Features", "/features")], faq=faq, priority=0.8)

# ====================================================================== PRICING
PLANS = [
 ("Free", "For trying ideas and small projects", 0, 0, "Start free", False, [
   "Unlimited forms", "Unlimited responses (fair use 5,000 a month)", "All 30 question types", "Logic, scoring and calculations",
   "Payments with 0% fee", "Bookings", "1 GB storage", "500 emails a month"]),
 ("Starter", "For freelancers and small teams", 15, 19, "Start with Starter", False, [
   "Everything in Free", "Remove the Haikuform badge", "1 custom domain", "3 seats", "10 GB storage", "100 AI credits a month",
   "Unfinished responses", "HubSpot, Mailchimp, Airtable, Notion", "2,000 emails a month"]),
 ("Pro", "For growing teams that live in forms", 39, 49, "Start with Pro", True, [
   "Everything in Starter", "10 seats (+$5 each)", "3 custom domains", "50 GB storage", "1,000 AI credits a month", "AI insights and lead scores",
   "Salesforce, Zoho CRM, Pipedrive", "A/B tests, cross-tabs, review workflow", "10,000 emails a month"]),
 ("Business", "For companies with security needs", 69, 89, "Start with Business", False, [
   "Everything in Pro", "Unlimited seats", "Unlimited custom domains", "200 GB storage", "2,000 AI credits a month", "SAML SSO and SCIM",
   "Audit log and data retention", "Priority support", "25,000 emails a month"]),
 ("Agency", "For agencies running forms for clients", 119, 149, "Start with Agency", False, [
   "Everything in Business", "Your workspace + 10 client workspaces", "Extra client workspaces $9 each", "Client logins", "Full white-label",
   "Shared brand kit", "150,000 responses shared (fair use)", "500 GB storage, 4,000 AI credits", "60,000 emails a month"]),
]
COMPARE = [
 ("Usage", None),
 ("Forms", ["Unlimited"] * 5),
 ("Responses (fair use per month)", ["5,000", "10,000", "25,000", "50,000", "150,000 shared"]),
 ("Seats", ["1", "3", "10 (+$5 each)", "Unlimited", "Unlimited"]),
 ("Storage", ["1 GB", "10 GB", "50 GB", "200 GB", "500 GB"]),
 ("Max file size", ["10 MB", "50 MB", "100 MB", "100 MB", "100 MB"]),
 ("Emails a month", ["500", "2,000", "10,000", "25,000", "60,000"]),
 ("AI credits a month", ["—", "100", "1,000", "2,000", "4,000"]),
 ("Address lookups a month", ["—", "250", "500", "750", "2,500"]),
 ("Building", None),
 ("All 30 question types", ["y"] * 5),
 ("Logic, calculations and scoring", ["y"] * 5),
 ("AI form drafting", ["n", "y", "y", "y", "y"]),
 ("Version history", ["y"] * 5),
 ("Design", None),
 ("Themes and fonts", ["y"] * 5),
 ("Remove Haikuform badge", ["n", "y", "y", "y", "y"]),
 ("Custom CSS and uploaded fonts", ["n", "y", "y", "y", "y"]),
 ("Custom domains", ["—", "1", "3", "Unlimited", "Unlimited"]),
 ("Full white-label", ["n", "n", "n", "n", "y"]),
 ("Payments and bookings", None),
 ("Haikuform fee on payments", ["0%"] * 5),
 ("Stripe, Razorpay and PayPal", ["y"] * 5),
 ("Google Calendar sync", ["n", "y", "y", "y", "y"]),
 ("Responses", None),
 ("Unfinished responses", ["n", "y", "y", "y", "y"]),
 ("Cross-tabs, A/B tests, review workflow", ["n", "n", "y", "y", "y"]),
 ("AI insights and lead scores", ["n", "n", "y", "y", "y"]),
 ("Integrations", None),
 ("Sheets, Slack, webhooks", ["y"] * 5),
 ("HubSpot, Mailchimp, Airtable, Notion, Drive", ["n", "y", "y", "y", "y"]),
 ("Salesforce, Zoho CRM, Pipedrive", ["n", "n", "y", "y", "y"]),
 ("API requests", ["60/min · 5k/day", "150/min · 50k/day", "300/min · 250k/day", "1,000/min", "1,000/min"]),
 ("Security and teams", None),
 ("Two-factor sign-in", ["y"] * 5),
 ("Roles and permissions", ["n", "y", "y", "y", "y"]),
 ("SAML SSO and SCIM", ["n", "n", "n", "y", "y"]),
 ("Audit log and data retention", ["n", "n", "n", "y", "y"]),
 ("Client workspaces and logins", ["n", "n", "n", "n", "y"]),
 ("Hosted on SOC 2 Type 2 infrastructure", ["y"] * 5),
]

def pricing():
    plans = []
    for name, for_, y, m, btn, pop, feats in PLANS:
        price = f'<span data-yearly="${y}" data-monthly="${m}">${y}</span>' if y else "$0"
        note = f'<span data-yearly="a month, billed yearly (${y*12:,})" data-monthly="a month, billed monthly">a month, billed yearly (${y*12:,})</span>' if y else "Free for good"
        anchor = f' id="{name.lower()}"'
        plans.append(f'''<div class="plan{' pop' if pop else ''}"{anchor}><h3>{name}</h3><p class="for">{for_}</p>
<div class="price">{price}<small>{"/mo" if y else ""}</small></div><p class="price-note">{note}</p>
<a class="btn {'btn-red' if pop else 'btn-line'}" href="{SIGNUP}?plan={name.lower()}">{btn}</a><ul>{"".join(f"<li>{f}</li>" for f in feats)}</ul></div>''')
    rows = []
    for label, vals in COMPARE:
        if vals is None:
            rows.append(f'<tr><th colspan="6" style="background:var(--silk);color:var(--ink);text-transform:none;font-size:.95rem">{label}</th></tr>'); continue
        cells = []
        for i, v in enumerate(vals):
            hl = " hl" if i == 2 else ""
            if v == "y": cells.append(f'<td class="y{hl}">✓</td>')
            elif v == "n": cells.append(f'<td class="n{hl}">—</td>')
            else: cells.append(f'<td class="{hl.strip()}">{v}</td>')
        rows.append(f'<tr><td>{label}</td>{"".join(cells)}</tr>')
    faq = [
     ("Is there a free plan?", "Yes. Free has no time limit, needs no card and includes all question types, logic, payments and unlimited responses within fair use."),
     ("What happens if I go over the fair-use threshold?", "Your responses are still saved and delivered. We may get in touch about a plan that suits your volume."),
     ("Does Haikuform take a cut of payments?", "No. Haikuform takes 0% of payments on every plan. Your payment provider's normal fees apply."),
     ("Can I switch plans or cancel any time?", "Yes. Upgrade, downgrade or cancel from Settings. See our <a href=\"/legal/refunds\">refund policy</a> for yearly plans."),
     ("What's an AI credit?", "One AI action, such as drafting a form, translating a form or summarising a batch of responses, uses credits from your monthly allowance."),
     ("How does the Agency plan work?", "You get your own workspace plus 10 client workspaces, each with its own logins, brand and forms. Usage is shared across them. Extra client workspaces are $9 a month each."),
     ("Do you offer nonprofit or education discounts?", "[Confirm: discount amount and how to apply.]"),
     ("Do you have SOC 2?", "Haikuform runs on Supabase and Vercel, which hold SOC 2 Type 2 attestations for their infrastructure. Haikuform has not completed its own SOC 2 audit yet. See our <a href=\"/security\">security page</a>."),
    ]
    body = f'''
{hero("Pricing", "Haikuform pricing: free to start, unlimited responses from $15", "Every plan has unlimited forms, all 30 question types, logic and 0% payment fees. Pay for seats, branding, AI and team tools as you grow.", ("Start free", SIGNUP), None, "", crumbs=[("Pricing", "/pricing")])}
<section style="padding-top:0"><div class="wrap center">
<div class="toggle" role="group" aria-label="Billing period"><button data-billing="yearly" aria-pressed="true">Yearly <em>save ~20%</em></button><button data-billing="monthly" aria-pressed="false">Monthly</button></div>
<div class="plans" style="text-align:left">{"".join(plans)}</div>
<p class="small muted" style="margin-top:18px">Prices in US dollars, before tax. [Confirm rupee prices and GST for India.]</p></div></section>
<section class="sec-silk" id="compare"><div class="wrap">{sec_head("Compare plans", "What's in each Haikuform plan?")}
<div class="table-wrap" tabindex="0"><table><thead><tr><th>Feature</th><th>Free</th><th>Starter</th><th class="hl">Pro</th><th>Business</th><th>Agency</th></tr></thead><tbody>{"".join(rows)}</tbody>
</table></div></div></section>
<section><div class="wrap"><div class="card split" style="padding:40px"><div><span class="eyebrow">Enterprise</span><h2>Need more than Business?</h2><p class="muted">Custom response volumes, a signed DPA, security reviews, invoicing and onboarding help for larger teams.</p></div>
<div class="btns" style="justify-content:flex-end"><a class="btn btn-ink" href="/enterprise">Talk to us</a><a class="btn btn-line" href="/security">Security</a></div></div></div></section>
{faq_html(faq)}
{cta("Start free. Upgrade when you need to.")}'''
    page("/pricing", "Haikuform Pricing: Free Plan, Unlimited Responses from $15",
         "Haikuform pricing: a free plan for good, then Starter $15, Pro $39, Business $69 and Agency $119 a month billed yearly. Unlimited responses and 0% payment fees.",
         body, crumbs=[("Pricing", "/pricing")], faq=faq, schema=[APP_SCHEMA], priority=0.9)

def build():
    home(); form_builder(); ai_form_builder(); features(); pricing()
