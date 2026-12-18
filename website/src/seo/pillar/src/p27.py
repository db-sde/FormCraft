from alt import *

def build():
    ap = table(["Airtable plan", "Price per seat", "Relevant limits for forms"], [
        ("Free", "$0", "1,000 records per base, 1 GB of attachments per base"),
        ("Team", "$20 a month yearly ($24 monthly)", "Logo and cover image on forms, branding removal"),
        ("Business", "$45 a month yearly ($54 monthly)", "Conditional groups in forms, more admin controls"),
        ("Enterprise Scale", "Custom", "Enterprise controls"),
    ], hl=-1, caption=f"Prices from a third-party summary (Softr, August 2026) and limits from Airtable's help pages, checked {C}. Check Airtable's own pricing page before you buy.")

    cmp = hl(table(["Tool", "Writes to Airtable", "Free plan", "Payments", "Design control"], [
        ("<b>Haikuform</b>", "Yes, from Starter", "Unlimited forms, fair use 5,000 a month", "Stripe, Razorpay, PayPal", "66 themes, fonts, custom CSS"),
        ("Airtable Forms", "Built in", "With any Airtable plan", "No", "Logo and cover from Team"),
        ("Fillout", "Yes, deep sync", "1,000 responses a month", "Stripe", "Good"),
        ("Jotform", "Yes", "5 forms, 100 a month", "Many gateways", "Good"),
        ("Typeform", "Yes", "10 responses a month", "Stripe", "Polished"),
        ("Tally", "Yes", "Unlimited, fair use", "Stripe", "Minimal"),
        ("Paperform", "Yes", "30 a month", "Several", "Page-like"),
        ("Cognito Forms", "Through integration tools", "100 entries a month", "Several", "Plain"),
    ], hl=-1, caption=f"From each company's own pricing and integration pages, checked {C}."))

    bars = scene_bars("Monthly cost for a five-person team wanting branded forms", [
        ("Airtable Team, 5 seats", 100, "$100", False), ("Paperform Pro", 49, "$49", False), ("Jotform Bronze", 34, "$34", False),
        ("Typeform Basic", 28, "$28", False), ("Fillout Starter", 15, "$15", False), ("Haikuform Starter", 15, "$15", True)],
        "Bar chart comparing a five-seat Airtable Team plan at $100 a month with single form-builder plans from $15 to $49",
        note=f"Yearly prices, checked {C}. Airtable Team gives you the whole database product, not only forms, so compare only if forms are why you'd upgrade.")

    route = scene_route("Supplier registration", [("Company", "Greenleaf Ltd"), ("Category", "Packaging"), ("Country", "India"), ("Docs", "2 files")],
        [("grid", "Airtable", "Record in Suppliers table"), ("chat", "Slack", "#procurement ping"), ("mail", "Email", "Confirmation to supplier")],
        cap="Each response becomes an Airtable record with its files, plus an alert and a confirmation.")

    tools = "".join([
     hk(1, "Best for branded Airtable forms with payments", [("Airtable link", "From Starter, $15 a month yearly"), ("Logic", "All plans"), ("Payments", "Stripe, Razorpay, PayPal"), ("Uploads", "10, 50 or 100 MB by plan")],
      ["Writes each response as an Airtable record from Starter", "Payments, bookings, calculations and scoring on every plan", "One question at a time or a classic page, in your brand", "Anyone can submit and upload without an account"],
      ["No lookups of existing Airtable records inside the form", "The Airtable integration needs Starter", "Zapier and Make come after launch"],
      "you need public, branded forms that take payments or uploads and still land in Airtable.", HK_ABOUT),
     card(2, "Fillout", verdict="you want to look up and update existing Airtable records from the form."),
     card(3, "Jotform", verdict="you need many templates and payment gateways feeding Airtable."),
     card(4, "Typeform", verdict="design is the priority and your volume is low."),
     card(5, "Tally"), card(6, "Paperform"), card(7, "Cognito Forms"),
    ])

    body = f'''
<h2>Why look for an Airtable Forms alternative</h2>
<p>Airtable's own forms are free with every base and save straight into a table, so for internal requests and simple sign-ups they're hard to beat. Teams start looking elsewhere when forms face customers or need more than collecting fields:</p>
{ul(["<b>Design is limited.</b> You can add a logo and cover image on Team and above, but not your own fonts, layouts or one-question-at-a-time style.",
     "<b>No payments.</b> Airtable's help pages don't offer payment fields, so orders, deposits and paid registrations need another tool.",
     "<b>Advanced logic needs Business.</b> Conditional fields work on every plan, but conditional groups of fields need Business.",
     "<b>Branding removal is paid.</b> Hiding Airtable branding needs a paid plan, and each editor needs a paid seat.",
     "<b>Attachments are best kept small.</b> Airtable's help pages suggest keeping form attachments under 5 MB, and the free plan has 1 GB per base.",
     "<b>Record caps on Free.</b> The free plan allows 1,000 records per base, which a busy public form can fill quickly.",
     "<b>Interface forms need an account.</b> According to Airtable's help pages, people without an Airtable account can only submit standalone forms."])}
{figure(bars)}

<h2>Airtable's pricing, explained for forms</h2>
{ap}
<p>Airtable charges per seat, so the real cost depends on how many people edit your bases. If your team already pays for Airtable for other reasons, forms cost nothing extra. If forms are the only reason you'd move from Free to Team, a separate form builder is usually cheaper.</p>
<p>Airtable also limits forms to 50 per base. That's plenty for most teams, but an agency building forms for many clients in one base can reach it.</p>

<h2>Airtable Forms alternatives compared</h2>
{cmp}

{how_chosen("Airtable Forms", ["<b>How answers reach Airtable:</b> a direct integration, and whether it can update existing records.",
     "<b>Design control</b> for public forms.",
     "<b>Payments, uploads and bookings.</b>",
     "<b>Logic, calculations and scoring,</b> and which plan they need.",
     "<b>Cost for one person and for a small team,</b> compared with adding Airtable seats."])}

<h2>The best Airtable Forms alternatives in detail</h2>
{tools}

<h2>Standalone forms, interface forms and external builders</h2>
<p>Airtable now offers two kinds of form, which confuses many people comparing alternatives:</p>
{table(["", "Standalone form", "Interface form", "External builder"], [
  ("Where you build it", "From a table's form view", "Inside an Airtable interface", "In the form builder"),
  ("Who can submit", "Anyone with the link", "People with an Airtable account, per Airtable's help pages", "Anyone with the link"),
  ("Design", "Airtable's layout, logo and cover from Team", "Interface layout", "Full control"),
  ("Payments", "No", "No", "Depends on the builder"),
  ("Best for", "Simple public forms", "Internal team workflows", "Branded or paid public forms"),
], hl=-1, caption="Ways to collect data into Airtable.")}
<p>For internal workflows, interface forms are excellent. For customers, applicants, suppliers and event guests, a standalone form or an external builder is the usual choice.</p>

<p>Smartsheet users face the same limits with its built-in forms. Our guide to <a href="/guides/smartsheet-forms-alternatives">Smartsheet forms alternatives</a> shows how to get logic and design outside the sheet.</p>

<h2>How form answers reach Airtable</h2>
<p>Most external builders create a new record for each response. A few, such as Fillout, can also look up or update existing records, which matters for order updates, approvals and returning customers. Haikuform creates records from Starter, mapping each question to a field, and uploads come across as attachments. See the <a href="/integrations/airtable">Airtable integration</a> page for set-up. Webhooks, Google Sheets and Slack work on every Haikuform plan.</p>
{figure(route)}

<p>If you are looking at form tools with a database built in, our guide to <a href="/guides/formaloo-alternatives">Formaloo alternatives</a> compares Formaloo with builders that feed Airtable.</p>

<h2>Which tool for which Airtable workflow?</h2>
{table(["Workflow", "Good choice", "Why"], [
  ("Internal requests", "Airtable interface forms", "Already where the team works"),
  ("Supplier or vendor registration", "Haikuform, Jotform", "Uploads without accounts, branding, logic"),
  ("Event registration with tickets", "Haikuform", "Payments and bookings in the form"),
  ("Updating existing records", "Fillout", "Record lookups and updates"),
  ("Job applications into a hiring base", "Haikuform, Fillout", "CV uploads and review fields"),
  ("Product orders", "Haikuform, Jotform", "Payments, totals and stock-style limits"),
  ("Customer surveys", "Haikuform, Typeform", "Survey question types and one-at-a-time style"),
], hl=-1, caption="Our suggestions by workflow.")}

<h2>Preparing your base for an external form</h2>
{ol(["<b>Decide which table each form writes to,</b> and add any missing fields before you connect.",
     "<b>Use the right field types:</b> single select for lists, date for dates, attachment for files, email for email.",
     "<b>Add a Status field</b> and a Created time field for sorting and views.",
     "<b>Keep a Source field</b> filled by a hidden field, so you know which campaign or page sent each record.",
     "<b>Watch the record limit</b> on your plan, and archive old records.",
     "<b>Limit who can see personal data</b> in the base."])}

<h2>Tips for public forms that feed Airtable</h2>
{ul(["<b>Ask fewer questions than your table has fields.</b> Fill the rest later in Airtable, such as owner, status and notes.",
     "<b>Use lists that match your single-select options exactly,</b> or the integration may create new options or fail.",
     "<b>Test with a real phone</b> before you share the link, including an upload.",
     "<b>Send a confirmation email</b> so people know their submission arrived and what happens next.",
     "<b>Block duplicates</b> on registration forms, so one person doesn't create five records.",
     "<b>Record the source</b> with a hidden field, so you can see which link or campaign brought each record."])}

<h2>Airtable Forms and Haikuform side by side</h2>
{table(["", "Airtable Forms", "Haikuform"], [
  ("Cost", "Included with Airtable", "Free; Airtable integration from $15 a month yearly"),
  ("Who can submit", "Anyone for standalone forms", "Anyone"),
  ("Conditional logic", "Fields on all plans; groups on Business", "All plans"),
  ("Payments", "No", "Stripe, Razorpay, PayPal"),
  ("Uploads", "Best kept under 5 MB", "10, 50 or 100 MB by plan"),
  ("Design", "Logo and cover from Team", "Themes, fonts, custom CSS"),
  ("Form style", "Page", "One question at a time, or page"),
  ("Updating existing records", "No", "No; creates new records"),
], hl=-1, caption=f"From Airtable's help pages and Haikuform's plans, checked {C}.")}

{team_advice([
  ("Operations teams", "Keep interface forms for internal requests, and use an external builder for anything suppliers or customers fill in, so they don't need accounts."),
  ("Agencies", "Watch Airtable's 50-forms-per-base limit if you build for many clients. Haikuform's Agency plan gives each client its own workspace, with white-label."),
  ("Event organisers", "Use a builder with payments and bookings, and send attendees to an Airtable base for check-in."),
  ("HR and recruiting", "Large CV uploads and branded application forms are easier in an external builder; keep the hiring pipeline in Airtable."),
])}

{mistakes("Airtable Forms", ["<b>Field type mismatches.</b> A text field for a date or a number breaks sorting, filters and formulas later.",
     "<b>Hitting the record cap.</b> A public form on the free plan can fill 1,000 records quickly."])}

{migrate("Airtable Forms", "Your responses are already records in your base, so nothing needs exporting; keep the table and connect the new form to it.")}

{privacy()}

<h2>What you might miss from Airtable Forms</h2>
{ul(["<b>Zero set-up.</b> A form view appears from any table in seconds, with every field already there.",
     "<b>No sync to break.</b> Answers are records from the first second, with no integration to watch.",
     "<b>Pre-filled links.</b> Airtable lets you pre-fill form fields through the link, which is handy for internal workflows. Haikuform's hidden fields and URL parameters do a similar job.",
     "<b>One bill.</b> Everything sits under your Airtable plan."])}

<h2>What a year costs</h2>
<p>For a small team that wants branded public forms, here's roughly what a year costs, assuming only one person builds forms:</p>
{table(["Option", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b> plus Airtable Free", "Starter", "$180"),
  ("Fillout plus Airtable Free", "Starter", "$180"),
  ("Typeform plus Airtable Free", "Basic", "$336"),
  ("Jotform plus Airtable Free", "Bronze", "$408"),
  ("Airtable Team, 1 seat", "Team", "$240"),
  ("Airtable Team, 5 seats", "Team", "$1,200"),
], hl=-1, caption=f"Calculated from each pricing page or summary, checked {C}. Airtable Free has 1,000 records per base; busy forms may need a paid Airtable plan as well.").replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)}
<p>The cheapest set-up for most small teams is a form builder plan plus Airtable's free plan, until the base passes its record limit. After that, both costs apply, so check what you'd pay at your expected volume.</p>

<p>If your requests land in monday.com rather than Airtable, see our guide to <a href="/guides/monday-workforms-alternatives">monday WorkForms alternatives</a>.</p>

<h2>When to stay with Airtable Forms</h2>
<p>Stay if your forms are internal, plain design is fine, you don't take payments and your team already pays for the Airtable plan you need. Fewer tools means fewer things to maintain.</p>

<h2>Our verdict</h2>
<p>Airtable's forms are the easiest way to fill a base, but they're limited for public, branded or paid forms. Haikuform writes to Airtable from Starter and adds payments, bookings, larger uploads, logic on every plan and full design control. Choose Fillout if you need to look up and update existing records, and Jotform for its very large template library.</p>
'''
    faq = [
     ("Does Airtable have a form builder?", "Yes. Airtable Forms are included with every plan and save responses straight into a table. Logos, covers and branding removal need a paid plan, and conditional groups need Business."),
     ("What is the best form builder for Airtable?", "Haikuform for branded public forms with payments and uploads, Fillout for looking up and updating existing records, and Airtable's own forms for internal requests."),
     ("Can Airtable forms take payments?", "Not according to Airtable's help pages. Use a form builder with payments, such as Haikuform, which can then create the Airtable record."),
     ("Can people submit an Airtable form without an account?", "Yes, for standalone forms. Airtable's help pages say people without an account can submit only standalone forms, not interface forms."),
     ("How many forms can an Airtable base have?", "Airtable's help pages give a limit of 50 forms per base."),
     ("How large can Airtable form attachments be?", "Airtable's help pages suggest keeping form attachments under 5 MB. Haikuform allows uploads of 10, 50 or 100 MB depending on the plan."),
    ]
    pillar("airtable-forms-alternatives", "7 best Airtable Forms alternatives in 2026 | Haikuform",
      "Airtable Forms alternatives compared on design, payments, uploads, logic and how answers reach your base, with prices checked December 2026.",
      "The best Airtable Forms alternatives in 2026", "Airtable's forms are perfect for internal requests. For public, branded or paid forms, these builders still put every answer in your base.",
      "Airtable Forms are free and save straight into a table, but they have no payments, limited design and conditional groups only on Business. Haikuform writes to Airtable from Starter and adds payments, bookings, large uploads, logic on every plan and full design control. Fillout is best when you need to look up and update existing records.",
      body, faq, kind="Comparison", items=["Haikuform", "Fillout", "Jotform", "Typeform", "Tally", "Paperform", "Cognito Forms"],
      related=("notion-forms-alternatives", "fillout-alternatives", "order-form-template", "jotform-alternatives"),
      lede_scene=figure(scene_phone("payment", cap="Airtable forms can't take payments; a builder that writes to Airtable can.")))
