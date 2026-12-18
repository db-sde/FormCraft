from ycommon import *

def build():
    ap = table(["Alchemer plan", "Price", "Responses a year", "Users"], [
        ("Collaborator", "$55 per user a month, or $315 per user a year", "75,000", "Per user"),
        ("Professional", "$165 a month, or $1,075 a year", "100,000", "Up to 3"),
        ("Full Access", "$275 a month, or $1,895 a year", "125,000", "Check with Alchemer"),
        ("Enterprise and research plans", "By quote", "By quote", "By quote"),
    ], hl=-1, caption=f"From Alchemer's plans page, checked {C}. There's no free plan; the trial lasts 7 days.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Analysis", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Cross-tabs and significance tests on Pro" + NEW, "Surveys plus forms, quizzes and payments"),
        ("QuestionPro", "200 responses per survey", "$99 per user a month yearly", "Research-grade", "Academic and market research"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month yearly", "Benchmarks and panels", "A familiar survey brand"),
        ("Qualtrics", "Limited free account", "$420 a month, yearly", "Enterprise research", "Large research teams"),
        ("Typeform", "10 a month", "$28 a month yearly", "Basic", "Polished one-at-a-time surveys"),
        ("Google Forms", "Free", "Free", "Basic charts", "Quick internal surveys"),
        ("Formbricks", "Self-host free", "On request", "In-app focus", "Surveys inside your own product"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Cheapest way to start, per year", [
        ("Haikuform Free", 0, "$0", True), ("Haikuform Starter", 180, "$180", True), ("Alchemer Collaborator", 315, "$315 per user", False), ("Alchemer Professional", 1075, "$1,075", False)],
        "Bar chart of starting yearly prices: Haikuform Free $0, Starter $180, Alchemer Collaborator $315 per user, Alchemer Professional $1,075",
        note=f"List prices checked {C}. Alchemer has no free plan.")

    phone = scene_phone_custom([
        q(1, "How satisfied are you with our onboarding?", opts("Very satisfied", "Satisfied", "Unsatisfied", pick=1)),
        q(2, "Which part took longest?", opts("Importing data", "Inviting the team", "Setting up reports", pick=0)),
        q(3, "You said importing data took longest. What would have helped?", field("A step-by-step guide")),
        done("Thanks, that helps", "We read every answer."),
    ], "A customer survey on a phone where question 3 repeats the answer from question 2", "Branching and piping in Haikuform: question 3 picks up the answer to question 2.")

    tools = "".join([
     hk(1, "Best Alchemer alternative with a free plan", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Question types", "30"), ("Analysis", "Cross-tabs on Pro" + NEW)],
      ["A free plan with branching, scoring and piping" + NEW, "Matrix, ranking, NPS and recurring surveys" + NEW, "Cross-tabs and significance tests on Pro" + NEW, "Forms, quizzes, payments and bookings in the same tool"],
      ["No research panels or sample buying", "No built-in statistical tests beyond cross-tabs", "Hosted in Sydney, not the US or EU"],
      "you run customer, employee or market surveys and don't need a full research suite.", HK_ABOUT),
     card(2, "QuestionPro"), card(3, "SurveyMonkey"), card(4, "Qualtrics"), card(5, "Typeform"), card(6, "Google Forms"), card(7, "Formbricks"),
    ])

    body = f'''
<h2>Why people look for an Alchemer alternative</h2>
<p>Alchemer, known as SurveyGizmo until 2020, is a serious survey and research platform. Its logic, quotas, piping and reports are deep, and many research teams rely on it. People start looking elsewhere for a handful of reasons:</p>
{ul(["<b>No free plan.</b> You get a 7-day trial, then you pay.",
     "<b>Per-user pricing.</b> Collaborator is $315 per user a year, so a team of five pays $1,575 before it sends a survey.",
     "<b>More than they need.</b> A customer feedback survey or an event poll doesn't need research quotas and weighting.",
     "<b>A busy builder.</b> Power comes with many menus, and occasional users forget where things are.",
     "<b>Surveys only.</b> If you also take orders, run quizzes or book calls, you'll need a second tool."])}
{figure(bars)}

<h2>Alchemer pricing, explained</h2>
{ap}
<p>The response allowances are generous: even Collaborator includes 75,000 responses a year. Price, not volume, is usually the sticking point. A solo researcher pays $315 a year at the least, and the Professional plan, which most teams compare against, is $1,075 a year for up to 3 users. Compare that with Haikuform's plans:</p>
{HK_PLANS}

<h2>Alchemer alternatives compared</h2>
{cmp}

{how_chosen("Alchemer", ["<b>Survey logic:</b> branching, piping and hidden values.",
     "<b>Analysis:</b> filters, cross-tabs and exports.",
     "<b>Price for one person and for a team of five.</b>",
     "<b>Free plan or trial length.</b>",
     "<b>Question types</b> such as matrix, ranking and NPS."])}

<h2>The best Alchemer alternatives in detail</h2>
{tools}

<h2>Survey features side by side</h2>
{table(["Feature", "Alchemer", "Haikuform", "Notes"], [
  ("Branching and skip logic", "Yes", "Yes, every plan", "Both read rules as if-then statements."),
  ("Piping earlier answers", "Yes", "Yes" + NEW, "Repeats an answer inside a later question."),
  ("Hidden values from the link", "Yes", "Yes, hidden fields, UTM and prefill", "Useful for customer IDs and campaigns."),
  ("Matrix, ranking and NPS", "Yes", "Yes", ""),
  ("Quotas and weighting", "Yes, research plans", "No", "Alchemer is stronger for formal sampling."),
  ("Cross-tabs", "Yes", "Pro" + NEW, ""),
  ("Recurring surveys", "Check plan", "Yes" + NEW, "Sends the same survey on a schedule."),
  ("AI summaries of open answers", "Check plan", "Yes", "Haikuform tags themes and reads sentiment."),
  ("Payments, quizzes and bookings", "No", "Yes, every plan", ""),
  ("Free plan", "No, 7-day trial", "Yes, fair use 5,000 a month", ""),
], hl=-1, caption=f"From each company's pages, checked {C}. 'Check plan' means Alchemer lists it but we couldn't confirm which plan includes it.")}
{figure(phone)}
<p>Piping is one of the features people miss most when they leave a research tool. Our glossary explains <a href="/glossary/answer-piping">answer piping</a> and when it helps.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Customer satisfaction and NPS", "Haikuform", "NPS, CSAT and a free plan with room to grow"),
  ("Academic research and theses", "QuestionPro, Haikuform", "Free allowances and exports"),
  ("Large market research projects", "Qualtrics, QuestionPro", "Panels, quotas and advanced statistics"),
  ("Employee pulse surveys", "Haikuform, Google Forms", "Recurring, anonymous and cheap"),
  ("In-app product feedback", "Formbricks", "Built for surveys inside software"),
  ("A familiar brand for stakeholders", "SurveyMonkey", "Widely known"),
], hl=-1, caption="Our suggestions by job.")}

<h2>What you give up when you leave Alchemer</h2>
<p>Be honest about this before you switch. Alchemer has research features most form builders don't:</p>
{ul(["<b>Quotas</b> that close a survey for a group once it has enough answers.",
     "<b>Weighting</b> to adjust results so they match a population.",
     "<b>Advanced statistics</b> such as driver analysis and TURF on research plans.",
     "<b>Panel access</b> to buy responses from people you don't know."])}
<p>If you use these every month, move to QuestionPro or Qualtrics, or stay. If you mostly send feedback surveys to your own customers or staff, you're paying for tools you don't use, and a form builder with good survey features will do the job for far less.</p>

<h2>Tips for better surveys in any tool</h2>
{ol(["<b>Write the decision first.</b> Know what you'll do differently depending on the answers.",
     "<b>Keep customer surveys under ten questions</b> and say how long it'll take.",
     "<b>Use one scale throughout</b> so results are easy to compare.",
     "<b>Follow every score with a 'why'</b> question.",
     "<b>Pass customer IDs as hidden fields</b> rather than asking people who they are.",
     "<b>Test on a phone</b> before you send the link.",
     "<b>Check the sample size</b> before you trust a small change."])}
<p>Two free tools help: the <a href="/tools/sample-size-calculator">sample size calculator</a> and the <a href="/tools/margin-of-error-calculator">margin of error calculator</a>. Our guide to <a href="/guides/survey-questions">survey questions</a> covers wording.</p>

{privacy()}

{team_advice([
  ("Research agencies", "If clients pay for quotas, weighting and panels, Alchemer, QuestionPro or Qualtrics remain the right tools. Use a form builder for screeners and client feedback."),
  ("Customer success teams", "NPS and CSAT after each milestone need logic and integrations, not research statistics. Haikuform's free plan covers most teams."),
  ("HR teams", "Anonymous, recurring pulse surveys matter most. Report only on groups big enough that people can't be identified."),
  ("Universities", "Check your ethics approval for rules on where data is stored before you choose any tool."),
])}

{mistakes("Alchemer", ["<b>Losing question IDs.</b> If you track results over time, keep a list of old question wording so new results compare fairly.",
     "<b>Forgetting scheduled surveys.</b> Turn off Alchemer's recurring sends before the new tool starts, or people get two."])}

{migrate("Alchemer", "Alchemer exports responses to CSV and Excel, and survey files you can keep for reference.",
   ["<b>Recreate hidden values</b> as Haikuform hidden fields, so customer IDs and campaigns still arrive with each response."])}

<h2>When to stay with Alchemer</h2>
<p>Stay if you use quotas, weighting or advanced statistics, if a client contract names Alchemer, or if your team has built many reports you'd have to rebuild. The cost is fair for that work.</p>

<h2>Our verdict</h2>
<p>Alchemer is a strong research tool priced for research teams. If your surveys are customer, staff or event feedback, Haikuform is the best alternative: a free plan with branching and piping, cross-tabs on Pro and forms, quizzes and payments in the same place. QuestionPro and Qualtrics suit formal research, SurveyMonkey suits teams that want a familiar name, and Google Forms suits quick internal polls.</p>
'''
    faq = [
     ("What is the best alternative to Alchemer?", "For customer and staff surveys, Haikuform: a free plan with fair use of 5,000 responses a month, branching, piping and 30 question types. For formal research with quotas and panels, QuestionPro or Qualtrics."),
     ("Does Alchemer have a free plan?", f"No. When we checked ({C}) Alchemer offered a 7-day trial and no free plan."),
     ("How much does Alchemer cost?", "Collaborator is $315 per user a year ($55 a month monthly), Professional is $1,075 a year ($165 monthly) for up to 3 users, and Full Access is $1,895 a year ($275 monthly). Research plans are by quote."),
     ("Is Alchemer the same as SurveyGizmo?", "Yes. SurveyGizmo renamed itself Alchemer in 2020."),
     ("Which Alchemer alternative is best for academic research?", "QuestionPro has a free plan of 200 responses per survey and research features. Haikuform suits student surveys that need logic and a bigger free allowance. Check your ethics rules on data location first."),
     ("Can I move my Alchemer surveys to another tool?", "You can export responses to CSV or Excel. Surveys themselves need rebuilding; a template and a list of your question wording make it quick."),
    ]
    alt_page("alchemer-alternatives", "7 best Alchemer alternatives in 2026 (with free plans) | Haikuform",
      "Alchemer alternatives compared on price, free plans, survey logic and analysis, checked December 2026.",
      "The best Alchemer alternatives in 2026", "Alchemer is a deep research tool with no free plan and per-user prices. These alternatives cost less and cover most everyday surveys.",
      "The best Alchemer alternative for most teams is Haikuform: a free plan with fair use of 5,000 responses a month, branching, piping and 30 question types, with cross-tabs on Pro. QuestionPro and Qualtrics suit formal research with quotas and panels, SurveyMonkey suits teams that want a well-known name, and Google Forms suits quick internal polls.",
      body, faq, items=["Haikuform", "QuestionPro", "SurveyMonkey", "Qualtrics", "Typeform", "Google Forms", "Formbricks"],
      related=(f"{BASE}/questionpro-alternatives", "qualtrics-alternatives", "surveymonkey-alternatives", f"{BASE}/limesurvey-alternatives"),
      lede_scene=figure(phone))
