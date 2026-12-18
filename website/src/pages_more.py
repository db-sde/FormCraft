# Batch 2: product, solution, industry, trust and company pages.
from lib import *
from pages_core import featured_templates, tpl_grid, integ_grid, INTEGRATIONS, TEMPLATES

def tpls_for(cats, n=6):
    pool = [t for t in TEMPLATES if t["category"] in cats]
    pool.sort(key=lambda t: (not t.get("featured"), t["n"]))
    return pool[:n]

def solution(path, crumb, title, desc, eyebrow, h1, lede, visual, why, how, feats, cats, faq, parent=None, cta_h=None, priority=0.8):
    crumbs = ([parent] if parent else []) + [(crumb, path)]
    body = f'''
{hero(eyebrow, h1, lede, ("Start free", SIGNUP), ("See templates", "/templates/" + cats[0]) if cats else None, crumbs=crumbs)}
<section style="padding-top:8px"><div class="wrap">{visual}</div></section>
<section class="sec-silk"><div class="wrap">{sec_head(why[0], why[1], why[2])}{cards(why[3], 3)}</div></section>
<section><div class="wrap">{sec_head("", how[0])}
<div class="grid g4">{"".join(f'<div class="card"><span class="num">0{i+1}</span><h3>{e(t)}</h3><p>{p}</p></div>' for i, (t, p) in enumerate(how[1]))}</div></div></section>
<section class="sec-silk"><div class="wrap split"><div>{sec_head("", feats[0])}<ul class="checks">{"".join(f"<li>{x}</li>" for x in feats[1])}</ul>
<p><a class="arrow-link" href="/features">All features</a></p></div><div>{feats[2]}</div></div></section>
{f'<section><div class="wrap">{sec_head("", "Templates to start from")}{tpl_grid(tpls_for(cats))}</div></section>' if cats else ''}
{faq_html(faq)}
{cta(cta_h or "Build yours in about two minutes.")}'''
    page(path, title, desc, body, crumbs=crumbs, faq=faq, priority=priority)

# ---------------------------------------------------------------- product pages
def survey_maker():
    solution("/survey-maker", "Survey Maker", "Free Survey Maker: NPS, CSAT and Feedback | Haikuform",
      "Haikuform's free survey maker builds NPS, CSAT and research surveys people finish. Logic, cross-tabs, drop-off charts and AI summaries. Unlimited responses.",
      "Survey maker", "A free survey maker that people actually finish",
      "Haikuform's survey maker asks one question at a time, so more people reach the end. Build NPS, CSAT, employee and market research surveys, then read the answers with charts, cross-tabs and AI summaries.",
      scene_responses("Customer survey", "Answers, charts and an AI summary, live as responses arrive."),
      ("Why Haikuform", "Why do more people finish a Haikuform survey?", "Surveys fail when they feel long. Haikuform makes each step feel short.",
       [("phone", "One question at a time", "Big tap targets on phones, no scrolling past a wall of questions."),
        ("logic", "Only the questions that apply", "Skip logic and random question groups keep every survey short."),
        ("chart", "See where people stop", "Drop-off by question shows which question to cut or reword.")]),
      ("How do you build a survey?", [("Pick a template", "Start from an NPS, CSAT, employee or research survey, or describe one to the AI."),
        ("Add logic", "Ask detractors what went wrong and promoters for a review."), ("Share it", "Send a link, embed it, or open it on a set date and close it on another."),
        ("Read the results", "Charts, cross-tabs, significance tests and AI themes, with exports to CSV, Excel and PDF.")]),
      ("Survey features", ["NPS, CSAT, rating, opinion scale, matrix and ranking questions", "Cross-tabs and significance testing", "Recurring surveys on a schedule",
        "Anonymous surveys and duplicate blocking", "Shareable results reports", "AI summaries, tags and sentiment", "Many languages with AI translation"], scene_phone("feedback")),
      ["customer-feedback", "market-research", "employee-engagement"],
      [("Is the survey maker free?", "Yes. Build unlimited surveys with every question type and logic on the Free plan, with unlimited responses within fair use."),
       ("Can I run anonymous surveys?", "Yes. Turn off contact questions and hidden fields, and Haikuform won't link answers to a person."),
       ("Can I see results by group?", "Yes. Cross-tabs compare answers by any question, such as team or plan, from the Pro plan, with significance tests to show which differences are real."),
       ("Can surveys repeat on a schedule?", "Yes. Recurring surveys go out weekly, monthly or quarterly, and results show the trend over time.")])

def quiz_maker():
    solution("/quiz-maker", "Quiz Maker", "Free Quiz Maker: Scored and Personality Quizzes | Haikuform",
      "Make scored quizzes, personality quizzes and product finders free with Haikuform's quiz maker. Answer review, timers, outcomes and lead capture built in.",
      "Quiz maker", "A free quiz maker for scored quizzes and outcomes",
      "Haikuform's quiz maker builds trivia, tests, personality quizzes and product finders. Score answers, show the right outcome, review correct answers and capture leads at the end.",
      scene_build("World capitals quiz", "What is the capital of Australia?", ("Sydney", "Canberra", "Melbourne"), "Build a scored question and publish it."),
      ("Why Haikuform", "What makes a quiz people share?", "Quick questions, an instant result and a reason to send it to a friend.",
       [("quiz", "Scores and outcomes", "Score each answer, or map answers to personality outcomes and product picks."),
        ("check", "Answer review", "Show what people got right and wrong, with an explanation for each."),
        ("bolt", "Leads from every quiz", "Ask for an email before the result and send it to your CRM.")]),
      ("How do you make a quiz?", [("Write the questions", "Start from a trivia, personality or product-finder template, or ask the AI."),
        ("Set scores or outcomes", "Give each answer points, or link it to an outcome."), ("Add a timer if you like", "Time the whole quiz or each question."),
        ("Share the result", "Show a score, a grade or an outcome page with a share link.")]),
      ("Quiz features", ["Quiz scoring with correct-answer review", "Personality and product-finder outcomes", "Quiz timer", "Adaptive assessments",
        "Certificates as PDF", "Leaderboards and badges", "Live poll results"], scene_phone("feedback")),
      ["trivia-quizzes", "personality-quizzes", "education"],
      [("Is the quiz maker free?", "Yes. Scored quizzes, outcomes and answer review are on the Free plan."),
       ("Can I make a personality quiz?", "Yes. Link each answer to an outcome, and Haikuform shows the outcome with the most matches."),
       ("Can I time a quiz?", "Yes. Set a time limit for the whole quiz or for each question."),
       ("Can students get a certificate?", "Yes. Send a PDF certificate with their name and score when they pass.")])

INTEG = [
 ("Spreadsheets and storage", [("Google Sheets", "A new row for every response, every plan."), ("Google Drive", "Uploaded files saved to a folder you pick."), ("Airtable", "Records in any base and table."), ("Notion", "A page in a database for each response."), ("Dropbox, OneDrive and Box", "Files sent to your cloud storage."), ("Your own S3 bucket", "Uploads stored in a bucket you own.")]),
 ("CRM and sales", [("HubSpot", "Create or update contacts and deals."), ("Salesforce", "Leads and contacts with field mapping."), ("Zoho CRM", "Leads, contacts and deals."), ("Pipedrive", "People, organisations and deals.")]),
 ("Email marketing", [("Mailchimp", "Add subscribers with tags."), ("More email tools", "Klaviyo, Brevo, ConvertKit and others.")]),
 ("Alerts and chat", [("Slack", "A message in a channel for each response."), ("Microsoft Teams", "Alerts in a Teams channel."), ("WhatsApp", "A WhatsApp alert to you or your team."), ("Discord", "Alerts in a Discord channel."), ("Email digests", "A daily or weekly summary.")]),
 ("Payments and calendars", [("Stripe", "Cards and wallets worldwide, 0% Haikuform fee."), ("Razorpay", "UPI, cards and net banking in India."), ("PayPal", "PayPal and cards."), ("Google Calendar", "Bookings synced both ways."), ("Microsoft 365", "Outlook calendar and contacts.")]),
 ("Automation and developers", [("Webhooks", "Signed with HMAC, retried on failure."), ("REST API", "Forms, responses and files."), ("Zapier", "Coming after launch."), ("Make", "Coming after launch."), ("n8n", "Self-hosted or cloud workflows."), ("MCP connector", "Coming after launch."), ("WordPress", "Embed forms with a plugin.")]),
 ("Analytics and ads", [("Google Analytics and Tag Manager", "Track views, starts and submits."), ("Meta pixel and Conversions API", "Send leads to Meta, server side."), ("LinkedIn and TikTok pixels", "Track conversions from ads.")]),
]

INTEG_LINKS = {"Google Sheets": "/integrations/google-sheets", "Notion": "/integrations/notion", "HubSpot": "/integrations/hubspot", "Slack": "/integrations/slack",
 "Stripe": "/integrations/stripe", "Razorpay": "/integrations/razorpay", "PayPal": "/integrations/payments", "Webhooks": "/developers/webhooks", "REST API": "/developers",
 "Zapier": "/integrations/zapier", "Mailchimp": "/integrations/mailchimp", "Airtable": "/integrations/airtable", "Google Drive": "/integrations/google-drive", "Google Calendar": "/integrations/google-calendar", "Salesforce": "/integrations/salesforce", "Zoho CRM": "/integrations/zoho-crm", "Pipedrive": "/integrations/pipedrive", "Make": "/integrations/make", "n8n": "/integrations/n8n"}

def integrations():
    blocks = "".join(f'<div style="margin-top:44px"><h2 style="font-size:1.5rem">{g}</h2><div class="grid g3">' + "".join(
        (f'<a class="card card-link" href="{INTEG_LINKS[n]}" style="padding:22px">' if n in INTEG_LINKS else '<div class="card" style="padding:22px">') + f'<div style="display:flex;gap:12px;align-items:center;margin-bottom:8px"><span class="icon" style="margin:0;width:34px;height:34px;font-weight:700">{e(n[0])}</span><h3 style="margin:0;font-size:1.05rem">{e(n)}</h3></div><p>{d}</p>' + ('</a>' if n in INTEG_LINKS else '</div>') for n, d in items) + '</div></div>' for g, items in INTEG)
    faq = [("Which integrations are free?", "Google Sheets, Slack, webhooks, the API and n8n work on every plan. HubSpot, Mailchimp, Airtable, Notion and Google Drive are from Starter; Salesforce, Zoho CRM and Pipedrive from Pro."),
           ("Are webhooks signed?", "Yes. Each webhook carries an HMAC signature header, and failed deliveries are retried with backoff. See <a href=\"/developers\">developers</a>."),
           ("Can I connect an app that isn't listed?", "Yes, through n8n, webhooks or the REST API. Zapier and Make are coming after launch.")]
    body = f'''
{hero("Integrations", "Form integrations for Sheets, Slack, CRMs and more", "Send every Haikuform response to the tools your team already uses: Google Sheets, Slack, HubSpot, Salesforce, Notion, Airtable, Stripe and more, or any app through webhooks and the API.", ("Start free", SIGNUP), ("Developer docs", "/developers"), crumbs=[("Integrations", "/integrations")])}
<section style="padding-top:0"><div class="wrap">{blocks}</div></section>
{faq_html(faq)}{cta()}'''
    page("/integrations", "Form Integrations: Sheets, Slack, HubSpot and more | Haikuform",
         "Connect Haikuform forms to Google Sheets, Slack, HubSpot, Salesforce, Notion, Airtable, Stripe and webhooks. Free integrations on every plan.",
         body, crumbs=[("Integrations", "/integrations")], faq=faq, priority=0.8)

# ---------------------------------------------------------------- solutions
SOL = [
 ("/lead-generation", "Lead generation", "Lead Generation Forms That Qualify Leads | Haikuform",
  "Build lead generation forms that qualify leads as they answer. Score leads, route hot ones to sales and sync to your CRM. Free to start.",
  "Lead generation forms that qualify leads for you",
  "Haikuform's lead generation forms ask a few friendly questions, score each answer and send hot leads straight to your CRM, so sales calls the right people first.",
  scene_logic("Route each lead by budget and timeline."),
  [("bolt", "More people finish", "One question at a time converts better than a long form."), ("star", "Leads arrive scored", "Scores and AI lead scores rank every lead."), ("plug", "Straight to your CRM", "HubSpot, Salesforce, Zoho CRM and Pipedrive.")],
  [("Ask", "Name, need, budget and timeline."), ("Score", "Points per answer, plus an AI lead score."), ("Route", "Hot leads book a call; others get a guide."), ("Sync", "CRM, Slack alert and Meta Conversions API.")],
  ["Hidden fields and UTM capture", "Lead scoring and AI lead scores", "Booking on the ending", "Lead enrichment", "Meta Conversions API", "Exit-intent popups", "Abandoned-form recovery emails"],
  scene_phone("booking"), ["lead-generation", "sales-quotes"]),
 ("/customer-feedback", "Customer feedback", "Customer Feedback Forms and NPS Surveys | Haikuform",
  "Collect customer feedback with NPS, CSAT and review forms people finish. AI summaries, sentiment and alerts for unhappy customers. Free to start.",
  "Customer feedback forms people actually finish",
  "Ask for customer feedback at the right moment, follow up on the answer and see what to fix first with Haikuform's AI summaries and sentiment.",
  scene_responses("Customer feedback"),
  [("heart", "Short and friendly", "NPS in one tap, a follow-up only when it helps."), ("bell", "Act fast", "Slack or WhatsApp alerts when someone is unhappy."), ("chart", "Know what to fix", "AI themes and sentiment across every answer.")],
  [("Ask", "NPS, CSAT or a review request."), ("Follow up", "Logic asks detractors what went wrong."), ("Alert", "Unhappy answers ping your team."), ("Improve", "Themes and trends show what to fix.")],
  ["NPS, CSAT and CES questions", "Recurring surveys", "First question inside your email", "In-app SDK", "AI sentiment and themes", "Shareable results reports"],
  scene_phone("feedback"), ["customer-feedback", "customer-support"]),
 ("/client-intake", "Client intake", "Client Intake Forms with Files and Signatures | Haikuform",
  "Build client intake forms that collect details, files and signatures before the first call. Save and resume, PDFs and CRM sync. Free to start.",
  "Client intake forms that do the paperwork for you",
  "Haikuform's client intake forms collect contact details, project facts, files and a signature in one friendly flow, then send a tidy PDF to your team.",
  scene_build("Client intake", "What does your business do?", ("Services", "Retail", "Something else")),
  [("file", "Everything in one place", "Details, uploads and signatures in one form."), ("clock", "Finish later", "Answers save as clients go."), ("users", "Ready for the call", "A PDF summary and a CRM record before you meet.")],
  [("Collect", "Details, goals, budget and files."), ("Sign", "A signature and consent in the same flow."), ("Hand off", "PDF, email and CRM record."), ("Book", "Pick a kickoff time on the ending.")],
  ["File upload with camera", "Signature and consent", "Save and resume", "PDF per response", "Respondent portals", "E-signature workflows"],
  scene_phone("booking"), ["agencies-freelancers", "health-wellness"]),
 ("/event-registration", "Event registration", "Event Registration Forms with Payments | Haikuform",
  "Build event registration forms with tickets, sessions, payments and reminders. UPI, cards and coupons with 0% Haikuform fee. Free to start.",
  "Event registration forms with tickets and payments",
  "Sell tickets, collect attendee details and dietary needs, and send reminders with Haikuform's event registration forms. Take payment with 0% Haikuform fee.",
  scene_phone("payment", "A ticket form with a coupon and UPI checkout."),
  [("pay", "Tickets and payments", "Ticket types, coupons and per-option limits."), ("cal", "Sessions and slots", "Let people pick sessions with live seat counts."), ("mail", "Reminders", "Confirmation and reminder emails go out on their own.")],
  [("Register", "Names, tickets and sessions."), ("Pay", "Stripe, Razorpay or PayPal."), ("Confirm", "Email with a QR ticket."), ("Check in", "Kiosk mode and barcode scan at the door.")],
  ["Payments and coupons", "Per-option limits for seats", "Waitlists", "QR tickets and barcode scan", "Kiosk mode", "Recurring payments for series (after launch)"],
  scene_phone("booking"), ["events", "orders-payments"]),
 ("/applications", "Applications", "Online Application Forms for Jobs and Grants | Haikuform",
  "Build application forms for jobs, grants, scholarships and programmes. Uploads, review status, comments and approval steps. Free to start.",
  "Online application forms with a review workflow",
  "Collect job, grant, scholarship and programme applications with uploads, then review them as a team with status, comments and approval steps.",
  scene_responses("Applications"),
  [("upload", "Files and video", "CVs, portfolios and video answers."), ("users", "Review as a team", "Status, assignee and comments."), ("check", "Approvals", "Multi-step approval before you reply.")],
  [("Apply", "Details, files and answers."), ("Review", "Score and comment."), ("Approve", "Route to the next reviewer."), ("Reply", "Send an email per decision.")],
  ["Video and audio answers", "Review status and comments", "Approval steps", "Open and close dates", "Duplicate blocking", "PDF per application"],
  scene_phone("feedback"), ["applications", "hr-recruiting"]),
 ("/onboarding", "Onboarding", "Onboarding Forms for Clients and Employees | Haikuform",
  "Onboard new clients, customers and employees with forms that collect details, files and signatures, then hand off to your tools. Free to start.",
  "Onboarding forms for clients, customers and staff",
  "Replace onboarding emails and spreadsheets with one Haikuform flow that collects details, documents and signatures, then starts the next step for you.",
  scene_build("Employee onboarding", "Which laptop would you like?", ("MacBook Air", "ThinkPad", "Either is fine")),
  [("file", "Collect it once", "Details, IDs and documents in one flow."), ("bolt", "Kick off the next step", "Automations create accounts and tasks."), ("users", "Portals", "New starters see what's left to do.")],
  [("Invite", "Send a link or prefill known details."), ("Collect", "Details, files and signatures."), ("Automate", "Create records and tasks."), ("Track", "See who has finished.")],
  ["Prefill from the link", "Documents from templates", "Signatures", "Automation builder", "Respondent portals", "Microsoft 365 and Google Drive"],
  scene_phone("booking"), ["hr-recruiting", "product-saas"]),
]

def solutions():
    for (path, crumb, title, desc, h1, lede, vis, why, how, feats, vis2, cats) in SOL:
        faq = [(f"Is Haikuform free for {crumb.lower()}?", f"Yes. You can build {crumb.lower()} forms with every question type, logic and payments on the Free plan, with unlimited responses within fair use."),
               (f"Which templates help with {crumb.lower()}?", f'Start from the templates below or browse <a href="/templates/{cats[0]}">all {cats[0].replace("-", " ")} templates</a>.'),
               ("Can I connect it to my other tools?", "Yes. Send responses to Google Sheets, Slack, your CRM or any app through webhooks, Zapier, Make or n8n.")]
        solution(path, crumb, title, desc, crumb, h1, lede, vis, ("Why Haikuform", f"Why use Haikuform for {crumb.lower()}?", "", why),
                 (f"How does it work?", how), (f"Features for {crumb.lower()}", feats, vis2), cats, faq, parent=("Use cases", "/use-cases"))

def use_cases():
    items = [("bolt", "Lead generation", "Capture and qualify leads.", "/lead-generation"), ("heart", "Customer feedback", "NPS, CSAT and reviews.", "/customer-feedback"),
             ("file", "Client intake", "Details, files and signatures.", "/client-intake"), ("cal", "Event registration", "Tickets and sessions.", "/event-registration"),
             ("flag", "Applications", "Jobs, grants and programmes.", "/applications"), ("users", "Onboarding", "Clients and new starters.", "/onboarding"),
             ("survey", "Surveys", "Research and employee surveys.", "/survey-maker"), ("quiz", "Quizzes", "Scored and personality quizzes.", "/quiz-maker"),
             ("pay", "Order forms", "Products, deposits and payments.", "/templates/orders-payments"), ("clock", "Bookings", "Appointments with payment.", "/templates/bookings"),
             ("tag", "Quote requests", "Prices by size, room or hour.", "/templates/sales-quotes"), ("mail", "Contact forms", "Route messages to the right team.", "/templates/contact-website")]
    body = f'''{hero("Use cases", "What can you build with Haikuform?", "Haikuform builds forms, surveys and quizzes for every job, from capturing leads to taking payments. Pick a use case to see how it works.", ("Start free", SIGNUP), ("Browse templates", "/templates"), crumbs=[("Use cases", "/use-cases")])}
<section style="padding-top:0"><div class="wrap">{cards(items, 4)}</div></section>
<section class="sec-silk"><div class="wrap">{sec_head("", "Built for your industry")}{cards([(i, n, d, u) for i, n, d, u, *_ in [(x[1], x[2], x[3], x[0]) for x in IND]][:8], 4)}</div></section>{cta()}'''
    page("/use-cases", "Form Builder Use Cases: Leads, Feedback, Intake | Haikuform",
         "See what you can build with Haikuform: lead generation, customer feedback, client intake, event registration, applications, onboarding, surveys and quizzes.",
         body, crumbs=[("Use cases", "/use-cases")], priority=0.7)

IND = [
 ("/industries/healthcare", "heart", "Healthcare", "Patient intake, appointment requests and consent forms.", ["health-wellness", "bookings"], "Patient intake forms and appointment booking for clinics", "Clinics use Haikuform for new-patient intake, appointment requests and consent forms. Haikuform has not signed a HIPAA business associate agreement, so don't collect protected health information where HIPAA applies."),
 ("/industries/education", "book", "Education", "Admissions, quizzes, feedback and course sign-ups.", ["education", "trivia-quizzes"], "Forms and quizzes for schools, colleges and course creators", "Run admissions enquiries, quizzes with certificates, course sign-ups with payment and student feedback from one tool."),
 ("/industries/real-estate", "map", "Real estate", "Property enquiries, viewings and rental applications.", ["real-estate"], "Real estate forms for enquiries, viewings and rentals", "Qualify buyers and tenants, book viewings and collect rental applications with documents and signatures."),
 ("/industries/nonprofits", "heart", "Nonprofits", "Donations, volunteers and event sign-ups.", ["nonprofit", "events"], "Donation and volunteer forms for nonprofits", "Take donations with 0% Haikuform fee (monthly giving is coming after launch), sign up volunteers and register people for events."),
 ("/industries/hr", "users", "HR and recruiting", "Job applications, onboarding and engagement surveys.", ["hr-recruiting", "employee-engagement"], "HR forms for hiring, onboarding and engagement", "Collect job applications with CVs and video answers, onboard new starters and run anonymous engagement surveys."),
 ("/industries/hospitality", "star", "Hospitality and retail", "Reservations, orders, loyalty and reviews.", ["hospitality-retail", "orders-payments"], "Forms for restaurants, hotels and shops", "Take table reservations and orders, sign people up to loyalty programmes and ask for reviews after a visit."),
 ("/industries/professional-services", "file", "Professional services", "Client intake, quotes and project briefs.", ["agencies-freelancers", "sales-quotes"], "Forms for agencies, consultants and law and accounting firms", "Send quote requests, client intake and project briefs from one branded tool, with client workspaces on the Agency plan."),
 ("/industries/saas", "code", "SaaS and tech", "Onboarding, churn surveys, feedback and waitlists.", ["product-saas", "lead-generation"], "Forms for SaaS onboarding, feedback and waitlists", "Run onboarding surveys, cancellation surveys, feature votes and waitlists, and send answers to your product tools."),
]

def industries():
    for path, icon, name, short, cats, h1, lede in IND:
        crumbs = [("Industries", "/industries"), (name, path)]
        faq = [(f"Is Haikuform a good fit for {name.lower()}?", lede),
               ("Which templates can I start from?", f'Start with the templates below or browse <a href="/templates/{cats[0]}">all {cats[0].replace("-", " ")} templates</a>.'),
               ("Where is data stored?", "By default in Sydney, Australia, on Supabase and Vercel. See <a href=\"/data-residency\">data residency</a>.")]
        body = f'''{hero(name, h1, lede, ("Start free", SIGNUP), ("See templates", "/templates/" + cats[0]), crumbs=crumbs)}
<section style="padding-top:8px"><div class="wrap">{scene_build(name + " form")}</div></section>
<section class="sec-silk"><div class="wrap">{sec_head("", f"Templates for {name.lower()}")}{tpl_grid(tpls_for(cats))}</div></section>
{faq_html(faq)}{cta()}'''
        page(path, f"Forms for {name}: Templates and Features | Haikuform", f"{h1}. {short} Free templates and unlimited responses with Haikuform."[:158],
             body, crumbs=crumbs, faq=faq, priority=0.6)
    body = f'''{hero("Industries", "Form builder for every industry", "See how teams in healthcare, education, real estate, nonprofits, HR, hospitality, professional services and SaaS use Haikuform.", ("Start free", SIGNUP), None, crumbs=[("Industries", "/industries")])}
<section style="padding-top:0"><div class="wrap">{cards([(i, n, s, p) for p, i, n, s, *_ in IND], 4)}</div></section>{cta()}'''
    page("/industries", "Form Builder by Industry | Haikuform", "Haikuform forms and templates for healthcare, education, real estate, nonprofits, HR, hospitality, professional services and SaaS.",
         body, crumbs=[("Industries", "/industries")], priority=0.6)

def enterprise():
    faq = [("Do you sign a DPA?", "Yes. Our <a href=\"/legal/dpa\">data processing agreement</a> is available to every customer, and we can review your own paper on Business and above."),
           ("Do you have SOC 2?", "Haikuform runs on Supabase and Vercel, which hold SOC 2 Type 2 attestations for their infrastructure. Haikuform has not completed its own SOC 2 audit yet."),
           ("Can we pay by invoice?", "Yes, on yearly Business and custom plans.")]
    body = f'''{hero("Enterprise", "Haikuform for enterprise teams", "SAML single sign-on, SCIM user sync, audit logs, data retention rules and custom response volumes, with a named contact for onboarding.", ("Talk to us", "/contact?topic=enterprise"), ("Security", "/security"), "", crumbs=[("Enterprise", "/enterprise")])}
<section style="padding-top:0"><div class="wrap">{cards([("lock", "SAML SSO and SCIM", "Sign in with Okta, Microsoft Entra ID or Google, and sync users automatically."), ("eye", "Audit log", "Every change to forms, members and settings, with export."), ("clock", "Retention rules", "Delete responses on a schedule per form or workspace."), ("users", "Roles and permissions", "Per-member permissions and workspaces for each team."), ("globe", "Data region", "Choose where new workspaces store data."), ("shield", "Encrypted forms", "Encrypt answers so only your team can read them."), ("file", "DPA and security review", "Our DPA, subprocessor list and security questionnaire answers."), ("bolt", "Custom volumes", "Response volumes and API limits sized to your traffic.")], 4)}</div></section>
{faq_html(faq)}{cta("Let's talk about your team.", "Tell us your volumes and requirements and we'll reply within one business day.", ("Contact us", "/contact?topic=enterprise"), ("See pricing", "/pricing"))}'''
    page("/enterprise", "Enterprise Form Builder: SSO, SCIM, Audit Logs | Haikuform",
         "Haikuform for enterprise: SAML SSO, SCIM, audit logs, retention rules, encrypted forms, a DPA and custom response volumes.", body,
         crumbs=[("Enterprise", "/enterprise")], faq=faq, priority=0.7)

# ---------------------------------------------------------------- trust
def security():
    faq = [("Has Haikuform had its own SOC 2 audit?", "No. Haikuform has not completed its own SOC 2 audit. Our hosting providers, Supabase and Vercel, hold SOC 2 Type 2 attestations for their infrastructure."),
           ("Is Haikuform HIPAA compliant?", "Haikuform does not sign business associate agreements, so don't use it to collect protected health information where HIPAA applies."),
           ("How do I report a vulnerability?", f"Email <a href=\"mailto:{EMAIL}\">{EMAIL}</a> with the subject \"Security\". We reply within two business days. [Confirm: a dedicated security address.]")]
    rows = [("Hosting", "Supabase (database, storage) and Vercel (app), Sydney, Australia"), ("Encryption in transit", "TLS 1.2 or higher on every connection"),
            ("Encryption at rest", "Provider-managed encryption; integration secrets also AES-256-GCM"), ("Sign-in", "Google, magic link, two-factor, SAML SSO"),
            ("Access control", "Roles, per-member permissions, SCIM"), ("Logging", "Audit log of changes in each workspace"), ("Backups", "[Confirm: backup frequency and retention]"),
            ("Own certifications", "None yet: no SOC 2, ISO 27001, HIPAA BAA or PCI DSS of our own")]
    tbl = "".join(f"<tr><td><b>{a}</b></td><td>{b}</td></tr>" for a, b in rows)
    body = f'''{hero("Security", "Security at Haikuform, in plain words", "How Haikuform protects your forms and responses, what our providers certify, and what we don't have yet.", ("Read the DPA", "/legal/dpa"), ("Subprocessors", "/legal/subprocessors"), "", crumbs=[("Security", "/security")])}
<section style="padding-top:0"><div class="wrap narrow">{updated_line()}<div class="table-wrap" tabindex="0"><table><tbody>{tbl}</tbody></table></div>
<div class="callout"><b>What we don't claim</b>Haikuform has not completed its own SOC 2 audit and holds no ISO 27001, HIPAA or PCI certification. Card details are handled by Stripe, Razorpay or PayPal and never touch our servers.</div></div></section>
{faq_html(faq)}'''
    page("/security", "Security: Encryption, SSO and Hosting | Haikuform", "How Haikuform secures forms and responses: hosting on SOC 2 Type 2 infrastructure in Sydney, encryption, 2FA, SSO, SCIM and audit logs.",
         body, crumbs=[("Security", "/security")], faq=faq, priority=0.6)

def simple(path, crumb, title, desc, eyebrow, h1, lede, inner, faq=None, primary=None, priority=0.5, parent=None):
    crumbs = ([parent] if parent else []) + [(crumb, path)]
    body = f'''{hero(eyebrow, h1, lede, primary or ("Start free", SIGNUP), None, "", crumbs=crumbs)}
<section style="padding-top:0"><div class="wrap">{inner}</div></section>{faq_html(faq) if faq else ""}'''
    page(path, title, desc, body, crumbs=crumbs, faq=faq, priority=priority)

def trust_pages():
    simple("/trust", "Trust Centre", "Trust Centre: Security, Privacy and Compliance | Haikuform", "Everything about Haikuform security, privacy, data residency, subprocessors, accessibility and AI in one place.",
      "Trust Centre", "Haikuform Trust Centre", "One place for our security, privacy and compliance documents.",
      cards([("shield", "Security", "Hosting, encryption and access control.", "/security"), ("globe", "Data residency", "Where your data is stored.", "/data-residency"),
             ("file", "DPA", "Our data processing agreement.", "/legal/dpa"), ("layers", "Subprocessors", "Every provider we use.", "/legal/subprocessors"),
             ("lock", "Privacy policy", "What we collect and why.", "/legal/privacy"), ("clock", "Data retention", "How long we keep data.", "/legal/data-retention"),
             ("eye", "Accessibility", "How we build for everyone.", "/accessibility"), ("spark", "AI at Haikuform", "How we use AI and your data.", "/ai")], 4), primary=("Security", "/security"))
    simple("/data-residency", "Data Residency", "Data Residency: Where Haikuform Stores Data | Haikuform", "Haikuform stores data by default in Sydney, Australia, on Supabase and Vercel, with a choice of region for new workspaces on Business and Agency.",
      "Data residency", "Where does Haikuform store my data?", "By default, in Sydney, Australia. Business and Agency workspaces can choose another region when they are created.",
      f'''<div class="narrow">{updated_line()}<div class="table-wrap" tabindex="0"><table><thead><tr><th>Data</th><th>Where</th><th>Provider</th></tr></thead><tbody>
<tr><td>Forms and responses</td><td>Sydney, Australia (default)</td><td>Supabase</td></tr><tr><td>Uploaded files</td><td>Sydney, Australia (default)</td><td>Supabase Storage</td></tr>
<tr><td>App and pages</td><td>Global edge, origin in Sydney</td><td>Vercel</td></tr><tr><td>Payments</td><td>Your payment provider</td><td>Stripe, Razorpay, PayPal</td></tr>
<tr><td>Other regions</td><td>[Confirm: EU and US region locations]</td><td>Supabase and Vercel</td></tr></tbody></table></div>
<p class="muted" style="margin-top:16px">See the full list of providers on our <a href="/legal/subprocessors">subprocessors page</a>.</p></div>''', primary=("Trust Centre", "/trust"))
    simple("/accessibility", "Accessibility", "Accessibility Statement | Haikuform", "How Haikuform builds accessible forms and pages: keyboard use, screen readers, contrast, reduced motion and how to report a problem.",
      "Accessibility", "Accessibility at Haikuform", "Forms should work for everyone who fills them in.",
      f'''<div class="narrow">{updated_line()}<ul class="checks"><li>Every form works with a keyboard alone</li><li>Labels, errors and progress are announced to screen readers</li><li>Text and buttons meet WCAG 2.2 AA colour contrast</li><li>Motion stops when people turn on reduced motion</li><li>Focus is always visible</li></ul>
<p>We aim to meet WCAG 2.2 level AA. [Confirm: date of last accessibility audit and who ran it.]</p>
<p>Found a barrier? Email <a href="mailto:{EMAIL}">{EMAIL}</a> with the page and what happened, and we'll reply within five business days.</p></div>''', primary=("Contact us", "/contact"))
    simple("/ai", "AI at Haikuform", "AI at Haikuform: How We Use AI and Your Data | Haikuform", "How Haikuform uses AI for form drafting, translation and response insights, which providers we use, and how your data is handled.",
      "AI", "How Haikuform uses AI", "AI helps you draft forms and read responses. It never decides for you, and we don't train models on your data.",
      f'''<div class="narrow">{updated_line()}<h2>What the AI does</h2><ul class="checks"><li>Drafts forms from a description and edits them on request</li><li>Reviews forms for unclear wording</li><li>Asks one follow-up question when you turn it on</li><li>Translates forms</li><li>Summarises, tags and scores responses</li></ul>
<h2>Your data</h2><p>We send only what each AI feature needs to our AI provider, and we don't use your forms or responses to train AI models. Our providers don't train on it either under our agreements with them. [Confirm: provider names and retention terms, then list them on the subprocessors page.]</p>
<h2>Turning it off</h2><p>Workspace owners can turn AI features off in Settings.</p></div>''', primary=("AI form builder", "/ai-form-builder"))

# ---------------------------------------------------------------- company and resources
def company_pages():
    simple("/about", "About", "About Haikuform | Haikuform", "Haikuform is an online form builder for conversational forms, surveys and quizzes, made by AgentReady Labs Pvt Ltd in India.",
      "About", "About Haikuform", AEO,
      f'''<div class="narrow"><p class="lede">A haiku says a lot in very few words. We think forms should too: ask only what matters, one question at a time, and make every step feel light.</p>
<h2>What we believe</h2><ul class="checks"><li>Nobody should ration responses, so every plan has unlimited responses</li><li>You keep your payments, so Haikuform takes 0%</li><li>Plain words beat fine print, about pricing and security alike</li></ul>
<h2>The company</h2><p>Haikuform is made by {ENTITY}, India. Write to us at <a href="mailto:{EMAIL}">{EMAIL}</a>.</p></div>''')
    simple("/contact", "Contact", "Contact Haikuform | Haikuform", f"Contact Haikuform for sales, support, partnerships or press. Email {EMAIL} or send us a message.",
      "Contact", "Contact Haikuform", "We reply within one business day.",
      f'''<div class="split" style="align-items:start"><div>{cards([("chat", "Support", "Questions about your account or a form.", "/support"), ("bolt", "Sales", "Plans, enterprise and invoices.", "/enterprise"), ("users", "Partners", "Agencies and integrations.", "/partners"), ("file", "Press", "Media enquiries and brand assets.", "/press")], 2)}
<p style="margin-top:20px">Email: <a href="mailto:{EMAIL}">{EMAIL}</a><br>{ENTITY}, [registered address]</p></div>
<form class="card" action="/api/contact" method="post" style="display:grid;gap:14px"><label>Your email<br><input required type="email" name="email" autocomplete="email" style="width:100%;padding:12px;border:1.5px solid var(--control);border-radius:12px;font:inherit"></label>
<label>Topic<br><select name="topic" style="width:100%;padding:12px;border:1.5px solid var(--control);border-radius:12px;font:inherit"><option>Support</option><option>Sales</option><option>Enterprise</option><option>Partnerships</option><option>Press</option></select></label>
<label>Message<br><textarea required name="message" rows="5" style="width:100%;padding:12px;border:1.5px solid var(--control);border-radius:12px;font:inherit"></textarea></label><button class="btn btn-red" type="submit">Send message</button></form></div>''', primary=("Help Centre", "/help"))
    simple("/careers", "Careers", "Careers at Haikuform | Haikuform", "Work on Haikuform, the online form builder people enjoy filling in. See open roles at AgentReady Labs Pvt Ltd.",
      "Careers", "Careers at Haikuform", "We're a small team building forms people enjoy. [Add open roles, or keep this note.]",
      f'<div class="narrow"><div class="card"><h3>No open roles right now</h3><p>Send a note and a link to your work to <a href="mailto:{EMAIL}">{EMAIL}</a> with the subject "Careers".</p></div></div>', primary=("Email us", f"mailto:{EMAIL}"))
    simple("/partners", "Partners", "Partner Program for Agencies and Integrations | Haikuform", "Join the Haikuform partner program: the Agency plan for client work, referral rewards and integration partnerships.",
      "Partners", "Partner with Haikuform", "For agencies, consultants and software companies.",
      cards([("users", "Agencies", "Run forms for clients with the Agency plan: 10 client workspaces, client logins and full white-label.", "/pricing#agency"),
             ("heart", "Referrals", "[Confirm: referral reward] for each paying customer you send.", "/contact?topic=partners"),
             ("plug", "Integrations", "Build on our API and webhooks and get listed on our integrations page.", "/developers")], 3), primary=("Apply to partner", "/contact?topic=partners"))
    simple("/press", "Press", "Press and Brand Assets | Haikuform", "Haikuform press kit: company facts, logos, product screenshots and media contact.",
      "Press", "Haikuform press kit", "Facts, logos and a contact for journalists.",
      f'''<div class="narrow"><div class="table-wrap" tabindex="0"><table><tbody><tr><td><b>Product</b></td><td>{AEO}</td></tr><tr><td><b>Company</b></td><td>{ENTITY}, India</td></tr><tr><td><b>Website</b></td><td>www.haikuform.com</td></tr><tr><td><b>Press contact</b></td><td><a href="mailto:{EMAIL}">{EMAIL}</a></td></tr></tbody></table></div>
<h2>Logos</h2><div class="grid g3"><div class="card center"><img src="/assets/brand/haikuform-mark-ink.svg" alt="Haikuform mark" width="64" height="64" style="margin:0 auto"><p><a href="/assets/brand/haikuform-mark-ink.svg">Mark (SVG)</a></p></div><div class="card center"><img src="/assets/brand/haikuform-lockup-horizontal.svg" alt="Haikuform logo" width="200" height="40" style="margin:12px auto"><p><a href="/assets/brand/haikuform-lockup-horizontal.svg">Horizontal logo (SVG)</a></p></div><div class="card center" style="background:var(--ink)"><img src="/assets/brand/haikuform-lockup-horizontal-white.svg" alt="Haikuform logo, white" width="200" height="45" style="margin:12px auto"><p><a style="color:#fff" href="/assets/brand/haikuform-lockup-horizontal-white.svg">White lockup (SVG)</a></p></div></div>
<p class="muted small" style="margin-top:16px">Please keep the vermilion mark as it is and give it room to breathe.</p></div>''', primary=("Email press", f"mailto:{EMAIL}"))
    simple("/customers", "Customers", "Customer Stories | Haikuform", "Stories from teams using Haikuform for lead generation, feedback, intake and events.",
      "Customers", "Teams using Haikuform", "Real stories from customers, shared with their permission.",
      '<div class="grid g3">' + "".join('<div class="card" style="border-style:dashed"><span class="badge">[Industry]</span><h3 style="margin-top:12px">[Customer name]</h3><p>[One-line result, e.g. "doubled completed applications"], used with written permission.</p></div>' for _ in range(6)) + '</div>')
    simple("/status", "Status", "System Status | Haikuform", "Live status of the Haikuform app, forms, API and integrations, with incident history.",
      "Status", "Haikuform system status", "[Link this page to your status provider, such as Better Stack or Instatus.]",
      '<div class="narrow"><div class="table-wrap" tabindex="0"><table><tbody>' + "".join(f'<tr><td><b>{n}</b></td><td class="y">[Operational]</td></tr>' for n in ["Builder and dashboard", "Published forms", "API and webhooks", "Payments", "Email delivery", "Integrations"]) + '</tbody></table></div></div>', primary=("Contact support", "/support"))
    entries = [("December 2026", "Agency plan, client workspaces and full white-label", ["Agency plan with 10 client workspaces and client logins", "Shared brand kit and full white-label", "Slider, switch, multiselect and default values", "Open on a set date, duplicate blocking and trash", "Video or GIF on questions and media embeds", "WordPress plugin", "Help Centre"]),
               ("November 2026", "Calculator fields, flow map and Meta Conversions API", ["Calculator fields", "Visual logic flow map", "Per-question drop-off", "Meta Conversions API"]),
               ("October 2026", "420 new templates", ["420 templates in 22 categories", "Template search and categories"])]
    simple("/changelog", "Changelog", "Changelog: What's New in Haikuform | Haikuform", "Every Haikuform release: new features, improvements and fixes, newest first.",
      "Changelog", "What's new in Haikuform", "New features and fixes, newest first.",
      '<div class="narrow">' + "".join(f'<div class="card" style="margin-bottom:18px"><span class="badge new">{d}</span><h2 style="font-size:1.4rem;margin-top:12px">{h}</h2><ul class="checks">{"".join(f"<li>{x}</li>" for x in items)}</ul></div>' for d, h, items in entries) + '<p class="small muted">[Confirm the release months above against your release notes.]</p></div>')

def build():
    survey_maker(); quiz_maker(); integrations(); use_cases(); solutions(); industries(); enterprise()
    security(); trust_pages(); company_pages()
