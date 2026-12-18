from vcommon import *

def build():
    fun = scene_funnel([("Started onboarding", 100, 100), ("Finished eligibility", 71, 80), ("Uploaded ID", 48, 62), ("Booked first call", 39, 54)],
        "Funnel of an onboarding flow from start to booked call", "Illustrative numbers, not measured data.",
        cap="An onboarding flow loses people at each step. Formsort prices by the number who start, not the number who finish.")

    cost = scene_bars("Monthly cost at 3,000 starts", [
        ("Haikuform Free", 0, "$0", True), ("Fillout Pro", 40, "$40", False),
        ("Typeform Business", 91, "$91 yearly", False), ("Jotform Gold", 99, "$99 yearly", False), ("Formsort Pro", 757, "about $757", False)],
        "Bar chart of monthly cost at 3,000 flow starts: Haikuform free, Fillout Pro $40, Typeform Business $91 billed yearly, Jotform Gold $99 billed yearly, Formsort Pro about $757",
        note=f"Checked {C}. Formsort: $279 for 1,000 starts plus 2 × $239 for extra thousands. The others count submitted responses, not starts, so at 3,000 starts each sits well inside its allowance. Only Jotform Gold here includes HIPAA features; Haikuform does not.")

    fs = table(["Formsort", "Price", "Starts a month", "Notes"], [
        ("Free", "$0", "100", "To try the builder"),
        ("Pro", "$279 a month", "1,000", "Then $239 per extra 1,000; yearly gives 2 months free"),
        ("Enterprise", "By quote", "Custom", "HIPAA with a BAA"),
    ], caption=f"From Formsort's own pricing page, checked {C}. Formsort states SOC 2 Type II.")

    hipaa = hl(table(["Tool", "HIPAA with a BAA", "Where"], [
        ("Formsort", "Yes", "Enterprise"),
        ("Jotform", "Yes", "Gold, $99 a month yearly"),
        ("Typeform", "Yes", "Enterprise only"),
        ("Feathery", "Ask", "By quote"),
        ("Heyflow", "Check its own page", ""),
        ("Fillout", "Check its own page", ""),
        ("<b>Haikuform</b>", "No", "Not for health data"),
    ], hl=-1, caption=f"From each vendor's own pricing or security pages where stated, checked {C}. Ask for a signed BAA before collecting any protected health information."))

    tools = "".join([
     card(1, "Feathery", about="Feathery is the closest to Formsort in spirit: engineering-friendly flows for finance and insurance intake, with data extraction from documents and deep logic. It's sold by quote, starting with a paid pilot, so it's a sales conversation rather than a sign-up.",
          verdict="you're in finance or insurance and want a developer-friendly flow builder."),
     card(2, "Heyflow", about="Heyflow builds polished multi-step flows for paid traffic, with a visual editor that marketers can run without engineers. It starts at EUR 19 a month with 50 responses and a 14-day trial, so price it at your real volume.",
          verdict="marketing owns the flow and the traffic comes from ads."),
     hk(3, "Best for onboarding flows that don't collect health data", [("Free plan", "Fair use 5,000 a month"), ("Logic", "Free, with visual flow map"), ("Counted by", "Responses, not starts"), ("Paid from", "$15 a month yearly")],
      ["Branching, calculations and API lookups during the flow, on the free plan", "Visual flow map to see every path", "Save and resume, hidden fields and prefill from your app", "Drop-off per question on every plan; payments and bookings built in"],
      ["No HIPAA and no BAA, so not for protected health information", "No own SOC 2 report; hosted on SOC 2 Type 2 infrastructure", "Built as a form builder, so flows deep inside your own app may need developer work"],
      "your onboarding isn't regulated health intake and you want logic without per-start pricing.",
      "Formsort's per-start pricing gets expensive as soon as traffic grows, because you pay for everyone who opens the flow, including those who leave on the first screen. Haikuform prices by plan with fair use of 5,000 responses a month free, and includes branching, external API lookups and a visual flow map on every plan. It doesn't offer HIPAA or a BAA, so don't use it for patient intake."),
     card(4, "Fillout", about="Fillout's free plan allows 1,000 responses a month with logic, payments, uploads and unlimited seats, and Pro is $40 a month for 5,000. It writes to Airtable, Notion and HubSpot natively, which suits startups running operations from those tools.",
          verdict="your flow feeds Airtable, Notion or HubSpot."),
     card(5, "Typeform", about="Typeform's one-question-at-a-time flows are easy for people to finish, and Business at $91 a month billed yearly includes 10,000 responses and drop-off reports. HIPAA is only on Enterprise.",
          verdict="completion rate matters most and the content isn't health data."),
     card(6, "Jotform", about="Jotform's Gold plan, at $99 a month billed yearly, includes HIPAA features and 10,000 submissions, which makes it the cheapest listed route to compliant health forms here. Its builder is form-first rather than flow-first.",
          verdict="you need HIPAA on a budget."),
    ])

    body = f'''
<h2>Formsort in brief</h2>
<p>Formsort is a flow builder for onboarding and intake: telehealth sign-ups, insurance quotes, loan applications. Product and engineering teams like it because flows are versioned, data can be validated against an API mid-flow, and it states SOC 2 Type II with HIPAA and a BAA on Enterprise. It prices by flow starts.</p>
{fs}

<h2>Why per-start pricing matters</h2>
<p>A start counts when someone opens the flow, whether or not they finish. If 3,000 people a month start your onboarding and 1,200 finish, Formsort bills for 3,000. Tools that count submitted responses bill for 1,200. That gap grows when you run ads, because paid traffic brings more people who look and leave.</p>
{figure(cost)}

<h2>Health data changes the shortlist</h2>
<p>If your flow collects protected health information, sort this out before features. You need a vendor that signs a business associate agreement (BAA) on the plan you'll buy.</p>
{hipaa}
<p>Among the tools here, Formsort Enterprise, Jotform Gold and Typeform Enterprise list HIPAA. Feathery may, by quote. Haikuform doesn't, and we'd rather lose the deal than have you put patient data where it shouldn't be.</p>

<h2>The alternatives</h2>
<p>We read each tool's own pricing and security pages on {C}. Haikuform is our product; its card lists what it lacks against Formsort.</p>
{tools}

<h2>What engineers will miss</h2>
<p>Product teams often pick Formsort for how it fits their engineering process, not just for what respondents see. Before you switch, ask each alternative how it handles these, and get the answer in a demo rather than a sales deck:</p>
{ul(["<b>Versions:</b> can you roll back a flow, and see who changed what?",
     "<b>Environments:</b> can you test a change without touching the live flow?",
     "<b>Validation:</b> can the flow call your API mid-way, for example to check eligibility? Haikuform can, with external API lookup.",
     "<b>Embedding:</b> is there an SDK, or only an iframe or script embed?",
     "<b>Data out:</b> webhooks with signatures, a REST API, and a way to replay failed deliveries."])}

<h2>Rebuilding an onboarding flow</h2>
{ol(["Export your Formsort flow's questions, logic and variable names, and document each API call it makes.",
     "Rebuild the steps that decide eligibility first, then the rest.",
     "Keep the same variable names for answers so your back end doesn't need changes.",
     "Run both flows side by side with a split of traffic and compare completion and data quality.",
     "Switch fully only after a week with no mismatches in your downstream records."])}
<h2>Measure the flow, not just the cost</h2>
<p>Switching tools is a good moment to fix the flow itself. Look at drop-off per step in your current data. Steps that ask for documents, payment details or a phone number usually lose the most people. Move them later where you can, explain why you need each one, and let people save and come back. Haikuform shows drop-off per question on every plan; Typeform shows it on Business; check how other tools report it.</p>
<p>Then compare like for like after the move: the share of starts that finish, time to finish and the share of finished records your team can act on without chasing. A cheaper tool that lowers completion isn't cheaper.</p>

<h2>Verdict</h2>
<p>For regulated health onboarding, stay with Formsort Enterprise or compare Jotform Gold and Typeform Enterprise, each with a BAA. For finance and insurance intake built by engineers, Feathery is the closest match. For onboarding that doesn't touch health data, Haikuform gives you logic, API lookups and a flow map without per-start pricing, and Fillout suits flows that feed Airtable or Notion.</p>
'''
    faq = [
     ("How much does Formsort cost?", f"Pro is $279 a month for 1,000 flow starts, then $239 per extra 1,000, per its pricing page checked {C}. A free plan allows 100 starts a month."),
     ("What counts as a start in Formsort?", "Someone opening the flow, whether they finish or not. Most other tools count submitted responses."),
     ("Is Formsort HIPAA compliant?", "It offers HIPAA with a BAA on Enterprise and states SOC 2 Type II."),
     ("Is Haikuform HIPAA compliant?", "No. Haikuform doesn't offer a BAA, so don't use it to collect protected health information."),
     ("What's the cheapest HIPAA form builder here?", "Jotform Gold at $99 a month billed yearly lists HIPAA features. Confirm the BAA with Jotform."),
     ("What is the best Formsort alternative?", "Feathery for engineer-built finance and insurance flows, and Haikuform for onboarding without health data, with logic and API lookups on its free plan."),
     ("Can a flow check data against my API mid-way?", "Formsort can, and Haikuform can with external API lookup. Ask other vendors how they do it."),
    ]
    alt_page("formsort-alternatives", "6 Formsort alternatives for onboarding flows (2026) | Haikuform",
      "Formsort alternatives compared on per-start pricing, HIPAA, logic and developer features: Feathery, Heyflow, Haikuform, Fillout, Typeform and Jotform, checked December 2026.",
      "The best Formsort alternatives in 2026", "Onboarding flows without paying for every visitor who opens them.",
      "The best Formsort alternative for engineer-built finance and insurance flows is Feathery. For onboarding that doesn't collect health data, Haikuform includes logic, API lookups and a visual flow map on its free plan and counts responses, not starts. For health data, compare Jotform Gold and Typeform Enterprise, which list HIPAA. Formsort Pro is $279 a month for 1,000 starts.",
      body, faq, items=["Feathery", "Heyflow", "Haikuform", "Fillout", "Typeform", "Jotform"],
      related=(f"{BASE}/feathery-alternatives", f"{BASE}/heyflow-alternatives", "typeform-alternatives", "fillout-alternatives"),
      lede_scene=figure(fun))
