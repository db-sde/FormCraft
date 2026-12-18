from ycommon import *

def build():
    qp = table(["QuestionPro plan", "Price", "Responses", "Users"], [
        ("Essentials", "Free", "200 per survey", "1"),
        ("Advanced", "$99 per user a month, billed yearly", "25,000 a year", "Per user"),
        ("Team", "$83 per user a month, billed yearly", "100,000 a year", "5 or more"),
        ("Research Suite", "On request", "On request", "On request"),
    ], hl=-1, caption=f"From QuestionPro's pricing page, checked {C}.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Question types", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "30", "Everyday surveys plus forms and payments"),
        ("QuestionPro", "200 per survey", "$99 per user a month yearly", "30 on free", "Formal research"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month yearly", "Wide set", "A familiar brand"),
        ("Alchemer", "No, 7-day trial", "$315 per user a year", "Wide set", "Deep logic and reporting"),
        ("Qualtrics", "Limited free account", "$420 a month, yearly", "Wide set", "Enterprise research"),
        ("Google Forms", "Free", "Free", "Around 12", "Quick free surveys"),
        ("LimeSurvey", "Self-host free", "$39 a month (cloud)", "Wide set", "Open-source research"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. 'Wide set' means the vendor lists many types without a count we could confirm."))

    bars = scene_bars("Yearly cost for one person", [
        ("Haikuform Free", 0, "$0", True), ("Haikuform Pro", 468, "$468", True), ("SurveyMonkey Advantage", 468, "$468", False), ("QuestionPro Advanced", 1188, "$1,188", False)],
        "Bar chart of yearly cost for one person: Haikuform Free $0, Haikuform Pro $468, SurveyMonkey Advantage $468, QuestionPro Advanced $1,188",
        note=f"Checked {C}. Haikuform Pro includes 10 seats; QuestionPro Advanced is per user.")

    survey = scene_phone_custom([
        q(1, "How often do you use the product?", opts("Daily", "Weekly", "Monthly", pick=1)),
        q(2, "Rank these features by importance", opts("1. Reports", "2. Exports", "3. Alerts", pick=0)),
        q(3, "How likely are you to recommend us?", opts("0 to 6", "7 or 8", "9 or 10", pick=2)),
        done("Thank you", "Your answers help us decide what to build next."),
    ], "A product survey on a phone with frequency, ranking and NPS questions", "A product survey in Haikuform with ranking and NPS.")

    tools = "".join([
     hk(1, "Best QuestionPro alternative for small teams", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Question types", "30"), ("Seats", "10 on Pro")],
      ["Free responses counted per month, not per survey", "Matrix, ranking, NPS, Likert-style scales and sliders", "Cross-tabs and significance tests on Pro" + NEW, "AI summaries, tags and sentiment for open answers"],
      ["No research panels or conjoint analysis", "No offline survey kiosk app for research teams", "Hosted in Sydney"],
      "you want solid surveys and analysis without per-user research pricing.", HK_ABOUT),
     card(2, "SurveyMonkey"), card(3, "Alchemer"), card(4, "Qualtrics"), card(5, "Google Forms"), card(6, "LimeSurvey"), card(7, "Typeform"),
    ])

    body = f'''
<h2>Why people look for a QuestionPro alternative</h2>
<p>QuestionPro is a full research platform, with advanced logic, conjoint and MaxDiff analysis, panels and a long list of question types. Students use its free plan and research teams use its paid suites. People look for alternatives when:</p>
{ul(["<b>The jump from free to paid is steep.</b> Advanced is $99 per user a month, billed yearly, so $1,188 a year for one person.",
     "<b>Free responses run out per survey.</b> Essentials allows 200 responses per survey, which a public survey can pass in a day.",
     "<b>It's priced per user.</b> A team of five on Advanced costs nearly $6,000 a year.",
     "<b>They don't need research tools.</b> Customer feedback and event surveys rarely need conjoint or panels.",
     "<b>The interface is dense.</b> Occasional users find it slow to learn."])}
{figure(bars)}

<h2>QuestionPro pricing, explained</h2>
{qp}
<p>The Team plan works out cheaper per user ($83) but needs five or more users. The free Essentials plan is generous on question types, with 30 available, and fine for a class project of under 200 people. Beyond that, the price rises quickly.</p>
{HK_PLANS}

<h2>QuestionPro alternatives compared</h2>
{cmp}

{how_chosen("QuestionPro", ["<b>Free allowance:</b> per survey, per month or per year.",
     "<b>Question types</b> for research: matrix, ranking, Likert scales and NPS.",
     "<b>Analysis:</b> filters, cross-tabs and exports to SPSS or Excel.",
     "<b>Price for one person and for five.</b>",
     "<b>Ease of use</b> for people who survey a few times a year."])}

<h2>The best QuestionPro alternatives in detail</h2>
{tools}

<h2>Research features: what moves and what doesn't</h2>
{table(["Feature", "QuestionPro", "Haikuform"], [
  ("Matrix and ranking questions", "Yes", "Yes"),
  ("Likert-style scales", "Yes", "Yes, opinion scale and matrix"),
  ("Branching and piping", "Yes", "Yes, piping" + NEW),
  ("Randomised options", "Yes", "Check the question settings"),
  ("Cross-tabs", "Yes", "Pro" + NEW),
  ("Conjoint and MaxDiff", "Yes, research plans", "No"),
  ("Research panels", "Yes", "No"),
  ("Exports", "Excel, SPSS and more", "CSV, Excel and PDF"),
  ("Payments, quizzes and bookings", "No", "Yes"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
{figure(survey)}
<p>If your study uses agree-to-disagree statements, our glossary entry on the <a href="/glossary/likert-scale">Likert scale</a> explains how to word and report them.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Student thesis surveys", "Haikuform, Google Forms", "Free, with enough responses for most samples"),
  ("Customer feedback and NPS", "Haikuform", "NPS, CSAT, AI summaries and integrations"),
  ("Conjoint, MaxDiff and panels", "QuestionPro, Qualtrics", "Specialist research methods"),
  ("Research teams wanting open source", "LimeSurvey", "Self-hosting and deep logic"),
  ("Branded surveys for marketing", "Typeform, Haikuform", "One question at a time"),
  ("A familiar name for stakeholders", "SurveyMonkey", "Widely recognised"),
], hl=-1, caption="Our suggestions by job.")}

<h2>For students and academics</h2>
<p>Many people searching for QuestionPro alternatives are students whose free survey hit 200 responses. Before you switch tools in the middle of a study, check with your supervisor: changing tools can change how questions look, and your ethics approval may name the tool or the data location. For a new study, work out your sample with the <a href="/tools/sample-size-calculator">sample size calculator</a> and choose a tool whose free allowance covers it. Haikuform's free plan allows fair use of 5,000 responses a month, but it's hosted in Sydney, so check your ethics rules on data location.</p>

<h2>Tips for better research surveys</h2>
{ol(["<b>Pilot with five people</b> and watch where they hesitate.",
     "<b>Avoid leading wording</b> such as 'How much did you enjoy...'.",
     "<b>Keep scales balanced,</b> with as many positive as negative options.",
     "<b>Put sensitive questions late,</b> after people have warmed up.",
     "<b>Record where each response came from</b> with hidden fields, so you can compare groups.",
     "<b>Report the margin of error</b> with your results; our <a href=\"/tools/margin-of-error-calculator\">margin of error calculator</a> does it in seconds."])}

{privacy()}

{team_advice([
  ("Market research agencies", "If clients buy conjoint or panel samples, keep QuestionPro or move to Qualtrics. Use a lighter tool for screeners and feedback."),
  ("Product teams", "Recurring surveys" + NEW + " and NPS with AI-tagged reasons usually beat a full research suite for day-to-day feedback."),
  ("HR teams", "Anonymous pulse surveys matter more than statistics. Report only on groups of five or more people."),
  ("Universities", "Check whether your institution already licenses a survey tool before you pay for one."),
])}

{mistakes("QuestionPro", ["<b>Changing tools mid-study.</b> Finish a wave in the tool you started with.",
     "<b>Losing variable names.</b> Keep a codebook so exports from both tools line up."])}

{migrate("QuestionPro", "QuestionPro exports responses to Excel, CSV and SPSS from the analytics area.",
   ["<b>Keep question wording identical</b> for anything you compare over time."])}

<h2>When to stay with QuestionPro</h2>
<p>Stay if you run conjoint, MaxDiff or panel studies, need SPSS exports or research-grade statistics, or your university already pays for a licence.</p>

<h2>Our verdict</h2>
<p>QuestionPro is a strong research platform, but per-user pricing and a per-survey free limit push many people away. Haikuform is the best alternative for everyday surveys: fair use of 5,000 responses a month free, 30 question types and cross-tabs on Pro. SurveyMonkey suits teams that want a known brand, Alchemer and Qualtrics suit formal research, and LimeSurvey suits people who want open source.</p>
'''
    faq = [
     ("What is the best alternative to QuestionPro?", "For everyday surveys, Haikuform: fair use of 5,000 responses a month free and 30 question types. For conjoint, MaxDiff or panels, Qualtrics or Alchemer."),
     ("Is QuestionPro free?", f"QuestionPro's Essentials plan is free for 1 user with 200 responses per survey and 30 question types (checked {C})."),
     ("How much does QuestionPro cost?", "Advanced is $99 per user a month billed yearly, with 25,000 responses a year. Team is $83 per user a month for five or more users, with 100,000 responses a year. Research Suite is on request."),
     ("What happens when my QuestionPro survey reaches 200 responses?", "The free plan allows 200 responses per survey. Check QuestionPro's help pages for what happens to later responses, and upgrade or close the survey before you reach the limit."),
     ("Which QuestionPro alternative is best for students?", "Haikuform or Google Forms for most theses. Check your ethics approval for rules on data location before you choose."),
     ("Can I export QuestionPro data to another tool?", "Yes. Export responses to Excel, CSV or SPSS and keep a codebook of question names so old and new data line up."),
    ]
    alt_page("questionpro-alternatives", "7 best QuestionPro alternatives in 2026 (free and paid) | Haikuform",
      "QuestionPro alternatives compared on free responses, research features, analysis and price, checked December 2026.",
      "The best QuestionPro alternatives in 2026", "QuestionPro is a full research platform with per-user prices. These alternatives cost less for everyday surveys.",
      "The best QuestionPro alternative for everyday surveys is Haikuform: fair use of 5,000 responses a month free against QuestionPro's 200 per survey, 30 question types and cross-tabs on Pro. Keep QuestionPro or move to Qualtrics for conjoint, MaxDiff and panels. SurveyMonkey suits teams that want a known name and LimeSurvey suits open-source fans.",
      body, faq, items=["Haikuform", "SurveyMonkey", "Alchemer", "Qualtrics", "Google Forms", "LimeSurvey", "Typeform"],
      related=(f"{BASE}/alchemer-alternatives", "qualtrics-alternatives", "surveymonkey-alternatives", f"{BASE}/limesurvey-alternatives"),
      lede_scene=figure(survey))
