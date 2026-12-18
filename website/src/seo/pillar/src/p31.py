from alt import *

def build():
    pp = table(["Paperform plan", "Price", "Notes"], [
        ("Free", "$0", "30 submissions a month"),
        ("Pro", "$49 a month yearly ($59 monthly)", "Full builder for one business"),
        ("Business", "$124 a month yearly ($149 monthly)", "More submissions, users and advanced features"),
    ], hl=-1, caption=f"From Paperform's pricing page, checked {C}. Paperform's old .co address now redirects to paperform.com.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Payments", "Bookings"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month yearly", "Stripe, Razorpay, PayPal", "Built in"),
        ("Paperform", "30 a month", "$49 a month yearly", "Several", "Built in"),
        ("Typeform", "10 a month", "$28 a month yearly", "Stripe", "Through integrations"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Many gateways", "Appointment field"),
        ("Fillout", "1,000 a month", "$15 a month yearly", "Stripe", "Yes"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "Several", "No"),
        ("Tally", "Unlimited, fair use", "$24 a month monthly", "Stripe", "Through integrations"),
        ("Youform", "Unlimited", "$20 a month yearly", "Stripe", "Through integrations"),
    ], hl=-1, caption=f"From each company's own pricing and help pages, checked {C}."))

    bars = scene_bars("Cheapest paid plan, monthly price billed yearly", [
        ("Paperform Pro", 49, "$49", False), ("Jotform Bronze", 34, "$34", False), ("Typeform Basic", 28, "$28", False),
        ("Youform Pro", 20, "$20", False), ("Cognito Pro", 19, "$19", False), ("Fillout Starter", 15, "$15", False), ("Haikuform Starter", 15, "$15", True)],
        "Bar chart of the cheapest paid plan billed yearly: Paperform $49, Jotform $34, Typeform $28, Youform $20, Cognito $19, Fillout $15, Haikuform $15",
        note=f"Checked {C}. Allowances differ by plan; compare the plan that fits your volume.")

    tools = "".join([
     hk(1, "Best overall Paperform alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Payments", "Every plan, no Haikuform fee"), ("Bookings", "Every plan")],
      ["Payments, bookings, calculations and scoring on the free plan", "About a third of Paperform's starting price", "One question at a time or a classic page, with 66 themes", "Razorpay with UPI as well as Stripe and PayPal"],
      ["No free-form page editor that mixes long text and images like Paperform's", "Zapier and Make come after launch", "Seats are limited by plan"],
      "you use Paperform for payments, bookings and calculations and want to pay less.", HK_ABOUT),
     card(2, "Typeform"), card(3, "Jotform"), card(4, "Fillout"), card(5, "Cognito Forms"), card(6, "Tally"), card(7, "Youform"),
    ])

    calc = scene_phone_custom([
        q(1, "How many guests?", opts("Up to 20", "20 to 50", "50 to 100", pick=1)),
        q(2, "Which menu?", opts("Classic, $28 a head", "Premium, $42 a head", pick=1)),
        q(3, "Add a dessert table?", opts("Yes, +$300", "No thanks", pick=0)),
        done("Your estimate: $1,980", "Pay a 20% deposit to hold your date."),
    ], "A phone showing a catering order form that calculates a total and asks for a deposit", cap="Calculations and a deposit payment in one short form, on Haikuform's free plan.")

    body = f'''
<h2>Why people look for a Paperform alternative</h2>
<p>Paperform's idea is that a form can be a web page: you type and arrange content freely, and questions sit inside it. It's flexible, with payments, calculations and bookings in one product. People compare alternatives mostly because of price and limits:</p>
{ul(["<b>The free plan allows 30 submissions a month,</b> which is closer to a trial than a plan you can run a business on.",
     "<b>The starting price is high.</b> Pro is $49 a month billed yearly, or $59 monthly.",
     "<b>You may not need a page editor.</b> If your forms are mostly questions, a dedicated form builder is simpler.",
     "<b>Regional payments.</b> Some businesses need UPI through Razorpay or PayPal as well as cards.",
     "<b>Survey analysis.</b> Teams running NPS or research want cross-tabs and AI summaries."])}
{figure(bars)}

<h2>Paperform's pricing, explained</h2>
{pp}
<p>A year of Paperform Pro costs $588. If you use the page-like editor, the products, the bookings and the calculations, that can be good value. If you mainly collect enquiries or registrations, you're paying for features you don't use.</p>

<h2>Paperform alternatives compared</h2>
{cmp}

{how_chosen("Paperform", ["<b>Free plan:</b> submissions and which features are included.",
     "<b>Starting price</b> billed yearly.",
     "<b>Payments, calculations and bookings,</b> which most Paperform users rely on.",
     "<b>Design flexibility</b> and form style.",
     "<b>Where answers go.</b>"])}

<h2>The best Paperform alternatives in detail</h2>
{tools}

<h2>Replacing Paperform's main features</h2>
{table(["Paperform feature", "In Haikuform", "Notes"], [
  ("Payments and products", "Payments on every plan through Stripe, Razorpay or PayPal", "No Haikuform fee; gateway fees apply"),
  ("Calculations", "Calculations on every plan", "Totals, quotes and scores"),
  ("Bookings", "Built in on every plan", "Booking slots in the form"),
  ("Page-like layouts", "Classic page or one question at a time", "Less free-form than Paperform's editor"),
  ("Themes and design", "66 themes, 1,959 fonts, custom CSS", ""),
  ("Integrations", "Google Sheets, Slack and webhooks on every plan; CRMs from Starter or Pro", "Zapier and Make after launch"),
  ("Scored quizzes", "Scoring and outcomes on every plan", "Timers, certificates and leaderboards too"),
], hl=-1, caption="How Paperform's headline features map to Haikuform.")}
{figure(calc)}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Orders and deposits", "Haikuform, Cognito Forms", "Calculations and payments at a lower price"),
  ("Service bookings with payment", "Haikuform", "Bookings and payments together on every plan"),
  ("Design-led landing forms", "Typeform, Paperform", "Polished style"),
  ("Many kinds of forms", "Jotform", "Large template library"),
  ("Forms feeding Airtable or Notion", "Fillout", "Deep database links"),
  ("Free, high-volume forms", "Tally, Youform, Haikuform", "Large free allowances"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Paperform and Haikuform side by side</h2>
{table(["", "Paperform", "Haikuform"], [
  ("Free plan", "30 submissions a month", "Fair use of 5,000 responses a month"),
  ("Cheapest paid plan", "$49 a month yearly", "$15 a month yearly"),
  ("Payments", "Yes", "Every plan, Stripe, Razorpay and PayPal"),
  ("Bookings", "Yes", "Every plan"),
  ("Calculations", "Yes", "Every plan"),
  ("Editor", "Free-form page", "Structured, with one question at a time or page"),
  ("Survey analysis", "Basic", "Charts; cross-tabs and AI insights from Pro"),
  ("Agencies", "Business plan features", "Agency plan, 10 client workspaces and white-label"),
], hl=-1, caption=f"From each pricing page, checked {C}.")}

{team_advice([
  ("Small service businesses", "Bookings with a deposit and a calculated quote are where Paperform shines; Haikuform covers both on its free plan, which makes it easy to test."),
  ("Course creators and coaches", "Sales forms, applications and scored quizzes work in both tools. Compare the cost at your volume, and check the checkout experience on a phone."),
  ("Agencies", "If you build forms for clients, compare client workspaces and white-label; Haikuform's Agency plan includes 10 client workspaces."),
])}

{mistakes("Paperform", ["<b>Forgetting products and coupons.</b> List every product, price and discount code in your Paperform forms before you rebuild."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("Fillout", "Starter", "$180"),
  ("Cognito Forms", "Pro", "$228"),
  ("Youform", "Pro", "$240"),
  ("Typeform", "Basic", "$336"),
  ("Jotform", "Bronze", "$408"),
  ("Paperform", "Pro", "$588"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes and payment fees not included."))}

{migrate("Paperform", "Export your submissions and keep payment records from your payment gateway.")}

{privacy()}

<h2>When to stay with Paperform</h2>
<p>Stay if you rely on its free-form page editor, if your forms are as much a landing page as a form, and if the price fits comfortably. Few tools mix content and questions as freely.</p>

<h2>Our verdict</h2>
<p>Paperform is flexible but expensive, with a very small free plan. Haikuform covers its most-used features, payments, calculations and bookings, on a free plan with fair use of 5,000 responses a month, and costs $15 a month billed yearly to remove the badge. Typeform suits design-led forms, Jotform suits teams that need many templates, and Cognito Forms suits long calculated forms.</p>
'''
    faq = [
     ("What is the best alternative to Paperform?", "For most businesses, Haikuform: payments, calculations and bookings on every plan, a much larger free allowance and a $15 starting price. Typeform, Jotform and Cognito Forms are also strong."),
     ("How much does Paperform cost?", f"From Paperform's pricing page, checked {C}: Free with 30 submissions a month, Pro $49 a month billed yearly ($59 monthly) and Business $124 ($149 monthly)."),
     ("Does Paperform have a free plan?", "Yes, with 30 submissions a month. Haikuform's free plan allows fair use of 5,000 responses a month, with payments and bookings included."),
     ("Which Paperform alternative has bookings?", "Haikuform includes bookings on every plan. Fillout also offers scheduling, and Jotform has an appointment field."),
     ("Is Paperform the same as paperform.co?", "Yes. Paperform's old paperform.co address now redirects to paperform.com."),
     ("Can I take UPI payments in a Paperform alternative?", "Yes. Haikuform connects to Razorpay, which supports UPI, as well as Stripe and PayPal."),
    ]
    pillar("paperform-alternatives", "7 best Paperform alternatives in 2026 (cheaper, with payments) | Haikuform",
      "Paperform alternatives compared on free plans, price, payments, calculations and bookings, with prices checked December 2026.",
      "The best Paperform alternatives in 2026", "Paperform does a lot, but its free plan is tiny and it starts at $49 a month. These builders cover payments, calculations and bookings for less.",
      "The best Paperform alternative for most businesses is Haikuform: payments, calculations and bookings on every plan, fair use of 5,000 responses a month free and $15 a month billed yearly to remove the badge, against Paperform's 30 free submissions and $49 Pro plan. Typeform suits design-led forms and Jotform suits teams needing many templates.",
      body, faq, kind="Comparison", items=["Haikuform", "Typeform", "Jotform", "Fillout", "Cognito Forms", "Tally", "Youform"],
      related=("typeform-alternatives", "cognito-forms-alternatives", "booking-form", "order-form-template"),
      lede_scene=figure(scene_phone("booking", cap="A booking form with a deposit, the kind of form many Paperform users build.")))
