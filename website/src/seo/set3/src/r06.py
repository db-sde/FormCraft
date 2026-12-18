from ycommon import *

def build():
    cmp = hl(table(["Tool", "Public prices", "Free plan", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Yes", "Fair use 5,000 a month", "$15 a month yearly", "Flexible forms with logic, payments and CRM links"),
        ("Feathery", "No, by quote", "Not listed", "Paid pilot", "Regulated finance and insurance intake"),
        ("Fillout", "Yes", "1,000 a month", "$15 a month yearly", "Airtable and Notion users"),
        ("Typeform", "Yes", "10 a month", "$28 a month yearly", "Polished conversational forms"),
        ("Formstack", "Yes", "No, 14-day trial", "$83 a month yearly", "Documents and workflows"),
        ("Jotform", "Yes", "5 forms, 100 a month", "$34 a month yearly", "Template variety"),
        ("Heyflow", "Yes", "No, 14-day trial", "EUR 19 a month", "Ad-driven lead funnels"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Can you see the price before you talk to sales?", [
        ("Haikuform", 100, "Yes", True), ("Fillout", 100, "Yes", False), ("Typeform", 100, "Yes", False), ("Feathery", 8, "No, by quote", False)],
        "Chart showing which tools publish prices: Haikuform, Fillout and Typeform yes; Feathery no",
        note=f"Checked {C}.")

    flow = scene_phone_custom([
        q(1, "What are you applying for?", opts("Business account", "Personal account", pick=0)),
        q(2, "Company registration number", field("08812345")),
        q(3, "Upload your latest statement", field("statement-oct.pdf")),
        done("Application received", "We'll email you within two working days."),
    ], "A multi-step application on a phone that branches on account type and asks for a document", "A branching application form in Haikuform with a document upload.")

    tools = "".join([
     hk(1, "Best Feathery alternative with public prices", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Logic", "Rules, formulas, API look-ups"), ("CRM", "Salesforce on Pro")],
      ["Logic that reads like sentences, plus variables, formulas and calculator fields", "Look up data from an outside API in the middle of a form", "Custom HTML and JavaScript blocks" + NEW + " and an in-app SDK" + NEW, "Hidden fields, prefill and signed webhooks"],
      ["No HIPAA or SOC 2 report of its own", "No AI document extraction for financial records", "Not built for regulated insurance workflows"],
      "you want Feathery-style flexibility for everyday forms without a sales-led contract.", HK_ABOUT),
     card(2, "Fillout"), card(3, "Typeform"), card(4, "Formstack"), card(5, "Jotform"), card(6, "Heyflow"),
    ])

    body = f'''
<h2>Why people look for a Feathery alternative</h2>
<p>Feathery started as a flexible form builder for developers and product teams, with deep logic and custom code. It has since repositioned itself as an AI data intake platform for financial services and insurance. That shift is why many people search for alternatives:</p>
{ul(["<b>No public prices.</b> Pricing is by quote, based on workflows and volume.",
     "<b>A paid pilot first.</b> Feathery describes a time-boxed pilot followed by an annual plan.",
     "<b>An enterprise focus.</b> Financial services and insurance intake is now the main pitch.",
     "<b>More than many teams need.</b> A lead form, an onboarding form or an application rarely needs AI document reading.",
     "<b>No free plan listed.</b> Smaller teams can't simply start building."])}
{figure(bars)}

<h2>What Feathery is good at</h2>
<p>To be fair to Feathery: for a bank, wealth manager or insurer, it offers things everyday form builders don't. It says it is SOC 2 Type II, HIPAA and GDPR compliant, and it reads documents, fills forms from existing records and connects to systems those firms use. If that's your job, talk to Feathery. If you need well-built forms with logic, payments and CRM links, keep reading.</p>

<h2>Feathery alternatives compared</h2>
{cmp}

{how_chosen("Feathery", ["<b>Logic depth:</b> rules, variables, formulas and API look-ups.",
     "<b>Developer options:</b> custom code, SDKs, webhooks and APIs.",
     "<b>Public pricing</b> and a free plan or trial.",
     "<b>Integrations</b> with CRMs and databases.",
     "<b>Security documents</b> for teams that need them."])}

<h2>The best Feathery alternatives in detail</h2>
{tools}

<h2>Flexibility features compared</h2>
{table(["Feature", "Feathery", "Haikuform"], [
  ("Conditional logic and branching", "Yes", "Yes, every plan"),
  ("Calculations and variables", "Yes", "Yes, every plan"),
  ("Outside API look-ups in the form", "Yes", "Yes"),
  ("Custom code", "Yes", "Custom HTML and JavaScript blocks" + NEW),
  ("Embed in your own app", "Yes", "In-app SDK" + NEW),
  ("Salesforce", "Yes", "Pro"),
  ("AI document extraction", "Yes", "No"),
  ("HIPAA", "Says yes", "No"),
  ("Public prices", "No", "Yes, from $0"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
{figure(flow)}

<p>Formsort is another tool for complex, multi-step onboarding flows. Our guide to <a href="/guides/formsort-alternatives">Formsort alternatives</a> compares it with the tools here.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Lead and quote forms with scoring", "Haikuform", "Logic, calculations and AI lead scores on Pro"),
  ("Forms that write to Airtable or Notion", "Fillout", "Deep database sync"),
  ("Brand-led conversational forms", "Typeform, Haikuform", "One question at a time"),
  ("Forms that generate documents", "Formstack", "Documents and signatures"),
  ("Paid-ad funnels", "Heyflow", "Built for ad tracking"),
  ("Regulated finance and insurance intake", "Feathery", "Compliance and document reading"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Tips for complex multi-step forms</h2>
{ol(["<b>Draw the paths on paper first:</b> one box per question, one arrow per rule.",
     "<b>Ask the qualifying question early</b> so people who don't fit leave quickly.",
     "<b>Prefill what you already know</b> from the link instead of asking again.",
     "<b>Save progress</b> on long applications so people can come back.",
     "<b>Test every path</b> with a test response before going live.",
     "<b>Watch drop-off by question</b> for the first week and cut the questions that lose people."])}
<p>Our guides to <a href="/guides/conditional-logic-forms">conditional logic</a> and <a href="/glossary/multi-step-form">multi-step forms</a> go into more detail.</p>

{privacy("If you collect financial or health records, check each tool's compliance documents before you choose.")}

{team_advice([
  ("Fintech startups", "If your regulator expects SOC 2 or HIPAA paperwork from every supplier, use a vendor that has it. For marketing and waitlist forms, a lighter tool is fine."),
  ("Product teams", "If you need forms inside your own app, check SDKs and webhooks. Haikuform's in-app SDK is new."),
  ("Agencies", "Public pricing and client workspaces matter more than enterprise features. Haikuform's Agency plan includes 10 client workspaces."),
  ("Insurers and banks", "Feathery's document reading and system links are hard to replace; compare it with other enterprise intake tools."),
])}

{mistakes("Feathery", ["<b>Comparing on features alone.</b> Count the integrations and security documents your compliance team needs.",
     "<b>Forgetting custom code.</b> List any custom scripts and rebuild them before you switch."])}

{migrate("Feathery", "Export submissions from Feathery's dashboard or API before your contract ends.",
   ["<b>Recreate each rule</b> and run every path with a test response."])}

<h2>Our verdict</h2>
<p>Feathery is now an enterprise intake platform for finance and insurance, sold by quote. For everyone else, Haikuform is the best alternative: flexible logic, API look-ups, custom code blocks and Salesforce on Pro, with prices on the page and a free plan. Fillout suits Airtable and Notion users, Typeform suits brand-led forms, and Formstack suits document workflows.</p>
'''
    faq = [
     ("What is the best alternative to Feathery?", "For everyday forms, Haikuform: rules, formulas, API look-ups and Salesforce on Pro, with a free plan and public prices. For regulated finance and insurance intake, Feathery remains a strong choice."),
     ("How much does Feathery cost?", f"Feathery doesn't publish prices. Its pricing page describes a time-boxed pilot followed by an annual plan priced by workflows and volume (checked {C})."),
     ("Does Feathery have a free plan?", "No free plan was listed when we checked. Haikuform, Fillout and Typeform all have free plans."),
     ("Is Feathery HIPAA compliant?", "Feathery says it is SOC 2 Type II, HIPAA and GDPR compliant. Haikuform is not HIPAA compliant."),
     ("Can Haikuform call an outside API during a form?", "Yes. Haikuform can look up data from an outside API in the middle of a form and send each response to a signed webhook."),
     ("Which Feathery alternative is best for developers?", "Haikuform offers custom HTML and JavaScript blocks (new), an in-app SDK (new), a REST API and signed webhooks. Fillout is strong if your data lives in Airtable."),
    ]
    alt_page("feathery-alternatives", "6 best Feathery alternatives in 2026 (with public prices) | Haikuform",
      "Feathery alternatives compared on logic, developer options, integrations and public pricing, checked December 2026.",
      "The best Feathery alternatives in 2026", "Feathery now sells AI intake to banks and insurers by quote. These alternatives give you flexible forms with prices on the page.",
      "The best Feathery alternative for everyday forms is Haikuform: rules, formulas, API look-ups, custom code blocks (new) and Salesforce on Pro, with a free plan and public prices. Fillout suits Airtable and Notion users, Typeform suits brand-led forms and Formstack suits document workflows. Banks and insurers that need HIPAA paperwork should keep talking to Feathery.",
      body, faq, items=["Haikuform", "Fillout", "Typeform", "Formstack", "Jotform", "Heyflow"],
      related=("fillout-alternatives", "typeform-alternatives", "formstack-alternatives", "conditional-logic-forms"),
      lede_scene=figure(flow))
