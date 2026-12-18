from vcommon import *

def build():
    route = scene_route("Partner application", [("Company", "Northwind Ltd"), ("Country", "Ireland"), ("Annual volume", "2,000 units")],
        [("☁️", "Salesforce", "Lead created"), ("💬", "Slack", "Partner team alerted"), ("📄", "Sheet", "Row added for reporting")],
        cap="One application, three places. Most teams leaving TITAN need the first line, a new Salesforce record, and nothing like a full portal.")

    cost = scene_bars("Starting monthly price for a form that writes to Salesforce", [
        ("Haikuform Pro", 39, "$39 yearly", True), ("Formstack Forms", 83, "$83 yearly", False),
        ("TITAN", 250, "$250", False), ("Fillout Team", 300, "$300", False)],
        "Bar chart of starting monthly price for a form that writes to Salesforce: Haikuform Pro $39 billed yearly, Formstack Forms $83 billed yearly, TITAN $250, Fillout Team $300",
        note=f"Checked {C}. FormAssembly is by quote and not shown. Check which Formstack plan includes Salesforce. Jotform says its Salesforce app is included with supported plans without naming them.")

    titan = table(["TITAN plan", "Monthly price", "Notes"], [
        ("Starter", "From $250", "Experience Studio entry plan"),
        ("Growth", "$450 to $1,000", "More users and experiences"),
        ("Scale", "$1,200", ""),
        ("Enterprise", "$2,000", "Largest plan listed"),
    ], caption=f"From TITAN's own pricing page (titandxp.com), checked {C}. There's no free plan, only a trial.")

    sf = hl(table(["Tool", "Salesforce link", "Reads Salesforce data into the form", "Starting price"], [
        ("TITAN", "Native, no middle database", "Yes", "$250 a month"),
        ("FormAssembly", "Paid connector", "Yes", "By quote"),
        ("Fillout", "Team and Enterprise plans", "Yes, prefill and update", "$300 a month"),
        ("Formstack", "Yes; check plan", "Check its own page", "$83 a month yearly"),
        ("Jotform", "Salesforce app on supported plans", "Check its own page", "$34 a month yearly"),
        ("<b>Haikuform</b>", "Pro plan, sends responses", "No", "$39 a month yearly"),
    ], hl=-1, caption=f"From each vendor's own pricing and help pages, checked {C}."))

    tools = "".join([
     card(1, "FormAssembly", about="FormAssembly is the long-standing choice for complex Salesforce forms: it can look up, create and update records across several objects in one submission, with prefill from Salesforce. Pricing is by quote, and the Salesforce connector is a paid part of the plan. Its Collect plan lists 12,000 responses a year.",
          verdict="your forms touch several Salesforce objects and must read data back."),
     card(2, "Fillout", about="Fillout's Salesforce integration can create records, update them and prefill forms with current values, per its help centre. It sits on the Team plan at $300 a month ($3,000 a year), which also brings unlimited users and its app and database products.",
          verdict="you want prefill and updates and value Fillout's other tools."),
     hk(3, "Best when you only need responses to land in Salesforce", [("Salesforce", "Pro, $39 yearly"), ("Free plan", "Fair use 5,000 a month"), ("Logic", "Free"), ("Seats", "10 on Pro")],
      ["Sends each response to Salesforce on Pro at $39 a month billed yearly", "Logic, scoring and calculations on every plan", "Also connects HubSpot on Starter, and Zoho CRM and Pipedrive on Pro", "Signed webhooks and a REST API for custom mapping"],
      ["Doesn't read Salesforce records into the form or update existing ones", "No portal or logged-in experiences like TITAN", "No Salesforce AppExchange listing"],
      "the job is a public form that creates a lead, case or contact.",
      "Many TITAN customers bought a portal platform to run what is really a web form feeding Salesforce. If that's you, Haikuform's Pro plan sends responses to Salesforce for $39 a month billed yearly, with logic, file uploads and payments in the same form. Be clear about the limit: it writes new data in, and it doesn't pull records out to prefill or update them."),
     card(4, "Formstack", about="Formstack is built for regulated workflows, with forms, documents and e-signatures in one suite. Forms starts at $83 a month billed yearly for 1 user and 25 forms. It has a Salesforce integration; check which plan includes it on its page.",
          verdict="forms are part of a document and signing workflow."),
     card(5, "Jotform", about="Jotform has a Salesforce app and says it's included with supported plans, without naming them on the answer page we read. Paid plans start at $34 a month billed yearly, with a huge template library and many payment gateways.",
          verdict="you want templates and a Salesforce link at a low price; confirm the plan first."),
    ])

    body = f'''
<h2>From FormTitan to TITAN</h2>
<p>FormTitan was a form builder for Salesforce. It's now part of TITAN, a platform for building portals, forms and web experiences on top of Salesforce, and FormTitan's help pages now redirect to titandxp.com. Its selling point is a direct connection: data goes into and out of Salesforce with no database in between. That's powerful for portals where customers log in and see their own records. It's also priced like a platform.</p>
{titan}
<p>Teams that used FormTitan for a few lead or application forms often find the move to TITAN raised their bill without changing what they needed. That's the main reason people search for alternatives.</p>

<h2>Which job are you doing?</h2>
{ul(["<b>A customer portal on Salesforce data:</b> stay with TITAN or look at Salesforce's own Experience Cloud; the tools below don't replace a portal.",
     "<b>Forms that prefill from and update Salesforce records:</b> FormAssembly or Fillout Team.",
     "<b>Forms that create new leads, cases or contacts:</b> Haikuform, Formstack or Jotform will do it for much less.",
     "<b>Forms that also generate documents and collect signatures:</b> Formstack."])}

<h2>How each one connects to Salesforce</h2>
{sf}

<h2>The alternatives</h2>
<p>We read each tool's own pricing and Salesforce help pages on {C}. Haikuform is our product; its card states what it can't do with Salesforce.</p>
{tools}

<h2>Price of the simplest Salesforce form</h2>
{figure(cost)}
<p>For a public form that creates a record, the gap is large: $39 a month against $250 or more. For two-way work with prefill and updates, the cheaper tools drop out and FormAssembly, Fillout Team and TITAN are the real choices.</p>

<h2>The free option already inside Salesforce</h2>
<p>Before paying for anything, check whether Salesforce's own Web-to-Lead form covers the job. Your admin generates a block of HTML in Setup, pastes it into a web page, and each submission becomes a lead. It costs nothing extra. The limits are real, though: it only creates leads, it caps at 500 leads a day (submissions beyond that are queued or lost, depending on your settings), it has no conditional logic, no file uploads, spam protection only through a reCAPTCHA option your admin sets up, and styling it means editing raw HTML.</p>
<p>Web-to-Lead suits a simple "contact sales" form on a site with modest traffic. Once you want branching questions, uploads, payments, a friendlier editor for marketers or records other than leads, a form builder earns its price.</p>

<h2>What a year costs</h2>
<p>At list prices, a year of the cheapest plan that writes to Salesforce runs about $468 on Haikuform Pro billed yearly, about $996 on Formstack Forms billed yearly (check that its Salesforce link is on that plan), $3,000 on Fillout Team and at least $3,000 on TITAN Starter. FormAssembly quotes by need. Add the time it takes your admin to map and test each form; that cost is the same whichever tool you choose.</p>

<h2>Test the mapping before you switch</h2>
<p>Salesforce forms break in quiet ways. A picklist value that doesn't match, a required field the form doesn't fill, or a validation rule on the object can all stop records from saving, sometimes without the person filling the form seeing an error. Before you move a live form:</p>
{ol(["List every Salesforce field the current form writes, with its type, picklist values and whether it's required.",
     "Ask your admin about validation rules, duplicate rules and assignment rules on each object.",
     "Map each form question to its field in the new tool, using hidden fields for campaign or source values.",
     "Submit test responses in a Salesforce sandbox and check each record, including owner and campaign.",
     "Watch the first week of live submissions against the old numbers, and keep the old form ready to switch back."])}

<h2>When TITAN is worth the price</h2>
<p>Keep TITAN if customers or partners log in to see and edit their own Salesforce data, if you build several connected experiences rather than single forms, or if data must never sit in a third-party database on its way to Salesforce. None of the cheaper tools here match that, and rebuilding a portal elsewhere is a project, not a switch.</p>

<h2>Verdict</h2>
<p>For two-way Salesforce forms, FormAssembly is the closest TITAN alternative, with Fillout Team a strong option if you want prefill and updates alongside its other tools. If your forms only need to create new records, Haikuform does it on Pro for $39 a month billed yearly, and Formstack suits teams that also need documents and signatures.</p>
'''
    faq = [
     ("What happened to FormTitan?", "It's now part of TITAN, a Salesforce portal and experience platform at titandxp.com. FormTitan's help pages redirect there."),
     ("How much does TITAN cost?", f"From $250 a month on Starter, with Growth at $450 to $1,000, Scale at $1,200 and Enterprise at $2,000, per its pricing page checked {C}."),
     ("What is the best FormTitan alternative?", "FormAssembly for two-way Salesforce forms, and Haikuform for forms that only need to create new records, at $39 a month billed yearly on Pro."),
     ("Can Haikuform update Salesforce records?", "No. Haikuform's Pro plan sends responses to Salesforce as new data. It doesn't prefill forms from Salesforce or update existing records."),
     ("Which Fillout plan includes Salesforce?", "The Team plan at $300 a month or $3,000 a year, and Enterprise, per Fillout's help centre."),
     ("Does Jotform work with Salesforce?", "Yes, through its Salesforce app, which Jotform says is included with supported plans. Confirm your plan with Jotform."),
     ("Is Salesforce Web-to-Lead enough?", "For a simple contact form it can be. It's free but only creates leads, is capped at 500 leads a day, and has no logic or uploads."),
     ("Should I test a Salesforce form in a sandbox?", "Yes. Picklists, required fields and validation rules can silently stop records from saving, so test in a sandbox before going live."),
    ]
    alt_page("formtitan-alternatives", "5 FormTitan (TITAN) alternatives for Salesforce forms in 2026 | Haikuform",
      "FormTitan, now TITAN, alternatives compared on Salesforce connection, prefill and price: FormAssembly, Fillout, Haikuform, Formstack and Jotform, checked December 2026.",
      "The best FormTitan alternatives in 2026", "Pay for a portal only if you need one.",
      "The best FormTitan alternative for forms that read and update Salesforce records is FormAssembly, with Fillout's Team plan at $300 a month as another two-way option. If your forms only create new leads or cases, Haikuform sends responses to Salesforce on Pro at $39 a month billed yearly. FormTitan is now part of TITAN, which starts at $250 a month.",
      body, faq, items=["FormAssembly", "Fillout", "Haikuform", "Formstack", "Jotform"],
      related=(f"{BASE}/formassembly-alternatives", f"{BASE}/formstack-alternatives", "fillout-alternatives", "lead-generation-form-examples"),
      lede_scene=figure(route))
