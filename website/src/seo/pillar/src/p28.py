from alt import *

def build():
    hp = table(["Heyflow plan", "Price", "Responses a month", "Notable features"], [
        ("Starter", "EUR 19 a month", "50", "Core funnel builder"),
        ("Growth", "EUR 89 a month", "250", "2 seats, branding removal, payments, SMS phone verification"),
        ("Scale", "EUR 239 a month", "1,000", "A/B tests, webhooks"),
        ("Enterprise", "From EUR 1,100 a month", "Custom", "Enterprise controls"),
    ], hl=-1, caption=f"From Heyflow's pricing page, checked {C}. Prices exclude VAT. A 14-day trial is offered.")

    cmp = hl(table(["Tool", "Free plan", "Cheapest paid", "Responses on cheapest paid", "Webhooks"], [
        ("<b>Haikuform</b>", "Yes, fair use 5,000 a month", "$15 a month yearly", "Fair use 10,000 a month", "Every plan"),
        ("Heyflow", "No, 14-day trial", "EUR 19 a month", "50", "Scale plan"),
        ("involve.me", "50 submissions, 1 funnel", "$29 a month yearly", "Unlimited, 3 funnels", "Check plan"),
        ("Typeform", "10 a month", "$28 a month yearly", "100", "Yes"),
        ("Fillout", "1,000 a month", "$15 a month yearly", "Higher allowance", "Yes"),
        ("Outgrow", "Forms and surveys, 100 leads", "$14 a month yearly", "Capped by plan", "Check plan"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "1,000", "Yes"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}. 'Check plan' means the page we read didn't make the plan clear."))

    bars = scene_bars("Cheapest plan that allows about 1,000 responses a month", [
        ("Heyflow Scale", 239, "EUR 239", False), ("Typeform Plus", 56, "$56", False), ("Jotform Bronze", 34, "$34", False),
        ("involve.me Start", 29, "$29", False), ("Haikuform Starter", 15, "$15", True)],
        "Bar chart of the cheapest plan for about 1,000 responses a month: Heyflow Scale EUR 239, Typeform Plus $56, Jotform Bronze $34, involve.me Start $29 and Haikuform Starter $15",
        note=f"Checked {C}. Heyflow is priced in euros excluding VAT; the others in US dollars, billed yearly. Haikuform's free plan also covers 1,000 a month within fair use, with a badge.")

    tools = "".join([
     hk(1, "Best overall Heyflow alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Webhooks", "Every plan"), ("A/B tests", "From Pro, $39")],
      ["No small response caps: fair use of 5,000 a month free and 10,000 on Starter", "Logic, scoring, calculations and payments on every plan", "Bookings built in, so qualified leads pick a call time", "Webhooks, Google Sheets and Slack on every plan"],
      ["No SMS phone verification yet", "Fewer built-in ad-tracking tools than Heyflow", "Zapier and Make come after launch"],
      "you run lead funnels at volume and don't want to pay per response.", HK_ABOUT),
     card(2, "involve.me", verdict="you want quizzes, calculators and funnels with unlimited submissions on paid plans."),
     card(3, "Typeform", verdict="your funnel volume is low and brand polish matters most."),
     card(4, "Fillout", verdict="your leads need to land in Airtable or Notion, or you want a big free allowance."),
     card(5, "Outgrow", verdict="calculators and assessments are the heart of your funnel."),
     card(6, "Jotform", verdict="you also need many other forms, such as orders and applications."),
    ])

    funnel = scene_funnel([("Ad click", "100%", 100), ("Started funnel", "Example: 55%", 55), ("Answered 3 questions", "Example: 40%", 40), ("Left contact details", "Example: 28%", 28), ("Booked a call", "Example: 12%", 12)],
        "Illustrative lead funnel from ad click to booked call", note="Illustrative numbers. Track your own steps to see where people leave.")

    body = f'''
<h2>Why people look for a Heyflow alternative</h2>
<p>Heyflow is a funnel builder for paid ads: multi-step forms that qualify leads before they reach your sales team, with tracking for the ad platforms. It's well made, and teams running large ad budgets often like it. The reasons people compare alternatives are mostly about price and allowances:</p>
{ul(["<b>Small response allowances.</b> Starter allows 50 responses a month and Growth 250, so a successful campaign quickly pushes you up a plan.",
     "<b>Key features sit on higher plans.</b> Branding removal and payments start on Growth at EUR 89 a month; A/B tests and webhooks on Scale at EUR 239.",
     "<b>No free plan.</b> There's a 14-day trial, but nothing to keep running at low volume.",
     "<b>Euro pricing excluding VAT,</b> which adds tax and currency costs for many buyers.",
     "<b>You may not need ad-specific features</b> if most leads come from your website, email or social posts."])}
{figure(bars)}

<h2>Heyflow's pricing, explained</h2>
{hp}
<p>The main thing to notice is how pricing follows responses. A funnel that brings in 1,000 leads a month needs Scale at EUR 239 a month before VAT. If your campaigns are profitable, that may be fine; if you're testing several funnels or running lower-value leads, the cost per lead matters.</p>

<h2>Heyflow alternatives compared</h2>
{cmp}

{how_chosen("Heyflow", ["<b>Response allowance</b> on each plan, and the cost at 1,000 responses a month.",
     "<b>Funnel features:</b> multi-step logic, scoring, calculations and booking.",
     "<b>Where leads go:</b> CRMs, webhooks, sheets and chat.",
     "<b>Testing:</b> A/B tests and analytics.",
     "<b>A free plan</b> for testing and low-volume funnels."])}

<h2>The best Heyflow alternatives in detail</h2>
{tools}

<h2>What makes a lead funnel work</h2>
<p>Whichever tool you choose, the funnel's design does most of the work. A good lead funnel:</p>
{ol(["<b>Starts with an easy, interesting question,</b> such as the type of project or the goal, not a contact field.",
     "<b>Asks one question per screen</b> with large, tappable answers, because most ad traffic is on phones.",
     "<b>Qualifies as it goes:</b> budget range, timeline and location, so sales gets only good leads.",
     "<b>Asks for contact details near the end,</b> once the person has invested a few taps.",
     "<b>Gives something back:</b> a price estimate, a recommendation or a booking time.",
     "<b>Routes by answer:</b> good fits book a call; others get a useful resource."])}
{figure(funnel)}
<p>Our guides to <a href="{BASE}/lead-generation-form-examples">lead generation form examples</a> and <a href="{BASE}/lead-qualification-questions">lead qualification questions</a> go deeper on both.</p>

<h2>Tracking ad campaigns without a funnel tool</h2>
<p>Heyflow's strength is tracking. If you move to a general form builder, plan how you'll keep attribution:</p>
{ul(["<b>Use hidden fields</b> for UTM source, medium, campaign and ad, filled from the link. Haikuform supports <a href=\"/glossary/hidden-fields\">hidden fields</a> on every plan.",
     "<b>Send every lead to your CRM</b> with those fields, so you can report on cost per qualified lead, not just cost per form.",
     "<b>Fire your ad platform's conversion event on the thank-you page</b> of your website, or check whether the form tool supports the platform you use.",
     "<b>Compare by campaign</b> each month and turn off ads that bring unqualified leads."])}

<p>Two more funnel tools have guides of their own: <a href="/guides/convertflow-alternatives">ConvertFlow alternatives</a> for on-site campaigns and <a href="/guides/growform-alternatives">Growform alternatives</a> for multi-step lead forms.</p>

<h2>Which alternative for which funnel?</h2>
{table(["Funnel", "Good choice", "Why"], [
  ("Service quotes from ads", "Haikuform, Heyflow", "Calculations for estimates, logic, booking"),
  ("Quiz funnels for e-commerce", "involve.me, Haikuform", "Product recommendations from answers"),
  ("Calculators and assessments", "Outgrow, involve.me", "Many calculator types"),
  ("Low-volume, high-value B2B leads", "Typeform, Haikuform", "Polished design, CRM links"),
  ("Leads stored in Airtable", "Fillout", "Deep Airtable sync"),
  ("Agency running funnels for clients", "Haikuform Agency", "Client workspaces and white-label"),
], hl=-1, caption="Our suggestions by funnel type.")}

<h2>Heyflow and Haikuform side by side</h2>
{table(["", "Heyflow", "Haikuform"], [
  ("Free plan", "No, 14-day trial", "Yes, fair use 5,000 responses a month"),
  ("Cheapest paid plan", "EUR 19 a month, 50 responses", "$15 a month yearly, fair use 10,000"),
  ("Branding removal", "From Growth, EUR 89", "From Starter, $15"),
  ("Payments", "From Growth", "Every plan"),
  ("Webhooks", "From Scale, EUR 239", "Every plan"),
  ("A/B tests", "From Scale", "From Pro, $39 a month yearly"),
  ("SMS phone verification", "From Growth", "Not yet"),
  ("Bookings", "Through integrations", "Built in"),
  ("Ad tracking", "A core feature", "Hidden fields and CRM integrations"),
], hl=-1, caption=f"From each pricing page, checked {C}.")}

{team_advice([
  ("Performance marketers", "If ad tracking inside the funnel is critical and your cost per lead supports it, Heyflow fits. If you're testing many funnels, a tool without per-response pricing lowers the cost of each test."),
  ("Agencies", "Running funnels for many clients adds up on per-response plans. Haikuform's Agency plan gives you 10 client workspaces with white-label at $119 a month billed yearly."),
  ("Local service businesses", "A quote funnel with a calculator and a booking step often beats a contact form. Start with the free plan and upgrade when you remove the badge."),
])}

{mistakes("Heyflow", ["<b>Losing attribution.</b> Set up hidden fields for UTM values before you switch ads to the new funnel."])}

<p>For every difference between the two tools in one place, see our full <a href="/compare/heyflow">Haikuform vs Heyflow comparison</a>.</p>

<h2>What a year costs at 1,000 leads a month</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter, fair use 10,000 a month", "$180"),
  ("involve.me", "Start, unlimited submissions", "$348"),
  ("Jotform", "Bronze, 1,000 a month", "$408"),
  ("Typeform", "Plus, 1,000 a month", "$672"),
  ("Heyflow", "Scale, 1,000 a month", "EUR 2,868 before VAT"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Heyflow's figure is its monthly price times 12."))}

{migrate("Heyflow", "Export your leads from Heyflow and your CRM, and note each funnel's steps, logic and scoring before your plan ends.",
   ["<b>Recreate scoring and routing rules</b> exactly, then compare lead quality for two weeks."])}

{privacy("If you advertise to people in the European Union, check that your consent wording and tracking set-up meet local rules.")}

<h2>When to stay with Heyflow</h2>
<p>Stay if built-in ad tracking and SMS phone verification are essential, your cost per lead easily covers the plan, and your team is happy with it. Switching funnels mid-campaign has a cost of its own.</p>

<h2>Our verdict</h2>
<p>Heyflow is a strong funnel tool with tight response allowances. Haikuform is the best value alternative for most teams: logic, scoring, payments, bookings and webhooks on every plan, a free plan, and fair use of 10,000 responses a month on Starter. involve.me suits quiz and calculator funnels, and Typeform suits low-volume, design-led funnels.</p>
'''
    faq = [
     ("What is the best alternative to Heyflow?", "For most teams, Haikuform: a free plan, logic, scoring, payments, bookings and webhooks on every plan, and no small response caps. involve.me and Outgrow suit quiz and calculator funnels."),
     ("How much does Heyflow cost?", f"From Heyflow's pricing page, checked {C}: Starter EUR 19 a month for 50 responses, Growth EUR 89 for 250, Scale EUR 239 for 1,000 and Enterprise from EUR 1,100, excluding VAT."),
     ("Does Heyflow have a free plan?", "No. Heyflow offers a 14-day trial. Haikuform, involve.me, Fillout and Typeform have free plans."),
     ("Which Heyflow alternative has webhooks on every plan?", "Haikuform has webhooks, Google Sheets and Slack on every plan, including Free."),
     ("Can I track ad campaigns without Heyflow?", "Yes. Use hidden fields for UTM values, send leads to your CRM with those fields, and fire your ad platform's conversion event on your thank-you page."),
     ("Can Haikuform verify phone numbers by SMS?", "Not yet. Heyflow offers SMS phone verification from its Growth plan."),
    ]
    pillar("heyflow-alternatives", "6 best Heyflow alternatives in 2026 (cheaper lead funnels) | Haikuform",
      "Heyflow alternatives for lead funnels compared on response allowances, price, logic, payments and tracking, with prices checked December 2026.",
      "The best Heyflow alternatives in 2026", "Lead funnel builders compared on what Heyflow users care about: response allowances, cost per lead, qualification logic and where leads go.",
      "The best Heyflow alternative for most teams is Haikuform: it has a free plan, fair use of 10,000 responses a month on its $15 Starter plan, and logic, scoring, payments, bookings and webhooks on every plan. involve.me and Outgrow suit quiz and calculator funnels. Stay with Heyflow if its built-in ad tracking and SMS verification are essential.",
      body, faq, kind="Comparison", items=["Haikuform", "involve.me", "Typeform", "Fillout", "Outgrow", "Jotform"],
      related=("lead-generation-form-examples", "lead-qualification-questions", "scoreapp-alternatives", "quote-request-form"),
      lede_scene=figure(scene_phone_custom([
        q(1, "What kind of project is it?", opts("Kitchen", "Bathroom", "Whole home", pick=0)),
        q(2, "What's your budget?", opts("Under $10k", "$10k to $30k", "$30k+", pick=1)),
        q(3, "Your email for the estimate", field("alex@mail.com")),
        done("Your estimate: $18,000 to $24,000", "Pick a time for a free site visit."),
      ], "A phone showing a renovation lead funnel: project type, budget, email, then an estimate", cap="A quote funnel that qualifies, estimates and books in four screens.")))
