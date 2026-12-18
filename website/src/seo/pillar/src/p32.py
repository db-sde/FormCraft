from alt import *

def build():
    sp = table(["ScoreApp plan", "Monthly billing", "Yearly billing", "Scorecards", "Responses a month"], [
        ("Free", "$0", "$0", "1", "10"),
        ("Starter", "$39 a month", "$30 a month", "3", "100"),
        ("Business", "$99 a month", "$75 a month", "10", "1,000"),
        ("Pro", "$149 a month", "$112 a month", "30", "3,000"),
    ], hl=-1, caption=f"From ScoreApp's pricing page, checked {C}. Prices in US dollars.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Allowance on cheapest paid", "Scoring and outcomes"], [
        ("<b>Haikuform</b>", "Unlimited quizzes, fair use 5,000 a month", "$15 a month yearly", "Fair use 10,000 a month", "Every plan"),
        ("ScoreApp", "1 scorecard, 10 a month", "$30 a month yearly", "100 responses, 3 scorecards", "Yes"),
        ("Interact", "100 leads, 5 quizzes", "$27 a month yearly", "500 leads", "Yes"),
        ("involve.me", "50 submissions, 1 funnel", "$29 a month yearly", "Unlimited, 3 funnels", "Yes"),
        ("Outgrow", "Forms and surveys, 100 leads", "$14 a month yearly", "Capped by plan", "Yes, on quiz plans"),
        ("Typeform", "10 a month", "$28 a month yearly", "100 responses", "Yes"),
        ("Heyflow", "No, 14-day trial", "EUR 19 a month", "50 responses", "Yes"),
    ], hl=-1, caption=f"From each company's own pricing page, checked {C}. Outgrow's quiz features depend on the plan."))

    bars = scene_bars("Cheapest plan for about 1,000 scorecard responses a month", [
        ("Heyflow Scale", 239, "EUR 239", False), ("ScoreApp Business", 75, "$75", False), ("Interact Growth", 53, "$53", False),
        ("involve.me Start", 29, "$29", False), ("Haikuform Starter", 15, "$15", True)],
        "Bar chart of the cheapest plan for about 1,000 responses a month: Heyflow EUR 239, ScoreApp $75, Interact $53, involve.me $29, Haikuform $15",
        note=f"Billed yearly, checked {C}. Interact counts leads rather than responses; Heyflow is in euros before VAT.")

    tools = "".join([
     hk(1, "Best value ScoreApp alternative", [("Free plan", "Unlimited quizzes"), ("Paid from", "$15 a month yearly"), ("Scoring", "Every plan"), ("Outcomes", "Personalised by score")],
      ["No scorecard limits and fair use of 10,000 responses a month on Starter", "Scoring, calculations, logic and outcome screens on every plan", "Bookings, so high scorers can book a call straight away", "Leads to HubSpot or Mailchimp from Starter; Sheets, Slack and webhooks on every plan"],
      ["No ready-made landing page builder around the quiz", "Results are shown on screen; build your own follow-up email or report", "Zapier and Make come after launch"],
      "you want scorecard quizzes at volume without per-scorecard limits.", HK_ABOUT, link="/quiz-maker"),
     card(2, "Interact"), card(3, "involve.me"), card(4, "Outgrow"), card(5, "Typeform", verdict="you want polished quizzes and your volume is low."),
     card(6, "Heyflow", verdict="you run scorecards from paid ads and want ad tracking built in."),
    ])

    phone = scene_phone_custom([
        q(1, "How often do you post content?", opts("Weekly", "Monthly", "Rarely", pick=1)),
        q(2, "Do you track leads by channel?", opts("Yes, in a CRM", "In a spreadsheet", "No", pick=1)),
        q(3, "Do you have an email list?", opts("Yes, over 1,000", "Under 1,000", "No", pick=1)),
        done("Your score: 58 out of 100", "Strong on content, weaker on tracking. Here are your three next steps."),
    ], "A phone showing a marketing readiness scorecard with three questions and a score of 58 out of 100",
       cap="A scorecard asks a few questions, adds up the points and shows personalised advice.")

    body = f'''
<h2>Why people look for a ScoreApp alternative</h2>
<p>ScoreApp popularised the scorecard funnel for coaches, consultants and service businesses: a short quiz about the prospect's business, a score out of 100, personalised advice and a reason to book a call. It works well. People look at alternatives mainly for allowances and price:</p>
{ul(["<b>Small allowances.</b> Starter allows 3 scorecards and 100 responses a month; a successful scorecard passes that quickly.",
     "<b>Price rises with responses.</b> 1,000 responses a month needs Business at $75 a month billed yearly, or $99 monthly.",
     "<b>The free plan is a demo.</b> One scorecard and 10 responses a month is enough to test, not to run.",
     "<b>You may need other forms too,</b> such as bookings, applications and payments, and prefer one tool for all of them.",
     "<b>Scorecard limits.</b> Agencies and consultants with several offers can run out of scorecards."])}
{figure(bars)}

<h2>ScoreApp's pricing, explained</h2>
{sp}
<p>Monthly billing costs about 30% more than yearly. For a new scorecard whose response volume you don't know yet, monthly billing gives flexibility; once it's steady, yearly saves money.</p>

<h2>ScoreApp alternatives compared</h2>
{cmp}

{how_chosen("ScoreApp", ["<b>Response or lead allowance,</b> and the cost at about 1,000 a month.",
     "<b>Scoring:</b> points per answer, categories and score bands.",
     "<b>Personalised results:</b> outcome screens and follow-up.",
     "<b>Where leads go:</b> email tools, CRMs and booking.",
     "<b>Limits on the number of quizzes or scorecards.</b>"])}

<h2>The best ScoreApp alternatives in detail</h2>
{tools}

<p>For quiz and calculator funnels beyond scorecards, see our guide to <a href="/guides/involve-me-alternatives">involve.me alternatives</a>.</p>

<h2>How a scorecard funnel works</h2>
<p>A scorecard is a short quiz that measures something your prospect cares about: marketing readiness, leadership style, financial health or website quality. It works because it gives value first: the prospect learns something about themselves, and you learn enough to start a useful conversation.</p>
{ol(["<b>A promise:</b> \"Find out how ready your business is to scale, in 3 minutes.\"",
     "<b>10 to 15 questions</b> across three to five categories, each answer worth points.",
     "<b>Contact details,</b> usually before the result, with a clear reason.",
     "<b>A score and personalised advice</b> for each category, written for low, middle and high bands.",
     "<b>A next step</b> that fits the score: a booking link for high scorers, a guide or course for others.",
     "<b>A follow-up sequence</b> that expands on the result."])}
{figure(phone)}

<h2>Scorecard ideas by business</h2>
<h3>Marketing and growth consultants</h3>
<p>\"How ready is your marketing to grow?\" with categories for strategy, content, tracking and sales hand-off. High scorers book a strategy call; low scorers get a checklist.</p>
<h3>Financial advisers and accountants</h3>
<p>\"How healthy are your business finances?\" covering cash flow, records, tax planning and forecasting. Keep questions about habits rather than amounts, so people answer comfortably.</p>
<h3>Leadership and HR coaches</h3>
<p>\"What's your leadership style?\" with outcome profiles rather than a single score, and advice for each style. See the <a href="/templates/personality-quizzes/leadership-style-quiz">leadership style quiz template</a>.</p>
<h3>Web and design agencies</h3>
<p>\"How well does your website convert?\" covering speed, clarity, calls to action and trust. Offer a free audit to high-intent scorers; see the <a href="/templates/lead-generation/free-website-audit-request-form">website audit request template</a>.</p>
<h3>Software companies</h3>
<p>\"Which plan fits your team?\" or \"How mature is your process?\", with results that recommend a plan or a starting point. The <a href="/templates/personality-quizzes/saas-plan-fit-quiz">plan fit quiz</a> is a good start.</p>

<h2>Writing scorecard questions that work</h2>
{ul(["<b>Measure behaviour, not opinions.</b> \"How often do you review your numbers?\" beats \"How good is your financial management?\"",
     "<b>Use three to five answer options</b> with clear points: 0, 5 and 10 work well.",
     "<b>Group questions into categories</b> so the result can say where someone is strong and where they're weak.",
     "<b>Keep it under 15 questions.</b> Most people will give you about three minutes.",
     "<b>Write the advice before the questions.</b> If you can't say what you'd tell someone who scores low on a category, the category isn't useful."])}

<h2>Building a scorecard in Haikuform</h2>
<p>Haikuform's scoring and outcomes are on every plan. Give each answer points, add categories with calculations, then show a different outcome screen for each score band. Logic can show a booking calendar to high scorers and a free guide to others. Leads go to HubSpot or Mailchimp from Starter, or to Google Sheets, Slack and webhooks on every plan. Start from the <a href="/templates/lead-generation/marketing-readiness-assessment-quiz">marketing readiness assessment template</a>, and see our <a href="/quiz-maker">quiz maker</a> page for timers, certificates and outcomes.</p>
{table(["ScoreApp feature", "In Haikuform", "Notes"], [
  ("Points per answer", "Scoring on every plan", ""),
  ("Category scores", "Calculations", "Add points by category"),
  ("Score bands with advice", "Outcome screens by score", "Write advice per band"),
  ("Landing page", "Use your own site or the form's welcome screen", "No separate page builder"),
  ("Personalised report", "Results on screen; follow-up by your email tool", "Send scores to Mailchimp or HubSpot from Starter"),
  ("Booking a call", "Bookings on every plan", "Show only to high scorers with logic"),
], hl=-1, caption="How ScoreApp's main features map to Haikuform.")}

<h2>Which alternative for which scorecard?</h2>
{table(["Need", "Good choice", "Why"], [
  ("High-volume scorecards on a budget", "Haikuform", "Fair use of 10,000 a month on Starter"),
  ("Personality quizzes for list building", "Interact", "Many marketing quiz templates"),
  ("Calculators as well as quizzes", "Outgrow, involve.me", "Many content types"),
  ("Scorecards from paid ads", "Heyflow, Haikuform", "Funnels and hidden fields for tracking"),
  ("A landing page and report in one tool", "ScoreApp", "Built around that format"),
  ("Design-led quizzes at low volume", "Typeform", "Polished style"),
], hl=-1, caption="Our suggestions by need.")}

<h2>ScoreApp and Haikuform side by side</h2>
{table(["", "ScoreApp", "Haikuform"], [
  ("Free plan", "1 scorecard, 10 responses a month", "Unlimited quizzes, fair use 5,000 a month"),
  ("Cheapest paid plan", "$30 a month yearly, 100 responses", "$15 a month yearly, fair use 10,000"),
  ("Scorecard limits", "3, 10 or 30 by plan", "No limit on quizzes"),
  ("Scoring and outcomes", "Yes", "Every plan"),
  ("Landing page builder", "Yes", "No"),
  ("Bookings", "Check ScoreApp's current plans", "Built in"),
  ("Other forms", "Scorecard-focused", "Forms, surveys, quizzes, bookings and payments"),
], hl=-1, caption=f"From each pricing page, checked {C}.")}

{team_advice([
  ("Coaches and consultants", "A scorecard is often your best lead source. Work out your cost per booked call on each tool at your real volume."),
  ("Agencies", "Running scorecards for several clients runs into scorecard limits. Haikuform's Agency plan has 10 client workspaces with white-label."),
  ("B2B marketers", "Send scores to your CRM so sales sees each category, and use the score in lead routing; see our guide to <a href=\"" + BASE + "/lead-qualification-questions\">lead qualification questions</a>."),
])}

{mistakes("ScoreApp", ["<b>Changing the scoring model.</b> If you compare scores over time, keep the same questions and points."])}

<h2>What a year costs at 1,000 responses a month</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("involve.me", "Start", "$348"),
  ("Interact", "Growth (2,000 leads a month)", "$636"),
  ("ScoreApp", "Business", "$900"),
  ("Heyflow", "Scale", "EUR 2,868 before VAT"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}."))}

{migrate("ScoreApp", "Export your leads and their scores, and copy each scorecard's questions, points, categories and advice text.")}

{privacy()}

<h2>When to stay with ScoreApp</h2>
<p>Stay if you value its all-in-one landing page and personalised report, your volume fits comfortably within your plan, and it's bringing in clients. The scorecard format matters more than the tool.</p>

<h2>Our verdict</h2>
<p>ScoreApp is a well-designed scorecard tool with small allowances. Haikuform is the best value alternative: scoring, outcomes, logic and bookings on every plan, no limit on the number of quizzes, and fair use of 10,000 responses a month for $15 a month billed yearly. Interact suits personality quizzes for list building, and Outgrow and involve.me suit calculators.</p>
'''
    faq = [
     ("What is the best alternative to ScoreApp?", "For most coaches and consultants, Haikuform: scoring, outcomes, logic and bookings on every plan, no quiz limit and fair use of 10,000 responses a month on its $15 Starter plan."),
     ("How much does ScoreApp cost?", f"From ScoreApp's pricing page, checked {C}: Starter $39 a month or $30 billed yearly for 3 scorecards and 100 responses; Business $99 or $75 for 10 scorecards and 1,000; Pro $149 or $112 for 30 and 3,000."),
     ("Does ScoreApp have a free plan?", "Yes, with 1 scorecard and 10 responses a month."),
     ("Can I build a scorecard quiz for free?", "Yes. Haikuform includes scoring, outcomes and logic on its free plan, with fair use of 5,000 responses a month."),
     ("What is a scorecard funnel?", "A short quiz that gives prospects a score and personalised advice in exchange for their contact details, followed by a next step such as booking a call."),
     ("How many questions should a scorecard have?", "Usually 10 to 15, grouped into three to five categories, so it takes about three minutes."),
    ]
    pillar("scoreapp-alternatives", "6 best ScoreApp alternatives in 2026 (scorecard quiz funnels) | Haikuform",
      "ScoreApp alternatives for scorecard and quiz funnels compared on allowances, price, scoring and follow-up, with prices checked December 2026.",
      "The best ScoreApp alternatives in 2026", "Scorecard quiz tools compared on what matters once your scorecard works: allowances, cost per lead, scoring and follow-up.",
      "The best ScoreApp alternative for most coaches and consultants is Haikuform: scoring, outcome screens, logic and bookings on every plan, no limit on quizzes and fair use of 10,000 responses a month for $15 a month billed yearly. Interact suits personality quizzes for list building, and Outgrow and involve.me suit calculators.",
      body, faq, kind="Comparison", items=["Haikuform", "Interact", "involve.me", "Outgrow", "Typeform", "Heyflow"],
      related=("online-quiz-makers", "heyflow-alternatives", "lead-qualification-questions", "lead-generation-form-examples"),
      lede_scene=figure(scene_funnel([("Took the scorecard", "100%", 100), ("Left contact details", "Example: 70%", 70), ("Read their advice", "Example: 55%", 55), ("Booked a call", "Example: 10%", 10)], "Illustrative scorecard funnel from quiz to booked call", note="Illustrative numbers only.")))
