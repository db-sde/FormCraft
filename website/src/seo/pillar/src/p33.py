from alt import *

def build():
    zp = table(["Zoho Forms plan", "Price", "Limits"], [
        ("Free", "$0", "1 user, 3 forms, 500 submissions a month, 200 MB storage, 10 payment submissions"),
        ("Basic", "About $12 a month", "Paid plans start at 10,000 submissions a month and 1 user"),
        ("Standard", "About $30 a month", "More submissions and users"),
        ("Professional", "About $60 a month", "Higher limits, up to 150,000 submissions and 100 users on the top tier"),
    ], hl=-1, caption=f"Free-plan limits and the range of paid limits from Zoho's pricing page, checked {C}. Paid prices from a Capterra listing, because Zoho's page didn't show prices when we read it.")

    cmp = hl(table(["Tool", "Free forms", "Free responses", "Paid from", "Zoho CRM"], [
        ("<b>Haikuform</b>", "Unlimited", "Fair use 5,000 a month", "$15 a month yearly", "From Pro"),
        ("Zoho Forms", "3", "500 a month", "About $12 (listing)", "Native"),
        ("Jotform", "5", "100 a month", "$34 a month yearly", "Yes"),
        ("Google Forms", "Unlimited", "No stated cap", "Free", "Through integration tools"),
        ("Microsoft Forms", "Up to 400", "200 per form (free personal)", "In Microsoft 365", "Through integration tools"),
        ("Typeform", "Limited", "10 a month", "$28 a month yearly", "Through integration tools"),
        ("Cognito Forms", "Unlimited", "100 entries a month", "$19 a month yearly", "Through integration tools"),
        ("Tally", "Unlimited", "Unlimited, fair use", "$24 a month monthly", "Through integration tools"),
        ("Formstack", "No free plan", "14-day trial", "$83 a month yearly", "Check plan"),
    ], hl=-1, caption=f"From each company's pricing and help pages, checked {C}. Microsoft Forms figures are from Microsoft's help pages."))

    bars = scene_bars("Forms you can build on each free plan", [
        ("Haikuform", 100, "Unlimited", True), ("Google Forms", 100, "Unlimited", False), ("Tally", 100, "Unlimited", False),
        ("Jotform", 5, "5", False), ("Zoho Forms", 3, "3", False)],
        "Bar chart of forms on each free plan: Haikuform, Google Forms and Tally unlimited, Jotform 5, Zoho Forms 3",
        note=f"Checked {C}. Unlimited plans are drawn at full length.")

    tools = "".join([
     hk(1, "Best overall Zoho Forms alternative", [("Free forms", "Unlimited"), ("Free responses", "Fair use 5,000 a month"), ("Zoho CRM", "From Pro, $39"), ("Payments", "Every plan")],
      ["Unlimited forms free, against Zoho's 3", "Payments on every plan through Stripe, Razorpay or PayPal, with no Haikuform fee", "One-question-at-a-time forms and 66 themes", "Zoho CRM, Salesforce and Pipedrive from Pro; HubSpot from Starter"],
      ["No offline mobile app for field data collection", "Zoho CRM needs Pro", "Zapier and Make come after launch"],
      "you've hit Zoho's 3-form limit or want more modern, branded forms.", HK_ABOUT),
     card(2, "Jotform"), card(3, "Google Forms"), card(4, "Microsoft Forms"), card(5, "Typeform"),
     card(6, "Cognito Forms"), card(7, "Tally"), card(8, "Formstack"),
    ])

    route = scene_route("Service enquiry", [("Name", "Ravi Kumar"), ("Service", "Annual maintenance"), ("City", "Pune"), ("Budget", "₹50k to ₹1L")],
        [("users", "Zoho CRM", "Lead created, owner assigned"), ("chat", "Slack", "#sales ping"), ("mail", "Email", "Confirmation sent")],
        cap="On Pro, each Haikuform response can create a Zoho CRM lead.")

    body = f'''
<h2>Why people look for a Zoho Forms alternative</h2>
<p>Zoho Forms makes most sense for businesses already using Zoho CRM, Zoho Desk or Zoho One: forms feed the rest of the suite with little set-up. Outside that, or as needs grow, people look elsewhere for a few reasons:</p>
{ul(["<b>The free plan allows only 3 forms</b> and 500 submissions a month, for one user.",
     "<b>Only 10 payment submissions on Free,</b> so a paid registration or order form needs a paid plan almost at once.",
     "<b>Prices are hard to find.</b> When we checked, Zoho's own pricing page didn't show paid prices to our reader; listings put the entry plan at about $12 a month.",
     "<b>A busy, older-style builder</b> that some teams find slower than newer tools.",
     "<b>You don't use Zoho's other apps,</b> so the suite's strengths don't help you."])}
{figure(bars)}

<h2>Zoho Forms pricing, explained</h2>
{zp}
<p>If you already pay for Zoho One, Zoho Forms may be included, which changes the comparison completely. Check your Zoho account before paying for another tool.</p>

<h2>Zoho Forms alternatives compared</h2>
{cmp}

{how_chosen("Zoho Forms", ["<b>Free plan limits:</b> forms, submissions, users and payments.",
     "<b>Zoho CRM:</b> whether and how forms reach it.",
     "<b>Price</b> for one person billed yearly.",
     "<b>Design and form style</b> on a phone.",
     "<b>Approvals, logic and calculations.</b>"])}

<h2>The best Zoho Forms alternatives in detail</h2>
{tools}

<h2>What Zoho Forms does well</h2>
{ul(["<b>Deep links to Zoho CRM, Desk and other Zoho apps,</b> with little set-up.",
     "<b>Offline mobile forms</b> for field teams collecting data without a connection.",
     "<b>Approval workflows</b> for internal requests.",
     "<b>High submission limits on paid plans,</b> up to 150,000 a month on the top tier.",
     "<b>One vendor</b> for many business apps, which some finance teams prefer."])}
<p>If field data collection offline is essential, check carefully: most web form builders, Haikuform included, need a connection to submit.</p>

<h2>Sending form answers to Zoho CRM</h2>
<p>If you leave Zoho Forms but keep Zoho CRM, you need another way to create leads and contacts:</p>
{table(["Method", "How it works", "Notes"], [
  ("Direct integration", "The form builder creates a Zoho CRM lead or contact for each response", "Haikuform offers this from Pro"),
  ("Integration tool", "Zapier, Make or similar connect the form to Zoho CRM", "Adds cost and another step"),
  ("Webhook", "The form sends each response to your own code, which calls Zoho's API", "Needs a developer"),
], hl=-1, caption="Ways to connect a form builder to Zoho CRM.")}
<p>See the <a href="/integrations/zoho-crm">Zoho CRM integration</a> page for how Haikuform maps fields to leads.</p>
{figure(route)}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Leads into Zoho CRM", "Zoho Forms, Haikuform Pro", "Native or direct integration"),
  ("Many free forms", "Haikuform, Google Forms, Tally", "Unlimited forms on free plans"),
  ("Paid registrations and orders", "Haikuform, Cognito Forms", "Payments on free plans"),
  ("Internal forms in Microsoft 365", "Microsoft Forms", "Already paid for"),
  ("Offline field data collection", "Zoho Forms", "Offline mobile app"),
  ("Document workflows and signatures", "Formstack", "Workflow add-ons"),
  ("Customer surveys", "Haikuform, Typeform", "Survey questions and one-at-a-time style"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Alternatives for specific needs</h2>
<h3>If you need approvals</h3>
<p>Zoho Forms has approval workflows for internal requests. Haikuform supports approval steps, review status and comments on submissions, which covers applications, leave requests and purchase requests. Jotform also offers approval flows. Check that each approver can act from a phone.</p>
<h3>If you need many users</h3>
<p>Zoho's paid tiers go up to 100 users. Fillout includes unlimited seats on every plan, while Haikuform includes 3 seats on Starter and more on Pro and Business, with SAML single sign-on and SCIM on Business.</p>
<h3>If you collect data in the field</h3>
<p>Offline collection is Zoho's strength. If your team works on building sites, farms or remote villages without signal, look for a tool with an offline app, or plan to submit once connected. For field teams with patchy signal, keep forms short so they load and submit quickly.</p>
<h3>If you mainly need surveys</h3>
<p>Zoho also sells Zoho Survey separately. Haikuform covers forms and surveys in one tool, with NPS, CSAT, matrix and ranking questions and recurring surveys on every plan, and cross-tabs from Pro.</p>
<h3>If you want the cheapest option</h3>
<p>Google Forms and Tally are free with no stated response cap. Haikuform is free with unlimited forms and payments, within fair use of 5,000 responses a month.</p>

<h2>Zoho Forms and Haikuform side by side</h2>
{table(["", "Zoho Forms", "Haikuform"], [
  ("Free forms", "3", "Unlimited"),
  ("Free submissions", "500 a month", "Fair use of 5,000 a month"),
  ("Free payments", "10 payment submissions", "Every plan, no Haikuform fee"),
  ("Cheapest paid plan", "About $12 a month (listing)", "$15 a month yearly"),
  ("Zoho CRM", "Native", "From Pro, $39 a month yearly"),
  ("Form style", "Page", "One question at a time, or page"),
  ("Offline mobile app", "Yes", "No"),
  ("Design", "Themes", "66 themes, 1,959 fonts, custom CSS"),
  ("Survey analysis", "Reports", "Charts; cross-tabs and AI insights from Pro"),
], hl=-1, caption=f"From each pricing and help page, checked {C}.")}

{team_advice([
  ("Businesses on Zoho One", "Check whether Zoho Forms is already included before buying anything else. Switch only for features you'll use."),
  ("Small businesses on Zoho CRM only", "A form builder with a direct Zoho CRM integration gives more design control; compare the plan you'd need with Zoho Forms' paid plan."),
  ("Businesses in India", "Many Zoho customers are in India. Haikuform connects to Razorpay for UPI payments, as well as Stripe and PayPal."),
  ("Field teams", "If inspectors or surveyors work without signal, Zoho's offline app is a real advantage."),
])}

{mistakes("Zoho Forms", ["<b>Breaking CRM workflows.</b> List every Zoho workflow, assignment rule and approval that a form triggers before you switch."])}

<h2>What you might miss from Zoho Forms</h2>
{ul(["Native, two-click links to other Zoho apps.",
     "Offline data collection on phones and tablets.",
     "Approval workflows designed for internal requests.",
     "One invoice for many business apps."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Free, or Starter to remove the badge", "$0 or $180"),
  ("<b>Haikuform</b> with Zoho CRM", "Pro", "$468"),
  ("Zoho Forms", "Basic (listing price)", "About $144"),
  ("Cognito Forms", "Pro", "$228"),
  ("Jotform", "Bronze", "$408"),
  ("Formstack", "Forms", "$996"),
], hl=-1, caption=f"Calculated from each pricing page or listing, checked {C}. Taxes not included."))}

{migrate("Zoho Forms", "Export each form's submissions from Zoho Forms or Zoho CRM.",
   ["<b>Map fields to Zoho CRM</b> again in the new tool, and test that leads arrive with the right owner and source."])}

{privacy()}

<h2>When to stay with Zoho Forms</h2>
<p>Stay if your business runs on Zoho, your forms mainly feed Zoho CRM or Desk, you need offline field forms, or Zoho Forms is already part of a bundle you pay for.</p>

<h2>How to test an alternative without disrupting Zoho</h2>
<p>You don't have to switch everything at once. Pick one public form, such as your website enquiry form, and rebuild it in the alternative. Connect it to Zoho CRM so leads arrive in the same place with a source field that marks them as coming from the new form. Run it for a month, then compare completion rates, lead quality and how much time your team spent on set-up. If it's better, move the next form; if not, you've lost little.</p>

<h2>Our verdict</h2>
<p>Zoho Forms is the natural choice inside the Zoho suite, but its free plan is small. Haikuform is the best all-round alternative: unlimited forms and payments on its free plan, modern design, and a direct Zoho CRM link from Pro. Google Forms and Microsoft Forms cover simple internal needs, and Formstack suits document workflows if you have the budget.</p>
'''
    faq = [
     ("What is the best alternative to Zoho Forms?", "For most businesses, Haikuform: unlimited forms and payments on its free plan, modern design, and a Zoho CRM integration from Pro. Stay with Zoho Forms if you rely on its offline app or the wider Zoho suite."),
     ("Is Zoho Forms free?", f"Zoho Forms has a free plan for 1 user with 3 forms, 500 submissions a month, 200 MB of storage and 10 payment submissions, according to Zoho's pricing page checked {C}."),
     ("How much does Zoho Forms cost?", "Zoho's page didn't show paid prices when we checked. A Capterra listing gives Basic at about $12 a month, Standard about $30 and Professional about $60."),
     ("Can another form builder send leads to Zoho CRM?", "Yes. Haikuform creates Zoho CRM leads from Pro. Other tools connect through integration tools or webhooks."),
     ("Does Haikuform work offline?", "No. Haikuform forms need an internet connection to submit. Zoho Forms has an offline mobile app for field data collection."),
     ("Which Zoho Forms alternative supports UPI payments?", "Haikuform connects to Razorpay, which supports UPI, as well as Stripe and PayPal, on every plan."),
    ]
    pillar("zoho-forms-alternatives", "8 best Zoho Forms alternatives in 2026 | Haikuform",
      "Zoho Forms alternatives compared on free limits, payments, Zoho CRM links, design and price, with prices checked December 2026.",
      "The best Zoho Forms alternatives in 2026", "Zoho Forms suits the Zoho suite, but its free plan allows only 3 forms. These builders give you more, and some still send leads to Zoho CRM.",
      "The best Zoho Forms alternative for most businesses is Haikuform: unlimited forms and payments on its free plan, one-question-at-a-time forms with 66 themes, and a direct Zoho CRM integration from Pro. Google Forms and Microsoft Forms suit simple internal forms. Stay with Zoho Forms if you need offline field forms or the wider Zoho suite.",
      body, faq, kind="Comparison", items=["Haikuform", "Jotform", "Google Forms", "Microsoft Forms", "Typeform", "Cognito Forms", "Tally", "Formstack"],
      related=("jotform-alternatives", "formstack-alternatives", "google-forms-alternatives", "lead-generation-form-examples"),
      lede_scene=figure(scene_build("Service enquiry", "Which service do you need?", ("Installation", "Annual maintenance", "Repair"), cap="Build a branded enquiry form and send every lead to your CRM.")))
