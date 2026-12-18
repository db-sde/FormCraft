from ycommon import *

def build():
    ip = table(["involve.me plan", "Price a month", "Submissions", "Funnels", "Users"], [
        ("Free", "$0", "50 a month", "1", "1"),
        ("Start", "$29 yearly, $49 monthly", "Unlimited", "3", "1"),
        ("Grow", "$69 yearly, $99 monthly", "Unlimited", "5", "2"),
        ("Scale", "$139 yearly, $199 monthly", "Unlimited", "25", "5"),
        ("Enterprise", "From $499", "Unlimited", "Custom", "Custom"),
    ], hl=-1, caption=f"From involve.me's pricing page, checked {C}.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Limit to watch", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Fair use by plan", "Quizzes, calculators and lead forms together"),
        ("involve.me", "50 a month, 1 funnel", "$29 a month yearly", "Live funnels", "Quiz and calculator funnels"),
        ("Interact", "100 leads, 5 quizzes", "$27 a month yearly", "Leads a month", "Personality lead quizzes"),
        ("Outgrow", "Forms and surveys only", "$14 a month yearly", "Leads by plan", "Calculators and chatbots"),
        ("ScoreApp", "1 scorecard, 10 a month", "$30 a month yearly", "Responses", "Scorecard quizzes"),
        ("Heyflow", "No, 14-day trial", "EUR 19 a month", "Responses", "Ad-driven funnels"),
        ("Typeform", "10 a month", "$28 a month yearly", "Responses", "Polished forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Live funnels or forms on the cheapest paid plan", [
        ("Haikuform Starter", 100, "Unlimited", True), ("involve.me Start", 3, "3", False), ("involve.me Grow", 5, "5", False), ("Interact Lite", 100, "Unlimited quizzes", False)],
        "Bar chart of live funnels on entry plans: Haikuform Starter unlimited, involve.me Start 3, involve.me Grow 5, Interact Lite unlimited quizzes",
        note=f"Checked {C}. Interact limits leads instead of quizzes on paid plans.")

    calc = scene_phone_custom([
        q(1, "How many rooms need painting?", opts("1 or 2", "3 or 4", "5 or more", pick=1)),
        q(2, "Interior or exterior?", opts("Interior", "Exterior", "Both", pick=0)),
        q(3, "Your estimate: $1,400 to $1,900. Where should we send it?", field("alex@mail.com")),
        done("Estimate sent", "We'll call to book a free visit."),
    ], "A price calculator on a phone that shows an estimate before asking for an email", "A price estimate calculator in Haikuform: answers drive the price, then the lead form.")

    tools = "".join([
     hk(1, "Best involve.me alternative without funnel limits", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Forms", "Unlimited"), ("Payments", "0% Haikuform fee")],
      ["Unlimited forms, quizzes and calculators on every plan", "Calculator fields, scoring and personality outcomes" + NEW, "Payments and bookings on the free plan", "AI lead scores on Pro"],
      ["No drag-and-drop landing page builder beyond form landing pages" + NEW, "No ad pixel or conversion API tools", "Fewer funnel templates than involve.me"],
      "you run several quizzes or calculators and don't want to pay per live funnel.",
      "Haikuform has no limit on live forms, so a marketer running a price calculator, a quiz and three campaign forms at once pays nothing extra. Calculator fields and payments are on the free plan. What it lacks is involve.me's drag-and-drop funnel pages and ad tracking tools."),
     card(2, "Interact", about="Interact is narrower than involve.me: quizzes only, no calculators or payment steps. Its paid plans allow unlimited quizzes and limit leads instead, so it's a fit when funnel slots are your problem and personality quizzes are your main tool.",
          verdict="you mostly run personality quizzes and want unlimited quizzes on paid plans."),
     card(3, "Outgrow", about="Outgrow is the closest match to involve.me's range, with quizzes, calculators, assessments and chatbots. Its free plan covers forms and surveys only, and paid plans cap leads, so check which plan your calculators need.",
          verdict="you need many kinds of interactive content, including chatbots."),
     card(4, "ScoreApp", about="ScoreApp does one involve.me job, the scored quiz with a personal report, with more polish. It isn't a general funnel builder, and Starter allows 100 responses a month.",
          verdict="your lead magnet is a scorecard for a coaching or consulting offer."),
     card(5, "Heyflow", about="Heyflow builds multi-step funnels for paid ads, with tracking built in, so it suits involve.me users who mainly run ad campaigns. It has no free plan, prices are in euros, and its plans limit responses rather than funnels.",
          verdict="your funnels are fed by paid ads and tracking is the priority."),
     card(6, "Typeform", about="Typeform is a good choice for a single polished form or quiz but not for calculators or funnels. Pricing by response makes it expensive for a lead magnet that works.",
          verdict="you need one well-designed form and volume is low."),
    ])

    body = f'''
<h2>Why people look for an involve.me alternative</h2>
<p>involve.me builds quizzes, calculators, forms and funnels with payments, and it's popular with marketers who want interactive lead magnets. People look for alternatives for these reasons:</p>
{ul(["<b>Live funnels are capped.</b> Start allows 3 and Grow 5, so a busy marketer can run out.",
     "<b>A small free plan.</b> 50 submissions a month and 1 funnel.",
     "<b>Monthly billing costs more.</b> Start is $49 a month billed monthly against $29 yearly.",
     "<b>Users are limited.</b> Grow includes 2 users and Scale 5.",
     "<b>Funnel-first design.</b> Simple contact or order forms can feel heavy in a funnel builder."])}
{figure(bars)}

<h2>involve.me pricing, explained</h2>
{ip}
<p>Paid plans include unlimited submissions, which is generous. The limit to plan around is funnels. Count how many quizzes, calculators and forms you want live at once, including seasonal ones, before you pick a plan.</p>
{HK_PLANS}

<h2>involve.me alternatives compared</h2>
{cmp}

{how_chosen("involve.me", ["<b>Quiz, calculator and form types</b> in one tool.",
     "<b>Limits on live funnels, leads or responses.</b>",
     "<b>Payments and bookings</b> inside the flow.",
     "<b>CRM and email integrations.</b>",
     "<b>Price billed yearly and monthly.</b>"])}

<h2>The best involve.me alternatives in detail</h2>
{tools}

<h2>Interactive content features compared</h2>
{table(["Feature", "involve.me", "Haikuform"], [
  ("Scored quizzes", "Yes", "Yes, every plan"),
  ("Personality quizzes", "Yes", "Yes" + NEW),
  ("Price calculators", "Yes", "Yes, calculator fields"),
  ("Payments", "Yes", "Yes, 0% Haikuform fee"),
  ("Landing pages", "Yes, funnel pages", "Form landing pages" + NEW),
  ("Live funnel limit", "3 on Start", "No limit"),
  ("Bookings", "Check plan", "Yes, every plan"),
  ("AI lead scores", "Check plan", "Pro"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
{figure(calc)}
<p>See our guide to <a href="/guides/online-quiz-makers">online quiz makers</a> for quiz-only tools, and the <a href="/quiz-maker">Haikuform quiz maker</a> for how scoring works.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Price estimate calculators", "Haikuform, Outgrow", "Calculator fields and formulas"),
  ("Personality quizzes for email lists", "Interact, Haikuform", "Built for list growth"),
  ("Scorecards for coaches and consultants", "ScoreApp", "Scorecard pages and reports"),
  ("Paid-ad lead funnels", "Heyflow", "Ad tracking built in"),
  ("Many quizzes and forms at once", "Haikuform", "No funnel limit"),
  ("Polished brand forms", "Typeform", "Well-known design"),
], hl=-1, caption="Our suggestions by job.")}
<p>Count your live funnels before anything else. If you never run more than three at once, involve.me Start is good value on a yearly plan. If campaigns overlap, or each client needs their own calculator, the funnel cap is the cost to plan around, and a tool that limits responses rather than funnels will be cheaper.</p>

<h2>Tips for interactive lead magnets</h2>
{ol(["<b>Promise a useful result</b> in the headline: a price, a score or a match.",
     "<b>Ask easy questions first</b> and the email last, once people want the result.",
     "<b>Show part of the result</b> before asking for contact details.",
     "<b>Score answers</b> so sales sees the best leads first.",
     "<b>Send the result by email too,</b> so people have it later.",
     "<b>Track the source</b> of each lead with UTM parameters."])}
<p>Our <a href="/lead-capture-form">lead capture form guide</a> covers fields and layouts in more depth.</p>

{privacy("Say how you'll use the email address before people enter it, and add a consent question if you'll send marketing. A calculator often asks about budgets or home details, so keep only the answers your sales team actually uses.")}

{team_advice([
  ("Marketers", "If you run many campaigns at once, unlimited forms avoid juggling funnel slots. Seasonal campaigns are where involve.me's cap hurts most, because old funnels have to be switched off to make room."),
  ("Agencies", "Client workspaces matter more than funnel templates. Haikuform's Agency plan includes 10, each with its own branding and login, so one client's calculator never takes another's slot."),
  ("Coaches", "Scorecards with a personal report convert well; ScoreApp is built for that. If you also take bookings, check whether the booking can sit at the end of the same form."),
  ("E-commerce", "Product finder quizzes that end with a product link work in any of these tools. Payment inside the quiz is rarer: involve.me and Haikuform both offer it."),
])}

{mistakes("involve.me", ["<b>Losing lead history.</b> Export submissions with their scores and outcomes.",
     "<b>Changing results text.</b> Keep the same outcomes if you compare conversion over time."])}

{migrate("involve.me", "Export submissions to CSV from each project's analytics.",
   ["<b>Rebuild formulas</b> and test several answer paths against the old calculator."])}

<h2>When to stay with involve.me</h2>
<p>Stay if you run only a few funnels, like its funnel pages and templates, and use unlimited submissions heavily on a yearly plan. involve.me's drag-and-drop funnel pages are better than Haikuform's form landing pages for long, designed funnels, and if you're on Start with three funnels that work, the yearly price is hard to beat.</p>

<h2>Our verdict</h2>
<p>involve.me is a capable funnel builder, but live funnels are capped by plan. Haikuform is the best alternative if you run many quizzes, calculators and forms: no limit on forms, payments and bookings free, and fair use of 5,000 responses a month. Interact suits personality quizzes for email lists, Outgrow suits calculators, ScoreApp suits scorecards and Heyflow suits paid-ad funnels.</p>
'''
    faq = [
     ("What is the best alternative to involve.me?", "Haikuform: unlimited quizzes, calculators and forms, payments and bookings on the free plan, and fair use of 5,000 responses a month. Interact, Outgrow and ScoreApp are good specialists."),
     ("How much does involve.me cost?", f"Start is $29 a month billed yearly ($49 monthly), Grow $69 ($99), Scale $139 ($199) and Enterprise from $499 (checked {C})."),
     ("Does involve.me have a free plan?", "Yes: 50 submissions a month and 1 live funnel."),
     ("How many funnels can I run on involve.me?", "3 on Start, 5 on Grow and 25 on Scale."),
     ("Can Haikuform build price calculators?", "Yes. Calculator fields, variables and formulas work on every plan, and you can show the result before asking for contact details."),
     ("Does Haikuform do personality quizzes?", "Yes. Personality quiz outcomes are new, alongside scored quizzes with answer review."),
    ]
    alt_page("involve-me-alternatives", "6 best involve.me alternatives in 2026 (quizzes and calculators) | Haikuform",
      "involve.me alternatives compared on quizzes, calculators, funnel limits and price, checked December 2026.",
      "The best involve.me alternatives in 2026", "involve.me caps live funnels by plan. These quiz, calculator and form builders give you more room.",
      "The best involve.me alternative is Haikuform: unlimited quizzes, calculators and forms, payments and bookings on the free plan, and fair use of 5,000 responses a month. Interact suits personality quizzes for email lists, Outgrow suits calculators, ScoreApp suits scorecards and Heyflow suits paid-ad funnels.",
      body, faq, items=["Haikuform", "Interact", "Outgrow", "ScoreApp", "Heyflow", "Typeform"],
      related=(f"{BASE}/interact-alternatives", "scoreapp-alternatives", "online-quiz-makers", "heyflow-alternatives"),
      lede_scene=figure(calc))
