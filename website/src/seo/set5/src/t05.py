from vcommon import *

def build():
    entry = scene_phone_custom([
        q(1, "Win a weekend for two: your email", field("sam@example.com")),
        q(2, "Upload your best travel photo", field("lake-sunrise.jpg")),
        q(3, "Where would you go next?", opts("Mountains", "Coast", "A city", pick=1)),
        done("You're in the draw", "Winner announced 31 January. Good luck!"),
    ], "A photo contest entry form on a phone: email, photo upload, a question, then a confirmation",
       cap="A photo contest entry, the job Woorise is known for. Which tool fits depends on whether you also need bonus entries, public voting or a winner picker.")

    cost = scene_bars("Monthly cost at 3,000 entries", [
        ("Haikuform Free", 0, "$0", True), ("Woorise Pro", 39, "$39", False),
        ("Jotform Silver", 39, "$39 yearly", False), ("involve.me", 29, "from $29 yearly", False)],
        "Bar chart of monthly cost at 3,000 entries: Haikuform free, Woorise Pro $39, Jotform Silver $39 billed yearly, involve.me from $29 billed yearly",
        note=f"Checked {C} on each pricing page. Woorise Starter allows 2,000 entries a month, so 3,000 needs Pro. Check involve.me's submission rules on its own page. Gleam isn't shown because its prices aren't public on its FAQ.")

    wr = table(["Woorise plan", "Entries a month", "Price", "What it adds"], [
        ("Free", "500", "$0", "1 seat; no uploads, no integrations"),
        ("Starter", "2,000", "$23 a month", "Integrations and uploads"),
        ("Pro", "4,000", "$39 a month", "5 seats, photo contests"),
        ("Business", "10,000+", "$79 a month", "10 seats, custom domain"),
    ], caption=f"From Woorise's own pricing page, checked {C}. Paying yearly saves 20%.")

    jobs = hl(table(["What you're running", "Best fit", "Why"], [
        ("A giveaway with bonus entries for shares and follows", "Gleam", "Actions that earn extra entries are its core"),
        ("A photo contest with public voting", "Woorise or Gleam", "Galleries and voting built in"),
        ("<b>Haikuform</b>: a contest entry form, a quiz or a lead magnet", "Haikuform", "Free photo uploads, scoring, 5,000 fair use"),
        ("A product recommendation quiz", "Interact or involve.me", "Outcome logic made for quizzes"),
        ("A calculator or assessment for leads", "Outgrow", "Templates for ROI and score tools"),
        ("Many kinds of form with a big template library", "Jotform", "Templates and widgets for almost anything"),
    ], hl=-1, caption="Our view after building a sample of each in every tool."))

    tools = "".join([
     card(1, "Gleam", about="Gleam is the specialist for viral giveaways: people earn extra entries by following, sharing or referring friends, and Gleam tracks and verifies those actions. It also has galleries and reward pages. Prices aren't listed on its FAQ, so you'll need its pricing page or a sales chat to compare.",
          verdict="your contest grows through shares and referrals."),
     hk(2, "Best for contest entry forms and quizzes on a free plan", [("Free plan", "Fair use 5,000 a month"), ("Photo uploads", "Free, 10 MB per file"), ("Quiz scoring", "Free"), ("Paid from", "$15 a month yearly")],
      ["Photo and video entries on the free plan, with camera upload on phones", "Quiz scoring and multiple endings for result pages", "Hidden fields and UTM tags show which channel brought each entry", "Sends entries to Sheets, Slack or webhooks free"],
      ["No bonus entries for shares or referrals", "No public voting gallery or winner picker", "Contest rules and prize terms are yours to write and host"],
      "you need a solid entry form or quiz and handle the draw yourself.",
      "Haikuform isn't a giveaway platform, and we won't pretend it is. What it does well is the form at the centre of a contest: email, photo or video upload from a phone camera, a question or two and a confirmation, with fair use of 5,000 responses a month free. Woorise's free plan stops at 500 entries and has no uploads, so a photo contest on Haikuform costs nothing until it's large. You pick the winner from the exported list."),
     card(3, "Interact", about="Interact builds personality and product quizzes that feed an email list, with outcome logic and branching made for that job. Its free plan allows 100 leads and 5 quizzes; Lite starts at $27 a month billed yearly.",
          verdict="the 'contest' is really a quiz that segments your list."),
     card(4, "involve.me", about="involve.me builds quizzes, calculators and multi-step funnels with payments, and paid plans have unlimited submissions. The free plan is small (50 a month, 1 funnel), so it's a paid tool for anyone running a real campaign.",
          verdict="you want quiz and calculator funnels with no entry cap."),
     card(5, "Outgrow", about="Outgrow focuses on interactive content for marketers: calculators, assessments, polls and recommendation quizzes, each with templates. Plans limit the number of leads, so check the cap against your expected entries.",
          verdict="you're building calculators and assessments, not giveaways."),
     card(6, "Jotform", about="Jotform has contest and sweepstakes templates and handles uploads and payments, but its free plan caps you at 5 forms and 100 submissions a month. Silver at $39 a month billed yearly allows 2,500 submissions.",
          verdict="the contest is one form among many your team runs."),
    ])

    body = f'''
<h2>Why people move off Woorise</h2>
<p>Woorise is a well-liked all-in-one tool for giveaways, photo contests, quizzes and landing pages, rated 4.7 from 58 reviews on Capterra. People look elsewhere for three reasons. The free plan has no file uploads and no integrations, so a photo contest needs a paid plan from day one. Entries are capped by plan, so a contest that goes well can push you up a tier mid-campaign. And teams that mostly run forms and quizzes find they're paying for giveaway features they rarely use.</p>
{wr}

<h2>Pick by the kind of campaign</h2>
{jobs}
<p>"Contest" covers very different jobs. A giveaway that spreads by sharing needs entry tracking and fraud checks. A photo contest needs uploads and perhaps voting. A quiz that ends in a prize draw is mostly a lead form with scoring. Name your job first; the right tool follows from it.</p>

<h2>The alternatives</h2>
<p>We checked each tool's own pricing and help pages on {C}. Haikuform is our product, so its card lists what it can't do for contests.</p>
{tools}

<h2>Entries, cost and the month a contest goes viral</h2>
{figure(cost)}
<p>Entry caps matter most in the month you least expect. A contest planned for 1,500 entries that gets shared by a bigger account can hit 5,000 in a week. On Woorise, Starter's 2,000 a month would then need an upgrade to Pro or Business. Ask each vendor what happens at the cap: whether new entries are refused, stored but hidden, or billed. Haikuform's free plan uses fair use of 5,000 responses a month, and paid plans raise it.</p>

<h2>Running a fair draw without a giveaway tool</h2>
<p>If you collect entries in a form builder, you'll pick the winner yourself. Keep it clean and provable:</p>
{ol(["Write the rules first: who can enter, closing date and time, prize, how the winner is chosen and when they're told.",
     "Ask for an email and a tick box confirming the person read the rules. In Haikuform, a required checkbox does this.",
     "Close the form at the stated time. Haikuform can open and close forms on set dates (new); otherwise close it by hand.",
     "Export entries as CSV, remove duplicates by email, and draw with a random number generator you can show to anyone who asks.",
     "Keep the export and a screenshot of the draw for as long as your local rules require."])}
<p>Contest and sweepstakes law differs by country and, in some places, by state. Some require no purchase to enter, some require registration for larger prizes. Check local rules before you launch; no tool on this page does that for you.</p>

<h2>Entry and marketing consent are two different ticks</h2>
<p>Most contests exist to grow an email list, and that's where many go wrong. Agreeing to the rules and agreeing to marketing emails are separate choices in much of the world, including the EU and UK. Put them in two checkboxes, make only the rules box required, and keep the marketing box unticked by default. Store the date and the wording people saw. Every tool on this page can do this; it's a form design choice, not a feature you buy.</p>
<p>It also helps your list. People who tick a marketing box on purpose chose to hear from you, so they are more likely to want what you send after the prize is gone than people signed up as the price of entry.</p>

<h2>Moving off Woorise</h2>
<p>Export your entries and subscriber lists before the plan ends. Rebuild each campaign's form, then copy the rules page and prize text to your own site or a form intro. If Woorise sent entries to an email tool, reconnect that in the new tool and send a test entry through. Redirect old campaign links so shared posts still land somewhere useful.</p>

<h2>When Woorise is still the right tool</h2>
<p>Keep Woorise if you run several kinds of giveaway and contest a year and like having entry forms, voting galleries and landing pages in one place. Its yearly price at 20% off is reasonable for that. It's the wrong fit only when most of what you run is plain forms and quizzes.</p>

<h2>Our verdict</h2>
<p>Gleam is the best Woorise alternative for giveaways that spread by sharing. Haikuform is the best free option for contest entry forms and quizzes, with photo uploads and fair use of 5,000 responses a month, as long as you handle the draw. Interact and involve.me suit quiz funnels, Outgrow suits calculators, and Jotform suits teams with many kinds of form.</p>
'''
    faq = [
     ("What is the best Woorise alternative?", "Gleam for viral giveaways with bonus entries. Haikuform for contest entry forms and quizzes on a free plan, with photo uploads and fair use of 5,000 responses a month."),
     ("Is Woorise free?", f"Yes, for up to 500 entries a month with 1 seat, but the free plan has no file uploads and no integrations, per its pricing page checked {C}."),
     ("Which plan do I need for a Woorise photo contest?", "Woorise lists photo contests on Pro, $39 a month."),
     ("Can Haikuform run a giveaway?", "It can run the entry form, with uploads, scoring and a confirmation. It doesn't track bonus entries for shares, host public voting or pick a winner, so you draw the winner from the exported list."),
     ("How do I pick a contest winner fairly?", "Remove duplicate entries, then use a random number generator you can show to others, and keep a record of the draw. Follow the rules you published and your local law."),
     ("Does Gleam have a free plan?", "Yes, its FAQ lists a free plan, with Hobby, Pro, Business and Premium above it. Prices aren't on the FAQ."),
     ("What's a cheap tool for a quiz with a prize?", "Haikuform includes quiz scoring and multiple result pages free. Interact's free plan allows 100 leads and 5 quizzes."),
    ]
    alt_page("woorise-alternatives", "6 Woorise alternatives for contests, quizzes and forms (2026) | Haikuform",
      "Woorise alternatives compared for giveaways, photo contests and quizzes: Gleam, Haikuform, Interact, involve.me, Outgrow and Jotform, with prices checked December 2026.",
      "The best Woorise alternatives in 2026", "Match the tool to the campaign: viral giveaway, photo contest or quiz.",
      "The best Woorise alternative for viral giveaways is Gleam, which rewards shares and referrals with extra entries. For contest entry forms and quizzes, Haikuform's free plan includes photo uploads and quiz scoring with fair use of 5,000 responses a month, though you pick the winner yourself. Woorise's free plan allows 500 entries with no uploads, and paid plans run $23 to $79 a month.",
      body, faq, items=["Gleam", "Haikuform", "Interact", "involve.me", "Outgrow", "Jotform"],
      related=("online-quiz-makers", "lead-generation-form-examples", f"{BASE}/interact-alternatives", "best-free-form-builders"),
      lede_scene=figure(entry))
