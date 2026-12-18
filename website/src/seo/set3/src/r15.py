from ycommon import *

def build():
    sp = table(["SmartSurvey plan", "Monthly", "Billed yearly", "Responses", "Users"], [
        ("Basic", "Free", "Free", "100 a month, 15 questions per survey", "1"),
        ("Advanced", "GBP 90", "GBP 70 a month (GBP 840)", "2,000 a month or 30,000 a year", "Check plan"),
        ("Growth", "GBP 125 per user", "GBP 100 per user (GBP 1,200)", "4,000 a month or 90,000 a year", "Per user"),
        ("Scale", "Custom", "Custom", "Custom", "Custom"),
    ], hl=-1, caption=f"From SmartSurvey's pricing page, checked {C}. Prices exclude VAT. Advanced and Growth come with a 14-day trial; the free plan has no email invitations.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Company base", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Data in Sydney", "Surveys plus forms and payments"),
        ("SmartSurvey", "100 a month, 15 questions", "GBP 70 a month yearly", "UK", "UK public sector and charities"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month yearly (US price)", "US", "A familiar brand"),
        ("Microsoft Forms", "Included in 365", "Included in 365", "Microsoft", "Internal surveys"),
        ("Google Forms", "Free", "Free", "Google", "Quick free surveys"),
        ("Typeform", "10 a month", "$28 a month yearly (US price)", "Spain", "Polished surveys"),
        ("QuestionPro", "200 per survey", "$99 per user a month yearly", "US", "Formal research"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Prices in dollars are as listed on US pages; UK prices may differ."))

    bars = scene_bars("Free responses a month", [
        ("Haikuform", 5000, "5,000 (fair use)", True), ("SmartSurvey", 100, "100", False), ("Typeform", 10, "10", False)],
        "Bar chart of free monthly responses: Haikuform 5,000 fair use, SmartSurvey 100, Typeform 10",
        note=f"Checked {C}. Google Forms doesn't set a monthly number; Microsoft Forms caps free personal accounts at 200 per form.")

    res = scene_phone_custom([
        q(1, "How satisfied are you with the bin collection service?", opts("Very satisfied", "Satisfied", "Dissatisfied", pick=1)),
        q(2, "Which ward do you live in?", opts("Northgate", "Riverside", "Hillfield", pick=1)),
        q(3, "Anything else we should know?", field("Recycling is often missed on Fridays")),
        done("Thank you", "Your views will be reported to the council in March."),
    ], "A council residents' survey on a phone", "A residents' survey in Haikuform, clear on a phone and quick to answer.")

    tools = "".join([
     hk(1, "Best SmartSurvey alternative with a bigger free plan", [("Free plan", "Fair use 5,000 a month"), ("Questions", "No per-survey cap"), ("Paid from", "$15 a month yearly"), ("Data", "Sydney")],
      ["50 times SmartSurvey's free monthly responses, within fair use", "No limit on questions per survey", "Mobile-friendly layouts and many languages" + NEW, "Payments, bookings and quizzes too"],
      ["Data is stored in Australia, not the UK", "Prices in US dollars", "No UK public sector frameworks"],
      "you want more free responses and questions, and UK data location isn't a requirement.", HK_ABOUT),
     card(2, "SurveyMonkey"), card(3, "Microsoft Forms"), card(4, "Google Forms"), card(5, "Typeform"), card(6, "QuestionPro"),
    ])

    body = f'''
<h2>Why people look for a SmartSurvey alternative</h2>
<p>SmartSurvey is a UK survey company used widely by councils, NHS bodies, universities and charities. Being a UK supplier is a big reason people choose it. People look for alternatives when:</p>
{ul(["<b>The free plan is small:</b> 100 responses a month and 15 questions per survey.",
     "<b>No email invitations</b> on the free plan.",
     "<b>The jump to paid</b> is GBP 70 a month billed yearly, or GBP 90 monthly, before VAT.",
     "<b>Growth is priced per user,</b> at GBP 100 a month per user billed yearly.",
     "<b>They need more than surveys,</b> such as bookings or payments."])}
{figure(bars)}

<h2>SmartSurvey pricing, explained</h2>
{sp}
<p>Remember VAT: a UK organisation that can't reclaim it pays 20% on top. For a public survey with a few hundred responses, Advanced is the realistic starting point.</p>
{HK_PLANS}

<h2>A note on UK data and public sector rules</h2>
<p>Many SmartSurvey customers need data held in the UK, or a supplier on a public sector framework. If that applies to you, check each alternative's data location and contracts first. Haikuform stores data in Sydney, Australia, so it won't meet a UK-only rule. Microsoft Forms may suit if your organisation's Microsoft 365 tenant already meets your data rules. Always ask your data protection officer before you move a survey that collects personal details.</p>

<h2>SmartSurvey alternatives compared</h2>
{cmp}

{how_chosen("SmartSurvey", ["<b>Free responses</b> and questions per survey.",
     "<b>Price in pounds,</b> including VAT where it applies.",
     "<b>Data location</b> and where support is based.",
     "<b>Accessibility</b> for public surveys.",
     "<b>Email invitations</b> and reminders."])}

<h2>The best SmartSurvey alternatives in detail</h2>
{tools}

<h2>Survey features compared</h2>
{table(["Feature", "SmartSurvey", "Haikuform"], [
  ("Questions per survey, free", "15", "No limit"),
  ("Responses a month, free", "100", "Fair use 5,000"),
  ("Email invitations", "Paid plans", "Confirmation and custom emails; 500 a month free"),
  ("Branching logic", "Yes", "Yes"),
  ("Many languages", "Yes", "Yes, with AI translation" + NEW),
  ("Data location", "UK company; check its terms", "Sydney, Australia"),
  ("Payments and bookings", "No", "Yes"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
{figure(res)}

<p>If you are also looking at SurveyHero, see our guide to <a href="/guides/surveyhero-alternatives">SurveyHero alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Council and NHS consultations", "SmartSurvey, Microsoft Forms", "UK data and existing contracts"),
  ("Charity supporter surveys", "Haikuform", "Bigger free plan, donations through payments"),
  ("Customer feedback for small businesses", "Haikuform", "NPS, AI summaries and integrations"),
  ("University student surveys", "Microsoft Forms, Google Forms", "Often already licensed"),
  ("Branded marketing surveys", "Typeform, Haikuform", "One question at a time"),
  ("Formal research", "QuestionPro", "Research features"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Tips for public consultations</h2>
{ol(["<b>Write in plain English</b> and explain any proposal before asking about it.",
     "<b>Check accessibility:</b> labels on every question, good contrast, works with a keyboard.",
     "<b>Offer other formats</b> such as paper or phone for people who can't use the web.",
     "<b>Ask for postcode area or ward,</b> not a full address, unless you need it.",
     "<b>Say how results will be used</b> and when people will hear back."])}
<p>Our <a href="/guides/survey-questions">survey questions guide</a> covers wording, and the <a href="/tools/margin-of-error-calculator">margin of error calculator</a> helps you report results honestly.</p>

{privacy("UK organisations should check UK GDPR rules on international transfers before using any supplier that stores data outside the UK.")}

{team_advice([
  ("Councils and public bodies", "If your rules require UK hosting or a framework supplier, stay with SmartSurvey or use Microsoft Forms in your own tenant."),
  ("Charities", "A large free plan helps small budgets. Haikuform can take donations on the same form."),
  ("Small businesses", "Customer surveys rarely need UK hosting; compare free allowances."),
  ("Universities", "Check what your institution already licenses before paying."),
])}

{mistakes("SmartSurvey", ["<b>Skipping the data protection check.</b> Ask your DPO before moving a survey abroad.",
     "<b>Changing wording on tracked surveys.</b> Keep questions identical for year-on-year comparisons."])}

{migrate("SmartSurvey", "Export responses to Excel or CSV from each survey on a plan that allows exports.")}

<h2>When to stay with SmartSurvey</h2>
<p>Stay if you need UK data hosting, a public sector framework supplier, UK-based support or email invitations to large contact lists.</p>

<h2>Our verdict</h2>
<p>SmartSurvey is a solid UK choice for public bodies, but its free plan is small. If UK hosting isn't required, Haikuform is the best alternative: fair use of 5,000 responses a month free with no limit on questions. Microsoft Forms suits organisations on Microsoft 365, SurveyMonkey suits teams that want a well-known name and Typeform suits branded surveys.</p>
'''
    faq = [
     ("What is the best alternative to SmartSurvey?", "If UK hosting isn't required, Haikuform: fair use of 5,000 responses a month free with no limit on questions. If it is, Microsoft Forms in your own tenant, or stay with SmartSurvey."),
     ("Is SmartSurvey free?", f"There's a free Basic plan with 100 responses a month and 15 questions per survey, without email invitations (checked {C})."),
     ("How much does SmartSurvey cost?", "Advanced is GBP 70 a month billed yearly or GBP 90 monthly; Growth is GBP 100 per user a month billed yearly or GBP 125 monthly. Prices exclude VAT."),
     ("Where is SmartSurvey data stored?", "SmartSurvey is a UK company. Check its current terms and data processing agreement for where data is stored."),
     ("Is Haikuform data stored in the UK?", "No. Haikuform is hosted in Sydney, Australia, on Supabase and Vercel."),
     ("Which SmartSurvey alternative is free?", "Haikuform, Google Forms and Microsoft Forms all have free options with more responses than SmartSurvey's 100 a month."),
    ]
    alt_page("smartsurvey-alternatives", "6 best SmartSurvey alternatives in 2026 (UK and free options) | Haikuform",
      "SmartSurvey alternatives compared on free responses, prices in pounds, data location and features, checked December 2026.",
      "The best SmartSurvey alternatives in 2026", "SmartSurvey is a trusted UK survey tool with a small free plan. These alternatives give you more, if UK hosting isn't a must.",
      "If UK data hosting isn't required, the best SmartSurvey alternative is Haikuform: fair use of 5,000 responses a month free and no limit on questions per survey. Microsoft Forms suits organisations on Microsoft 365, SurveyMonkey suits teams that want a familiar name, and Typeform suits branded surveys. Councils and NHS bodies that need UK hosting should stay with SmartSurvey.",
      body, faq, items=["Haikuform", "SurveyMonkey", "Microsoft Forms", "Google Forms", "Typeform", "QuestionPro"],
      related=("surveymonkey-alternatives", "survio-alternatives", "microsoft-forms-alternatives", f"{BASE}/limesurvey-alternatives"),
      lede_scene=figure(res))
