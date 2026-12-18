from ycommon import *

def build():
    lp = table(["LimeSurvey option", "Price", "Responses", "Admins"], [
        ("Community Edition", "Free to download; you pay for hosting", "Your server's limits", "Your choice"),
        ("Cloud Basic", "$39 a month, billed monthly", "1,000 a month", "1"),
        ("Cloud Expert", "$432 a year", "10,000 a year", "3"),
        ("Cloud Business", "$769 a year", "50,000 a year", "5 to 10"),
        ("Cloud Corporate", "On request", "On request", "On request"),
    ], hl=-1, caption=f"From LimeSurvey's pricing page, checked {C}. Checkout is in euros, so the dollar figures may vary. A free cloud plan exists, but its limits weren't shown on the page.")

    cmp = hl(table(["Tool", "Hosting", "Free option", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted", "Fair use 5,000 a month", "$15 a month yearly", "Modern surveys without servers"),
        ("LimeSurvey", "Self-host or cloud", "Community Edition", "$39 a month (cloud)", "Open-source research"),
        ("Formbricks", "Self-host or cloud", "Community Edition", "On request", "In-app surveys"),
        ("Google Forms", "Hosted", "Free", "Free", "Quick free surveys"),
        ("SurveyMonkey", "Hosted", "10 questions per survey", "$39 a month yearly", "A familiar brand"),
        ("QuestionPro", "Hosted", "200 per survey", "$99 per user a month yearly", "Formal research"),
        ("Typeform", "Hosted", "10 a month", "$28 a month yearly", "Polished surveys"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Hours a month spent on upkeep (illustrative)", [
        ("Hosted tool", 0, "None for you", True), ("LimeSurvey Cloud", 1, "Little", False), ("LimeSurvey self-hosted", 6, "Updates, backups, security", False)],
        "Illustration of upkeep: a hosted tool needs none from you, LimeSurvey Cloud little, self-hosted LimeSurvey needs updates, backups and security work",
        note="Illustrative only. Self-hosting time depends on your server and skills.")

    survey = scene_phone_custom([
        q(1, "Which year of study are you in?", opts("First", "Second", "Third", "Postgraduate", pick=1)),
        q(2, "How much do you agree: 'Lectures are recorded often enough'", opts("Strongly agree", "Agree", "Disagree", "Strongly disagree", pick=2)),
        q(3, "What one change would help most?", field("Recordings for every lecture")),
        done("Thanks for taking part", "Results will be shared at the end of term."),
    ], "A student survey on a phone with a Likert-style question", "A student survey in Haikuform, clean on a phone with no theme work.")

    tools = "".join([
     hk(1, "Best hosted LimeSurvey alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Hosting", "Managed for you"), ("Analysis", "Cross-tabs on Pro" + NEW)],
      ["No server, updates or backups to manage", "Modern one-question-at-a-time or classic layouts on phones", "Branching, piping" + NEW + ", matrix, ranking and NPS", "AI summaries of open answers"],
      ["Not open source and can't be self-hosted", "Fewer advanced research options such as quotas", "Hosted in Sydney"],
      "you like LimeSurvey's power but not the upkeep or the dated look.",
      "Haikuform gives you most of the survey logic LimeSurvey users rely on (branching, matrix and ranking questions, NPS) without a server to patch. The trade is control: you can't self-host it or read its code, and it has no quotas."),
     card(2, "Formbricks", about="Formbricks is the closest match if open source is the reason you chose LimeSurvey. You can self-host the Community Edition under AGPLv3, but it is built for short surveys inside apps and websites rather than long questionnaires.",
          verdict="you want open source and self-hosting, and your surveys are short ones shown inside a product."),
     card(3, "Google Forms", about="Google Forms is what many departments fall back to when a LimeSurvey server is retired. It is free and quick, but it has no quotas, no piping and plain question types, so it suits course feedback more than research instruments.",
          verdict="you need a quick, free survey and your institution already uses Google accounts."),
     card(4, "SurveyMonkey", about="SurveyMonkey is hosted and familiar to respondents, and it can buy you a panel. For LimeSurvey users the catch is the free plan's 10 question limit, which rules out most academic questionnaires.",
          verdict="you need to buy respondents from a panel as well as run the survey."),
     card(5, "QuestionPro", about="QuestionPro is the nearest hosted match to LimeSurvey's research depth, with advanced logic and analysis. Its free plan allows 200 responses per survey, and paid plans are priced per user, so costs grow with the size of the team.",
          verdict="you run formal research that needs advanced analysis and a hosted tool is allowed."),
     card(6, "Typeform", about="Typeform makes surveys look good on phones, which can lift response rates from students and the public. Pricing by response makes it costly for large samples, and its research features are lighter than LimeSurvey's.",
          verdict="you run small surveys where a polished look matters more than research features."),
    ])

    body = f'''
<h2>Why people look for a LimeSurvey alternative</h2>
<p>LimeSurvey is the best-known open-source survey tool. Universities and researchers like it because they can host it themselves, keep data on their own servers and use advanced logic. The reasons people leave are usually practical:</p>
{ul(["<b>Upkeep.</b> Self-hosting means updates, backups, security patches and a server to pay for.",
     "<b>A dated, technical builder.</b> New colleagues take time to learn it.",
     "<b>Themes need work</b> to look modern on phones.",
     "<b>Cloud response limits.</b> Basic includes 1,000 responses a month.",
     "<b>Euro checkout</b> can complicate budgets outside Europe."])}
{figure(bars)}

<h2>LimeSurvey pricing, explained</h2>
{lp}
<p>The Community Edition costs nothing to download, but not nothing to run: count server costs and the hours someone spends keeping it safe. Cloud Expert at $432 a year works out at about $36 a month for 10,000 responses a year.</p>
{HK_PLANS}

<h2>Self-hosted or hosted?</h2>
{table(["", "Self-hosted LimeSurvey", "Hosted tool"], [
  ("Where data lives", "Your own server", "The provider's servers"),
  ("Who updates and backs up", "You", "The provider"),
  ("Cost", "Server plus staff time", "Subscription"),
  ("Control over code", "Full, open source", "None"),
  ("Best when", "Data must stay on your servers", "You want to spend time on research, not servers"),
], hl=-1)}
<p>If your ethics approval or data rules require your own servers, stay self-hosted, with LimeSurvey or Formbricks. If not, a hosted tool usually costs less once you count time.</p>

<p>Formbricks is a newer open-source option. Our guide to <a href="/guides/formbricks-alternatives">Formbricks alternatives</a> covers when self-hosting it makes sense and when a hosted tool is simpler.</p>

<h2>LimeSurvey alternatives compared</h2>
{cmp}

{how_chosen("LimeSurvey", ["<b>Hosting:</b> self-hosted, cloud or both.",
     "<b>Research logic:</b> branching, piping and randomising.",
     "<b>Design on phones</b> without custom themes.",
     "<b>Free allowance</b> and cloud price.",
     "<b>Exports</b> for statistics software."])}

<h2>The best LimeSurvey alternatives in detail</h2>
{tools}

<h2>Survey features compared</h2>
{table(["Feature", "LimeSurvey", "Haikuform"], [
  ("Branching and conditions", "Yes, very detailed", "Yes"),
  ("Piping earlier answers", "Yes", "Yes" + NEW),
  ("Matrix and ranking", "Yes", "Yes"),
  ("Quotas", "Yes", "No"),
  ("Multilingual surveys", "Yes", "Yes, with AI translation" + NEW),
  ("Exports for SPSS and R", "Yes", "CSV and Excel"),
  ("Self-hosting", "Yes", "No"),
  ("Modern phone layout", "With themes", "Yes, built in"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
<p>The two gaps that matter most for researchers are quotas and statistics exports. If your design closes a survey when a group reaches its target, such as 200 responses from each year of study, Haikuform can't do that for you yet. If your analysis starts in SPSS or R, you'll import a CSV and set variable labels yourself rather than load a ready-made file.</p>
{figure(survey)}

<p>If you want open-source forms rather than surveys, see our guide to <a href="/guides/heyform-alternatives">HeyForm alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Course and student feedback", "Haikuform, Google Forms", "Quick to build, clean on phones"),
  ("Data that must stay on your servers", "LimeSurvey, Formbricks", "Self-hosting"),
  ("Large formal research", "QuestionPro", "Research features and panels"),
  ("Customer surveys with NPS", "Haikuform", "NPS and AI summaries"),
  ("Surveys inside your own app", "Formbricks", "Built for in-app use"),
  ("A familiar brand", "SurveyMonkey", "Widely known"),
], hl=-1, caption="Our suggestions by job.")}
<p>The first question to settle is whether your data rules allow a hosted tool at all. Ask your ethics board or data protection officer before you compare features, because the answer removes half of this table.</p>

<p>Researchers who collect data in the field often use KoboToolbox. Our guide to <a href="/guides/kobotoolbox-alternatives">KoboToolbox alternatives</a> compares it with hosted tools.</p>

<h2>Tips for academic surveys</h2>
{ol(["<b>Get ethics approval first</b> and note what it says about data storage.",
     "<b>Put the consent statement</b> at the start, with a clear yes to continue.",
     "<b>Use the same scale</b> for related statements.",
     "<b>Pilot with five people</b> outside your team.",
     "<b>Plan your sample</b> with the <a href=\"/tools/sample-size-calculator\">sample size calculator</a>.",
     "<b>Keep a codebook</b> of question names for analysis."])}
<p>LimeSurvey users often rely on question codes such as Q1_a to line answers up with their analysis scripts. Whichever tool you move to, set short question names before you launch, because renaming them after the first responses arrive breaks older exports.</p>

{privacy("Self-hosted LimeSurvey keeps responses on your own server, which is often why research ethics approvals name it. Before you move, check whether your approval or your institution requires data to stay in a specific country, and whether a new tool needs a fresh data protection review.")}

{team_advice([
  ("University researchers", "If your approval requires institutional servers, stay self-hosted. Otherwise a hosted tool frees the time you spend on themes and updates for the research itself, and students answer more readily on a survey that works well on a phone."),
  ("University IT teams", "Count the hours spent patching, backing up and upgrading LimeSurvey before deciding it's free. If several departments share one install, a move needs a plan for each department's surveys, not one big switch."),
  ("NGOs", "Multilingual surveys and offline field collection may matter more than anything else here. If staff collect answers without a signal, look at KoboToolbox before any of the hosted tools above."),
  ("Businesses", "Customer surveys rarely need quotas or SPSS files. A hosted builder with NPS, email alerts and a link to your CRM will do more for you than research features you won't use."),
])}

{mistakes("LimeSurvey", ["<b>Forgetting token tables.</b> Export participant lists separately from responses.",
     "<b>Losing survey structure.</b> Export each survey's structure file for your records."])}

{migrate("LimeSurvey", "Export responses to CSV, Excel or SPSS, and save each survey's structure file.",
   ["<b>Rebuild conditions</b> and test every branch with test responses."])}

<h2>When to stay with LimeSurvey</h2>
<p>Stay if data must stay on your own servers, you use quotas and very detailed conditions, or you rely on SPSS and R exports. Stay too if someone on your team already knows LimeSurvey well and keeps it updated, because then most of the cost of running it is already paid. It's powerful, free software, and moving away only makes sense when the upkeep or the builder is holding your research back.</p>

<h2>Our verdict</h2>
<p>LimeSurvey is powerful and open source, but self-hosting takes time and the builder feels dated. If you don't need your own servers, Haikuform is the best alternative: a modern builder, branching and piping, fair use of 5,000 responses a month free and cross-tabs on Pro. Formbricks suits people who want open source with a modern feel, and QuestionPro suits formal research.</p>
'''
    faq = [
     ("What is the best alternative to LimeSurvey?", "If you don't need self-hosting, Haikuform: a modern builder with branching, piping and fair use of 5,000 responses a month free. For open source, Formbricks."),
     ("Is LimeSurvey free?", "The Community Edition is free open-source software you host yourself. LimeSurvey Cloud has a free plan and paid plans from $39 a month."),
     ("How much does LimeSurvey Cloud cost?", f"Basic is $39 a month for 1,000 responses a month, Expert $432 a year for 10,000 a year and Business $769 a year for 50,000 (checked {C}). Checkout is in euros."),
     ("Is there an open-source alternative to LimeSurvey?", "Yes. Formbricks has a free Community Edition you can self-host under the AGPLv3 licence."),
     ("Can Haikuform be self-hosted?", "No. Haikuform is hosted in Sydney on Supabase and Vercel."),
     ("Can I export LimeSurvey data?", "Yes, to CSV, Excel, SPSS and R formats. Keep the survey structure file too."),
    ]
    alt_page("limesurvey-alternatives", "6 best LimeSurvey alternatives in 2026 (hosted and open source) | Haikuform",
      "LimeSurvey alternatives compared on hosting, research features, design and price, checked December 2026.",
      "The best LimeSurvey alternatives in 2026", "LimeSurvey is powerful open-source software, but self-hosting takes work. These alternatives are easier to run.",
      "The best LimeSurvey alternative, if you don't need your own servers, is Haikuform: a modern builder with branching and piping, fair use of 5,000 responses a month free and cross-tabs on Pro. Formbricks suits people who want open source with a modern feel, QuestionPro suits formal research and Google Forms suits quick free surveys.",
      body, faq, items=["Haikuform", "Formbricks", "Google Forms", "SurveyMonkey", "QuestionPro", "Typeform"],
      related=(f"{BASE}/questionpro-alternatives", f"{BASE}/alchemer-alternatives", "surveymonkey-alternatives", f"{BASE}/smartsurvey-alternatives"),
      lede_scene=figure(survey))
