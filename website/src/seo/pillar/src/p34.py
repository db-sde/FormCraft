from alt import *

def build():
    fp = table(["Formstack Forms plan", "Price", "Limits"], [
        ("Forms", "$83 a month, paid annually ($99 shown otherwise)", "1 user, 25 forms, 1,000 submissions per form, 2 GB storage"),
        ("Higher plans and suites", "By plan or quote", "More users, forms and products such as documents and e-signatures"),
        ("Trial", "14 days", "No free plan"),
    ], hl=-1, caption=f"From Formstack's pricing page, checked {C}.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Users on cheapest plan", "Documents and e-signatures"], [
        ("<b>Haikuform</b>", "Yes, fair use 5,000 a month", "$15 a month yearly", "3", "No (PDF of each response)"),
        ("Formstack", "No, 14-day trial", "$83 a month yearly", "1", "Yes, as separate products"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "1", "PDF editor and signatures"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "Check plan", "Check plan"),
        ("Zoho Forms", "3 forms, 500 a month", "About $12 (listing)", "1", "Through Zoho apps"),
        ("Typeform", "10 a month", "$28 a month yearly", "1", "No"),
        ("Google Forms", "Free", "Free", "Your Google account", "No"),
        ("Fillout", "1,000 a month", "$15 a month yearly", "Unlimited", "Check plan"),
    ], hl=-1, caption=f"From each company's pricing and help pages, checked {C}. 'Check plan' means the pages we read didn't make it clear."))

    bars = scene_bars("Cheapest paid plan, monthly price billed yearly", [
        ("Formstack Forms", 83, "$83", False), ("Jotform Bronze", 34, "$34", False), ("Typeform Basic", 28, "$28", False),
        ("Cognito Pro", 19, "$19", False), ("Haikuform Starter", 15, "$15", True)],
        "Bar chart of the cheapest paid plan: Formstack $83, Jotform $34, Typeform $28, Cognito $19, Haikuform $15",
        note=f"Checked {C}. Limits differ, so compare the plan that fits your forms and users.")

    tools = "".join([
     hk(1, "Best value Formstack alternative for forms", [("Free plan", "Yes"), ("Paid from", "$15 a month yearly"), ("Approvals", "Steps, status and comments"), ("Payments", "Every plan")],
      ["About a fifth of Formstack's starting price, with a free plan", "Approval steps, review status, comments and a PDF of each response", "Payments, logic, calculations and bookings on every plan", "SAML single sign-on, SCIM and audit log on Business"],
      ["No e-signatures or document generation", "No HIPAA compliance", "Zapier and Make come after launch"],
      "you use Formstack mainly for forms and approvals, not documents or signatures.", HK_ABOUT),
     card(2, "Jotform", verdict="you need forms, PDFs and signatures in one place at a lower price."),
     card(3, "Cognito Forms", verdict="your forms are long and calculated, with repeating sections."),
     card(4, "Zoho Forms"), card(5, "Typeform"), card(6, "Google Forms"), card(7, "Fillout"),
    ])

    route = scene_route("Purchase request", [("Requester", "Jo Park"), ("Item", "Laptop"), ("Cost", "$1,450"), ("Status", "Awaiting approval")],
        [("users", "Finance approver", "Approval step 1"), ("chat", "Slack", "#purchasing ping"), ("grid", "Google Sheets", "Request logged")],
        cap="An approval workflow in Haikuform: each request goes to the right approver, with status and comments.")

    body = f'''
<h2>Why people look for a Formstack alternative</h2>
<p>Formstack sells forms, document generation and e-signatures, mostly to larger organisations and regulated industries. It's a capable platform. Teams compare alternatives when they mainly need forms and find the price hard to justify:</p>
{ul(["<b>No free plan.</b> There's a 14-day trial, then $83 a month paid annually for the Forms plan.",
     "<b>One user and 25 forms</b> on the entry plan, with 1,000 submissions per form.",
     "<b>Documents and signatures are separate products,</b> so a full workflow costs more.",
     "<b>You may not need regulated-industry features</b> if your forms are registrations, enquiries or orders.",
     "<b>A heavier builder</b> than newer, simpler tools."])}
{figure(bars)}

<h2>Formstack's pricing, explained</h2>
{fp}
<p>A year of the Forms plan costs $996 for one person. If you need documents, signatures, HIPAA compliance or Formstack's workflow tools, that can be fair. If you mostly collect form responses, you're paying for capacity you don't use.</p>

<h2>Formstack alternatives compared</h2>
{cmp}

{how_chosen("Formstack", ["<b>Price and free plan.</b>",
     "<b>Users and forms</b> on the cheapest plan.",
     "<b>Approvals and workflows.</b>",
     "<b>Documents, PDFs and e-signatures.</b>",
     "<b>Security and compliance:</b> single sign-on, audit logs and HIPAA where relevant."])}

<h2>The best Formstack alternatives in detail</h2>
{tools}

<h2>What to check if you're in a regulated industry</h2>
<p>Many Formstack customers are in healthcare, government, finance and education, where compliance rules shape the choice. Before switching:</p>
{ul(["<b>Health information:</b> in the United States, you need a provider that will sign a business associate agreement under HIPAA. Formstack, Jotform and Cognito Forms advertise HIPAA options on certain plans; check current terms. Haikuform doesn't offer HIPAA compliance.",
     "<b>Signatures:</b> if forms must be signed, you need an e-signature tool that meets the laws where you operate.",
     "<b>Single sign-on and audit logs:</b> larger organisations often require both. Haikuform includes SAML single sign-on, SCIM and an audit log on Business.",
     "<b>Data location:</b> check where data is stored. Haikuform is hosted in Sydney on Supabase and Vercel.",
     "<b>Security reports:</b> some buyers require the vendor's own SOC 2 report. Haikuform's infrastructure is SOC 2 Type 2, but Haikuform does not yet have its own SOC 2 report."])}

<p>Two related tools have guides of their own. For forms that feed Salesforce, see <a href="/guides/formassembly-alternatives">FormAssembly alternatives</a>. For field teams filling in forms on phones and tablets, see <a href="/guides/goformz-alternatives">GoFormz and GoCanvas alternatives</a>.</p>

<h2>Approvals and workflows without Formstack</h2>
<p>Many teams use Formstack for internal requests that need sign-off: purchases, leave, IT access, expense claims. Haikuform handles this with approval steps, review status and comments on each response, plus a PDF of every submission. Answers can go to Google Sheets, Slack and webhooks on every plan. Templates such as the <a href="/templates/hr-recruiting/leave-request-form">leave request form</a>, <a href="/templates/hr-recruiting/it-equipment-request-form">IT equipment request</a> and <a href="/templates/hr-recruiting/employee-expense-claim-form">expense claim form</a> are good starting points.</p>
{figure(route)}

<p>For Salesforce-heavy teams, see our guide to <a href="/guides/formtitan-alternatives">FormTitan alternatives</a>. For approvals and documents in Australia and New Zealand, see <a href="/guides/snapforms-alternatives">Snapforms alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Internal requests with approvals", "Haikuform, Jotform", "Approval steps at a lower price"),
  ("Forms with signatures and PDFs", "Jotform, Formstack", "PDF and signature features"),
  ("Health forms needing HIPAA", "Formstack, Jotform, Cognito Forms", "HIPAA options on certain plans"),
  ("Long calculated forms", "Cognito Forms", "Repeating sections and calculations"),
  ("Registrations and payments", "Haikuform", "Payments and bookings on every plan"),
  ("Customer surveys", "Haikuform, Typeform", "Survey features and one-at-a-time style"),
  ("Simple internal forms", "Google Forms", "Free"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Formstack and Haikuform side by side</h2>
{table(["", "Formstack Forms", "Haikuform"], [
  ("Free plan", "No, 14-day trial", "Yes, fair use 5,000 responses a month"),
  ("Cheapest paid plan", "$83 a month paid annually", "$15 a month yearly"),
  ("Users on cheapest plan", "1", "3 on Starter"),
  ("Forms", "25 on Forms", "Unlimited"),
  ("Approvals", "Workflow features", "Approval steps, status and comments"),
  ("E-signatures", "Separate product", "No"),
  ("Document generation", "Separate product", "PDF of each response only"),
  ("HIPAA", "Offered", "No"),
  ("Single sign-on", "On higher plans", "Business, with SCIM and audit log"),
], hl=-1, caption=f"From each pricing page, checked {C}.")}

{team_advice([
  ("Healthcare", "If forms collect protected health information, choose a HIPAA-ready provider. That rules Haikuform out for those forms."),
  ("Operations and HR", "For internal requests and approvals, compare Formstack with lighter tools; the saving can be large."),
  ("Marketing teams", "Lead forms, event registrations and surveys rarely need document workflows. A form builder with good CRM links is usually enough."),
  ("Education", "Registrations with fees, applications with uploads and parent surveys are well served by modern builders; check your institution's data rules."),
])}

{mistakes("Formstack", ["<b>Forgetting document templates.</b> If Formstack generates documents from submissions, plan how that will work before you switch."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("Cognito Forms", "Pro", "$228"),
  ("Typeform", "Basic", "$336"),
  ("Jotform", "Bronze", "$408"),
  ("<b>Haikuform</b> with SSO", "Business", "$828"),
  ("Formstack", "Forms", "$996"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes not included."))}

{migrate("Formstack", "Export your submissions and download any documents generated from them.",
   ["<b>Rebuild approval routes</b> and test them with a real approver before you switch off the old form."])}

{privacy()}

<h2>Formstack features you may miss, and what to do instead</h2>
{table(["Formstack feature", "In Haikuform", "What to do"], [
  ("Document generation from submissions", "PDF of each response", "Use the response PDF, or keep a document tool for contracts and letters"),
  ("E-signatures", "Not available", "Use a dedicated e-signature tool after the form"),
  ("HIPAA-ready forms", "Not available", "Keep health forms on a HIPAA-ready provider"),
  ("Workflow routing", "Approval steps, status and comments", "Rebuild each route as approval steps"),
  ("Save and resume", "Check current features", "Split very long forms into shorter steps"),
  ("Salesforce sync", "Salesforce on Pro", "Map fields again and test with a sandbox record"),
], hl=-1, caption="How common Formstack features map to Haikuform. Check Formstack's current plan for what you use today.")}
<p>Most teams find that only one or two of these matter. Write down which Formstack features your busiest forms actually use before you compare prices, because that list decides which alternative fits.</p>

<h2>Questions to ask before you switch</h2>
{ol(["<b>Which forms bring in the most responses?</b> Move those first and test them hardest.",
     "<b>Who approves what?</b> List every approval route, including who stands in when the usual approver is away.",
     "<b>Which systems receive the data?</b> CRMs, spreadsheets, Slack channels and webhooks all need to be reconnected.",
     "<b>Do any forms collect health, payment or identity data?</b> Those may need a provider with specific compliance terms.",
     "<b>When does your Formstack contract renew?</b> Plan the move so you aren't paying for both for long.",
     "<b>Who needs access?</b> Count editors and viewers, because seat limits change the real price."])}
<p>Example: a five-person operations team with 12 internal forms, two approval routes and a Slack channel for alerts could move everything in a week on a lighter tool, and keep a single HIPAA form on a specialist provider if one is needed.</p>

<h2>When to stay with Formstack</h2>
<p>Stay if you need HIPAA compliance, generated documents or e-signatures in the same workflow, or if procurement has already approved Formstack and switching would take longer than it saves.</p>

<h2>Our verdict</h2>
<p>Formstack is built for document-heavy, regulated workflows, and priced for them. If you mainly need forms, approvals and payments, Haikuform costs a fraction of the price and includes a free plan. Jotform is the closest lower-cost match if you need PDFs and signatures, and Cognito Forms suits long calculated forms. For HIPAA-covered health forms, stay with a provider that offers HIPAA.</p>
'''
    faq = [
     ("What is the best alternative to Formstack?", "For forms and approvals, Haikuform: a free plan, $15 a month on Starter, approval steps and payments. Jotform suits teams that need PDFs and signatures at a lower price."),
     ("How much does Formstack cost?", f"From Formstack's pricing page, checked {C}: the Forms plan is $83 a month paid annually for 1 user, 25 forms and 1,000 submissions per form, with a 14-day trial."),
     ("Does Formstack have a free plan?", "No. Formstack offers a 14-day trial. Haikuform, Jotform, Cognito Forms and Google Forms have free plans."),
     ("Is there a cheaper HIPAA-compliant alternative to Formstack?", "Jotform and Cognito Forms advertise HIPAA options on certain plans; check their current terms. Haikuform doesn't offer HIPAA compliance."),
     ("Can Haikuform handle approvals?", "Yes. Haikuform supports approval steps, review status and comments on submissions, plus a PDF of each response."),
     ("Does Haikuform have e-signatures?", "No. If your forms must be signed electronically, use a dedicated e-signature tool or a builder that includes one."),
    ]
    pillar("formstack-alternatives", "7 best Formstack alternatives in 2026 (with free plans) | Haikuform",
      "Formstack alternatives compared on price, free plans, approvals, documents and compliance, with prices checked December 2026.",
      "The best Formstack alternatives in 2026", "If you use Formstack mainly for forms and approvals, these builders cost far less. If you need documents, signatures or HIPAA, here's what to check.",
      "The best Formstack alternative for forms and approvals is Haikuform: a free plan, $15 a month on Starter, approval steps with status and comments, and payments on every plan. Jotform is the closest lower-cost match if you need PDFs and signatures. For HIPAA-covered health forms, choose a provider that offers HIPAA; Haikuform doesn't.",
      body, faq, kind="Comparison", items=["Haikuform", "Jotform", "Cognito Forms", "Zoho Forms", "Typeform", "Google Forms", "Fillout"],
      related=("jotform-alternatives", "cognito-forms-alternatives", "wufoo-alternatives", "zoho-forms-alternatives"),
      lede_scene=figure(route))
