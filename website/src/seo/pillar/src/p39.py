from alt import *

def build():
    cmp = hl(table(["Tool", "Free plan", "Paid from", "Responses on entry paid plan", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$39 a month yearly for Pro (cross-tabs)", "Fair use 25,000 a month on Pro", "Customer and employee surveys with analysis"),
        ("Qualtrics", "Limited free account", "$420 a month, yearly", "1,000 shared", "Enterprise experience research"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month yearly", "15,000 a year", "Well-known general surveys"),
        ("QuestionPro", "200 responses per survey", "$99 per user a month yearly", "25,000 a year", "Formal research on a smaller budget"),
        ("Alchemer", "None, 7-day trial", "$315 per user a year", "75,000 a year", "Complex logic and reporting"),
        ("Typeform", "10 a month", "$28 a month yearly", "100 a month", "Polished, short surveys"),
        ("Formbricks", "Free to self-host", "On request", "Your own hosting", "In-app product surveys"),
        ("Survio", "100 a month", "EUR 15 a month", "1,000 a month", "Simple surveys in Europe"),
        ("Microsoft Forms", "Free", "Included in Microsoft 365", "5,000,000 per form, work accounts", "Internal surveys"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}. Allowances use each vendor's own terms: per month, per year or per survey."))

    bars = scene_bars("Entry price to buy online, per year", [
        ("Qualtrics Strategic Research", 5040, "$5,040", False), ("QuestionPro Advanced (1 user)", 1188, "$1,188", False),
        ("Haikuform Pro", 468, "$468", True), ("SurveyMonkey Advantage", 468, "$468", False), ("Alchemer Collaborator", 315, "$315", False)],
        "Bar chart of yearly entry prices: Qualtrics $5,040, QuestionPro $1,188, Haikuform Pro $468, SurveyMonkey $468, Alchemer Collaborator $315 per user",
        note=f"Checked {C}. Plans differ in responses and features; Alchemer's price is per user.")

    xt = scene_responses("Customer survey, Q4", cap="Survey results in Haikuform: charts per question, with cross-tabs and significance tests on Pro.")

    tools = "".join([
     hk(1, "Best value Qualtrics alternative for business surveys", [("Free plan", "Fair use 5,000 a month"), ("Analysis plan", "Pro, $39 a month yearly"), ("Cross-tabs", "With significance tests on Pro"), ("Users", "3 seats from Starter")],
      ["Cross-tabs with significance tests, A/B tests and AI insights on Pro", "NPS, CSAT, matrix and ranking questions on every plan", "Recurring and anonymous surveys, duplicate blocking, AI translation", "About a tenth of Qualtrics' online price"],
      ["No research panels or advanced methods such as conjoint", "No own SOC 2 report yet", "Not built for enterprise experience programmes"],
      "you run customer or employee surveys and want proper analysis without an enterprise contract.", HK_ABOUT),
     card(2, "SurveyMonkey"), card(3, "QuestionPro"), card(4, "Alchemer"), card(5, "Typeform"),
     card(6, "Formbricks"), card(7, "Survio"), card(8, "Microsoft Forms"),
    ])

    body = f'''
<h2>Why people look for a Qualtrics alternative</h2>
<p>Qualtrics is the enterprise standard for experience management and academic research. It's powerful, and it's priced and sold for large organisations. Teams look elsewhere when:</p>
{ul(["<b>The price is out of reach.</b> The only plan sold online, Strategic Research, is $420 a month billed yearly, or $5,040 a year.",
     "<b>Response allowances are small for the price.</b> That plan includes 1,000 responses shared across users.",
     "<b>Everything else is by quote,</b> with annual contracts and sales calls.",
     "<b>A university licence ends</b> when a student graduates or a researcher moves on.",
     "<b>The platform is more than they need.</b> Many teams want good surveys and clear analysis, not a full experience programme."])}
{figure(bars)}

<h2>Qualtrics pricing, explained</h2>
{table(["Qualtrics option", "Price", "What you get"], [
  ("Free account", "Free", "A limited account; Qualtrics' limits page didn't load when we checked"),
  ("Strategic Research", "$420 a month, billed yearly ($5,040)", "1,000 responses shared, unlimited users"),
  ("Enterprise and experience management", "By quote", "Customer, employee and product experience platforms"),
], hl=-1, caption=f"From Qualtrics' online store, checked {C}.")}
<p>Many people first use Qualtrics through a university or employer licence and only see the price when they need their own. At $5,040 a year for 1,000 responses, each response costs about $5 before any extras. For most business surveys, that's far more than needed.</p>

<h2>Qualtrics alternatives compared</h2>
{cmp}

{how_chosen("Qualtrics", ["<b>Analysis:</b> cross-tabs, filters, significance tests and exports.",
     "<b>Survey question types:</b> NPS, CSAT, matrix, ranking and open text.",
     "<b>Logic and distribution:</b> branching, quotas, anonymous links and recurring surveys.",
     "<b>Price per year</b> and response allowances.",
     "<b>Research features:</b> panels, advanced methods and compliance for formal research."])}

<h2>The best Qualtrics alternatives in detail</h2>
{tools}

<h2>Analysis: what you keep and what you lose</h2>
<p>The main reason people stay on Qualtrics is analysis. Before switching, list what you actually use in reports:</p>
{table(["Analysis feature", "Qualtrics", "Haikuform Pro", "SurveyMonkey", "QuestionPro"], [
  ("Charts per question", "Yes", "Yes", "Yes", "Yes"),
  ("Filters and segments", "Yes", "Yes", "Yes", "Yes"),
  ("Cross-tabs", "Yes", "Yes", "Check plan", "Yes"),
  ("Significance tests", "Yes", "Yes", "Check plan", "Check plan"),
  ("Text analysis", "Advanced", "AI insights", "Check plan", "Check plan"),
  ("Advanced methods such as conjoint and MaxDiff", "Yes", "No", "Check plan", "Research Suite"),
  ("Export to spreadsheet", "Yes", "Yes", "Yes", "Yes"),
], hl=2, caption=f"From each company's pages, checked {C}. 'Check plan' means the pages we read didn't make it clear.")}
<p>If your reports are charts, segments, cross-tabs and a few significance tests, a lighter tool will cover them. If you run conjoint studies, MaxDiff or large tracking programmes with dashboards for many stakeholders, stay with a research platform such as Qualtrics, QuestionPro or Alchemer.</p>
{figure(xt)}

<p>Two other research platforms often come up beside Qualtrics. Our guides to <a href="/guides/alchemer-alternatives">Alchemer alternatives</a> and <a href="/guides/questionpro-alternatives">QuestionPro alternatives</a> compare their prices and the tools that cost less.</p>

<h2>Example: what a year of customer surveys costs</h2>
<p>Illustrative example. A software company sends an NPS survey after onboarding and a short satisfaction survey every quarter. It expects about 6,000 responses a year, with five people looking at results.</p>
{hl(table(["Tool", "Plan that fits", "Yearly cost", "Notes"], [
  ("<b>Haikuform</b>", "Pro", "$468", "Fair use 25,000 a month; cross-tabs and significance tests"),
  ("SurveyMonkey", "Advantage Annual", "$468", "15,000 responses a year; check seats for five people"),
  ("QuestionPro", "Advanced, 1 user", "$1,188 per user", "25,000 a year; five users cost more"),
  ("Alchemer", "Collaborator", "$315 per user", "75,000 a year; per-user pricing"),
  ("Qualtrics", "Strategic Research", "$5,040 plus extra responses", "1,000 responses included"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes and add-ons not included."))}
<p>The point isn't the exact figures, which change, but the shape: for a few thousand responses a year, Qualtrics' online plan is several times the price of alternatives that cover the same analysis. Ask Qualtrics for a quote if your volume is far higher, as enterprise pricing can differ.</p>

<p>If customer satisfaction is what you measure, our free <a href="/tools/csat-calculator">CSAT calculator</a> works out your score from the number of answers at each rating.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Customer satisfaction and NPS", "Haikuform, SurveyMonkey", "NPS and CSAT built in, clear reporting"),
  ("Employee engagement surveys", "Haikuform, Microsoft Forms", "Anonymous and recurring surveys"),
  ("Academic research after a licence ends", "QuestionPro, Alchemer", "Research features at a lower price"),
  ("Complex branching studies", "Alchemer", "Deep logic"),
  ("In-app product feedback", "Formbricks", "Surveys inside your product"),
  ("Short, branded customer surveys", "Haikuform, Typeform", "One question at a time"),
  ("Large experience programmes", "Qualtrics", "Built for this"),
], hl=-1, caption="Our suggestions by job.")}

<h2>For students and academic researchers</h2>
<p>Many students lose Qualtrics access when they graduate, or work at institutions without a licence. Some practical points:</p>
{ul(["<b>Check your ethics approval.</b> Your approved protocol may name the survey tool or require data to stay in a certain country.",
     "<b>Check data location.</b> Haikuform is hosted in Sydney; other tools store data in the United States or Europe.",
     "<b>Plan for anonymity.</b> Use anonymous links and avoid collecting names or emails you don't need.",
     "<b>Export early.</b> Download your Qualtrics data and survey file before access ends.",
     "<b>Free plans can be enough</b> for a thesis: Haikuform's free plan allows fair use of 5,000 responses a month."])}

<p>Before you close a survey, check whether you have enough responses with our free <a href="/tools/margin-of-error-calculator">margin of error calculator</a>.</p>

<h2>Employee surveys without Qualtrics</h2>
<p>Employee engagement is one of Qualtrics' biggest uses. For a small or mid-sized company, a lighter tool often covers it:</p>
{ol(["<b>Use anonymous responses</b> so people answer honestly, and say so at the start.",
     "<b>Keep it short:</b> 10 to 20 questions, mostly scales, with one or two open questions.",
     "<b>Repeat on a schedule,</b> such as quarterly, so you can see change over time. Haikuform supports recurring surveys.",
     "<b>Report by team only above a minimum size,</b> so small teams can't be identified.",
     "<b>Share results and actions</b> with staff, or response rates fall next time."])}
<p>Haikuform's <a href="/templates/employee-engagement">employee engagement templates</a> are a good starting point.</p>

<p>For feedback on one person from their manager, peers and team, use our <a href="/360-feedback-form">360 feedback form template</a>.</p>

<h2>Qualtrics and Haikuform side by side</h2>
{table(["", "Qualtrics Strategic Research", "Haikuform Pro"], [
  ("Price", "$420 a month, billed yearly", "$39 a month, billed yearly"),
  ("Responses", "1,000 shared", "Fair use 25,000 a month"),
  ("Users", "Unlimited", "3 seats from Starter"),
  ("Cross-tabs and significance tests", "Yes", "Yes"),
  ("A/B tests", "Check plan", "Yes"),
  ("Advanced research methods", "Yes", "No"),
  ("Panels", "Sold separately", "No"),
  ("Payments, quizzes, bookings", "Not the focus", "Yes"),
  ("Own SOC 2 report", "Check Qualtrics' trust pages", "Not yet; hosted on SOC 2 Type 2 infrastructure"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

{team_advice([
  ("Customer experience teams", "If you mostly run NPS, CSAT and post-purchase surveys, a lighter tool with good segments and cross-tabs is usually enough."),
  ("HR and people teams", "Anonymous, recurring surveys and team-level reporting cover most engagement work. Check data location against your policies."),
  ("Market researchers", "If you buy panel responses or run advanced methods, compare QuestionPro and Alchemer before leaving the research platform category."),
  ("Product teams", "For in-app feedback, look at Formbricks; for email and website surveys, a form builder with logic works well."),
])}

{mistakes("Qualtrics", ["<b>Losing the survey design.</b> Export the survey file and your data before your licence ends.",
     "<b>Changing questions mid-tracker.</b> If you compare results over time, keep question wording identical in the new tool."])}

{migrate("Qualtrics", "Download responses as a spreadsheet and keep a copy of the survey questions, including scale labels.",
   ["<b>Rebuild scales exactly,</b> with the same labels and number of points, so old and new results stay comparable."])}

{privacy()}

<h2>When to stay with Qualtrics</h2>
<p>Stay if you run organisation-wide experience programmes, need advanced research methods or panels, or your institution already pays for a licence. Qualtrics is the right tool for that scale. The alternatives here are for teams who need good surveys and solid analysis, not an enterprise platform.</p>

<h2>Our verdict</h2>
<p>Qualtrics is excellent and expensive. For business surveys with real analysis, Haikuform Pro offers cross-tabs, significance tests, A/B tests and AI insights for about a tenth of Qualtrics' online price, and the free plan covers many surveys on its own. SurveyMonkey is the familiar choice, QuestionPro and Alchemer suit formal research on a smaller budget, and Formbricks suits in-app surveys.</p>
'''
    faq = [
     ("What is the best alternative to Qualtrics?", "For business surveys with analysis, Haikuform: cross-tabs with significance tests on Pro at $39 a month yearly, and a free plan. For formal research, QuestionPro and Alchemer."),
     ("How much does Qualtrics cost?", f"Qualtrics' online store, checked {C}, lists Strategic Research at $420 a month billed yearly ($5,040) for 1,000 responses shared across unlimited users. Other plans are by quote."),
     ("Is there a free alternative to Qualtrics?", "Yes. Haikuform's free plan allows fair use of 5,000 responses a month with NPS, matrix and ranking questions. QuestionPro's free plan allows 200 responses per survey."),
     ("What can I use after my university Qualtrics licence ends?", "Export your survey and data first. Then QuestionPro, Alchemer or Haikuform's free plan can cover most thesis and small research surveys; check your ethics approval."),
     ("Does Haikuform have cross-tabs like Qualtrics?", "Yes. Haikuform Pro includes cross-tabs with significance tests, A/B tests and AI insights. It doesn't offer panels or advanced methods such as conjoint."),
     ("Is SurveyMonkey cheaper than Qualtrics?", f"Yes. SurveyMonkey's Advantage Annual plan is $39 a month billed yearly for 15,000 responses a year, checked {C}."),
    ]
    pillar("qualtrics-alternatives", "8 best Qualtrics alternatives in 2026 (free and cheaper) | Haikuform",
      "Qualtrics alternatives compared on price, analysis, research features and free plans, with prices checked December 2026.",
      "The best Qualtrics alternatives in 2026", "Qualtrics is built for enterprise research, and priced that way. These alternatives cover business surveys and smaller research for far less.",
      "The best Qualtrics alternative for business surveys is Haikuform: cross-tabs with significance tests, A/B tests and AI insights on Pro at $39 a month billed yearly, against Qualtrics' $420 a month online plan. For formal research on a smaller budget, look at QuestionPro or Alchemer. Stay with Qualtrics for panels, advanced methods and enterprise experience programmes.",
      body, faq, kind="Comparison", items=["Haikuform", "SurveyMonkey", "QuestionPro", "Alchemer", "Typeform", "Formbricks", "Survio", "Microsoft Forms"],
      related=("surveymonkey-alternatives", "survio-alternatives", "typeform-alternatives", "microsoft-forms-alternatives"),
      lede_scene=figure(bars))
