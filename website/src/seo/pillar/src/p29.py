from alt import *

def build():
    fp = table(["Fillout plan", "Price", "Notes"], [
        ("Free", "$0", "Unlimited forms, 1,000 responses a month, unlimited seats"),
        ("Starter", "$15 a month, billed yearly", "Higher response allowance and more features"),
        ("Pro", "$40 a month, billed yearly", "More responses and advanced features"),
        ("Business", "$75 a month, billed yearly", "Business controls"),
    ], hl=-1, caption=f"From Fillout's pricing page, checked {C}. Response allowances on paid plans vary; check the page for the current numbers.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "One question at a time", "Payments"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month yearly", "Yes, or classic page", "Stripe, Razorpay, PayPal"),
        ("Fillout", "1,000 responses a month", "$15 a month yearly", "Optional", "Stripe"),
        ("Tally", "Unlimited, fair use", "$24 a month monthly", "No", "Stripe"),
        ("Youform", "Unlimited", "$20 a month yearly", "Yes", "Stripe"),
        ("Typeform", "10 a month", "$28 a month yearly", "Yes", "Stripe"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Card forms", "Many gateways"),
        ("Paperform", "30 a month", "$49 a month yearly", "Optional", "Several"),
        ("Google Forms", "Free", "Free", "No", "Add-on only"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}."))

    bars = scene_bars("Responses a month on each free plan", [
        ("Haikuform (fair use)", 5000, "5,000", True), ("Fillout", 1000, "1,000", False), ("Cognito Forms", 100, "100", False),
        ("Jotform", 100, "100", False), ("Paperform", 30, "30", False), ("Typeform", 10, "10", False)],
        "Bar chart of free-plan responses a month: Haikuform 5,000 fair use, Fillout 1,000, Cognito 100, Jotform 100, Paperform 30, Typeform 10",
        note=f"Checked {C}. Tally, Youform and Google Forms state no response cap on their free plans, so they aren't shown.")

    tools = "".join([
     hk(1, "Best overall Fillout alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Payments", "Stripe, Razorpay, PayPal"), ("Design", "66 themes, custom CSS")],
      ["Five times Fillout's free response allowance, within fair use", "Razorpay with UPI and PayPal as well as Stripe, with no Haikuform fee", "NPS, matrix, scoring, calculations and bookings on every plan", "Cross-tabs and AI insights from Pro"],
      ["No lookups or updates of existing Airtable or Notion records", "Seats are limited by plan, where Fillout's free plan has unlimited seats", "Zapier and Make come after launch"],
      "you've outgrown Fillout's free responses, or need other gateways and survey analysis.", HK_ABOUT),
     card(2, "Tally"), card(3, "Youform"), card(4, "Typeform"), card(5, "Jotform"), card(6, "Paperform"), card(7, "Google Forms"),
     card(8, "Airtable Forms", verdict="your forms are internal and Fillout's sync was only ever filling a base."),
    ])

    body = f'''
<h2>Why people look for a Fillout alternative</h2>
<p>Fillout has become a favourite of teams who keep their data in Airtable, Notion or HubSpot. Its free plan is generous and its database links are among the best available. People compare alternatives for a handful of reasons:</p>
{ul(["<b>The 1,000-response free limit.</b> A busy form passes it, and then you need a paid plan.",
     "<b>Payment gateways.</b> If your customers pay by UPI in India or by PayPal, you need more than Stripe.",
     "<b>Survey analysis.</b> Teams running NPS and customer research want cross-tabs and summaries without exporting.",
     "<b>You don't use Airtable or Notion.</b> Fillout's deepest strength may not matter to you.",
     "<b>Design preferences.</b> Some teams want more themes, fonts or a conversational feel."])}
{figure(bars)}

<h2>Fillout's pricing, explained</h2>
{fp}
<p>Fillout's unlimited seats on every plan are unusual and valuable for larger teams. The question is usually whether 1,000 responses a month is enough and whether you need the paid features. Compare your busiest month's responses with each plan's allowance.</p>

<h2>Fillout alternatives compared</h2>
{cmp}

{how_chosen("Fillout", ["<b>Free plan responses</b> and seats.",
     "<b>Price for one person,</b> billed yearly.",
     "<b>Database links:</b> Airtable, Notion, HubSpot and others.",
     "<b>Payments</b> and which gateways.",
     "<b>Survey and quiz features,</b> including scoring and analysis.",
     "<b>Design control</b> and form style."])}

<h2>The best Fillout alternatives in detail</h2>
{tools}

<p>Feathery is another builder for developer-heavy forms. Our guide to <a href="/guides/feathery-alternatives">Feathery alternatives</a> compares it with tools that publish their prices.</p>

<h2>Where Fillout is hard to beat</h2>
<p>It's fair to say what you'd be giving up. Fillout's standout features are:</p>
{ul(["<b>Record lookups and updates.</b> A Fillout form can look up an existing Airtable or Notion record and update it, which suits order updates, approvals and returning customers.",
     "<b>Unlimited seats</b> on every plan, which suits large teams.",
     "<b>A generous free plan</b> of 1,000 responses a month.",
     "<b>Many database and CRM links.</b>"])}
<p>If two-way record updates are central to your workflow, stay with Fillout or test carefully before you move. Most alternatives, Haikuform included, create a new record for each response rather than updating existing ones.</p>

<p>Formester is another newer builder. Our guide to <a href="/guides/formester-alternatives">Formester alternatives</a> compares its plans with the tools here.</p>

<p>If you are choosing between Fillout and Tally, our <a href="/guides/fillout-vs-tally">Fillout vs Tally</a> comparison covers just those two. For complex onboarding flows built by a product team, see our guide to <a href="/guides/formsort-alternatives">Formsort alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("High-volume free forms", "Haikuform, Tally, Youform", "Large or unstated free allowances"),
  ("Orders and payments in India", "Haikuform", "Razorpay with UPI"),
  ("Customer surveys with analysis", "Haikuform Pro", "Cross-tabs, significance tests and AI insights"),
  ("Updating Airtable or Notion records", "Fillout", "Record lookups and updates"),
  ("Design-led, low-volume forms", "Typeform", "Polished one-question style"),
  ("Many kinds of forms and templates", "Jotform", "Huge library"),
  ("Simple internal forms", "Google Forms", "Free and familiar"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Fillout and Haikuform side by side</h2>
{table(["", "Fillout", "Haikuform"], [
  ("Free responses", "1,000 a month", "Fair use of 5,000 a month"),
  ("Free seats", "Unlimited", "By plan"),
  ("Cheapest paid plan", "$15 a month yearly", "$15 a month yearly"),
  ("Payments", "Stripe", "Stripe, Razorpay and PayPal, no Haikuform fee"),
  ("Airtable and Notion", "Create, look up and update records", "Create records, from Starter"),
  ("Survey analysis", "Basic", "Charts; cross-tabs and AI insights from Pro"),
  ("Bookings", "Yes", "Yes"),
  ("Design", "Good", "66 themes, 1,959 fonts, custom CSS"),
  ("Agencies", "Not its focus", "Agency plan with 10 client workspaces and white-label"),
], hl=-1, caption=f"From each pricing and help page, checked {C}.")}

{team_advice([
  ("Teams on Airtable or Notion", "If forms only create new records, most alternatives work. If they update existing records, test the alternative carefully or stay."),
  ("Businesses selling in India", "UPI is often the payment customers expect. Haikuform's Razorpay connection supports it; see our <a href=\"/guides/razorpay-upi-payments\">Razorpay and UPI guide</a>."),
  ("Customer experience teams", "NPS and satisfaction surveys benefit from cross-tabs and AI summaries, which Haikuform adds on Pro."),
  ("Agencies", "Separate client workspaces and white-label keep client work apart; Haikuform's Agency plan includes 10."),
])}

{mistakes("Fillout", ["<b>Breaking a two-way sync.</b> If a form updates records, list those workflows first and plan another way to handle them."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Free, or Starter to remove the badge", "$0 or $180"),
  ("Fillout", "Free, or Starter", "$0 or $180"),
  ("Youform", "Free, or Pro", "$0 or $240"),
  ("Tally", "Free, or Pro yearly", "$0 or $240"),
  ("Typeform", "Basic", "$336"),
  ("Jotform", "Bronze", "$408"),
  ("Paperform", "Pro", "$588"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes not included."))}

{migrate("Fillout", "Download your submissions as a CSV and note any forms that look up or update records.")}

{privacy()}

<h2>When to stay with Fillout</h2>
<p>Stay if you rely on record lookups and updates in Airtable or Notion, if unlimited seats matter for your team, or if 1,000 responses a month covers you comfortably. Fillout is a strong product, and switching makes sense only when you need what it doesn't do.</p>

<h2>Our verdict</h2>
<p>Fillout is excellent for teams that live in Airtable and Notion. For a larger free allowance, Razorpay and PayPal payments, survey analysis and full design control, Haikuform is the strongest alternative at the same $15 starting price. Tally and Youform are good free choices, and Typeform remains the design benchmark at low volume.</p>
'''
    faq = [
     ("What is the best alternative to Fillout?", "Haikuform for a bigger free allowance, more payment gateways and survey analysis; Tally and Youform for large free plans; Typeform for design at low volume."),
     ("How much does Fillout cost?", f"From Fillout's pricing page, checked {C}: Free with 1,000 responses a month, Starter $15 a month, Pro $40 and Business $75, billed yearly."),
     ("Is Fillout free?", "Yes. Fillout's free plan includes unlimited forms, 1,000 responses a month and unlimited seats."),
     ("Which Fillout alternative works with Airtable?", "Haikuform, Jotform, Typeform, Tally and Paperform can all send responses to Airtable. Fillout remains strongest for looking up and updating existing records."),
     ("Which Fillout alternative supports UPI?", "Haikuform connects to Razorpay, which supports UPI, as well as Stripe and PayPal."),
     ("Can I import my Fillout forms into Haikuform?", "There's no automatic import. Export your submissions as a CSV and rebuild each form from a Haikuform template."),
    ]
    pillar("fillout-alternatives", "8 best Fillout alternatives in 2026 | Haikuform",
      "Fillout alternatives compared on free responses, price, payments, database links and survey analysis, with prices checked December 2026.",
      "The best Fillout alternatives in 2026", "Fillout is great with Airtable and Notion. Here's what to use when you need more free responses, other payment gateways or real survey analysis.",
      "The best Fillout alternative for most people is Haikuform: the same $15 starting price, five times the free response allowance within fair use, payments through Stripe, Razorpay and PayPal, and cross-tabs on Pro. Tally and Youform have large free plans. Stay with Fillout if you rely on looking up and updating Airtable or Notion records.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Youform", "Typeform", "Jotform", "Paperform", "Google Forms", "Airtable Forms"],
      related=("tally-alternatives", "airtable-forms-alternatives", "notion-forms-alternatives", "typeform-alternatives"),
      lede_scene=figure(scene_responses("Customer feedback", cap="Responses with charts and an AI summary, without exporting to a spreadsheet.")))
