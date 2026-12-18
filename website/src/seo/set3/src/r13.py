from ycommon import *

def build():
    sp = table(["Smartsheet plan", "Price per member a month", "Members", "Form logic"], [
        ("Pro", "$9 yearly, $12 monthly", "1 to 10", "No"),
        ("Business", "$19 yearly, $24 monthly", "3 or more", "Yes"),
        ("Enterprise", "By quote", "By quote", "Yes"),
    ], hl=-1, caption=f"From Smartsheet's pricing page and help centre, checked {C}. Forms are unlimited on every plan; there's no free plan, only a trial. Conditional logic is set up by a sheet Owner or Admin.")

    cmp = hl(table(["Tool", "Where answers go", "Logic", "Payments", "Best for"], [
        ("<b>Haikuform</b>", "Sheets, Airtable, Notion, CRMs, webhooks", "Every plan", "Yes, 0% Haikuform fee", "Outward-facing forms with design and logic"),
        ("Smartsheet Forms", "A Smartsheet sheet", "Business and up", "No", "Internal Smartsheet workflows"),
        ("Airtable Forms", "An Airtable base", "Fields on all plans", "No", "Airtable users"),
        ("Notion Forms", "A Notion database", "Business and up", "No", "Notion users"),
        ("Microsoft Forms", "Excel", "Basic branching", "No", "Microsoft 365 teams"),
        ("Google Forms", "Google Sheets", "Section branching", "Add-on only", "Free simple forms"),
        ("Jotform", "Many, including Smartsheet (check plan)", "Yes", "Many gateways", "Template variety"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Yearly cost for 3 people to get form logic", [
        ("Haikuform Starter", 180, "$180", True), ("Smartsheet Business", 684, "$684", False)],
        "Bar chart of yearly cost for three people to get conditional logic: Haikuform Starter $180, Smartsheet Business $684",
        note=f"Smartsheet Business at $19 per member a month billed yearly for 3 members, checked {C}. Smartsheet Pro has no form logic.")

    route = scene_route("Facilities request", [("Name", "Ravi Patel"), ("Building", "North wing"), ("Issue", "Heating not working"), ("Urgency", "High")],
        [("grid", "Google Sheets", "Row added"), ("chat", "Microsoft Teams", "Facilities alert" + NEW), ("bolt", "Webhook", "Sent on to your tracker")],
        cap="A Haikuform request form that sends one response to a sheet, a Teams alert and a webhook for any tracker.")

    tools = "".join([
     hk(1, "Best alternative to Smartsheet Forms for outside users", [("Free plan", "Fair use 5,000 a month"), ("Logic", "Every plan"), ("Paid from", "$15 a month yearly"), ("Design", "Full brand control")],
      ["Conditional logic, calculations and piping" + NEW + " on every plan", "Payments, bookings, signatures and file uploads", "Custom domain and badge removal on Starter", "Sends answers to Sheets, Airtable, Notion, CRMs and webhooks"],
      ["No native Smartsheet connector; use a webhook or n8n with Smartsheet's API", "Not a project tracker", "Answers don't land in a sheet row with Smartsheet's automations attached"],
      "your form faces customers or the public and needs logic and design that Smartsheet Forms lacks.", HK_ABOUT),
     card(2, "Airtable Forms"), card(3, "Notion Forms"), card(4, "Microsoft Forms"), card(5, "Google Forms"), card(6, "Jotform"),
    ])

    body = f'''
<h2>Why people look beyond Smartsheet forms</h2>
<p>Smartsheet forms are handy: every plan includes unlimited forms, and each answer becomes a row your team can track, assign and automate. They work well for internal requests. People search for alternatives when a form has to do more:</p>
{ul(["<b>Logic needs Business.</b> Conditional form logic isn't on Pro, and Business needs at least 3 members.",
     "<b>Limited design.</b> Fonts, layouts and branding options are basic.",
     "<b>No payments.</b> You can't take money on a Smartsheet form.",
     "<b>Customer-facing forms look internal.</b> Clients notice.",
     "<b>No free plan.</b> Everyone who builds forms needs a paid seat."])}
{figure(bars)}

<h2>Smartsheet pricing for forms, explained</h2>
{sp}
<p>For a team already paying for Smartsheet, forms cost nothing extra. The question is whether a few outward-facing forms justify moving a whole team to Business for logic. Often it's cheaper to build those forms elsewhere and send the answers into Smartsheet.</p>
{HK_PLANS}

<h2>Keep Smartsheet, change the form</h2>
<p>You don't have to leave Smartsheet to get better forms. A common setup is to build the form in a form builder and send each response on to Smartsheet:</p>
{ol(["<b>Build the form</b> with the logic, design and payments you need.",
     "<b>Send each response to a webhook</b> or an n8n workflow.",
     "<b>Add a row in Smartsheet</b> through Smartsheet's API, mapping each answer to a column.",
     "<b>Keep your Smartsheet automations</b> on the new rows as before."])}
<p>Haikuform has signed webhooks on every plan and connects to n8n. There's no native Smartsheet connector, so this route needs someone comfortable with an API or n8n.</p>
{figure(route)}

<h2>Smartsheet form alternatives compared</h2>
{cmp}

{how_chosen("Smartsheet forms", ["<b>Conditional logic</b> and which plan includes it.",
     "<b>Design and branding</b> for outward-facing forms.",
     "<b>Payments, uploads and signatures.</b>",
     "<b>Where answers go</b> and whether they can reach Smartsheet.",
     "<b>Cost for three people.</b>"])}

<h2>The best Smartsheet form alternatives in detail</h2>
{tools}

<h2>Form features compared</h2>
{table(["Feature", "Smartsheet Forms", "Haikuform"], [
  ("Unlimited forms", "Yes", "Yes"),
  ("Conditional logic", "Business and up", "Every plan"),
  ("Calculations", "In the sheet, after submission", "In the form, live"),
  ("Payments", "No", "Yes"),
  ("Bookings", "No", "Yes"),
  ("Custom design and domain", "Basic", "Yes, custom domain from Starter"),
  ("File uploads and signatures", "Uploads", "Uploads and signatures"),
  ("Answers become sheet rows", "Yes, natively", "Via Google Sheets, webhooks or n8n"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<p>If your team works in another project tool, see our guides to <a href="/guides/clickup-forms-alternatives">ClickUp Forms alternatives</a> and <a href="/guides/monday-workforms-alternatives">monday WorkForms alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Internal IT and facilities requests", "Smartsheet Forms", "Rows and automations in your tracker"),
  ("Client intake and project briefs", "Haikuform", "Logic, uploads and a branded look"),
  ("Event registrations with fees", "Haikuform", "Payments on every plan"),
  ("Teams on Airtable", "Airtable Forms", "Answers in your base"),
  ("Teams on Notion", "Notion Forms", "Answers in your database"),
  ("Microsoft 365 workplaces", "Microsoft Forms", "Already paid for"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Tips for request forms</h2>
{ol(["<b>Ask for the category first</b> and show only the questions for that category.",
     "<b>Ask for urgency with clear examples</b> of what counts as urgent.",
     "<b>Let people attach a photo or file.</b>",
     "<b>Send a confirmation</b> with what happens next and how long it takes.",
     "<b>Route by category</b> to the right person or channel."])}
<p>Our <a href="/client-intake">client intake</a> page and <a href="/guides/client-intake-questionnaire">client intake questionnaire guide</a> show request forms for client work.</p>

{privacy()}

{team_advice([
  ("Project managers", "Keep internal requests in Smartsheet; build client-facing forms where they look and behave better."),
  ("Operations teams", "If only one form needs logic, a separate form builder costs less than upgrading the whole team."),
  ("Agencies", "Client briefs with uploads and branding suit a form builder; the project plan can stay in Smartsheet."),
  ("Event teams", "Payments and capacity limits need a form builder; Smartsheet can track logistics afterwards."),
])}

<h2>Connecting a new form to an existing sheet</h2>
<p>Most teams who leave Smartsheet forms keep Smartsheet itself, so the job is wiring a new form into the same sheet rather than moving data.</p>
{ol(["<b>Map answers to the same columns</b> your automations already watch, or the workflows stop firing.",
     "<b>Turn off the old Smartsheet form</b> once the new one sends rows, or you'll get duplicate rows from people using old links.",
     "<b>Send one test answer for each category</b> and check that it lands in the right row and triggers the right alert."])}
<p>The wider steps, such as swapping old links, are in our <a href="/guides/best-online-form-builders#how-to-switch-form-builders">switching checklist</a>.</p>

<h2>When to stay with Smartsheet forms</h2>
<p>Stay if your forms are internal, your team is already on Business, and each answer needs to start a Smartsheet workflow straight away. Nothing beats a native row for that.</p>

<h2>Our verdict</h2>
<p>Smartsheet forms are great for feeding a Smartsheet workflow, but logic needs Business and there are no payments or real design control. For outward-facing forms, Haikuform is the best alternative: logic, payments and branding on every plan, with answers sent on by webhook or n8n. Airtable and Notion forms suit those tools' users, and Microsoft Forms suits Microsoft 365 teams.</p>
'''
    faq = [
     ("What is the best alternative to Smartsheet forms?", "For customer-facing forms, Haikuform: conditional logic, payments and custom design on every plan. Keep Smartsheet forms for internal requests that start Smartsheet workflows."),
     ("Do Smartsheet forms have conditional logic?", f"Yes, on Business and Enterprise. Smartsheet's help centre says it isn't available on Pro and is set up by an Owner or Admin (checked {C})."),
     ("Are Smartsheet forms free?", "Forms are included on every Smartsheet plan, but there's no free Smartsheet plan. Pro is $9 per member a month billed yearly."),
     ("Can Smartsheet forms take payments?", "No. Use a form builder with payments and send the order details to Smartsheet afterwards."),
     ("Can Haikuform send responses to Smartsheet?", "Not with a native connector. You can send each response to a webhook or n8n and add a row through Smartsheet's API."),
     ("How many forms can I make in Smartsheet?", "Smartsheet lists unlimited forms on every plan."),
    ]
    alt_page("smartsheet-forms-alternatives", "6 best Smartsheet forms alternatives in 2026 | Haikuform",
      "Alternatives to Smartsheet forms compared on logic, design, payments and how answers reach Smartsheet, checked December 2026.",
      "The best Smartsheet forms alternatives in 2026", "Smartsheet forms are great for internal requests. For logic, payments and design without upgrading your whole team, try these.",
      "The best alternative to Smartsheet forms for customer-facing forms is Haikuform: conditional logic, payments and custom design on every plan, with answers sent on to Smartsheet by webhook or n8n. Airtable Forms and Notion Forms suit teams on those tools, and Microsoft Forms suits Microsoft 365 workplaces. Keep Smartsheet forms for internal requests.",
      body, faq, items=["Haikuform", "Airtable Forms", "Notion Forms", "Microsoft Forms", "Google Forms", "Jotform"],
      related=("airtable-forms-alternatives", "notion-forms-alternatives", "conditional-logic-forms", "client-intake-questionnaire"),
      lede_scene=figure(route))
