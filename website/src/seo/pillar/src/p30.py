from alt import *

def build():
    wp = table(["Wufoo plan", "Price, billed yearly", "Forms", "Entries a month", "Users", "Payments"], [
        ("Free", "$0", "5", "100", "1", "No"),
        ("Starter", "$16.25 a month ($195 a year)", "10", "1,000", "1", "No"),
        ("Professional", "$33.25 a month ($399 a year)", "Unlimited", "5,000", "5", "Yes"),
        ("Advanced", "$83.25 a month ($999 a year)", "Unlimited", "25,000", "20", "Yes"),
        ("Ultimate", "$210.25 a month ($2,523 a year)", "Unlimited", "200,000", "60", "Yes"),
    ], hl=-1, caption=f"From Wufoo's pricing page, checked {C}. Form counts on paid plans are as listed there; check the page for current details.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Payments from", "Form style"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month yearly", "Free plan", "One at a time or page"),
        ("Wufoo", "5 forms, 100 entries a month", "$16.25 a month yearly", "Professional, $33.25", "Page"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Free plan", "Page or cards"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "Free plan", "Page"),
        ("Google Forms", "Free", "Free", "Add-on only", "Page"),
        ("Typeform", "10 a month", "$28 a month yearly", "Free plan", "One at a time"),
        ("Tally", "Unlimited, fair use", "$24 a month monthly", "Free plan", "Page"),
        ("Fillout", "1,000 a month", "$15 a month yearly", "Free plan", "Optional"),
        ("Zoho Forms", "3 forms, 500 a month", "About $12 (listing)", "Free plan, 10 payments", "Page"),
        ("Formstack", "No, 14-day trial", "$83 a month yearly", "Check plan", "Page"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}. Zoho's paid price is from a Capterra listing; Zoho's own page didn't show prices."))

    bars = scene_bars("Yearly cost to take payments with about 1,000 entries a month", [
        ("Typeform Plus", 672, "$672", False), ("Jotform Bronze", 408, "$408", False), ("Wufoo Professional", 399, "$399", False),
        ("Cognito Pro", 228, "$228", False), ("Fillout Starter", 180, "$180", False), ("Haikuform Starter", 180, "$180", True)],
        "Bar chart of the yearly cost to take payments at about 1,000 entries a month: Typeform $672, Jotform $408, Wufoo $399, Cognito $228, Fillout $180, Haikuform $180",
        note=f"Cheapest plan with payments and enough entries, billed yearly, checked {C}. Haikuform, Fillout, Cognito and Jotform include payments on their free plans, so $0 is possible at lower volumes or with a badge.")

    tools = "".join([
     hk(1, "Best overall Wufoo alternative", [("Free plan", "Unlimited forms"), ("Payments", "Every plan"), ("Style", "One at a time or page"), ("Paid from", "$15 a month yearly")],
      ["Payments on every plan through Stripe, Razorpay or PayPal, with no Haikuform fee", "Unlimited forms free, against Wufoo's 5", "Modern, phone-friendly forms with 66 themes", "Logic, calculations, scoring and bookings included"],
      ["No direct import of Wufoo forms", "Seats are limited by plan", "Zapier and Make come after launch; webhooks work now"],
      "you want to modernise Wufoo forms and stop paying extra to take payments.", HK_ABOUT),
     card(2, "Jotform", verdict="you want the closest feature-for-feature match with a huge template library."),
     card(3, "Cognito Forms", verdict="your Wufoo forms are long, with calculations and repeating sections."),
     card(4, "Google Forms"), card(5, "Typeform"), card(6, "Tally"), card(7, "Fillout"),
     card(8, "Zoho Forms"), card(9, "Formstack", verdict="you need document workflows and signatures and have the budget."),
    ])

    split = scene_split(cap="Many Wufoo forms are long single pages. Showing one question at a time often makes the same form easier to finish on a phone.")

    body = f'''
<h2>Why people look for a Wufoo alternative</h2>
<p>Wufoo is one of the oldest online form builders. It launched in the mid-2000s, was bought by SurveyMonkey in 2011 and still runs registration, order and contact forms for many organisations. Plenty of those forms work fine. People look for alternatives when the forms start to feel their age, or when they need more than the plan allows:</p>
{ul(["<b>Payments need Professional.</b> Free and Starter plans can't take payments, so a simple paid registration means $399 a year.",
     "<b>Low free limits.</b> Five forms and 100 entries a month is tight for any active organisation.",
     "<b>A dated look.</b> Wufoo's themes and layouts were designed for desktops; modern builders are built for phones first.",
     "<b>Few new features.</b> Conversational forms, AI drafting, bookings and modern survey analysis are now common elsewhere.",
     "<b>Price per entry rises fast.</b> Going past 5,000 entries a month means $999 a year on Advanced."])}
{figure(bars)}

<h2>Signs it's time to move on from Wufoo</h2>
<p>Not every Wufoo account needs to change. These are the signs that a switch will pay for itself:</p>
{figure(scene_checklist("Time to leave Wufoo?", ["You pay for Professional mainly to take payments", "Most entries now come from phones", "You've hit the 5,000-entry limit in a busy month", "Staff re-type entries into another system", "Parents, members or customers say the form is confusing", "You want surveys, bookings or AI drafting"], "A checklist of six signs it's time to move away from Wufoo", cap="Two or more ticks usually means a switch is worth testing."))}
<p>If you tick two or more, pick your busiest form, rebuild it in an alternative, and run both versions for a few weeks. Compare completion rates and the time your team spends processing entries.</p>

<h2>Wufoo's pricing, explained</h2>
{wp}
<p>Wufoo's paid plans are billed yearly, so Professional means $399 up front. Entry allowances are monthly. If your registration season is busy for two months and quiet for ten, you'll pay for the peak all year.</p>

<h2>Wufoo alternatives compared</h2>
{cmp}

{how_chosen("Wufoo", ["<b>Free plan limits:</b> forms and entries.",
     "<b>Price to take payments</b> at about 1,000 entries a month.",
     "<b>How forms look and feel on a phone.</b>",
     "<b>Logic, calculations and rules,</b> which many Wufoo forms rely on.",
     "<b>Reports and where entries go.</b>",
     "<b>How hard it is to move:</b> templates, exports and imports."])}

<h2>The best Wufoo alternatives in detail</h2>
{tools}

<p>Formsite is another long-running builder that people leave for similar reasons. Our guide to <a href="/guides/formsite-alternatives">Formsite alternatives</a> covers its result limits and the tools that replace it.</p>

<h2>What Wufoo still does well</h2>
<p>Wufoo has kept customers for a long time for good reasons, and it's worth knowing what to look for in a replacement:</p>
{ul(["<b>Reliability.</b> Wufoo forms rarely break, and many have run unchanged for years.",
     "<b>Rules.</b> Field, page and form rules can show fields, skip pages and send different notifications.",
     "<b>Reports.</b> You can build simple reports and share them.",
     "<b>SurveyMonkey's backing</b> and long track record, which some procurement teams value."])}
<p>Any alternative should match the rules and notifications your forms use today. Make a list before you switch.</p>

<h2>Modernising your forms while you switch</h2>
<p>Moving off Wufoo is a good moment to rethink forms that were built a decade ago. Most old forms can lose a third of their questions without losing anything useful. Some ideas:</p>
{ul(["<b>Cut fields nobody reads.</b> Ask the people who process entries which fields they actually use.",
     "<b>Show one question at a time</b> on long forms, especially if many people answer on phones.",
     "<b>Use logic</b> so people see only questions that apply to them.",
     "<b>Take payment in the form</b> rather than sending an invoice later.",
     "<b>Send a proper confirmation</b> with a summary, receipt and next steps.",
     "<b>Send entries where the work happens:</b> a sheet, Slack or your CRM, not only an email inbox."])}
{figure(split)}
<p>Our guide to <a href="{BASE}/form-conversion-rate-benchmarks">form completion rates</a> shows the changes that usually make the biggest difference.</p>

<p>Two other long-running builders are often weighed against Wufoo. See our guides to <a href="/guides/emailmeform-alternatives">EmailMeForm alternatives</a> and <a href="/guides/machform-alternatives">MachForm alternatives</a>.</p>

<h2>Which alternative for which Wufoo form?</h2>
{table(["Wufoo form", "Good choice", "Why"], [
  ("Event or class registration with payment", "Haikuform, Cognito Forms", "Payments on every plan, quantity limits, confirmations"),
  ("Contact forms", "Haikuform, Google Forms, Tally", "Free and simple"),
  ("Order forms with totals", "Haikuform, Cognito Forms, Jotform", "Calculations and payments"),
  ("Long applications with uploads", "Haikuform, Jotform", "Uploads without sign-in, logic, review status"),
  ("Membership renewals", "Haikuform, Jotform", "Payments and pre-filled links"),
  ("Internal requests", "Google Forms, Microsoft Forms", "Free inside your office suite"),
  ("Forms with signatures and documents", "Formstack", "Document workflows"),
], hl=-1, caption="Our suggestions by form type.")}

<h2>Wufoo alternatives for specific needs</h2>
<h3>If you need many users</h3>
<p>Wufoo's Ultimate plan includes 60 users, which is generous. Fillout includes unlimited seats on every plan, and Jotform and Formstack offer team plans. Haikuform includes 3 seats on Starter and more on higher plans, and agencies get separate client workspaces.</p>
<h3>If you handle health information</h3>
<p>If your forms collect protected health information in the United States, you need a provider that offers HIPAA-ready plans and will sign a business associate agreement. Jotform, Formstack and Cognito Forms advertise HIPAA options on higher plans; check each company's current terms. Haikuform doesn't offer HIPAA compliance, so it isn't the right choice for those forms.</p>
<h3>If you take payments in India</h3>
<p>Customers in India usually expect to pay by UPI. Haikuform connects to Razorpay, which supports UPI, cards and net banking, as well as Stripe and PayPal. See our <a href="/guides/razorpay-upi-payments">Razorpay and UPI guide</a>.</p>
<h3>If your budget is close to zero</h3>
<p>Google Forms is free with no stated response cap, but has no native payments. Haikuform's free plan includes payments, logic and unlimited forms within fair use of 5,000 responses a month. Tally's free plan is also very generous.</p>
<h3>If you run surveys as well as forms</h3>
<p>Wufoo is a form builder first; its owner, SurveyMonkey, sells the surveys. Haikuform covers both, with NPS, CSAT, matrix and ranking questions on every plan and cross-tabs from Pro.</p>

<h2>Questions to ask before you switch</h2>
{ol(["Which of our Wufoo forms are still in use, and who owns each one?",
     "Which rules and notifications does each form rely on?",
     "Which payment gateway do we use, and will the new tool support it?",
     "How many entries do we get in our busiest month?",
     "Who needs access, and how many seats will that take?",
     "Where are old Wufoo links published: website, PDFs, emails, QR codes?"])}

<h2>Wufoo and Haikuform side by side</h2>
{table(["", "Wufoo", "Haikuform"], [
  ("Free plan", "5 forms, 100 entries a month", "Unlimited forms, fair use 5,000 responses a month"),
  ("Cheapest paid plan", "$16.25 a month yearly", "$15 a month yearly"),
  ("Payments", "From Professional, $33.25 a month", "Every plan, with no Haikuform fee"),
  ("Payment gateways", "Several", "Stripe, Razorpay and PayPal"),
  ("Form style", "Page", "One question at a time, or page"),
  ("Logic", "Rules", "Logic, calculations and scoring"),
  ("Bookings", "No", "Built in"),
  ("Surveys", "Basic", "NPS, CSAT, matrix, ranking; cross-tabs from Pro"),
  ("AI", "No", "AI drafting from Starter; AI insights from Pro"),
  ("Users", "1 to 60 by plan", "3 seats on Starter; more on higher plans"),
], hl=-1, caption=f"From each pricing page, checked {C}.")}

{team_advice([
  ("Nonprofits and associations", "Registration and membership forms with payments are the classic Wufoo use. Check payment gateways and fees, and test the receipt email."),
  ("Schools and training providers", "Course registrations with fees and limited places need payments and caps. A booking step can replace manual scheduling."),
  ("Small businesses", "Order and quote forms benefit most from modern design, calculations and taking payment upfront."),
  ("IT and operations", "Internal forms may be simplest in Google Forms or Microsoft Forms, which your organisation may already pay for."),
])}

{mistakes("Wufoo", ["<b>Missing a rule.</b> Old forms often have notification rules nobody remembers. List every rule before you switch.",
     "<b>Losing payment history.</b> Keep payment records from your gateway as well as Wufoo's entry exports."])}

<h2>What you might miss from Wufoo</h2>
{ul(["<b>Years of familiarity.</b> Your team knows exactly where everything is.",
     "<b>Many users on higher plans,</b> such as 60 on Ultimate.",
     "<b>Its report builder,</b> if colleagues rely on shared reports.",
     "<b>SurveyMonkey account links,</b> if you use both."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter, with payments and fair use 10,000 a month", "$180"),
  ("Fillout", "Starter", "$180"),
  ("Cognito Forms", "Pro", "$228"),
  ("Wufoo", "Professional, 5,000 entries a month", "$399"),
  ("Jotform", "Bronze, 1,000 a month", "$408"),
  ("Typeform", "Plus, 1,000 a month", "$672"),
  ("Wufoo", "Advanced, 25,000 entries a month", "$999"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes and payment gateway fees not included."))}

{migrate("Wufoo", "Export each form's entries and keep your payment records from your payment gateway.",
   ["<b>Write down each form's rules and notifications</b> so you can rebuild them as logic and emails."])}

{privacy()}

<h2>When to stay with Wufoo</h2>
<p>Stay if your forms work, your team knows the tool, you need many user seats and the price fits your budget. Old doesn't mean broken. But if you're paying for Professional only to take payments, or your forms feel out of place on a phone, it's worth testing an alternative with one form.</p>

<h2>Our verdict</h2>
<p>Wufoo is reliable but has fallen behind on design, payments and price. Haikuform is the best all-round replacement: payments on every plan, unlimited forms free, modern phone-friendly forms and logic, calculations and bookings included. Jotform is the closest feature-for-feature match, Cognito Forms suits long calculated forms, and Google Forms covers simple free needs.</p>
'''
    faq = [
     ("What is the best alternative to Wufoo?", "For most organisations, Haikuform: payments on every plan, unlimited forms free and modern, phone-friendly forms. Jotform is the closest like-for-like match, and Cognito Forms suits long calculated forms."),
     ("Is Wufoo still available?", "Yes. Wufoo is still sold by SurveyMonkey, with Free, Starter, Professional, Advanced and Ultimate plans."),
     ("How much does Wufoo cost?", f"From Wufoo's pricing page, checked {C}: Starter $16.25 a month ($195 a year), Professional $33.25 ($399), Advanced $83.25 ($999) and Ultimate $210.25 ($2,523), all billed yearly."),
     ("Can Wufoo take payments on the free plan?", "No. Payments start on the Professional plan. Haikuform, Jotform, Cognito Forms and Fillout include payments on their free plans."),
     ("How do I move my Wufoo forms to another tool?", "Export each form's entries, list the rules and notifications, then rebuild each form from a template in the new tool and update your links."),
     ("Is there a free Wufoo alternative?", "Yes. Haikuform, Google Forms, Tally and Fillout all have free plans with far higher limits than Wufoo's 5 forms and 100 entries a month."),
    ]
    pillar("wufoo-alternatives", "9 best Wufoo alternatives in 2026 (with payments on free plans) | Haikuform",
      "Wufoo alternatives compared on free limits, payments, price and modern design, with prices checked December 2026.",
      "The best Wufoo alternatives in 2026", "Wufoo is reliable but showing its age. These builders offer modern, phone-friendly forms, and most let you take payments without a pricier plan.",
      "The best Wufoo alternative for most organisations is Haikuform: unlimited forms free, payments through Stripe, Razorpay or PayPal on every plan, and modern, phone-friendly forms with logic, calculations and bookings. Jotform is the closest feature-for-feature match, Cognito Forms suits long calculated forms, and Google Forms covers simple free needs.",
      body, faq, kind="Comparison", items=["Haikuform", "Jotform", "Cognito Forms", "Google Forms", "Typeform", "Tally", "Fillout", "Zoho Forms", "Formstack"],
      related=("jotform-alternatives", "cognito-forms-alternatives", "formstack-alternatives", "order-form-template"),
      lede_scene=figure(scene_phone("payment", cap="Taking payment in the form, on every Haikuform plan.")))
