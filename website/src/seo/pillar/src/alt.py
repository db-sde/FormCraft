# Shared tool profiles and sections for the second batch of pillar pages (p21..p42).
# Every price comes from research/prices.md (vendor pages, checked 11-12 Dec 2026).
from common import *
import re

C = PRICES_CHECKED

# name: (about, default best-for badge, facts, pros, cons, default verdict, link)
T = {
 "Google Forms": ("Google Forms is free with a Google account and sends answers straight to Google Sheets. It's quick for simple forms, but it has no built-in payments, file uploads need respondents to sign in to Google, and design options are limited.",
   "Best free option for simple forms", [("Cost", "Free"), ("Responses", "No stated cap"), ("Payments", "Add-on only"), ("Data", "Google Sheets")],
   ["Free and familiar", "Live link to Google Sheets"], ["No native payments", "File uploads need a Google sign-in", "Plain design"],
   "your forms are simple and everyone already uses Google.", "/compare/google-forms"),
 "Microsoft Forms": ("Microsoft Forms comes with Microsoft 365 and links to Excel. Work and school accounts can collect up to 5,000,000 responses per form, but free personal accounts are capped at 200 per form, and design, logic and payments are basic or missing.",
   "Best for Microsoft 365 teams", [("Cost", "Included in 365"), ("Responses", "200 free, 5,000,000 work"), ("Payments", "No"), ("Data", "Excel")],
   ["Already paid for in many workplaces", "Simple and safe for staff"], ["Basic design and logic", "No payments"],
   "your forms are internal and you live in Microsoft 365.", f"{BASE}/microsoft-forms-alternatives"),
 "Tally": ("Tally's free plan has unlimited forms and submissions within fair use, and you build by typing, like a document. Pro is $24 a month billed monthly. It's fast and generous, with simpler reporting and fewer workflow tools than heavier builders.",
   "Best generous free plan", [("Free plan", "Unlimited, fair use"), ("Paid from", "$24 a month, monthly"), ("Builder", "Doc-style"), ("Payments", "Stripe")],
   ["Very generous free plan", "Fast to build"], ["Branding removal and some features need Pro", "Basic reporting"],
   "you want unlimited free responses and a quick, typed builder.", "/compare/tally"),
 "Typeform": ("Typeform made one-question-at-a-time forms popular and its forms look polished. Pricing is by response: the free plan allows 10 responses a month, Basic allows 100 for $28 a month billed yearly and Plus allows 1,000 for $56.",
   "Best for polished design", [("Free plan", "10 responses a month"), ("Paid from", "$28 a month yearly"), ("Style", "One at a time"), ("Responses", "100 on Basic")],
   ["Polished, well-known design", "Strong integrations"], ["Response caps rise quickly", "Free plan is a trial in practice"],
   "design matters most and your volume is low.", "/compare/typeform"),
 "Jotform": ("Jotform has a huge template library, many widgets, payments, PDFs and approvals. Its free plan allows 5 forms and 100 submissions a month, and Bronze costs $34 a month billed yearly for 25 forms and 1,000 submissions.",
   "Best for template variety", [("Free plan", "5 forms, 100 a month"), ("Paid from", "$34 a month yearly"), ("Templates", "Very large library"), ("Payments", "Many gateways")],
   ["Templates for almost everything", "Payments, PDFs and approvals"], ["Low free limits", "Busy builder and form caps"],
   "you want a template for every situation and don't mind form limits.", "/compare/jotform"),
 "Fillout": ("Fillout's free plan allows unlimited forms and 1,000 responses a month, and it connects closely to Airtable, Notion and HubSpot. Paid plans start at $15 a month billed yearly.",
   "Best for Airtable and Notion users", [("Free plan", "1,000 responses a month"), ("Paid from", "$15 a month yearly"), ("Seats", "Unlimited"), ("Strength", "Database sync")],
   ["Generous free plan with unlimited seats", "Deep Airtable and Notion links"], ["Response caps on each plan", "Some features only on higher plans"],
   "your data lives in Airtable or Notion.", f"{BASE}/fillout-alternatives"),
 "Paperform": ("Paperform builds forms that look like web pages, with payments, calculations and bookings. Its free plan allows 30 submissions a month; Pro is $49 a month billed yearly ($59 monthly) and Business is $124.",
   "Best for page-like forms", [("Free plan", "30 a month"), ("Paid from", "$49 a month yearly"), ("Style", "Page-like"), ("Payments", "Yes")],
   ["Forms that read like landing pages", "Payments and calculations"], ["Small free plan", "Expensive next to rivals"],
   "you want a form that doubles as a landing page.", f"{BASE}/paperform-alternatives"),
 "Cognito Forms": ("Cognito Forms is strong on calculations, repeating sections and payments. Its free plan allows 100 entries a month; Pro is $19 a month billed yearly ($24 monthly) and Team is $49.",
   "Best for calculations and repeating sections", [("Free plan", "100 entries a month"), ("Paid from", "$19 a month yearly"), ("Calculations", "Strong"), ("Payments", "Yes")],
   ["Powerful calculations and repeating sections", "Fair entry-level price"], ["Plain form style", "Entry caps by plan"],
   "you build long, calculated forms such as orders and registrations.", f"{BASE}/cognito-forms-alternatives"),
 "Zoho Forms": ("Zoho Forms suits teams on Zoho CRM. Its free plan allows 1 user, 3 forms and 500 submissions a month. Capterra lists paid plans from $12 a month; Zoho's own page didn't show prices when we checked.",
   "Best for Zoho users", [("Free plan", "3 forms, 500 a month"), ("Paid from", "About $12 a month (listing)"), ("Users", "1 free"), ("CRM", "Zoho")],
   ["Works closely with Zoho CRM", "Offline mobile forms"], ["Free plan has only 3 forms", "Prices hard to find"],
   "you already run your business on Zoho.", f"{BASE}/zoho-forms-alternatives"),
 "Formstack": ("Formstack targets workflows: forms, documents and e-signatures. There's no free plan; the Forms plan is $83 a month paid annually for 1 user, 25 forms and 1,000 submissions per form, after a 14-day trial.",
   "Best for regulated workflows", [("Free plan", "No, 14-day trial"), ("Paid from", "$83 a month yearly"), ("Users", "1 on Forms"), ("Forms", "25")],
   ["Documents, signatures and workflow add-ons", "Long track record with large organisations"], ["No free plan", "Expensive per user"],
   "you need form-to-document workflows and have the budget.", f"{BASE}/formstack-alternatives"),
 "Wufoo": ("Wufoo is one of the oldest online form builders and is owned by SurveyMonkey. Its free plan allows 5 forms and 100 entries a month; Starter is $16.25 a month billed yearly, and payments start on Professional at $33.25.",
   "Best for simple legacy forms", [("Free plan", "5 forms, 100 a month"), ("Paid from", "$16.25 a month yearly"), ("Payments", "From Professional"), ("Owner", "SurveyMonkey")],
   ["Simple and reliable", "Long-standing product"], ["Dated design", "Low limits for the price"],
   "your forms are simple and already work.", f"{BASE}/wufoo-alternatives"),
 "Heyflow": ("Heyflow builds multi-step lead funnels with tracking for paid ads. Prices are in euros: Starter is EUR 19 a month for 50 responses, Growth is EUR 89 for 250 and Scale is EUR 239 for 1,000, with a 14-day trial.",
   "Best for ad-driven lead funnels", [("Free plan", "No, 14-day trial"), ("Paid from", "EUR 19 a month"), ("Responses", "50 on Starter"), ("Focus", "Lead funnels")],
   ["Built for paid-ad funnels and tracking", "A/B tests on Scale"], ["Low response allowances", "Branding removal from Growth"],
   "you run paid ads and want a funnel tool with tracking built in.", f"{BASE}/heyflow-alternatives"),
 "involve.me": ("involve.me builds quizzes, calculators and funnels. Its free plan allows 50 submissions a month and 1 live funnel; Start is $29 a month billed yearly ($49 monthly) with unlimited submissions and 3 funnels.",
   "Best for quiz and calculator funnels", [("Free plan", "50 a month, 1 funnel"), ("Paid from", "$29 a month yearly"), ("Submissions", "Unlimited on paid"), ("Funnels", "3 on Start")],
   ["Quizzes, calculators and payments in one", "Unlimited submissions on paid plans"], ["Funnel limits per plan", "More setup than a plain form"],
   "you want quizzes and calculators that feed your CRM."),
 "Interact": ("Interact is a quiz maker built for lead generation. The free plan allows up to 100 leads a month and 5 quizzes; Lite is $27 a month paid annually for 500 leads, Growth is $53 for 2,000 and Pro is $125 for 8,000.",
   "Best for personality quiz funnels", [("Free plan", "100 leads, 5 quizzes"), ("Paid from", "$27 a month yearly"), ("Leads", "500 on Lite"), ("Focus", "Lead quizzes")],
   ["Many quiz templates for marketers", "Email tool integrations"], ["Priced by leads", "Quizzes only"],
   "personality quizzes are the heart of your list building."),
 "Outgrow": ("Outgrow makes quizzes, calculators, assessments and chatbots. A free plan covers forms and surveys with 100 leads a month; Freelancer Limited is $14 a month billed yearly and Essentials is $95.",
   "Best for calculators and assessments", [("Free plan", "Forms and surveys only"), ("Paid from", "$14 a month yearly"), ("Content types", "Up to 9"), ("Leads", "Capped by plan")],
   ["Calculators, assessments and recommendations", "Many content types"], ["Content types gated by plan", "Lead caps"],
   "you want interactive calculators as well as quizzes."),
 "ScoreApp": ("ScoreApp builds scorecard quizzes with their own landing pages and personalised results. The free plan allows 1 scorecard and 10 responses a month; Starter is $30 a month billed yearly ($39 monthly) for 100 responses and Business is $75 ($99) for 1,000.",
   "Best for scorecard funnels", [("Free plan", "1 scorecard, 10 a month"), ("Paid from", "$30 a month yearly"), ("Responses", "100 on Starter"), ("Scorecards", "3 on Starter")],
   ["Landing page, quiz and personalised results in one", "Made for coaches and consultants"], ["Small response allowances", "Scorecard limits on each plan"],
   "you sell expertise and want a scorecard with a personalised report.", f"{BASE}/scoreapp-alternatives"),
 "SurveyMonkey": ("SurveyMonkey is the best-known survey tool. Its free Basic plan is limited to 10 questions per survey; Advantage Annual is $39 a month billed yearly with 15,000 responses a year.",
   "Best-known survey brand", [("Free plan", "10 questions per survey"), ("Paid from", "$39 a month yearly"), ("Responses", "15,000 a year"), ("Panel", "Yes")],
   ["Audience panel and benchmarks", "Trusted by research teams"], ["Small free plan", "Per-response overage charges"],
   "you need its panel or benchmarks.", f"{BASE}/surveymonkey-alternatives"),
 "QuestionPro": ("QuestionPro is a research platform. The free Essentials plan allows 200 responses per survey for one user; Advanced is $99 per user a month billed yearly with 25,000 responses a year.",
   "Best research platform on a budget", [("Free plan", "200 per survey"), ("Paid from", "$99 per user a month"), ("Responses", "25,000 a year"), ("Focus", "Research")],
   ["Deep research features", "Usable free plan"], ["Expensive per user"],
   "you run formal research and want a lower bill than an enterprise suite."),
 "Alchemer": ("Alchemer, formerly SurveyGizmo, has deep logic and reporting. There's no free plan, only a 7-day trial; Collaborator is $315 per user a year with 75,000 responses a year.",
   "Best for complex survey logic", [("Free plan", "No, 7-day trial"), ("Paid from", "$315 per user a year"), ("Responses", "75,000 a year"), ("Focus", "Research")],
   ["Very flexible logic and reporting", "High response allowances"], ["No free plan", "Steeper learning curve"],
   "you need complex research logic without an enterprise contract."),
 "Survio": ("Survio is a simple survey tool from the Czech Republic with 19 question types. The free plan allows 100 responses a month; Mini is EUR 15 a month for 1,000 and Standard is EUR 28 for 5,000.",
   "Best simple European survey tool", [("Free plan", "100 a month"), ("Paid from", "EUR 15 a month"), ("Question types", "19"), ("Exports", "From Mini")],
   ["Simple to use", "Unlimited surveys on every plan"], ["Exports and logic need a paid plan", "Few question types"],
   "you want very simple surveys and prefer a European company.", f"{BASE}/survio-alternatives"),
 "Qualtrics": ("Qualtrics is the enterprise standard for experience research. The only plan sold online is Strategic Research at $420 a month ($5,040 billed annually) for 1,000 responses shared across users; everything else is by quote.",
   "Best for enterprise research", [("Free plan", "Limited free account"), ("Online plan", "$420 a month, yearly"), ("Responses", "1,000 shared"), ("Other plans", "By quote")],
   ["The deepest research and analytics", "Trusted by universities and enterprises"], ["Very expensive", "Sales-led contracts"],
   "you run large research programmes with dedicated analysts.", f"{BASE}/qualtrics-alternatives"),
 "Notion Forms": ("Notion Forms are free on every Notion plan and save answers to a Notion database. Plus ($10 a seat a month) lets you remove Notion branding, and conditional logic needs Business or Enterprise.",
   "Best inside a Notion workspace", [("Cost", "On all Notion plans"), ("Logic", "Business and Enterprise"), ("Branding removal", "Plus, $10 a seat"), ("Data", "Notion database")],
   ["Answers land in the database you already use", "Free on every plan"], ["Logic only on Business", "No payments"],
   "the form is simple and the data belongs in Notion.", f"{BASE}/notion-forms-alternatives"),
 "Airtable Forms": ("Airtable Forms save answers straight into an Airtable base. Conditional fields work on all plans, conditional groups need Business, and a base can hold up to 50 forms. Team is $20 a seat a month billed yearly.",
   "Best inside an Airtable base", [("Cost", "On all Airtable plans"), ("Forms", "Up to 50 per base"), ("Logo", "Team plan and up"), ("Payments", "No")],
   ["Data lands in your base with no sync", "Conditional fields on all plans"], ["Limited design", "No payments"],
   "the form only needs to feed an Airtable base.", f"{BASE}/airtable-forms-alternatives"),
 "Youform": ("Youform is a newer Typeform-style builder with a free plan that allows unlimited forms and responses. Pro is $20 a month billed yearly.",
   "Best young Typeform-style tool", [("Free plan", "Unlimited"), ("Paid from", "$20 a month yearly"), ("Style", "One at a time"), ("Age", "Newer product")],
   ["Generous free plan", "Clean conversational style"], ["Younger product with fewer integrations"],
   "you want Typeform's style on a tight budget.", "/compare/youform"),
 "Formbricks": ("Formbricks is open source. The Community Edition is free to self-host under the AGPLv3 licence, and it's strongest for in-app and website surveys. Paid plans are priced on request.",
   "Best open-source option", [("Licence", "AGPLv3"), ("Hosting", "Self-hosted free"), ("Focus", "In-app surveys"), ("Paid", "On request")],
   ["Full control of your data"], ["Needs a developer to host"],
   "you want surveys inside your own product and can host them."),
 "Riddle": ("Riddle is a quiz maker used by publishers and brands. Capterra lists plans from $59 a month (Essential) to $749 (Enterprise); there's no free plan listed there.",
   "Best for publishers", [("Paid from", "$59 a month (listing)"), ("Focus", "Publisher quizzes"), ("Lead forms", "Yes"), ("Embeds", "Yes")],
   ["Strong for media sites and embeds"], ["Expensive for small teams"], "you publish quizzes on a busy content site."),
 "FlexiQuiz": ("FlexiQuiz focuses on tests and training. Essentials is $17 a month for 500 responses, Premium is $25 for 2,000 and Enterprise is $60 for 25,000, with unlimited quizzes.",
   "Best for online tests", [("Paid from", "$17 a month"), ("Responses", "500 on Essentials"), ("Quizzes", "Unlimited"), ("Focus", "Tests and training")],
   ["Timers, question banks and certificates", "Simple pricing"], ["Plain design for marketing quizzes"], "you run graded tests or staff training."),
 "ProProfs Quiz Maker": ("ProProfs Quiz Maker is aimed at training and education. A free plan allows 12 questions; the Business plan is listed at $19.99 a month and teachers pay $4 a month.",
   "Best for teachers and trainers", [("Free plan", "12 questions"), ("Business", "$19.99 a month (listing)"), ("Teachers", "$4 a month"), ("Focus", "Training")],
   ["Question bank and proctoring options"], ["Free plan is tiny", "Dated look"], "you run classroom or compliance tests."),
}

def _first(text):
    """First sentence of a rival profile: the full profile is shared by many pages, so cards show only its opening line unless a page writes its own."""
    m = re.match(r"(.+?[.!?])(\s|$)", text or "")
    return m.group(1) if m else (text or "")

def card(rank, name, best=None, verdict=None, pros=None, cons=None, facts=None, about=None, link="__d"):
    a, b, f, p, c, v, l = (list(T[name]) + [None])[:7]
    return tool(rank, name, best or b, facts or f, pros or p, cons or c, verdict or v, link=(l if link == "__d" else link), about=about or _first(a))

def hk(rank, best, facts, pros, cons, verdict, about, link="/form-builder"):
    return tool(rank, "Haikuform", best, facts, pros, cons, verdict, us=True, link=link, about=about)

# Short on purpose: each page's facts, pros, cons and verdict carry the specifics. Pages rewritten after the
# 13 December sameness review pass their own text instead.
HK_ABOUT = "Haikuform builds forms that ask one question at a time or show a classic page, with a free plan that already covers logic, payments and bookings."

def hl(tbl):
    return tbl.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)

def how_chosen(rival, criteria, note=""):
    return f'''<h2>How we chose these tools</h2>
<p>For each tool we read its own pricing and help pages ({C}) and weighed what matters when you leave {rival}:</p>
{ol(criteria)}
<p>Haikuform is ours; its card lists what it can't do.{(" " + note) if note else ""}</p>'''

_WATCH = []

def mistakes(rival, more=()):
    """Collects the page's own switching pitfalls; migrate() prints them. Generic pitfalls live on the switching checklist."""
    _WATCH[:] = list(more)
    return ""

SWITCH_LINK = '<a href="/guides/best-online-form-builders#how-to-switch-form-builders">switching checklist</a>'

def migrate(rival, export_note, extra=()):
    steps_ = [f"<b>Export your data from {rival}</b> before your plan ends. {export_note}"] + list(extra)
    out = f"<h2>How to move from {rival} to Haikuform</h2>" + ol(steps_)
    if _WATCH:
        out += f"<p>What catches people out when they leave {rival}:</p>" + ul(_WATCH)
        _WATCH[:] = []
    out += f"<p>Testing, reconnecting integrations and swapping old links are covered in our {SWITCH_LINK}.</p>"
    return out

def privacy(extra=""):
    if not extra:
        return ""
    return f'''<h2>Privacy and security</h2>
<p>{extra} For comparison, Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2 (Haikuform has no SOC 2 report of its own yet), and Business plans add SAML single sign-on, SCIM and an audit log.</p>'''

def team_advice(rows):
    return "<h2>Advice for different teams</h2>" + "".join(f"<h3>{a}</h3><p>{b}</p>" for a, b in rows)
