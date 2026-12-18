from vcommon import *

def build():
    lead = scene_phone_custom([
        q(1, "Do you own your home?", opts("Yes", "No, I rent", pick=0)),
        q(2, "Average monthly power bill?", opts("Under $100", "$100 to $250", "Over $250", pick=1)),
        q(3, "Your postcode", field("4000")),
        done("You could save about $64 a month", "An installer will call you within one business day."),
    ], "A multi-step solar lead form on a phone: a qualifying question, a bill estimate, a postcode, then an estimate",
       cap="A qualifying lead form for paid traffic, the job Growform is built for. Renters are screened out on the first step.")

    cost = scene_bars("Monthly cost at 800 leads", [
        ("Haikuform Free", 0, "$0", True), ("Fillout Free", 0, "$0", False),
        ("Typeform Plus", 56, "$56 yearly", False), ("Growform Agency", 79.99, "$79.99", False)],
        "Bar chart of monthly cost at 800 leads a month: Haikuform free, Fillout free, Typeform Plus $56 billed yearly, Growform Agency $79.99",
        note=f"Checked {C}. Growform Startup includes 300 leads, so 800 needs Agency. Heyflow and Leadformly price by responses and leads on tiers we couldn't fully see at this volume; ask them for a quote.")

    gf = table(["Growform plan", "Monthly price", "Leads a month", "Domains"], [
        ("Startup", "$39.99", "300", "1"),
        ("Agency", "$79.99", "1,000", "5"),
        ("Custom", "By quote", "Custom", "Custom"),
    ], caption=f"From Growform's own pricing page, checked {C}. Free trial, no card needed. Capterra lists 5.0 from 6 reviews.")

    tools = "".join([
     card(1, "Heyflow", about="Heyflow is the best-known tool for multi-step lead funnels from ads, with a visual editor, design control and plenty of marketing integrations. It starts at EUR 19 a month with 50 responses and steps up with volume, so price it at your expected lead count. There's a 14-day trial.",
          verdict="design and ad funnels matter more than price."),
     hk(2, "Best value for lead forms on paid traffic", [("Free plan", "Fair use 5,000 a month"), ("Forms", "Unlimited"), ("A/B tests", "Pro, $39 yearly"), ("Paid from", "$15 a month yearly")],
      ["Qualifying logic, scoring and calculations free", "Hidden fields and UTM capture on every plan", "Drop-off per question to fix weak steps", "HubSpot on Starter; Salesforce, Zoho CRM and Pipedrive on Pro"],
      ["No ad pixel or Conversions API integration", "Client workspaces for agencies are new", "Fewer done-for-you lead templates than Growform"],
      "you run several lead forms and don't want to pay per lead.",
      "Growform charges by leads, so a good month costs more. Haikuform doesn't: forms are unlimited and the free plan has fair use of 5,000 responses a month, with logic, scoring and UTM capture included. A/B tests are on Pro at $39 a month billed yearly. The gap to watch is ad tracking: Haikuform doesn't fire ad pixels or send conversions to ad platforms, so you'd track conversions on your thank-you page instead."),
     card(3, "Leadformly", about="Leadformly is a lead form tool priced by leads, from $37 a month for 250 to $749 for 15,000, per its G2 listing. It's similar in spirit to Growform: a small number of high-converting forms for businesses that value each lead.",
          verdict="you want a Growform-style tool and compare on lead quality."),
     card(4, "involve.me", about="involve.me builds lead funnels with quizzes, calculators and payments, and paid plans have unlimited submissions from $29 a month billed yearly. It's a good fit when the lead form is part of a quiz or a price calculator.",
          verdict="your lead form is a quiz or calculator."),
     card(5, "Fillout", about="Fillout's free plan allows 1,000 responses a month with logic and a CRM link to HubSpot, and it writes into Airtable and Notion. It's less focused on ad funnels than Growform but costs nothing at modest volume.",
          verdict="leads should land in Airtable, Notion or HubSpot for free."),
     card(6, "Typeform", about="Typeform's one-question-at-a-time forms convert well on phones, and Plus at $56 a month billed yearly allows 1,000 responses with branding off. It has a wide range of marketing integrations.",
          verdict="you want a familiar, polished form and 1,000 leads is enough."),
    ])

    body = f'''
<h2>Growform's pricing and who it suits</h2>
{gf}
<p>Growform makes multi-step lead forms for paid traffic, and it's popular with agencies running campaigns for solar, finance and home services. Users rate it highly, though the review count is small. The friction comes from pricing by leads. A campaign that works sends more leads, and the plan has to grow with it. An agency with several clients reaches the Agency plan's 1,000 leads quickly.</p>

<h2>Cost when a campaign works</h2>
{figure(cost)}
<p>Per-lead pricing is easy to understand and fair at low volume. It's harder to budget when you can't predict lead flow, and it can mean upgrading in the middle of a campaign. Tools priced by plan or by response allowance, with high caps, make the bill boring, which is what you want when the ad spend is the real cost.</p>

<h2>Alternatives side by side</h2>
{hl(table(["Tool", "Priced by", "Free plan", "Lead-form strength"], [
  ("Heyflow", "Responses", "No, trial", "Design and ad funnels"),
  ("<b>Haikuform</b>", "Plan, with fair use", "5,000 a month", "Logic, scoring, A/B on Pro"),
  ("Leadformly", "Leads", "No (listing)", "Lead-focused forms"),
  ("involve.me", "Plan", "50 a month", "Quizzes and calculators"),
  ("Fillout", "Responses", "1,000 a month", "Database and CRM sync"),
  ("Typeform", "Responses", "10 a month", "Polished one-at-a-time"),
], hl=-1, caption=f"From each tool's pricing page or a listing where noted, checked {C}."))}

<h2>The six alternatives</h2>
<p>We checked each tool's pricing and integration pages on {C}. Haikuform is our product; its card names the gap on ad tracking.</p>
{tools}

<h2>Ad tracking: check this before you switch</h2>
<p>Lead forms on paid traffic live or die by tracking. Before moving a campaign, list how conversions reach your ad platforms today: a pixel on the form, a server-side Conversions API connection, or a redirect to a thank-you page with the pixel on it. Make sure the new tool supports the same route, or set up the thank-you page redirect, which works with almost any form builder. Then compare conversion counts in the ad platform for a week before and after.</p>

<h2>Qualify early, ask for contact details late</h2>
<p>The best lead forms ask easy, relevant questions first (do you own the home, roughly what's the bill), show something useful (an estimate or a match), and ask for a phone number last. People who've invested a few taps are more likely to finish. They also give you qualifying data on people who leave, if your tool saves unfinished responses; Haikuform does on Starter.</p>

<h2>Lead quality beats lead count</h2>
<p>Cheaper leads aren't better if sales can't reach them. Whatever tool you use, add three checks. Validate phone numbers and emails as people type, so typos don't become dead leads. Screen out people you can't serve early, like renters on a solar form, and send them somewhere helpful rather than a dead end. And pass the answers that matter to whoever calls back, so the first conversation starts from what the person already said.</p>
<p>Then judge each tool on cost per qualified lead, not cost per form fill. A form that produces fewer but better leads can win even at a higher plan price.</p>

<h2>For agencies running many clients</h2>
<p>Agencies need separate spaces per client, their own domains and a clean way to hand over leads. Growform's Agency plan includes 5 domains. Haikuform's Starter includes 1 custom domain and its Agency plan is built around client workspaces (new). For the other tools, ask how they separate clients, whether each client can have its own domain, and whether you can hand a client their own login.</p>

<h2>Verdict</h2>
<p>Heyflow is the best Growform alternative when design and ad funnels come first. Haikuform is the best value when you run many lead forms and don't want per-lead pricing, with logic and UTM capture free and A/B tests on Pro, though you'll track ad conversions on a thank-you page. involve.me suits quiz and calculator funnels, and Fillout suits leads that should land in Airtable or HubSpot.</p>
'''
    faq = [
     ("How much does Growform cost?", f"Startup is $39.99 a month for 300 leads and 1 domain, and Agency is $79.99 for 1,000 leads and 5 domains, per its pricing page checked {C}."),
     ("Does Growform have a free plan?", "No, it offers a free trial without a card."),
     ("What is the best Growform alternative?", "Heyflow for design-led ad funnels, and Haikuform for many lead forms without per-lead pricing."),
     ("Does Haikuform support Facebook or Google ad pixels?", "No. Haikuform doesn't fire ad pixels or send server-side conversions. Track conversions on a thank-you page you redirect to after the form."),
     ("Can Haikuform capture UTM parameters?", "Yes, with hidden fields and UTM capture on every plan, so each lead shows where it came from."),
     ("Which tools price by leads?", "Growform and Leadformly. Haikuform prices by plan with fair use, and Fillout and Typeform by response allowance."),
     ("Should a lead form ask for a phone number first?", "Usually not. Ask qualifying questions first and contact details last; people who've answered a few questions are more likely to finish."),
    ]
    alt_page("growform-alternatives", "6 Growform alternatives for lead forms (2026) | Haikuform",
      "Growform alternatives compared on per-lead pricing, logic, ad tracking and agency features: Heyflow, Haikuform, Leadformly, involve.me, Fillout and Typeform, checked December 2026.",
      "The best Growform alternatives in 2026", "Multi-step lead forms without paying more every time a campaign works.",
      "The best Growform alternative for design-led ad funnels is Heyflow. If you run many lead forms and want to avoid per-lead pricing, Haikuform includes logic, scoring and UTM capture free with fair use of 5,000 responses a month, and A/B tests on Pro at $39 a month billed yearly. Growform costs $39.99 a month for 300 leads.",
      body, faq, items=["Heyflow", "Haikuform", "Leadformly", "involve.me", "Fillout", "Typeform"],
      related=(f"{BASE}/heyflow-alternatives", f"{BASE}/convertflow-alternatives", "lead-generation-form-examples", "/lead-capture-form"),
      lede_scene=figure(lead))
