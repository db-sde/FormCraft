from common import *

def build():
    C = PRICES_CHECKED
    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Haikuform keeps what people like about Typeform, the one-question-at-a-time style, and removes the response pressure. The Free plan includes unlimited forms, all 30 question types, logic, calculations, payments with no Haikuform fee and bookings, with fair use of 5,000 responses a month. You can also switch any form to a classic page layout. Starter, at $15 a month billed yearly, removes the badge, adds 3 seats and AI form drafting, with fair use of 10,000 responses.",
     "Tally": "Tally is the most popular free alternative. Its free plan has unlimited forms and submissions within fair use, and you build by typing, like a document. Forms show as a page by default rather than one question at a time, so the feel is different from Typeform's. Pro is $24 a month billed monthly, with two months off yearly.",
     "Youform": "Youform is built to look and feel like Typeform. Its free plan has unlimited forms and responses, and Pro costs $20 a month billed yearly, which is where payments through Stripe begin. Bookings work through Calendly, Cal.com or SavvyCal rather than a built-in booking question.",
     "Fillout": "Fillout offers both page and one-question-at-a-time forms, a free plan with 1,000 responses a month and unlimited seats, and deep links to Airtable and Notion. Paid plans start at $15 a month billed yearly.",
     "Jotform": "Jotform's card forms show one question at a time, and its builder can do far more than Typeform's: approvals, PDFs, many payment providers and a huge template library. Its free plan allows 5 forms and 100 submissions a month, and paid plans start at $34 a month billed yearly for one user.",
     "Paperform": "Paperform's forms read like web pages, mixing text, images and questions. It can also show one question at a time. It's good for order forms and small shops. The free plan allows 30 submissions a month; paid plans start at $49 a month billed yearly.",
     "Formbricks": "Formbricks is open source. Its Community Edition is free to self-host under the AGPLv3 licence, which suits teams with developers who want full control of their data. It's strongest for in-product surveys and feedback. Paid plans are priced on request.",
     "Google Forms": "If you mostly used Typeform for internal surveys, Google Forms may be all you need: free, no stated response cap and answers in Google Sheets. You lose Typeform's design, one-question style and payments.",
     "SurveyMonkey": "If your Typeforms are mainly research surveys, SurveyMonkey adds analysis, benchmarks and an audience panel. It's priced for heavier survey users, from $39 a month on its Advantage Annual plan, with $0.15 for each response over the limit.",
     "Zoho Forms": "Zoho Forms suits teams already using Zoho CRM. The free plan allows 3 forms and 500 submissions a month for 1 user. It adds approvals and offline mobile forms.",
    })
    cmp = table(["Tool", "One question at a time", "Free plan", "Paid from (yearly)"], [
        ("<b>Haikuform</b>", "Yes, or classic page", "Unlimited forms, fair use 5,000 a month", "$15 a month"),
        ("Typeform", "Yes", "10 responses a month", "$28 a month (100 responses)"),
        ("Tally", "Page by default", "Unlimited, fair use", "$24 a month monthly, 2 months off yearly"),
        ("Youform", "Yes", "Unlimited forms and responses", "$20 a month"),
        ("Fillout", "Yes, or page", "1,000 a month, unlimited seats", "$15 a month"),
        ("Jotform", "Yes (card forms)", "5 forms, 100 a month", "$34 a month"),
        ("Paperform", "Yes, or page", "30 a month", "$49 a month"),
        ("Formbricks", "Yes", "Self-hosted Community Edition", "On request"),
        ("Google Forms", "No", "Free, no stated cap", "Free"),
        ("SurveyMonkey", "Optional", "Basic, 10 questions per survey", "$39 a month"),
        ("Zoho Forms", "Optional", "3 forms, 500 a month", "See Zoho's pricing page"),
    ], hl=-1, caption=f"From each company's own pricing page, checked {C}. Youform was checked on 11 December 2026.")
    cmp = cmp.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    bars = scene_bars("Cheapest plan for 1,000 responses a month", [
        ("Typeform", 56, "$56", False), ("Jotform", 34, "$34", False), ("Tally", 0, "$0", False), ("Youform", 0, "$0", False), ("Fillout", 0, "$0", False), ("Haikuform", 0, "$0", True)],
        "Bar chart of the cheapest plan for 1,000 responses a month: Typeform $56, Jotform $34, and Tally, Youform, Fillout and Haikuform free",
        note=f"Monthly price billed yearly, one user, checked {C}.")
    tools = "".join([
     tool(1, "Haikuform", "Best overall Typeform alternative", [("Style", "One at a time or page"), ("Free plan", "Fair use 5,000 a month"), ("Payments", "Yes, 0% fee"), ("Paid from", "$15 a month yearly")],
      ["Typeform-style forms without tight response caps", "Payments and bookings on the free plan", "Unlimited forms on every plan"],
      ["Fewer third-party integrations than Typeform today; Zapier and Make come after launch", "Small badge on free forms"],
      "you like Typeform's style but not its pricing.", us=True, link="/compare/typeform"),
     tool(2, "Tally", "Best free alternative for simple forms", [("Style", "Page by default"), ("Free plan", "Unlimited, fair use"), ("Paid from", "$24 a month monthly"), ("Builder", "Doc-style")],
      ["Very generous free plan", "Fast to build"], ["Different feel from Typeform", "Branding removal is paid"],
      "you want the most free and don't need one question at a time.", link="/compare/tally"),
     tool(3, "Youform", "Best Typeform lookalike", [("Style", "One at a time"), ("Free plan", "Unlimited"), ("Payments", "From Pro"), ("Paid from", "$20 a month yearly")],
      ["Very close to Typeform's feel", "Unlimited free responses"], ["No payments on free", "Bookings through other tools"],
      "you want Typeform's look, free.", link="/compare/youform"),
     tool(4, "Fillout", "Best for Airtable and Notion teams", [("Style", "Both"), ("Free plan", "1,000 a month"), ("Seats", "Unlimited"), ("Paid from", "$15 a month yearly")],
      ["Unlimited seats free", "Strong database links"], ["1,000 free responses a month"], "your team works in Airtable or Notion."),
     tool(5, "Jotform", "Best for advanced business features", [("Style", "Card forms"), ("Free plan", "5 forms, 100 a month"), ("Paid from", "$34 a month yearly"), ("Users", "1 per plan")],
      ["Huge feature and template range", "Many payment providers"], ["Busy builder", "Low free limits"], "you need approvals, PDFs or a specific payment provider.", link="/compare/jotform"),
     tool(6, "Paperform", "Best for page-style forms and shops", [("Style", "Both"), ("Free plan", "30 a month"), ("Paid from", "$49 a month yearly"), ("Trial", "7 days")],
      ["Forms that read like web pages"], ["Pricier than most"], "your form is a small sales page."),
     tool(7, "Formbricks", "Best open-source alternative", [("Licence", "AGPLv3"), ("Hosting", "Self-hosted free"), ("Paid", "On request"), ("Focus", "Product surveys")],
      ["Full control of your data", "Open source"], ["Needs a developer to self-host"], "you have developers and want to host it yourself."),
     tool(8, "Google Forms", "Best free option for internal forms", [("Style", "Page"), ("Cost", "Free"), ("Responses", "No stated cap"), ("Payments", "No")],
      ["Free and familiar"], ["Plain design; no payments"], "your forms are internal and design doesn't matter.", link="/compare/google-forms"),
     tool(9, "SurveyMonkey", "Best for research surveys", [("Free plan", "10 questions per survey"), ("Paid from", "$39 a month yearly"), ("Extra responses", "$0.15 each"), ("Focus", "Surveys")],
      ["Analysis and benchmarks"], ["Expensive for one person"], "you run large surveys and need analysis.", link=f"{BASE}/surveymonkey-alternatives"),
     tool(10, "Zoho Forms", "Best for Zoho users", [("Free plan", "3 forms, 500 a month"), ("Users", "1 on free"), ("Extras", "Approvals, offline"), ("CRM", "Zoho CRM")],
      ["Fits Zoho well"], ["Only 3 free forms"], "you already use Zoho."),
    ])

    body = f'''
<h2>Why people look for a Typeform alternative</h2>
<p>Typeform made forms feel like a conversation, and many people love how its forms look and work. The reasons people look elsewhere are almost always about price and limits rather than quality:</p>
{ul(["<b>Response limits.</b> The free plan allows 10 responses a month and Basic allows 100, counted across all your forms. One busy form can use up the allowance for the rest.",
     "<b>Costs that rise with success.</b> A form that does well pushes you into a higher plan. For 1,000 responses a month you need the Plus plan, at $56 a month billed yearly.",
     "<b>Seats.</b> Basic is for one person. More people means a higher plan.",
     f"<b>Monthly billing is higher.</b> Basic is $28 a month billed yearly and $39 billed monthly, checked {C}."])}
<p>If those limits don't affect you, Typeform is still a strong choice. If they do, there are now several tools that offer a similar experience with far more room to grow.</p>
{figure(bars)}


<h2>Typeform's pricing, explained</h2>
<p>To compare alternatives fairly, it helps to know exactly what Typeform charges. These are the plans on Typeform's pricing page, for one account.</p>
{table(["Plan", "Price a month (yearly)", "Price a month (monthly)", "Responses a month", "Seats"], [
  ("Free", "$0", "$0", "10", "1"),
  ("Basic", "$28", "$39", "100", "1"),
  ("Plus", "$56", "$79", "1,000", "3"),
  ("Business", "$91", "$129", "10,000", "5"),
], hl=-1, caption=f"From Typeform's pricing page, checked {C}. The page also showed a second, lower set of prices in some views; we've used the main plan table.")}
<p>The key point is that responses are counted across all your forms each month. If you run a contact form, a feedback survey and an event sign-up, they share the same allowance. At 10,000 responses a month, Typeform's Business plan costs $91 a month billed yearly. On Haikuform, the same volume fits within fair use on Starter at $15 a month billed yearly.</p>

<h2>Typeform alternatives compared</h2>
{cmp}

<h2>How we chose and ranked them</h2>
<p>We focused on tools that can do what people use Typeform for: one-question-at-a-time forms, surveys, lead forms and quizzes. We read each company's own pricing and feature pages in December 2026, and ranked them on how close they come to Typeform's experience, how much they allow for free, what they cost at 1,000 and 10,000 responses a month, and what they add that Typeform doesn't, such as bookings or self-hosting. We make Haikuform, which is first; we've been clear where others are better.</p>

<h2>The 10 best Typeform alternatives</h2>
{tools}


<p>If Tally is the other tool on your list, our <a href="/guides/typeform-vs-tally">Typeform vs Tally</a> guide compares the two head to head.</p>

<h2>Haikuform vs Typeform in detail</h2>
<p>Since we recommend Haikuform first, here's an honest side-by-side on the points people ask about most.</p>
{table(["", "Typeform", "Haikuform"], [
  ("Free plan", "10 responses a month", "Unlimited forms, fair use 5,000 responses a month"),
  ("Entry paid plan", "Basic, $28 a month yearly, 100 responses, 1 seat", "Starter, $15 a month yearly, fair use 10,000, 3 seats"),
  ("Form style", "One question at a time", "One question at a time or a classic page"),
  ("Payments", "Stripe", "Stripe, Razorpay and PayPal, 0% Haikuform fee"),
  ("Bookings", "Through integrations", "Built-in booking question; Google Calendar from Starter"),
  ("Logic", "Branching, scoring, calculations", "Jumps, show and hide, required-if, page logic, calculations, visual flow map"),
  ("AI form drafting", "Yes", "Yes, from Starter"),
  ("Integrations", "Large directory", "Google Sheets, Slack, HubSpot, webhooks and more; Zapier and Make after launch"),
  ("Track record", "Many years, very widely used", "New"),
], hl=2, caption=f"Typeform from its pricing page, checked {C}. Haikuform from our pricing and feature pages, December 2026.")}
<p>Where Typeform is ahead: it's been refined over many years, has a very large integration directory and is a known name your team may already trust. Where Haikuform is ahead: much more room on the free and entry plans, payments in more currencies and methods, and bookings in the same form. If your volumes are low and you rely on a Typeform-only integration, staying put is reasonable. If you're paying for responses, try the same form on both.</p>

<h2>A simple test before you switch</h2>
<p>The quickest way to choose is to rebuild your most important Typeform in two alternatives and run each for a week or two. Compare four things: how long it took to build, how it looks on a phone, how many people who start it finish it, and whether answers arrive where your team works. Completion rate is the number to watch; our <a href="{BASE}/form-conversion-rate-benchmarks">form benchmarks</a> explain what's typical. If the new form does at least as well and costs less, move the rest.</p>

<h2>Typeform alternatives for agencies</h2>
<p>Agencies often run forms for many clients, which multiplies both responses and seats. Look for client workspaces, the ability to remove the builder's branding fully and client logins, so each client sees only their own forms and answers. Haikuform's Agency plan includes your own workspace plus 10 client workspaces, full white-label and client logins, at $119 a month billed yearly; extra client workspaces cost $9 a month each. Jotform and Typeform offer team and enterprise plans priced on request for larger setups.</p>

<p>Youform copies much of Typeform's one-question style at a lower price. Our guide to <a href="/guides/youform-alternatives">Youform alternatives</a> covers when it is enough. If Jotform is the other name on your list, see our <a href="/guides/typeform-vs-jotform">Typeform vs Jotform</a> comparison.</p>

<h2>Which Typeform alternative should you choose?</h2>
{table(["If you want", "Choose"], [
  ("Typeform's style without tight response limits", "Haikuform or Youform"),
  ("Payments and bookings in the same form", "Haikuform"),
  ("The most generous free plan for simple forms", "Tally"),
  ("Free seats for a whole team", "Fillout"),
  ("Every advanced feature in one place", "Jotform"),
  ("To host it yourself", "Formbricks"),
  ("Free internal surveys", "Google Forms"),
  ("Research-grade survey analysis", "SurveyMonkey"),
], hl=-1)}
{figure(scene_split("Most Typeform alternatives now offer both styles. Haikuform lets you switch any form between them."))}


<h2>The best Typeform alternative for each kind of form</h2>
<h3>Lead generation forms</h3>
<p>Typeform is popular for lead forms because the conversational style feels personal. What matters most here is logic to qualify leads, hidden fields to track where they came from, and a fast route into your CRM. Haikuform, Fillout and Jotform all handle these well. Haikuform also lets qualified leads book a call at the end of the form. See our <a href="{BASE}/lead-generation-form-examples">lead form examples</a>.</p>
<h3>Surveys and feedback</h3>
<p>For customer feedback and NPS surveys, any of the conversational builders work well. For academic or market research with weighting, quotas and panels, a specialist like SurveyMonkey goes further. If your surveys run inside your own product, Formbricks is built for that.</p>
<h3>Quizzes</h3>
<p>Typeform's scoring and outcome screens are good for personality and product-finder quizzes. Haikuform's quiz maker scores answers and shows different endings, Jotform and Paperform have quiz features too, and Tally handles simple scored quizzes.</p>
<h3>Applications and registrations</h3>
<p>Applications often need file uploads, longer answers and a way to save progress. Check upload limits on the free plan: Tally allows 10 MB per file and Fillout 20 MB on free. Haikuform saves unfinished answers on paid plans so you can follow up with people who didn't finish.</p>
<h3>Orders and payments</h3>
<p>If your form takes money, check whether payments are on the plan you'll use and whether the builder adds a fee. Haikuform takes payments through Stripe, Razorpay and PayPal on every plan with no Haikuform fee, which makes it a good fit for Indian businesses that want UPI through Razorpay.</p>

<h2>Features to compare before you switch</h2>
{table(["Feature", "Why it matters", "Questions to ask"], [
  ("One question at a time", "The style that made Typeform popular", "Can each form switch between styles?"),
  ("Logic", "Shorter, more relevant forms", "Can it show or hide single questions, not just jump?"),
  ("Calculations and scoring", "Quotes, quizzes, lead scores", "Are calculator fields on the free plan?"),
  ("Hidden fields", "Track where leads came from", "Can you pass UTM tags into the form?"),
  ("Payments", "Take money in the form", "Which providers, and is there a builder fee?"),
  ("Bookings", "Let people book a call or appointment", "Built in, or through another tool?"),
  ("Integrations", "Answers reach your tools", "Does it connect to your CRM directly?"),
  ("Seats", "Team access", "How many on the plan you'll buy?"),
  ("Data location", "Privacy and compliance", "Where is data stored, and what's certified?"),
  ("Branding", "Your brand, not theirs", "Which plan removes the badge and adds your domain?"),
], hl=-1)}

<h2>What you might miss when you leave Typeform</h2>
<p>Switching is easier when you know what you're giving up. Depending on the tool you choose, you may miss:</p>
{ul(["<b>Typeform's polish.</b> Its transitions, layouts and templates are carefully designed. The best alternatives come close; a few don't.",
     "<b>Its integrations.</b> Typeform connects directly to many apps. Check that your new tool connects to the ones you use, or plan to use Zapier or webhooks.",
     "<b>Familiar links and reports.</b> Old Typeform links stop working when you close the forms, and your reports stay in Typeform unless you export them.",
     "<b>Features you set up long ago</b>, such as hidden fields passed from emails, or scoring on a quiz. List these before you move."])}

<h2>How to move from Typeform</h2>
{ol(["List every live form and the integrations each one uses.",
     "Export your responses from Typeform to CSV, so you keep your history.",
     "Rebuild each form from a template or with an AI form builder. In Haikuform, describing the form on a paid plan gives you a first draft in seconds.",
     "Recreate logic, hidden fields and scoring. Test each path with a few practice answers.",
     "Reconnect Google Sheets, your CRM, Slack or webhooks.",
     "Swap the links on your website, emails and ads on the same day, then close the old forms with a note pointing to the new ones."])}
{figure(scene_logic(cap="Rebuilding Typeform logic in Haikuform's visual flow map."))}


<h2>Data, privacy and compliance</h2>
<p>When you move forms, you also move where your respondents' answers live. Before you switch, check three things on the new tool's own security and privacy pages: where data is stored, which certifications the company itself holds (not just its cloud provider), and how you can export or delete data on request. Typeform, Jotform and SurveyMonkey publish detailed compliance information for larger customers. Haikuform stores data in Sydney, Australia, on Supabase and Vercel infrastructure that holds SOC 2 Type 2 reports; Haikuform itself doesn't yet hold its own SOC 2 report, and our <a href="/security">security page</a> says so plainly. Self-hosting Formbricks keeps data on your own servers, which some regulated teams prefer.</p>

<h2>Moving hidden fields, scores and integrations</h2>
<p>The parts of a Typeform people forget are the ones they can't see. Hidden fields pass details like a campaign name or customer ID into the form from a link; scores add up quiz or lead points; and integrations send answers onwards. When you rebuild, write down each hidden field's name and every link that fills it, recreate the scoring rules and test them with sample answers, and reconnect each integration before you swap links. Haikuform supports hidden fields, UTM tags and prefill, and you can check every logic path on the visual flow map before publishing.</p>

<h2>When to stay with Typeform</h2>
<p>Typeform is still a good fit if your forms get a modest number of high-value responses, such as applications or enterprise leads, where design and brand matter more than price. It's also worth staying if you rely on an integration only Typeform offers, or if your team has years of reports built around it. Price your actual monthly volume on both before you decide; for some teams the difference is small.</p>

<h2>Our verdict</h2>
<p>If you like Typeform's style but not its response caps, Haikuform and Youform keep the one-question experience with far more room on their free plans. Haikuform adds payments with no Haikuform fee and bookings on every plan, which makes it our pick for business forms. Tally is the best free choice if a page-style form suits you, Fillout is best for teams on Airtable or Notion, and Jotform is the pick when you need a specific advanced feature.</p>
'''
    faq = [
     ("What is the best alternative to Typeform?", "Haikuform for Typeform-style business forms with payments and bookings, Youform for a close lookalike with a free plan, and Tally for the most generous free plan for simple forms."),
     ("Is there a free Typeform alternative?", f"Yes. Haikuform, Tally, Youform and Fillout all have free plans with unlimited forms. Tally and Youform don't cap free responses, Haikuform's fair use is 5,000 a month and Fillout allows 1,000, checked {C}."),
     ("How many responses does Typeform's free plan allow?", f"10 responses a month across all forms, according to Typeform's pricing page on {C}."),
     ("Why is Typeform so expensive?", "Typeform prices by responses, so costs rise as your forms get busier. For 1,000 responses a month, the Plus plan costs $56 a month billed yearly."),
     ("Can I import my Typeforms into another builder?", "Most builders don't import Typeforms directly. Export your responses to CSV, then rebuild the forms from templates or with an AI form builder."),
     ("Which Typeform alternative takes payments?", "Haikuform takes payments on every plan with no Haikuform fee. Jotform and Paperform take payments too, and Youform from its Pro plan."),
     ("Is there an open-source Typeform alternative?", "Yes. Formbricks has a free, self-hosted Community Edition under the AGPLv3 licence."),
    ]
    pillar("typeform-alternatives", "10 best Typeform alternatives in 2027 (free and cheaper) | Haikuform",
      "Typeform-style forms without tight response caps: 10 alternatives compared on free plans, price at 1,000 responses, payments, bookings and style. Checked December 2026.",
      "The 10 best Typeform alternatives in 2027", "Keep the one-question-at-a-time experience and lose the response pressure. Here's how the alternatives compare.",
      f"Haikuform is the best Typeform alternative for business forms: one question at a time or a classic page, unlimited forms, payments with no Haikuform fee and bookings, with fair use of 5,000 responses a month free. Youform is the closest lookalike, and Tally has the most generous free plan for simple forms. Typeform's own free plan allows 10 responses a month, checked {C}.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Youform", "Fillout", "Jotform", "Paperform", "Formbricks", "Google Forms", "SurveyMonkey", "Zoho Forms"],
      related=("typeform-vs-jotform-vs-google-forms", "conversational-forms", "jotform-alternatives", "best-free-form-builders"),
      lede_scene=figure(scene_phone("feedback", "One question at a time, on a phone, in Haikuform.")))
