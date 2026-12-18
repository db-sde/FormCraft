from alt import *

def build():
    np = table(["Notion plan", "Price", "Forms"], [
        ("Free", "$0", "Basic forms"),
        ("Plus", "$10 per seat a month", "Custom forms and removing Notion branding"),
        ("Business", "$20 per seat a month", "Adds conditional logic in forms"),
        ("Enterprise", "Custom", "Conditional logic plus admin controls"),
    ], hl=-1, caption=f"From Notion's pricing and help pages, checked {C}. Paying yearly saves up to 20%.")

    cmp = hl(table(["Tool", "Sends answers to Notion", "Free plan", "Logic", "Payments"], [
        ("<b>Haikuform</b>", "Yes, from Starter", "Unlimited forms, fair use 5,000 a month", "All plans", "Stripe, Razorpay, PayPal"),
        ("Notion Forms", "Built in", "Basic forms", "Business and Enterprise", "Not described on Notion's pages"),
        ("Fillout", "Yes, deep sync", "1,000 responses a month", "Yes", "Stripe"),
        ("Tally", "Yes", "Unlimited, fair use", "Yes", "Stripe"),
        ("Typeform", "Through integration tools", "10 responses a month", "Yes", "Stripe"),
        ("Jotform", "Through integration tools", "5 forms, 100 a month", "Yes", "Many gateways"),
        ("Google Forms", "Through integration tools", "Free", "Section branching", "Add-on only"),
    ], hl=-1, caption=f"From each company's pricing and help pages, checked {C}."))

    route = scene_route("Content request", [("Name", "Lena Park"), ("Type", "Blog post"), ("Due", "12 Jan"), ("Brief", "Attached")],
        [("book", "Notion", "New page in Requests database"), ("chat", "Slack", "#content ping"), ("mail", "Email", "Confirmation to requester")],
        cap="A Haikuform response becomes a Notion database page, with a Slack alert and a confirmation email.")

    tools = "".join([
     hk(1, "Best for branded Notion forms with logic and payments", [("Notion link", "From Starter, $15 a month yearly"), ("Logic", "All plans"), ("Payments", "Stripe, Razorpay, PayPal"), ("Style", "One at a time or page")],
      ["Logic, calculations and scoring on every plan, not only on Business", "Payments and bookings with no Haikuform fee", "66 themes, 1,959 fonts and custom CSS for a branded look", "Uploads without signing in, up to 10, 50 or 100 MB by plan"],
      ["The Notion integration needs Starter", "A separate tool from your workspace", "Zapier and Make come after launch"],
      "you want polished, public forms that still land in a Notion database.", HK_ABOUT),
     card(2, "Fillout", verdict="your team lives in Notion and wants the deepest two-way sync."),
     card(3, "Tally", verdict="you want a typed, Notion-like builder with a generous free plan."),
     card(4, "Typeform", verdict="design matters most and you're happy to connect Notion through an integration tool."),
     card(5, "Jotform", verdict="you need a template for every situation and connect Notion through an integration tool."),
     card(6, "Google Forms", verdict="the form is internal and Google Sheets is fine as a halfway step."),
     card(7, "Paperform"),
    ])

    body = f'''
<h2>Why look beyond Notion Forms</h2>
<p>Notion added forms so teams could collect requests, feedback and sign-ups straight into a Notion database. For internal requests that's often all you need: the form lives where the work happens, and nobody has to set up an integration. People look for an alternative when the form faces customers, or when they need things Notion Forms doesn't focus on:</p>
{ul(["<b>Conditional logic needs the Business plan.</b> At $20 per seat a month, branching a form can mean upgrading your whole team.",
     "<b>Design is plain.</b> Public forms look like Notion. Brands that want their own colours, fonts and layouts need more control.",
     "<b>Payments aren't part of it.</b> Notion's pages we read didn't describe taking payments in forms, so orders, deposits and paid registrations need another tool.",
     "<b>No conversational style.</b> One question at a time can make longer customer forms easier on a phone.",
     "<b>Limited survey and quiz features.</b> NPS, matrix questions, scoring and calculations belong to dedicated form builders.",
     "<b>Branding removal is paid.</b> Removing Notion branding needs Plus or above."])}

<h2>Notion Forms pricing, explained</h2>
<p>Forms come with your Notion plan, so the cost depends on how many people in your workspace pay for seats:</p>
{np}
<p>For a team of five, Business with conditional logic costs $100 a month billed monthly. A separate form builder can be cheaper if forms are the only reason you'd upgrade. If your team already pays for Business for other reasons, Notion Forms costs nothing extra.</p>

<h2>Notion Forms alternatives compared</h2>
{cmp}

{how_chosen("Notion Forms", ["<b>How answers reach Notion:</b> built in, a direct integration or through an integration tool.",
     "<b>Logic and calculations,</b> and which plan they need.",
     "<b>Design control</b> for public, branded forms.",
     "<b>Payments, uploads and bookings.</b>",
     "<b>Price for one person</b> and for a small team."])}

<h2>The best Notion Forms alternatives in detail</h2>
{tools}

<h2>How form answers reach Notion</h2>
<p>There are three ways to get answers from a form builder into Notion, and they differ in reliability and cost:</p>
{table(["Method", "How it works", "Good for"], [
  ("Built in", "Notion Forms write straight to a database", "Internal forms where Notion's design is fine"),
  ("Direct integration", "The form builder creates a database page for each response", "Public forms that still belong in Notion"),
  ("Integration tool", "Zapier, Make or similar move data between apps", "Builders without a Notion integration; adds cost and a step that can fail"),
  ("Webhook", "The form sends each response to your own code, which calls Notion's API", "Teams with a developer and custom needs"),
], hl=-1, caption="Ways to connect forms to Notion.")}
<p>Haikuform connects to Notion directly from Starter: map each question to a database property, and every response becomes a page. See the <a href="/integrations/notion">Notion integration</a> page for set-up. Webhooks work on every plan.</p>
{figure(route)}

<p>Formaloo combines forms with a simple database of its own. Our guide to <a href="/guides/formaloo-alternatives">Formaloo alternatives</a> covers when that is enough and when Notion is the better home.</p>

<h2>Which tool for which Notion workflow?</h2>
{table(["Workflow", "Good choice", "Why"], [
  ("Internal requests and bug reports", "Notion Forms", "Already in your workspace"),
  ("Content and design requests from other teams", "Notion Forms, Tally", "Simple, fast, lands in your board"),
  ("Client intake for an agency", "Haikuform, Fillout", "Branded, with uploads and logic"),
  ("Event sign-ups with payment", "Haikuform", "Payments and bookings built in"),
  ("Job applications into a hiring board", "Haikuform, Fillout", "Uploads without sign-in, logic, branding"),
  ("Customer feedback and NPS", "Haikuform, Typeform", "Survey questions and one question at a time"),
  ("Two-way sync with existing records", "Fillout", "Can look up and update records"),
], hl=-1, caption="Our suggestions by workflow.")}

<h2>Setting up a Notion database for form answers</h2>
<p>Whichever tool you choose, a little planning in Notion makes the answers useful:</p>
{ol(["<b>Create one database per form type,</b> such as Requests or Applicants, rather than one huge table.",
     "<b>Add a Status property</b> with stages such as New, In progress and Done, so the board view works.",
     "<b>Match property types to questions:</b> select for lists, date for dates, files for uploads, email for email.",
     "<b>Add an Owner property</b> and assign each new response.",
     "<b>Create views</b> for each team: new items this week, items by owner, items by status.",
     "<b>Keep personal data to a minimum,</b> and limit who can see the database."])}

<h2>Notion Forms and Haikuform side by side</h2>
{table(["", "Notion Forms", "Haikuform"], [
  ("Cost", "Included in your Notion plan", "Free; Notion integration from $15 a month yearly"),
  ("Conditional logic", "Business and Enterprise", "Every plan"),
  ("Design", "Notion's look", "66 themes, 1,959 fonts, custom CSS"),
  ("Form style", "Page", "One question at a time, or page"),
  ("Payments", "Not described", "Stripe, Razorpay, PayPal"),
  ("Calculations and scoring", "No", "Every plan"),
  ("Where answers go", "Your Notion database", "Notion, Google Sheets, Slack, webhooks, CRMs"),
  ("Branding removal", "Plus and above", "Starter and above"),
], hl=-1, caption=f"From Notion's and Haikuform's pages, checked {C}.")}

{team_advice([
  ("Startups and small teams", "Use Notion Forms for internal requests. For anything a customer sees, a branded builder that writes to Notion makes a better first impression."),
  ("Agencies", "Client intake, briefs and approvals look more professional in your brand, and Haikuform's Agency plan keeps each client in a separate workspace."),
  ("Operations and HR", "If forms are the only reason to upgrade to Business, compare the seat cost with a form builder's plan."),
])}

{mistakes("Notion Forms", ["<b>Mismatched property types.</b> A text property for dates makes sorting and filtering painful later."])}

{migrate("Notion Forms", "Your answers are already in your Notion database, so there's nothing to export; keep the database and point the new form at it.")}

{privacy("Notion's public forms can be anonymous; if you need anonymous answers in Haikuform, turn off contact questions and hidden fields.")}

<p>If your team plans work in ClickUp rather than Notion, our guide to <a href="/guides/clickup-forms-alternatives">ClickUp Forms alternatives</a> covers the same question for ClickUp.</p>

<h2>When to stay with Notion Forms</h2>
<p>Stay if the form is internal, your team already pays for the Notion plan that includes the features you need, and you don't need payments or a custom design. Keeping everything in one tool has real value.</p>

<h2>Our verdict</h2>
<p>Notion Forms are the simplest choice for internal requests. For public forms that need logic on every plan, payments, uploads without sign-in or your own brand, Haikuform writes straight into Notion from Starter. Fillout is the pick for deep two-way Notion sync, and Tally for a typed, Notion-like builder with a big free plan.</p>
'''
    faq = [
     ("Does Notion have forms?", "Yes. Notion Forms are included on every Notion plan and save answers to a Notion database. Conditional logic needs the Business or Enterprise plan."),
     ("What is the best Notion form builder?", "For internal requests, Notion's own forms. For branded public forms with logic and payments, Haikuform, which connects to Notion from Starter. Fillout is strongest for deep two-way sync."),
     ("Can Notion Forms use conditional logic?", f"Yes, on the Business and Enterprise plans, according to Notion's help pages checked {C}."),
     ("Can I take payments with Notion Forms?", "Notion's pages we read didn't describe payments in forms. Haikuform takes payments through Stripe, Razorpay or PayPal and can send each response to Notion."),
     ("How do I send form responses to Notion?", "Use Notion's own forms, a form builder with a Notion integration such as Haikuform, Fillout or Tally, or an integration tool or webhook."),
     ("Is there a free Notion form builder?", "Notion Forms are free on every Notion plan. Tally's and Fillout's free plans include their Notion connections; Haikuform's Notion integration starts on Starter."),
    ]
    pillar("notion-forms-alternatives", "7 best Notion Forms alternatives in 2026 | Haikuform",
      "Notion Forms alternatives compared: logic, design, payments and how answers reach your Notion database, with prices checked December 2026.",
      "The best Notion Forms alternatives in 2026", "When a form faces customers, or needs logic, payments or your own brand, these builders still send every answer to Notion.",
      "Notion Forms are ideal for internal requests, but conditional logic needs Business and there's no payment step described. For branded public forms with logic on every plan, payments and uploads without sign-in, Haikuform writes straight to a Notion database from Starter. Fillout is best for deep two-way sync, and Tally for a Notion-like typed builder.",
      body, faq, kind="Comparison", items=["Haikuform", "Notion Forms", "Fillout", "Tally", "Typeform", "Jotform", "Google Forms", "Paperform"],
      related=("airtable-forms-alternatives", "fillout-alternatives", "tally-alternatives", "client-intake-questionnaire"),
      lede_scene=figure(scene_build("Content request", "What do you need?", ("A blog post", "A social post", "A design"), cap="Build a branded request form, then send every answer to Notion.")))
