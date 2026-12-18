from zcommon import *

def build():
    fp = table(["Formester plan", "Yearly billing", "Monthly billing", "Key limits and features"], [
        ("Free", "$0", "$0", "Unlimited forms and responses, 100 MB, payments, e-signatures, quiz scoring, 1 webhook, no logic, branding shown"),
        ("Personal", "$12 a month", "$13 a month", "Conditional logic, branding removal, 1 GB, 50 webhooks, HubSpot"),
        ("Business", "$45 a month", "$49 a month", "25 seats, 50 GB, translations, scheduling, custom domain, Salesforce"),
        ("Enterprise", "By quote", "By quote", "Custom limits, unlimited seats"),
    ], hl=-1, caption=f"From Formester's pricing page, checked {C}.")

    seats = scene_bars("Monthly cost for 3 people with logic and a custom domain", [
        ("Haikuform Starter", 15, "$15 (3 seats)", True), ("Formester Personal", 12, "$12 (no team seats)", False),
        ("Formester Business", 45, "$45 (25 seats)", False)],
        "Bar chart of monthly cost billed yearly: Haikuform Starter $15 with 3 seats and a custom domain, Formester Personal $12 with no team seats or custom domain, Formester Business $45 with 25 seats and a custom domain",
        note=f"Billed yearly, list prices checked {C}. On Formester, team seats and a custom domain start on Business.")

    logic = scene_phone_custom([
        q(1, "Are you a new or existing customer?", opts("New", "Existing", pick=1)),
        q(2, "Your order number", field("HF-20931")),
        q(3, "What do you need help with?", opts("Delivery", "Return", "Billing", pick=1)),
        done("Return started", "We've emailed a returns label."),
    ], "A support form on a phone that asks existing customers for an order number, skipping questions meant for new customers",
       cap="A support form that skips questions based on the first answer. On Formester, logic starts on Personal; on Haikuform it's free.")

    cmp = hl(table(["Tool", "Free responses", "Logic free?", "Team seats from", "Paid from (yearly)"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Yes", "Starter, 3 seats", "$15 a month"),
        ("Tally", "Unlimited, fair use", "Yes", "Business", "$24 a month (monthly)"),
        ("Fillout", "1,000 a month", "Yes", "Check plans", "$15 a month"),
        ("Jotform", "100 a month", "Yes", "Check plans", "$34 a month"),
        ("Typeform", "10 a month", "Yes", "Check plans", "$28 a month"),
        ("Google Forms", "Unlimited", "Section jumps", "Shared editors free", "Free"),
        ("Paperform", "30 a month", "Yes", "Check plans", "$49 a month"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Where we couldn't confirm a seat rule, we say so."))

    tools = "".join([
     hk(1, "Best Formester alternative for small teams that need logic", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Logic", "Free"), ("Seats", "3 on Starter")],
      ["Logic, calculations, uploads, signatures and payments on the free plan", "3 seats and a custom domain on Starter", "Open and close on set dates" + NEW + " and AI auto-translation" + NEW, "Drop-off per question"],
      ["Free plan has fair use of 5,000 a month, not unlimited", "Branding stays on the free plan", "Fewer seats than Formester Business"],
      "you need logic or a small team without paying for a 25-seat plan.",
      "Haikuform fills the gap in the middle of Formester's pricing. Logic is free, and Starter adds 3 seats and a custom domain, which on Formester only come with the 25-seat Business plan. In return you give up Formester's unlimited free responses for fair use of 5,000 a month."),
     card(2, "Tally", about="Tally is the only tool here that matches Formester on unlimited free responses (under fair use) and also gives you logic free. Team seats only arrive on its Business plan, so it suits a solo builder better than a small team.",
          verdict="you want unlimited free responses and logic, and you work alone."),
     card(3, "Fillout", about="Fillout is the pick when Formester's integrations are the problem. Its free plan has 1,000 responses a month and connects closely to Airtable, Notion and HubSpot, which Formester keeps for paid plans.",
          verdict="your forms need to create or update records in Airtable, Notion or HubSpot."),
     card(4, "Jotform", about="Jotform has free logic and a huge template library, but its free plan allows only 100 submissions a month, a big step down from Formester's unlimited responses. It makes sense when you need many form types rather than many answers.",
          verdict="you want a template for every kind of form and your volume is low."),
     card(5, "Typeform", about="Typeform is the design step up from Formester. Its free plan allows 10 responses a month and paid plans are priced by response, so it costs far more for the same volume.",
          verdict="each form is a brand moment and response numbers are modest."),
     card(6, "Google Forms", about="Google Forms is the other free option with no response cap, and editors can share forms at no cost. It has section jumps rather than real logic, and no payments, so it can't replace Formester's paid features.",
          verdict="your forms are internal and a shared Google account is enough."),
     card(7, "Paperform", about="Paperform suits Formester users who take payments and want forms that look like a product page. It starts at $49 a month billed yearly, so it only pays off if the form earns money.",
          verdict="your forms sell things and the page design matters."),
    ])

    body = f'''
<h2>Why people look for a Formester alternative</h2>
<p>Formester is a hosted form builder with one of the most generous free plans around: unlimited forms and responses, payments, e-signatures and quiz scoring. It's a good place to start. People compare it with other tools when their forms need a little more:</p>
{ul(["<b>No logic on the free plan.</b> Conditional logic starts on Personal at $12 a month billed yearly.",
     "<b>Team seats jump to 25.</b> Free and Personal list no team seats; Business includes 25 at $45 a month.",
     "<b>Custom domain, translations and scheduling are Business features.</b> They're useful, but you pay for all 25 seats to get them.",
     "<b>Storage is small on free.</b> 100 MB fills quickly with file uploads.",
     "<b>Integrations are limited on free.</b> One Google Sheet and one webhook; HubSpot from Personal, Salesforce from Business."])}
{figure(seats)}

<h2>Formester pricing</h2>
{fp}
<p>Formester is a strong deal for a solo person who doesn't need logic, or for a team big enough to use 25 seats. The squeeze is in the middle: two or three people who need logic, a custom domain and a few integrations end up on Business.</p>
{figure(logic)}

<h2>Formester alternatives compared</h2>
{cmp}

{how_chosen("Formester", ["<b>Free responses</b> and fair-use rules.",
     "<b>Logic</b> on the free plan.",
     "<b>Seats</b> for a small team.",
     "<b>Custom domain and scheduling</b> and which plan includes them.",
     "<b>Integrations</b> with sheets, CRMs and webhooks."])}

<h2>The best Formester alternatives in detail</h2>
{tools}

<h2>Feature check: Formester and Haikuform</h2>
{table(["Feature", "Formester", "Haikuform"], [
  ("Free responses", "Unlimited", "Fair use 5,000 a month"),
  ("Payments on free", "Yes", "Yes, 0% Haikuform fee"),
  ("E-signature on free", "Yes", "Signature question, free"),
  ("Quiz scoring on free", "Yes", "Yes"),
  ("Conditional logic", "Personal", "Free"),
  ("Branding removal", "Personal", "Starter"),
  ("Team seats", "25 on Business", "3 on Starter, 10 on Pro"),
  ("Custom domain", "Business", "Starter"),
  ("Translations", "Business, 80+ languages", "AI auto-translation" + NEW),
  ("Scheduled open and close", "Business", "Open and close on set dates" + NEW),
], hl=-1, caption=f"From Formester's pricing page and Haikuform's features page, checked {C}.")}
<p>The honest summary: if you want unlimited free responses and no logic, Formester's free plan is better than ours. If you need logic free, or a small team with a custom domain, Haikuform costs less.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Very high-volume simple forms, free", "Formester or Tally", "Unlimited responses"),
  ("Branching forms on a free plan", "Haikuform or Tally", "Logic free"),
  ("Small team with a custom domain", "Haikuform Starter", "3 seats and domain on Starter"),
  ("Forms that update Airtable or Notion records", "Fillout", "Built around those tools"),
  ("Polished brand surveys", "Typeform", "Design"),
], hl=-1, caption="Our suggestions by job.")}
<p>Most Formester users who look around are in one of two places: on the free plan and missing logic, or on Personal and missing seats. For the first, Haikuform or Tally keeps you free. For the second, compare Haikuform Starter with Formester Business, because that's the real price of a small team on Formester.</p>

{team_advice([
  ("Solo founders", "If you don't need logic, Formester's free plan is hard to beat. When you do, compare $12 Personal with tools where logic is free, and remember that a free plan with logic also keeps your costs at zero while you test an idea."),
  ("Small teams", "Count the seats you need now and in six months. Paying for 25 when you have 3 is common on Formester, and moving later costs more than choosing the right plan now."),
  ("Agencies", "Haikuform's Agency plan gives each client their own branded workspace and login" + NEW + ". On Formester, a custom domain per client would mean Business, so check how many clients you'd fit under one plan."),
])}

{privacy("Free plans often show the builder's branding, which tells respondents who handles their data; say so in your privacy notice.")}

{mistakes("Formester", ["<b>Losing uploaded files.</b> Download files as well as the response sheet.",
     "<b>Breaking signature records.</b> Export signed submissions before closing the account."])}

{migrate("Formester", "Export responses from each form in Formester as CSV.",
   ["<b>Rebuild forms</b> and add the logic you couldn't use on the free plan.",
    "<b>Reconnect integrations</b> such as Google Sheets and HubSpot."])}

<h2>When to stay with Formester</h2>
<p>Stay if you need unlimited free responses without logic, or if your team uses most of Business's 25 seats. It's good value in both cases, and better value than Haikuform for a high-volume form with no branching, such as a newsletter sign-up or a simple registration. Stay too if you rely on Formester's 80 plus translations on Business, since Haikuform's AI translation is new.</p>

<h2>Our verdict</h2>
<p>Formester's free plan is generous on volume, but logic, seats and a custom domain sit on paid plans. Haikuform includes logic free and gives a small team three seats and a custom domain on Starter at $15 a month billed yearly. Tally is the closest free option for simple forms, and Fillout suits Airtable and Notion users.</p>
'''
    faq = [
     ("What is the best alternative to Formester?", "For logic on a free plan and small teams, Haikuform. For simple free forms, Tally. For Airtable and Notion users, Fillout."),
     ("Is Formester free?", "Yes. The free plan lists unlimited forms and responses, payments, e-signatures and quiz scoring, with 100 MB of storage and no conditional logic."),
     ("How much does Formester cost?", f"Personal is $12 a month billed yearly ($13 monthly) and Business is $45 ($49 monthly), checked {C}."),
     ("Which Formester plan has conditional logic?", "Personal and above."),
     ("Does Haikuform have unlimited free responses?", "Haikuform's free plan has fair use of 5,000 responses a month. Formester's free plan lists unlimited responses."),
     ("Which form builder includes team seats cheaply?", "Haikuform Starter includes 3 seats at $15 a month billed yearly, and Pro includes 10."),
     ("Can Haikuform translate forms?", "Yes, with AI auto-translation" + NEW + "."),
    ]
    alt_page("formester-alternatives", "7 best Formester alternatives in 2026 (logic, seats and price) | Haikuform",
      "Formester alternatives compared on free responses, conditional logic, team seats and custom domains: Haikuform, Tally, Fillout, Jotform, Typeform, Google Forms and Paperform, checked December 2026.",
      "The best Formester alternatives in 2026", "Formester is generous on volume. Here's where other tools give you more for a small team.",
      "The best Formester alternative for small teams is Haikuform: conditional logic is free, and Starter adds 3 seats and a custom domain for $15 a month billed yearly. Tally is the closest free option for simple forms, and Fillout suits Airtable and Notion users. Formester's free plan has unlimited responses but no logic, and team seats start on Business at $45.",
      body, faq, items=["Haikuform", "Tally", "Fillout", "Jotform", "Typeform", "Google Forms", "Paperform"],
      related=(f"{BASE}/aidaform-alternatives", "tally-alternatives", "fillout-alternatives", "best-free-form-builders"),
      lede_scene=figure(logic))
