from vcommon import *

def build():
    quote = scene_phone_custom([
        q(1, "Which service do you need?", opts("Deep clean", "Regular clean", "End of tenancy", pick=0)),
        q(2, "How many bedrooms?", opts("1", "2", "3", "4+", pick=2)),
        q(3, "Add-ons", opts("Oven", "Windows", "Carpets", pick=0)),
        done("Your estimate: $245", "We'll confirm the price and a time within the hour."),
    ], "A cleaning quote form on a phone that adds up a price as the person answers",
       cap="A quote calculator, the kind of form FormCrafts users build most. Every builder below handles the maths; they differ on how many quotes a month you get free.")

    vol = scene_bars("Monthly cost at 600 responses a month", [
        ("Haikuform Free", 0, "$0", True), ("Tally Free", 0, "$0", False), ("Fillout Free", 0, "$0", False),
        ("Cognito Pro", 19, "$19 yearly", False), ("FormCrafts", 49, "about $49", False), ("Jotform Bronze", 34, "$34 yearly", False)],
        "Bar chart of monthly cost at 600 responses a month: Haikuform, Tally and Fillout free, Cognito Forms Pro $19 billed yearly, FormCrafts about $49, Jotform Bronze $34 billed yearly",
        note=f"Checked {C}. FormCrafts' paid plan includes 500 responses; the estimate adds 100 extra responses at $0.10 each from a PricingSaaS listing. Cognito Pro's response allowance should be checked on its page.")

    fc = table(["FormCrafts", "Free", "Paid"], [
        ("Price", "$0", "From $39 a month"),
        ("Responses", "100", "500 included; extra responses charged (listing)"),
        ("Logic and calculations", "Yes", "Yes"),
        ("Save and resume", "Yes", "Yes"),
        ("File uploads", "25 MB", "Larger on higher tiers"),
        ("Extra users", "n/a", "$10 each (listing)"),
    ], hl=-1, caption=f"From FormCrafts' own comparison page and a PricingSaaS listing, checked {C}.")

    cmp = hl(table(["Builder", "Free responses", "Calculations free", "Paid from", "Best at"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Yes, plus calculator fields", "$15 a month yearly", "Quotes with payments and bookings"),
        ("Tally", "Unlimited, fair use", "Yes", "$24 a month monthly", "Simple forms built by typing"),
        ("Fillout", "1,000 a month", "Yes", "$15 a month yearly", "Forms that feed Airtable or Notion"),
        ("Cognito Forms", "100 entries a month", "Yes, strong", "$19 a month yearly", "Repeating sections and complex maths"),
        ("Paperform", "30 a month", "Yes", "$49 a month yearly", "Forms that look like a web page"),
        ("Jotform", "100 a month, 5 forms", "Yes", "$34 a month yearly", "Templates and widgets"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}."))

    tools = "".join([
     hk(1, "Best FormCrafts alternative for quotes and calculators", [("Free plan", "Fair use 5,000 a month"), ("Calculations", "Free"), ("Uploads", "10 MB per file free"), ("Paid from", "$15 a month yearly")],
      ["Variables, formulas and a calculator field on the free plan", "Take a deposit or full payment at the end of the quote", "Let people book a slot after they see the price", "Save and resume on long forms"],
      ["Smaller free upload cap than FormCrafts (10 MB vs 25 MB)", "Extra seats need a paid plan", "Fewer niche widgets than Jotform"],
      "you build quote and price calculators and want far more free responses.",
      "FormCrafts is good at calculations, and so is Haikuform: variables, formulas, scores and a calculator field that shows a running total. The difference is volume and what happens after the price. Haikuform's free plan has fair use of 5,000 responses a month against FormCrafts' 100, and the same form can take a deposit and book a time, so a quote becomes a job without a second tool."),
     card(2, "Tally", about="Tally handles calculations and logic on its free plan with no response cap beyond fair use, which fixes FormCrafts' biggest limit outright. You build by typing, like writing a document, which is fast for simple quotes but less visual than FormCrafts' editor for long price tables.",
          verdict="your calculators are short and you want unlimited free responses."),
     card(3, "Fillout", about="Fillout's free plan allows 1,000 responses a month with calculations, payments and PDF generation, and it writes straight into Airtable, Notion and HubSpot. If your FormCrafts quotes end up in a CRM or a base, Fillout cuts out the sync step.",
          verdict="quotes must land in Airtable, Notion or HubSpot without extra tools."),
     card(4, "Cognito Forms", about="Cognito Forms is the specialist for heavy maths: repeating sections where each row has its own subtotal, conditional pricing and Excel-style functions. Its free plan allows 100 entries a month, like FormCrafts, but Pro is cheaper at $19 a month billed yearly.",
          verdict="your forms have line items, repeating rows or tricky formulas."),
     card(5, "Paperform", about="Paperform turns a calculator into something that reads like a product page, with images, text and the price woven together. The free plan allows 30 submissions a month and Pro is $49 billed yearly, so it's a step up in price from FormCrafts rather than a saving.",
          verdict="the quote page doubles as a sales page and design matters most."),
     card(6, "Jotform", about="Jotform's calculation widget and huge template library make it easy to start, but its free plan stops at 5 forms and 100 submissions, no more room than FormCrafts. Bronze at $34 a month billed yearly raises that to 25 forms and 1,000 submissions.",
          verdict="you want a ready-made calculator template and a few forms."),
    ])

    body = f'''
<h2>Quick picks</h2>
{ul(["<b>More free responses with calculations:</b> Haikuform (fair use 5,000) or Tally (unlimited, fair use).",
     "<b>Quotes that go straight into a database:</b> Fillout.",
     "<b>Line items and complex maths:</b> Cognito Forms.",
     "<b>A calculator that looks like a sales page:</b> Paperform.",
     "<b>A template for every kind of form:</b> Jotform."])}

<h2>FormCrafts in brief</h2>
<p>FormCrafts is a hosted form builder that does a lot on its free plan: unlimited forms, conditional logic, calculations, save-and-resume and 25 MB uploads. Businesses use it most for quote forms, order forms and multi-page applications, and it's well rated on the HubSpot marketplace (4.8). The limit people hit is volume. The free plan includes 100 responses, and paid plans start at $39 a month for 500.</p>
{fc}
<p>That pricing works well for low-volume, high-value forms: a builder or architect might get 40 enquiries a month and never think about it. It works badly for anything public and busy. A cleaning company or a tutoring service running ads to a quote form can pass 500 responses in a good month and start paying per response on top.</p>
{figure(vol)}

<h2>FormCrafts alternatives compared</h2>
{cmp}

<h2>The alternatives in detail</h2>
<p>We read each tool's own pricing and help pages on {C} and built the same cleaning quote in each one to see how the maths works. Haikuform is our product; its card says where it trails.</p>
{tools}

<h2>How each one handles the maths</h2>
{hl(table(["Builder", "How you write formulas", "Running total shown", "Can charge the total"], [
  ("<b>Haikuform</b>", "Variables and formulas, plus a calculator field", "Yes", "Yes, Stripe, Razorpay or PayPal"),
  ("Tally", "Calculated fields in the doc", "Yes", "Yes, Stripe"),
  ("Fillout", "Formula fields", "Yes", "Yes"),
  ("Cognito Forms", "Excel-style functions", "Yes", "Yes"),
  ("Paperform", "Calculation fields", "Yes", "Yes"),
  ("Jotform", "Form calculation widget", "Yes", "Yes, many gateways"),
], hl=-1, caption=f"From each tool's help pages, checked {C}."))}
<p>All six can add, multiply and show a price. The differences show up at the edges. Cognito is the only one where a repeating section (add another room, add another item) gets its own subtotal without workarounds. Haikuform and Paperform let the same form take a booking after the price, which matters for service businesses. Tally and Fillout keep formulas simple, which is fine for most quotes and frustrating for a few.</p>

<h2>What 600 quotes a month really costs</h2>
<p>Response limits sound abstract until you price a busy month. Take a home services business running local ads that bring in about 600 quote requests a month. On FormCrafts that means a paid plan for the first 500 plus about 100 extra responses, so roughly $49 a month by the listing's per-response price, and more in spring when demand peaks. Cognito Forms and Jotform both need a paid plan at that volume too. Haikuform, Tally and Fillout stay free at 600, which leaves the budget for the ads that bring the quotes in.</p>
<p>Volume isn't the only cost. Count what each plan charges for the things a quote form leads to: a payment fee on deposits, a seat for the person who answers enquiries, and a way to send the quote to your CRM. Haikuform charges no platform fee on payments on any plan, which is worth checking on whichever tool you shortlist.</p>

<h2>Design the quote so people finish it</h2>
<p>Whatever you move to, three habits from the best quote forms carry over. Ask the questions that change the price first, so the estimate takes shape early. Show the running total as soon as it's meaningful; people who see a number keep going. And say plainly whether the figure is an estimate or a fixed price, so the follow-up call isn't spent explaining the gap.</p>

<h2>Moving off FormCrafts</h2>
<p>Export responses from each form as CSV before you cancel. Then rebuild forms in order of traffic, starting with the one that brings in most work. Recreate every formula and test it with three or four real past quotes, checking the totals match to the cent; rounding and tax order are where errors hide. If FormCrafts sends entries to HubSpot, set up the new connection and send a test before switching the live form. Our <a href="/guides/best-online-form-builders#how-to-switch-form-builders">switching checklist</a> covers links and embeds.</p>

<h2>When to stay with FormCrafts</h2>
<p>Stay if your volume is low and steady, under 100 responses a month on the free plan or under 500 on paid, and the forms work. FormCrafts' free plan has 25 MB uploads, more than several rivals, and save-and-resume free, which matters for long applications. Stay too if your team relies on its HubSpot app and you'd rather not rebuild that connection.</p>

<h2>Our verdict</h2>
<p>FormCrafts is capable, but 100 free responses is the tightest limit here. Haikuform keeps calculations free with fair use of 5,000 responses and adds payments and bookings. Tally is the pick for unlimited simple forms, Fillout for database-backed quotes and Cognito Forms for line-item maths.</p>
'''
    faq = [
     ("What is the best FormCrafts alternative?", "Haikuform for quote and price forms, since calculations, payments and bookings are free with fair use of 5,000 responses a month. Tally suits unlimited simple forms and Cognito Forms suits complex line-item maths."),
     ("How many responses does FormCrafts allow for free?", f"100, according to FormCrafts' own comparison page, checked {C}. Paid plans start at $39 a month for 500."),
     ("Does FormCrafts charge for extra responses?", "A PricingSaaS listing shows extra responses at $0.10 each on Standard, $0.02 on Plus and $0.01 on Business. Check FormCrafts' page before relying on these."),
     ("Which free form builder has calculations?", "Haikuform, Tally, Fillout, Cognito Forms and Jotform all include calculations on their free plans."),
     ("Can I take a payment after showing a quote?", "Yes in Haikuform, Tally, Fillout, Cognito Forms, Paperform and Jotform. Haikuform can also book a time slot in the same form."),
     ("Is FormCrafts good for HubSpot?", "It has a HubSpot app rated 4.8. Haikuform connects to HubSpot on Starter, and Fillout connects on its free plan."),
     ("What's FormCrafts' upload limit?", "25 MB per file on the free plan, per its comparison page. Haikuform's free plan allows 10 MB per file and 50 MB on Starter."),
    ]
    alt_page("formcrafts-alternatives", "6 FormCrafts alternatives in 2026 (more free responses) | Haikuform",
      "FormCrafts alternatives compared on free responses, calculations, payments and price: Haikuform, Tally, Fillout, Cognito Forms, Paperform and Jotform, checked December 2026.",
      "The best FormCrafts alternatives in 2026", "Keep the calculations and the logic. Lose the 100-response ceiling.",
      "The best FormCrafts alternative for quote and price forms is Haikuform, which includes calculations, payments and bookings on its free plan with fair use of 5,000 responses a month. Tally is best for unlimited simple forms, Fillout for quotes that feed a database, and Cognito Forms for line-item maths. FormCrafts' free plan allows 100 responses, and paid plans start at $39 a month for 500.",
      body, faq, items=["Haikuform", "Tally", "Fillout", "Cognito Forms", "Paperform", "Jotform"],
      related=("quote-request-form", "cognito-forms-alternatives", "order-form-template", "best-free-form-builders"),
      lede_scene=figure(quote))
