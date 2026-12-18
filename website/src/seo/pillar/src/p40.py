from alt import *

def build():
    sp = table(["Survio plan", "Price a month", "Responses a month"], [
        ("Free", "EUR 0", "100"),
        ("Mini", "EUR 15", "1,000"),
        ("Standard", "EUR 28", "5,000"),
        ("Pro Business", "EUR 70 per user", "18,000 per team"),
    ], hl=-1, caption=f"From Survio's help centre and a Capterra listing, checked {C}. Prices may show in other currencies by country.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Question types", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "30", "Surveys plus forms, quizzes and payments"),
        ("Survio", "100 a month", "EUR 15 a month", "19", "Simple surveys"),
        ("Tally", "Unlimited, fair use", "$24 a month, monthly", "Wide set", "Free surveys typed like a document"),
        ("Google Forms", "Free", "Free", "Around 12", "Simple free surveys"),
        ("Microsoft Forms", "Free", "Included in 365", "Includes NPS and ranking", "Internal surveys"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month yearly", "Wide set", "A familiar survey brand"),
        ("Typeform", "10 a month", "$28 a month yearly", "Wide set", "Polished one-at-a-time surveys"),
        ("QuestionPro", "200 per survey", "$99 per user a month yearly", "30 on free", "Formal research"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. 'Wide set' means the vendor lists many types without a single count we could confirm."))

    bars = scene_bars("Free responses each month", [
        ("Haikuform (fair use)", 5000, "5,000", True), ("Survio", 100, "100", False), ("Typeform", 10, "10", False)],
        "Bar chart of free responses a month: Haikuform 5,000 fair use, Survio 100, Typeform 10",
        note=f"Checked {C}. Google Forms and Tally don't set a monthly number; Microsoft Forms caps free personal accounts at 200 per form.")

    nps = scene_phone_custom([
        q(1, "How likely are you to recommend us to a friend?", opts("0 to 6", "7 or 8", "9 or 10", pick=2)),
        q(2, "What's the main reason for your score?", field("Fast replies from support")),
        q(3, "How easy was it to get set up?", opts("Very easy", "Easy", "Hard", pick=0)),
        done("Thanks for your feedback", "We read every answer."),
    ], "A short customer survey on a phone with an NPS question, a reason and an ease question", "A three-question customer survey in Haikuform: NPS, the reason, and ease of setup.")

    tools = "".join([
     hk(1, "Best free Survio alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Question types", "30"), ("Analysis", "Cross-tabs on Pro")],
      ["50 times Survio's free monthly responses, within fair use", "NPS, CSAT, matrix, ranking, recurring and anonymous surveys", "Duplicate blocking and AI translation", "Forms, quizzes, payments and bookings in the same tool"],
      ["No research panels", "Data hosted in Sydney rather than the EU", "Zapier and Make come after launch"],
      "you want a far bigger free plan and more question types than Survio.", HK_ABOUT),
     card(2, "Tally"), card(3, "Google Forms"), card(4, "Microsoft Forms"), card(5, "SurveyMonkey"),
     card(6, "Typeform"), card(7, "QuestionPro"),
    ])

    body = f'''
<h2>Why people look for a Survio alternative</h2>
<p>Survio is a straightforward survey tool from the Czech Republic, popular with small businesses, students and teachers in Europe. It's easy to use, but people outgrow it for a few reasons:</p>
{ul(["<b>The free plan is small:</b> 100 responses a month.",
     "<b>19 question types</b> can feel limiting for detailed surveys.",
     "<b>Exports and some analysis</b> need a paid plan.",
     "<b>Per-user pricing</b> on Pro Business, at EUR 70 per user a month, adds up for teams.",
     "<b>Surveys only.</b> If you also need order forms, quizzes or bookings, you need another tool."])}
{figure(bars)}

<h2>Survio pricing, explained</h2>
{sp}
<p>For a small survey, Survio's Mini plan at EUR 15 a month is fair. The free plan's 100 responses a month suits a classroom survey or a small customer check-in, but not a public survey shared on social media or in a newsletter.</p>

<h2>Survio alternatives compared</h2>
{cmp}

{how_chosen("Survio", ["<b>Free responses</b> each month.",
     "<b>Question types,</b> including NPS, matrix and ranking.",
     "<b>Analysis and exports</b> on free and entry plans.",
     "<b>Price for a small team.</b>",
     "<b>Data location</b> for teams with European data rules."])}

<h2>The best Survio alternatives in detail</h2>
{tools}

<h2>Question types that matter for surveys</h2>
{table(["Question type", "Use it for", "Haikuform", "Survio"], [
  ("Net Promoter Score", "Loyalty", "Yes", "Check current types"),
  ("CSAT and rating", "Satisfaction", "Yes", "Yes"),
  ("Matrix", "Rating many items on one scale", "Yes", "Yes"),
  ("Ranking", "Priorities", "Yes", "Check current types"),
  ("Open text", "Reasons and ideas", "Yes", "Yes"),
  ("File upload", "Screenshots and documents", "Yes, no sign-in", "Check current types"),
], hl=-1, caption="Common survey question types. Survio lists 19 types in total.")}
{figure(nps)}

<p>Many survey questions use an agree-to-disagree scale. Our glossary entry on the <a href="/glossary/likert-scale">Likert scale</a> explains how to word one and how to report the results.</p>

<p>If you have outgrown a self-hosted survey tool, see our guide to <a href="/guides/limesurvey-alternatives">LimeSurvey alternatives</a>.</p>

<p>Two more survey tools have guides of their own: <a href="/guides/aidaform-alternatives">AidaForm alternatives</a> and <a href="/guides/surveyhero-alternatives">SurveyHero alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Customer satisfaction and NPS", "Haikuform", "NPS, CSAT and a large free plan"),
  ("Classroom and student surveys", "Google Forms, Microsoft Forms", "Free and familiar"),
  ("Thesis research", "Haikuform, QuestionPro", "Free allowances and exports"),
  ("Employee surveys", "Haikuform, Microsoft Forms", "Anonymous and recurring surveys"),
  ("Polished brand surveys", "Typeform, Haikuform", "One question at a time"),
  ("A familiar name for stakeholders", "SurveyMonkey", "Well-known brand"),
], hl=-1, caption="Our suggestions by job.")}

<p>Many UK teams also look at SmartSurvey. Our guide to <a href="/guides/smartsurvey-alternatives">SmartSurvey alternatives</a> covers its prices and the cheaper options.</p>

<h2>Survio and Haikuform side by side</h2>
{table(["", "Survio", "Haikuform"], [
  ("Free plan", "100 responses a month", "Fair use 5,000 responses a month"),
  ("Cheapest paid plan", "EUR 15 a month (Mini)", "$15 a month yearly (Starter)"),
  ("Question types", "19", "30"),
  ("Cross-tabs and significance tests", "Check plan", "Pro"),
  ("Recurring and anonymous surveys", "Check plan", "Yes"),
  ("AI translation", "Check plan", "Yes"),
  ("Payments, quizzes and bookings", "No", "Yes, every plan"),
  ("Data location", "Check Survio's terms", "Sydney, on Supabase and Vercel"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<h2>Tips for better survey results in any tool</h2>
{ol(["<b>Start with one clear goal</b> and cut every question that doesn't serve it.",
     "<b>Keep it short:</b> five to ten questions for customers, a little longer for staff.",
     "<b>Ask one thing per question.</b> 'Was it fast and friendly?' is two questions.",
     "<b>Use the same scale</b> throughout, so answers are easy to compare.",
     "<b>Add one open question</b> after a score, asking for the reason.",
     "<b>Test on a phone</b> before you send it; most people will answer there.",
     "<b>Tell people what changed</b> because of their answers, so they answer next time."])}
<p>Our guide to <a href="/guides/survey-questions">writing survey questions</a> goes into more detail.</p>

<p>Two free tools help once answers arrive: a <a href="/tools/csat-calculator">CSAT calculator</a> for satisfaction scores and a <a href="/tools/margin-of-error-calculator">margin of error calculator</a> to see how far you can trust the results.</p>

<p>Universities and public bodies in the Nordics often use Webropol. Our guide to <a href="/guides/webropol-alternatives">Webropol alternatives</a> compares it with other survey tools.</p>

<h2>For European teams</h2>
<p>Many Survio users choose it partly because it's a European company. If your organisation requires data to be stored in the EU, check each alternative's data location before you switch. Haikuform is hosted in Sydney, Australia, on Supabase and Vercel, so it may not suit teams with a strict EU-only rule. Collect only the personal details you need, and say how you'll use them.</p>

{team_advice([
  ("Small businesses", "If you send a few customer surveys a month, a larger free plan may mean you never pay. Use NPS plus one open question as a start."),
  ("Teachers and students", "Google Forms or Microsoft Forms are often already available through school accounts. For a thesis, check your ethics approval for data rules."),
  ("HR teams", "Use anonymous, recurring surveys and report only for groups big enough that people can't be identified."),
  ("Agencies", "If you run surveys for several clients, look for client workspaces. Haikuform's Agency plan includes 10 client workspaces."),
])}

{mistakes("Survio", ["<b>Not exporting old results.</b> Download every survey's responses before you cancel.",
     "<b>Changing scales.</b> If you compare with past Survio results, keep the same question wording and scale."])}

{migrate("Survio", "Export each survey's responses on a plan that allows exports.",
   ["<b>Keep identical wording</b> for any question you track over time."])}

<h2>When to stay with Survio</h2>
<p>Stay if Survio's question types cover your surveys, your volume fits the plan you pay for, and EU data location or a European supplier matters to your organisation.</p>

<h2>Our verdict</h2>
<p>Survio is simple and fairly priced for small surveys. If you need more free responses, more question types or proper analysis, Haikuform is the strongest alternative, with fair use of 5,000 responses a month free, 30 question types and cross-tabs on Pro. Tally suits people who want unlimited free surveys, Google Forms and Microsoft Forms suit schools and internal use, and SurveyMonkey suits teams who want a familiar name.</p>
'''
    faq = [
     ("What is the best alternative to Survio?", "Haikuform, for a bigger free plan and more question types: fair use 5,000 responses a month free and 30 question types. Tally and Google Forms are also free."),
     ("How much does Survio cost?", f"Survio's plans, checked {C}: Free with 100 responses a month, Mini EUR 15 a month for 1,000, Standard EUR 28 for 5,000, and Pro Business EUR 70 per user."),
     ("Is there a free alternative to Survio?", "Yes. Haikuform, Tally, Google Forms and Microsoft Forms all have free plans with more responses than Survio's 100 a month."),
     ("How many question types does Survio have?", "Survio lists 19 question types. Haikuform has 30."),
     ("Which Survio alternative stores data in the EU?", "Check each provider's data location. Haikuform is hosted in Sydney, Australia, so it may not suit EU-only data rules."),
     ("Can I export Survio results?", "Survio exports are available on paid plans. Export each survey before you cancel."),
    ]
    pillar("survio-alternatives", "7 best Survio alternatives in 2026 (free and paid) | Haikuform",
      "Survio alternatives compared on free responses, question types, analysis and price, checked December 2026.",
      "The best Survio alternatives in 2026", "Survio is simple and easy to start with. These alternatives give you more free responses, more question types and deeper analysis.",
      "The best Survio alternative is Haikuform: fair use 5,000 responses a month free against Survio's 100, 30 question types against 19, and cross-tabs with significance tests on Pro. Tally suits unlimited free surveys, Google Forms and Microsoft Forms suit schools and internal use, and SurveyMonkey suits teams that want a familiar name.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Google Forms", "Microsoft Forms", "SurveyMonkey", "Typeform", "QuestionPro"],
      related=("surveymonkey-alternatives", "qualtrics-alternatives", "tally-alternatives", "google-forms-alternatives"),
      lede_scene=figure(nps))
