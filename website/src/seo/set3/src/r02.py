from ycommon import *

def build():
    fp = table(["Formsite plan", "Monthly", "Yearly", "Forms", "Results per form", "Storage"], [
        ("Free level (after trial)", "$0", "$0", "5", "10", "50 MB"),
        ("Personal", "$21", "$249.95", "5", "500", "500 MB"),
        ("Professional", "$34", "$399.95", "10", "1,000", "1 GB"),
        ("Business", "$59", "$699.95", "25", "2,500", "2 GB"),
        ("Business+", "$84", "$999.95", "100", "10,000", "4 GB"),
        ("Enterprise", "$209", "$2,499.95", "1,000", "50,000", "10 GB"),
    ], hl=-1, caption=f"From Formsite's pricing page, checked {C}. New accounts start on a 14-day Professional trial.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Limits that bite", "Payments"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month yearly", "Fair-use review above plan volume", "Stripe, Razorpay, PayPal, 0% fee"),
        ("Formsite", "5 forms, 10 results each", "$21 a month", "Results capped per form", "From Professional"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Form and submission caps", "Many gateways"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "Entry caps by plan", "Yes"),
        ("Paperform", "30 a month", "$49 a month yearly", "Small free plan", "Yes"),
        ("Wufoo", "5 forms, 100 a month", "$16.25 a month yearly", "Payments from Professional", "Yes"),
        ("Google Forms", "Free", "Free", "No payments or design control", "Add-on only"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Forms you can run on the entry paid plan", [
        ("Haikuform Starter", 100, "Unlimited", True), ("Formsite Personal", 5, "5", False), ("Formsite Professional", 10, "10", False), ("Jotform Bronze", 25, "25", False)],
        "Bar chart of forms on entry plans: Haikuform Starter unlimited, Formsite Personal 5, Formsite Professional 10, Jotform Bronze 25",
        note=f"Checked {C}. Haikuform's bar is drawn at full width because it has no form limit.")

    order = scene_phone_custom([
        q(1, "Choose your workshop package", opts("Half day, $120", "Full day, $210", "Two days, $380", pick=1)),
        q(2, "How many people are coming?", field("3")),
        q(3, "Total: $630. Pay securely", opts("Card", "PayPal", pick=0)),
        done("You're booked in", "A receipt is on its way to your inbox."),
    ], "An order form on a phone that totals the price and takes a card payment", "An order form in Haikuform that works out the total and takes the payment on the Free plan.")

    tools = "".join([
     hk(1, "Best Formsite alternative with no form caps", [("Free plan", "Unlimited forms"), ("Responses", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Payments", "0% Haikuform fee")],
      ["No limit on forms or results per form", "Payments through Stripe, Razorpay or PayPal on every plan", "Square, Mollie, PayU and Authorize.Net too" + NEW, "Calculations, logic and bookings on the free plan"],
      ["No purchase orders or invoicing billing yet", "Braintree isn't supported", "Younger product than Formsite"],
      "you're tired of counting results per form and want payments on a free plan.", HK_ABOUT),
     card(2, "Jotform"), card(3, "Cognito Forms"), card(4, "Paperform"), card(5, "Wufoo"), card(6, "Google Forms"), card(7, "Tally"),
    ])

    body = f'''
<h2>Why people look for a Formsite alternative</h2>
<p>Formsite has been around since the early 2000s and it's dependable. Many businesses still run registrations, orders and applications on it. The usual reasons people move on are about limits, not quality:</p>
{ul(["<b>Results are capped per form.</b> On Personal each form can hold 500 results, so a busy form fills up while a quiet one sits empty.",
     "<b>Few forms on entry plans.</b> Personal allows 5 forms and Professional 10.",
     "<b>A tiny free level.</b> After the 14-day trial, a free account keeps 5 forms with 10 results each.",
     "<b>Payments are a Pro feature.</b> Personal accounts can't take money on a form.",
     "<b>Extras cost extra.</b> Additional sub-users are $10 a month each, and the Results Docs add-on is $50 a month.",
     "<b>A dated look.</b> Forms can be styled, but most need work to look modern on a phone."])}
{figure(bars)}

<h2>Formsite pricing, explained</h2>
{fp}
<p>The yearly prices save about a fifth. The key thing to understand is that the results limit applies to each form, not to your account. A plan with 1,000 results per form across 10 forms can hold 10,000 results in total, but only if your traffic is spread evenly, which it rarely is.</p>
<p>Haikuform counts differently: unlimited forms on every plan, with a fair-use monthly volume for the whole account.</p>
{HK_PLANS}

<h2>Formsite alternatives compared</h2>
{cmp}

{how_chosen("Formsite", ["<b>Form and result limits</b> on free and entry plans.",
     "<b>Payments:</b> which gateways, on which plans, with what fee.",
     "<b>Calculations</b> for orders and quotes.",
     "<b>How forms look on a phone</b> without custom CSS.",
     "<b>Price for a small business</b> billed yearly."])}

<h2>The best Formsite alternatives in detail</h2>
{tools}

<h2>Payment forms compared</h2>
<p>Many Formsite customers stay for payments, so check this part closely.</p>
{table(["Gateway", "Formsite", "Haikuform"], [
  ("Stripe", "Yes, from Professional", "Yes, every plan"),
  ("PayPal", "Yes, from Professional", "Yes, every plan"),
  ("Razorpay (India)", "Not listed", "Yes, every plan, with UPI"),
  ("Authorize.Net", "Yes, from Professional", "Yes" + NEW),
  ("Square and Mollie", "Not listed", "Yes" + NEW),
  ("Braintree", "Yes, from Professional", "No"),
  ("Fee on top of the gateway", "None stated", "0% Haikuform fee"),
], hl=-1, caption=f"From each company's pages, checked {C}. Gateways charge their own fees in both tools.")}
{figure(order)}
<p>Our <a href="/guides/order-form-template">order form template guide</a> shows how to set up products, quantities and totals, and the <a href="/guides/razorpay-upi-payments">Razorpay and UPI guide</a> covers payments in India.</p>

<p>If you are also looking at older builders, our guides to <a href="/guides/emailmeform-alternatives">EmailMeForm alternatives</a> and <a href="/guides/machform-alternatives">MachForm alternatives</a> compare them with newer tools.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Event and class registrations with payment", "Haikuform", "Payments, bookings and no per-form cap"),
  ("Order forms with quantities and totals", "Haikuform, Cognito Forms", "Strong calculations"),
  ("A template for an unusual form", "Jotform", "Very large template library"),
  ("Long applications with repeating sections", "Cognito Forms, Haikuform", "Repeating groups and save and resume"),
  ("Forms that look like a landing page", "Paperform", "Page-style layouts"),
  ("Quick free internal forms", "Google Forms", "Free and familiar"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Formsite and Haikuform side by side</h2>
{table(["", "Formsite", "Haikuform"], [
  ("Free plan", "5 forms, 10 results per form after trial", "Unlimited forms, fair use 5,000 responses a month"),
  ("Cheapest paid plan", "$21 a month, 5 forms", "$15 a month yearly, unlimited forms"),
  ("Results limit", "Per form", "Per month, whole account"),
  ("Payments", "From Professional", "Every plan"),
  ("Calculations", "Yes", "Yes, every plan"),
  ("Save and resume", "Yes", "Yes"),
  ("One question at a time", "No", "Yes, or a classic page"),
  ("Purchase orders for the subscription", "Yearly plans", "Not yet"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<h2>Tips for moving order and registration forms</h2>
{ol(["<b>Start with your busiest form,</b> the one closest to its results limit.",
     "<b>Recreate prices as products,</b> not as text, so totals and receipts are right.",
     "<b>Connect your own Stripe or PayPal account</b> and run a small real payment before launch.",
     "<b>Copy your confirmation email wording</b> so customers see what they're used to.",
     "<b>Close, don't delete,</b> the Formsite form until refunds and questions have settled."])}

{privacy()}

{team_advice([
  ("Small businesses", "If you hit the 5-form limit on Personal, an unlimited plan pays for itself. Move order and booking forms first."),
  ("Schools and clubs", "Registrations with fees work well on Haikuform's free plan. Use per-option limits" + NEW + " to cap places in each class."),
  ("Associations", "Membership renewals are usually one busy form; the per-form cap is what hurts most on Formsite."),
  ("Finance teams", "If you rely on Braintree or purchase-order billing for your own subscription, check those before you move."),
])}

{mistakes("Formsite", ["<b>Missing payment history.</b> Export payment results with their transaction IDs before you cancel.",
     "<b>Leaving old embeds live.</b> A full form that rejects new results can cost you sales quietly."])}

{migrate("Formsite", "Formsite exports results to CSV and Excel from each form's results page.",
   ["<b>Rebuild calculations</b> and test several totals by hand before going live."])}

<h2>When to stay with Formsite</h2>
<p>Stay if your volume fits your plan comfortably, you need Braintree, or your finance team pays for the subscription by purchase order. Formsite is reliable, and a working form is worth a lot.</p>

<h2>Our verdict</h2>
<p>Formsite does the job but counts results per form and keeps payments for its Professional plan. Haikuform is the best alternative for most small businesses: unlimited forms, payments on every plan with no Haikuform fee, and calculations and bookings for free. Jotform suits people who want a template for everything, Cognito Forms suits long calculated forms, and Paperform suits page-style forms.</p>
'''
    faq = [
     ("What is the best alternative to Formsite?", "Haikuform: unlimited forms on every plan, payments through Stripe, Razorpay or PayPal with 0% Haikuform fee, and fair use of 5,000 responses a month free. Jotform and Cognito Forms are also strong."),
     ("Does Formsite have a free plan?", f"New accounts get a 14-day Professional trial. After it, a free level keeps 5 forms with 10 results per form and 50 MB of storage (checked {C})."),
     ("How much does Formsite cost?", "Personal is $21 a month ($249.95 a year), Professional $34 ($399.95), Business $59 ($699.95), Business+ $84 ($999.95) and Enterprise $209 ($2,499.95)."),
     ("Can Formsite take payments?", "Yes, through PayPal, Braintree, Authorize.Net and Stripe, but only on Professional and higher plans."),
     ("What happens when a Formsite form reaches its results limit?", "Each plan caps results per form. Check Formsite's help pages for what happens to new results on your plan, and export or delete old results to make room."),
     ("Can I move my Formsite forms to Haikuform?", "Export results to CSV or Excel, then rebuild each form from a Haikuform template. Most forms take a few minutes."),
    ]
    alt_page("formsite-alternatives", "7 best Formsite alternatives in 2026 (no per-form caps) | Haikuform",
      "Formsite alternatives compared on form limits, results caps, payments and price, checked December 2026.",
      "The best Formsite alternatives in 2026", "Formsite is reliable but caps results per form and saves payments for its Pro plans. These builders give you more room for less.",
      "The best Formsite alternative is Haikuform: unlimited forms on every plan, payments with 0% Haikuform fee on the free plan, and fair use of 5,000 responses a month. Jotform suits people who want a template for everything, Cognito Forms suits long calculated forms, and Paperform suits forms that look like web pages.",
      body, faq, items=["Haikuform", "Jotform", "Cognito Forms", "Paperform", "Wufoo", "Google Forms", "Tally"],
      related=("jotform-alternatives", "cognito-forms-alternatives", "wufoo-alternatives", "order-form-template"),
      lede_scene=figure(order))
