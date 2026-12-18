from ycommon import *

def build():
    fa = table(["FormAssembly plan", "Users", "Responses a year", "Notes"], [
        ("Collect", "1 admin + 1 standard", "12,000", "600 documents a year, FormAssembly branding, free trial"),
        ("Automate", "1 admin + 5 standard", "60,000", ""),
        ("Enterprise", "5 admins + 10 standard", "Unlimited", ""),
        ("Gov Cloud", "By quote", "By quote", "For government data rules"),
    ], hl=-1, caption=f"From FormAssembly's pricing page, checked {C}. All prices are by quote, and connectors such as Salesforce are added per connection on any plan.")

    cmp = hl(table(["Tool", "Salesforce", "Public prices", "Free plan", "Best for"], [
        ("<b>Haikuform</b>", "Pro, $39 a month yearly", "Yes", "Fair use 5,000 a month", "Lead and intake forms into Salesforce"),
        ("FormAssembly", "Paid connector", "No", "Trial", "Complex Salesforce data"),
        ("Formstack", "Yes", "Yes", "No, 14-day trial", "Documents and workflows"),
        ("Jotform", "Yes, check plan", "Yes", "5 forms, 100 a month", "Template variety"),
        ("Typeform", "Yes, check plan", "Yes", "10 a month", "Branded conversational forms"),
        ("Zoho Forms", "Zoho CRM", "Partly (listing)", "3 forms, 500 a month", "Zoho users"),
        ("Cognito Forms", "Check plan", "Yes", "100 entries a month", "Calculated forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. 'Check plan' means the vendor lists a Salesforce link but we didn't confirm the plan."))

    bars = scene_bars("Responses included a year, entry plan", [
        ("Haikuform Pro", 300000, "300,000 (fair use)", True), ("FormAssembly Automate", 60000, "60,000", False), ("FormAssembly Collect", 12000, "12,000", False)],
        "Bar chart of yearly responses on entry plans with Salesforce: Haikuform Pro 300,000 fair use, FormAssembly Automate 60,000, FormAssembly Collect 12,000",
        note=f"Checked {C}. Haikuform's figure is 25,000 a month under fair use.")

    route = scene_route("Demo request", [("Name", "Dana Lee"), ("Email", "dana@acme.co"), ("Team size", "50 to 200"), ("Source", "utm: linkedin")],
        [("bolt", "Salesforce", "New lead, source kept"), ("chat", "Slack", "#sales ping"), ("grid", "Google Sheets", "Backup row added")],
        cap="A Haikuform demo request sends each lead to Salesforce, Slack and Google Sheets at once.")

    tools = "".join([
     hk(1, "Best FormAssembly alternative with public prices", [("Salesforce", "Pro"), ("Pro price", "$39 a month yearly"), ("Seats", "10 on Pro"), ("Free plan", "Yes")],
      ["Salesforce, Zoho CRM and Pipedrive on Pro, with no per-connection fee", "Hidden fields and UTM capture so every lead keeps its source", "AI lead scores on Pro", "SAML SSO, SCIM and audit log on Business"],
      ["Creates and updates leads and contacts, not every custom object", "No prefill from Salesforce records yet", "No government cloud or HIPAA"],
      "your forms create Salesforce leads and contacts and you'd like a price on the page.", HK_ABOUT),
     card(2, "Formstack"), card(3, "Jotform"), card(4, "Typeform"), card(5, "Zoho Forms"), card(6, "Cognito Forms"),
    ])

    body = f'''
<h2>Why people look for a FormAssembly alternative</h2>
<p>FormAssembly is built around Salesforce. It can read and write many Salesforce objects, prefill forms from records and handle complex data, which is why Salesforce admins rate it highly. People look for something lighter because:</p>
{ul(["<b>Prices are by quote.</b> You can't see what you'll pay without talking to sales.",
     "<b>Connectors cost extra.</b> Salesforce and other integrations are added per connection on any plan.",
     "<b>Response caps per year.</b> Collect allows 12,000 a year and Automate 60,000.",
     "<b>Few users on entry plans.</b> Collect includes one admin and one standard user.",
     "<b>Branding on the entry plan.</b> Collect forms carry FormAssembly branding.",
     "<b>An admin's tool.</b> Marketers often need help to build or change forms."])}
{figure(bars)}

<h2>FormAssembly pricing, explained</h2>
{fa}
<p>Because prices are quoted, two companies can pay very different amounts for the same plan. Ask for the price of the plan, each connector and any response overage in writing before you compare.</p>
{HK_PLANS}

<h2>How deep does your Salesforce link need to be?</h2>
<p>This decides whether you can switch.</p>
{table(["What the form does", "Example", "Lighter tool OK?"], [
  ("Creates a lead or contact", "Demo request, newsletter, webinar sign-up", "Yes"),
  ("Adds a task or campaign member", "Event registration tied to a campaign", "Usually; check the tool"),
  ("Updates an existing record", "A customer updates their details", "Sometimes"),
  ("Prefills from a record", "A renewal form showing current details", "Rarely"),
  ("Writes several related objects", "Application with account, contacts and custom objects", "No; keep FormAssembly"),
], hl=-1)}
<p>Most marketing and sales forms sit in the first two rows. If yours do, you're paying for depth you don't use.</p>
{figure(route)}

<h2>FormAssembly alternatives compared</h2>
{cmp}

{how_chosen("FormAssembly", ["<b>Salesforce support:</b> which objects, on which plan, at what cost.",
     "<b>Public pricing</b> and a free plan or trial.",
     "<b>Responses and users</b> on entry plans.",
     "<b>Security:</b> single sign-on and audit logs.",
     "<b>Ease of use</b> for marketers without an admin."])}

<h2>The best FormAssembly alternatives in detail</h2>
{tools}

<p>FormTitan is another builder made for Salesforce. Our guide to <a href="/guides/formtitan-alternatives">FormTitan alternatives</a> compares it with tools that send responses to Salesforce.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Demo requests and lead forms into Salesforce", "Haikuform", "Salesforce on Pro, AI lead scores and UTM capture"),
  ("Forms that create documents and e-signatures", "Formstack", "Documents and signing workflows"),
  ("Complex Salesforce applications", "FormAssembly", "Deep object support and prefill"),
  ("Branded conversational forms", "Typeform, Haikuform", "One question at a time"),
  ("Teams on Zoho CRM", "Zoho Forms, Haikuform", "Native Zoho CRM link"),
  ("Long calculated forms", "Cognito Forms", "Strong calculations"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Tips for clean Salesforce data from forms</h2>
{ol(["<b>Map every field</b> to a Salesforce field before you build, and drop anything without a home.",
     "<b>Use picklist values that match Salesforce exactly,</b> so records don't fail.",
     "<b>Capture source and campaign</b> with hidden fields and UTM parameters.",
     "<b>Ask for a work email</b> on B2B forms and check the format.",
     "<b>Send a test lead</b> and check the record, owner and campaign in Salesforce.",
     "<b>Keep a backup copy</b> in Google Sheets for the first month."])}
<p>Our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> shows how to keep campaign source on every lead.</p>

{privacy()}

{team_advice([
  ("Marketing teams", "If most forms create leads, a tool you can edit without an admin saves weeks. Keep a Salesforce admin involved in the field mapping."),
  ("Salesforce admins", "List every object each form writes to. Move the simple ones and keep FormAssembly for the complex ones if needed."),
  ("Universities and nonprofits", "Applications that write to several objects are where FormAssembly earns its price."),
  ("Public sector", "If you need a government cloud, FormAssembly offers one; Haikuform does not."),
])}

{mistakes("FormAssembly", ["<b>Breaking lead assignment.</b> Test that new leads still reach the right owner.",
     "<b>Losing campaign attribution.</b> Copy every hidden field, not only the visible ones."])}

{migrate("FormAssembly", "Export responses from each form's responses page; the records themselves already sit in Salesforce.",
   ["<b>Reconnect Salesforce</b> on Haikuform Pro and map each field again."])}

<h2>When to stay with FormAssembly</h2>
<p>Stay if your forms prefill from Salesforce records, write to several related or custom objects, or must run in a government cloud. That depth is what FormAssembly is for.</p>

<h2>Our verdict</h2>
<p>FormAssembly is the specialist for complex Salesforce forms, sold by quote with connectors priced on top. If your forms mostly create leads and contacts, Haikuform is the best alternative: Salesforce on Pro at $39 a month billed yearly, 10 seats, 25,000 responses a month under fair use and prices on the page. Formstack suits document workflows and Typeform suits branded conversational forms.</p>
'''
    faq = [
     ("What is the best alternative to FormAssembly?", "For lead and contact forms into Salesforce, Haikuform: Salesforce on Pro at $39 a month billed yearly with 10 seats. For document workflows, Formstack."),
     ("How much does FormAssembly cost?", f"FormAssembly prices are by quote. Collect includes 1 admin, 1 standard user and 12,000 responses a year; Automate 1 admin, 5 standard users and 60,000 (checked {C})."),
     ("Does FormAssembly charge extra for Salesforce?", "Yes. Its pricing page says integrations are added to any plan and paid per connection."),
     ("Which Haikuform plan includes Salesforce?", "Pro, at $39 a month billed yearly or $49 monthly. Business adds SAML single sign-on, SCIM and an audit log."),
     ("Can Haikuform prefill a form from Salesforce?", "Not yet. Haikuform can prefill from the link and hidden fields. Keep FormAssembly if you need record prefill."),
     ("Does FormAssembly have a free trial?", "Its Collect plan lists a free trial. There's no ongoing free plan."),
    ]
    alt_page("formassembly-alternatives", "6 best FormAssembly alternatives in 2026 (Salesforce-ready) | Haikuform",
      "FormAssembly alternatives for Salesforce teams compared on Salesforce support, public pricing and limits, checked December 2026.",
      "The best FormAssembly alternatives in 2026", "FormAssembly is the Salesforce specialist, priced by quote with paid connectors. These alternatives suit simpler Salesforce forms.",
      "The best FormAssembly alternative for lead and contact forms is Haikuform: Salesforce on Pro at $39 a month billed yearly, with 10 seats and prices on the page. Formstack suits document workflows, Typeform suits branded forms, and Zoho Forms suits Zoho users. Keep FormAssembly if your forms prefill from records or write to several Salesforce objects.",
      body, faq, items=["Haikuform", "Formstack", "Jotform", "Typeform", "Zoho Forms", "Cognito Forms"],
      related=("formstack-alternatives", "demo-request-form", "lead-qualification-questions", f"{BASE}/utm-tracking-forms"),
      lede_scene=figure(route))
