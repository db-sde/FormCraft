from ycommon import *

def build():
    tp = table(["Interact plan", "Price a month, billed yearly", "Leads a month", "Quizzes"], [
        ("Free", "$0", "100", "5"),
        ("Lite", "$27", "500", "Check plan"),
        ("Growth", "$53", "2,000", "Check plan"),
        ("Pro", "$125", "8,000", "Check plan"),
    ], hl=-1, caption=f"From Interact's plans page, checked {C}.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "What's capped", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Fair use by plan", "Quizzes plus forms, payments and bookings"),
        ("Interact", "100 leads, 5 quizzes", "$27 a month yearly", "Leads", "Personality quizzes for email lists"),
        ("involve.me", "50 a month, 1 funnel", "$29 a month yearly", "Live funnels", "Quiz and calculator funnels"),
        ("Outgrow", "Forms and surveys only", "$14 a month yearly", "Leads", "Calculators and assessments"),
        ("ScoreApp", "1 scorecard, 10 a month", "$30 a month yearly", "Responses", "Scorecards"),
        ("Riddle", "None listed", "$59 a month (listing)", "Plan features", "Publishers"),
        ("Typeform", "10 a month", "$28 a month yearly", "Responses", "Polished quizzes"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Leads a month for about $30 or less", [
        ("Haikuform Starter, $15", 10000, "10,000 (fair use)", True), ("Interact Lite, $27", 500, "500", False), ("ScoreApp Starter, $30", 100, "100", False)],
        "Bar chart of monthly leads on entry plans: Haikuform Starter 10,000 fair use, Interact Lite 500, ScoreApp Starter 100",
        note=f"Prices billed yearly, checked {C}. Haikuform counts all responses, not only leads.")

    quiz = scene_phone_custom([
        q(1, "Pick your ideal Saturday", opts("A long hike", "A gallery and coffee", "Hosting friends", pick=0)),
        q(2, "Which colour palette feels like you?", opts("Earthy greens", "Soft neutrals", "Bold brights", pick=0)),
        q(3, "Where should we send your style profile?", field("jo@mail.com")),
        done("You're 'The Outdoor Minimalist'", "Your profile and three picks are on the way."),
    ], "A personality quiz on a phone that ends with a style profile", "A personality quiz in Haikuform that ends with an outcome" + NEW + " and an email capture.")

    tools = "".join([
     hk(1, "Best Interact alternative that doesn't cap leads", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Quizzes", "Unlimited"), ("Outcomes", "Personality" + NEW + " and scored")],
      ["Personality outcomes" + NEW + " and scored quizzes on every plan", "Different endings for each outcome" , "Mailchimp, HubSpot and Notion from Starter", "Product finder quizzes that link to products or take payment"],
      ["Fewer quiz templates than Interact", "No quiz-specific design themes library", "Personality outcomes are new"],
      "your quiz brings in more leads than Interact's plan allows.",
      "Haikuform counts responses under fair use instead of charging by lead, so a personality quiz that takes off doesn't move you up a plan the next month. Starter allows 10,000 responses a month for $15 billed yearly, against 500 leads on Interact Lite for $27."),
     card(2, "involve.me", about="involve.me suits Interact users who want the quiz to do more than collect an email, because a funnel can include a calculator or a payment step. Start is $29 a month billed yearly with unlimited submissions, but only 3 live funnels.",
          verdict="your quiz should end in a price, a booking or a payment."),
     card(3, "Outgrow", about="Outgrow offers personality quizzes like Interact, plus calculators, assessments and chatbots. Its cheapest plan is $14 a month billed yearly, but leads are capped by plan, so a big quiz meets the same problem as on Interact.",
          verdict="you want calculators and assessments as well as quizzes."),
     card(4, "ScoreApp", about="ScoreApp replaces the personality quiz with a scorecard: people answer questions, get a score and a personal report. It suits coaches and consultants, but Starter allows 100 responses a month, so it's not a fix for a lead cap.",
          verdict="you sell a service and a scored report fits better than a personality type."),
     card(5, "Riddle", about="Riddle is aimed at publishers and brands that run many quizzes on busy sites. It lists no free plan and starts at $59 a month on Capterra, so it only makes sense for Interact users with real traffic.",
          verdict="your quizzes run on a high-traffic site and you need publisher features."),
     card(6, "Typeform", about="Typeform can run a scored quiz with outcomes and has the most polished design here. Pricing is by response, from 100 a month on Basic, which is even tighter than Interact's lead caps for a list-building quiz.",
          verdict="your quiz is a small, brand-led project where looks matter most."),
    ])

    body = f'''
<h2>Why people look for an Interact alternative</h2>
<p>Interact is one of the best-known quiz makers for lead generation. Its personality quiz templates and email integrations help coaches, creators and small brands grow their lists. The most common reason people look elsewhere is simple: a successful quiz costs more every month.</p>
{ul(["<b>Plans are priced by leads.</b> Lite allows 500 leads a month, Growth 2,000 and Pro 8,000.",
     "<b>A viral quiz pushes you up a plan.</b> 2,001 leads means paying for Pro.",
     "<b>The free plan</b> allows 100 leads and 5 quizzes.",
     "<b>Quizzes only.</b> Order forms, bookings and surveys need another tool.",
     "<b>Templates can look alike</b> across many brands."])}
{figure(bars)}

<h2>Interact pricing, explained</h2>
{tp}
<p>If your quiz brings in 3,000 leads a month, you'd need Pro at $125 a month billed yearly. Haikuform counts all responses under fair use instead: Starter covers 10,000 a month for $15 billed yearly.</p>
{HK_PLANS}

<h2>Interact alternatives compared</h2>
{cmp}

{how_chosen("Interact", ["<b>Quiz types:</b> personality, scored and product finder.",
     "<b>What the plan limits:</b> leads, quizzes or responses.",
     "<b>Email list integrations</b> such as Mailchimp and HubSpot.",
     "<b>Design control</b> and custom domains.",
     "<b>Price at 2,000 leads a month.</b>"])}

<h2>The best Interact alternatives in detail</h2>
{tools}

<h2>Quiz features compared</h2>
{table(["Feature", "Interact", "Haikuform"], [
  ("Personality quizzes", "Yes", "Yes" + NEW),
  ("Scored quizzes", "Yes", "Yes"),
  ("Product recommendation quizzes", "Yes", "Yes, with endings that link or take payment"),
  ("Different results pages", "Yes", "Multiple endings"),
  ("Email tool integrations", "Yes", "Mailchimp and HubSpot from Starter"),
  ("Lead limit", "500 on Lite", "No lead limit; fair use by plan"),
  ("Quiz templates", "Large library", "900+ form templates"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
{figure(quiz)}

<p>If you are also looking at Opinion Stage, see our guide to <a href="/guides/opinion-stage-alternatives">Opinion Stage alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Personality quizzes for a big list", "Haikuform", "No lead cap"),
  ("A first quiz with ready-made templates", "Interact", "Quiz-specific templates"),
  ("Calculators and assessments", "Outgrow, involve.me", "Built for interactive tools"),
  ("Scorecards with personal reports", "ScoreApp", "Scorecard focus"),
  ("Quizzes on a busy news site", "Riddle", "Publisher features"),
  ("Polished quizzes with low volume", "Typeform", "Well-known design"),
], hl=-1, caption="Our suggestions by job.")}
<p>The question that decides this is how many leads your best quiz brings in during a good month. Under 500, Interact Lite is fine. Between 500 and 2,000 you're paying for Growth, and above that for Pro at $125 a month billed yearly, which is where a tool that doesn't price by lead saves the most.</p>

<h2>Tips for quizzes that grow your list</h2>
{ol(["<b>Make the result about them:</b> 'What's your style?' beats 'Take our quiz'.",
     "<b>Keep it to 6 to 10 questions</b> with pictures where you can.",
     "<b>Ask for the email just before the result,</b> and say what they'll get.",
     "<b>Tag subscribers by outcome</b> so emails match their result.",
     "<b>Add a product or next step</b> on each results page.",
     "<b>Share the result</b> with a button so friends take it too."])}
<p>For more, see our guides to <a href="/guides/online-quiz-makers">online quiz makers</a> and <a href="/lead-capture-form">lead capture forms</a>.</p>

{privacy("Add a clear consent question if you'll send marketing emails to quiz takers, separate from the email field itself. If you tag people by quiz outcome, remember that a personality result can reveal something personal, so don't use it in ways people wouldn't expect.")}

{team_advice([
  ("Coaches and creators", "A personality quiz can grow a list quickly; make sure your plan won't jump in price when it does. Look at your best month, not your average, when you compare lead caps."),
  ("E-commerce brands", "Product finder quizzes should end with a product link or a checkout. On Interact the quiz hands people to your shop; in Haikuform the last step can take the payment in the form itself."),
  ("Agencies", "Client workspaces and white-label matter; Haikuform's Agency plan includes both. On Interact, each client's leads count towards one plan's cap unless you run separate accounts."),
  ("Course creators", "Scored quizzes can lead into a booking or a paid course on the same form, so the quiz becomes the first step of the sale rather than a separate list-building exercise."),
])}

{mistakes("Interact", ["<b>Losing outcome tags.</b> Map each result to the same tag in your email tool.",
     "<b>Changing questions mid-campaign.</b> Switch between campaigns, not during one."])}

{migrate("Interact", "Export leads and their outcomes to CSV, and note which tags each outcome sends to your email tool.",
   ["<b>Rebuild scoring rules</b> and take the quiz once for each outcome."])}

<h2>When to stay with Interact</h2>
<p>Stay if your quiz brings in fewer than 500 leads a month, you love its templates, or your email automations rely on its integration as it stands. Interact's quiz templates and its focus on personality quizzes are real strengths, and Haikuform's personality outcomes are new. If your quiz is working and your lead count is steady, the price is predictable and moving buys you little.</p>

<h2>Our verdict</h2>
<p>Interact is a friendly quiz maker, but lead-based pricing punishes success. Haikuform is the best alternative for growing lists: personality and scored quizzes, unlimited quizzes and fair use of 10,000 responses a month on Starter for $15 billed yearly. involve.me and Outgrow suit calculators, ScoreApp suits scorecards, Riddle suits publishers and Typeform suits low-volume, polished quizzes.</p>
'''
    faq = [
     ("What is the best alternative to Interact?", "Haikuform: personality and scored quizzes, unlimited quizzes, and responses counted under fair use rather than leads. involve.me, Outgrow and ScoreApp are good specialists."),
     ("How much does Interact cost?", f"Lite is $27 a month billed yearly for 500 leads, Growth $53 for 2,000 and Pro $125 for 8,000. The free plan allows 100 leads and 5 quizzes (checked {C})."),
     ("Is there a free Interact alternative?", "Yes. Haikuform's free plan includes quizzes, scoring and fair use of 5,000 responses a month."),
     ("Can Haikuform make personality quizzes?", "Yes. Personality quiz outcomes are new in Haikuform, alongside scored quizzes and multiple endings."),
     ("Can I send quiz leads to Mailchimp?", "Yes. Haikuform connects to Mailchimp and HubSpot from Starter, and to Google Sheets, Slack and webhooks on every plan."),
     ("Which quiz maker is best for publishers?", "Riddle is built for media sites. Haikuform and Typeform suit brands and creators."),
    ]
    alt_page("interact-alternatives", "6 best Interact alternatives in 2026 (no lead caps) | Haikuform",
      "Interact quiz maker alternatives compared on lead limits, quiz types, integrations and price, checked December 2026.",
      "The best Interact alternatives in 2026", "Interact prices its plans by leads, so a popular quiz costs more. These quiz makers don't punish success.",
      "The best Interact alternative is Haikuform: personality and scored quizzes, unlimited quizzes and fair use of 10,000 responses a month on Starter for $15 billed yearly. involve.me and Outgrow suit calculators, ScoreApp suits scorecards, Riddle suits publishers and Typeform suits low-volume, polished quizzes.",
      body, faq, items=["Haikuform", "involve.me", "Outgrow", "ScoreApp", "Riddle", "Typeform"],
      related=(f"{BASE}/involve-me-alternatives", "online-quiz-makers", "scoreapp-alternatives", "lead-generation-form-examples"),
      lede_scene=figure(quiz))
