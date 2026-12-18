from zcommon import *

def build():
    fp = table(["Formaloo plan", "Listed price", "Adds"], [
        ("Free", "$0", "1 seat, 1 GB, unlimited forms and submissions"),
        ("Pro", "$29 a month (monthly)", "Branding removal, payments, PDFs, webhooks and API"),
        ("Business", "$99 a month", "5 seats and team features"),
        ("Enterprise", "By quote", "Self-hosting and HIPAA options"),
    ], hl=-1, caption=f"From Formaloo's pricing page, checked {C}. The page says yearly billing saves up to 25%.")

    route = scene_route("New client request", [("Company", "Northwind"), ("Budget", "$5k to $10k")],
        [("🗂", "Airtable", "Record added to Clients"), ("📝", "Notion", "Page added to Pipeline"), ("💬", "Slack", "Team alerted")],
        cap="Formaloo keeps records in its own database. Haikuform sends each answer to the database you already use, from Starter.")

    pay = scene_bars("Monthly cost to take card payments without the tool's branding", [
        ("Haikuform Starter", 15, "$15 yearly", True), ("Formaloo Pro", 29, "$29 monthly", False),
        ("Paperform Pro", 49, "$49 yearly", False)],
        "Bar chart of monthly cost to take payments with branding removed: Haikuform Starter $15 billed yearly, Formaloo Pro $29 billed monthly, Paperform Pro $49 billed yearly",
        note=f"List prices checked {C}. Haikuform takes payments on the free plan too, with its badge. Formaloo says yearly billing saves up to 25%.")

    cmp = hl(table(["Tool", "Database or records", "Free plan", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Sends to Airtable, Notion, Sheets", "Fair use 5,000 a month", "$15 a month yearly", "Forms with payments and bookings"),
        ("Fillout", "Updates Airtable, Notion, HubSpot records", "1,000 a month", "$15 a month yearly", "Forms on top of an existing base"),
        ("Airtable Forms", "Airtable base", "With Airtable", "$20 a seat (Team)", "Teams already in Airtable"),
        ("Notion Forms", "Notion database", "Every Notion plan", "$10 a seat (Plus)", "Teams already in Notion"),
        ("Jotform", "Jotform Tables", "5 forms, 100 a month", "$34 a month yearly", "Templates and approvals"),
        ("Tally", "Sends to Notion, Airtable, Sheets", "Unlimited, fair use", "$24 a month", "Free simple forms"),
        ("Cognito Forms", "Entries with workflow", "100 entries a month", "$19 a month yearly", "Calculated forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    tools = "".join([
     hk(1, "Best Formaloo alternative if you already have a database", [("Free plan", "Fair use 5,000 a month"), ("Payments", "Free, 0% Haikuform fee"), ("Airtable and Notion", "From Starter"), ("Paid from", "$15 a month yearly")],
      ["Payments, bookings, logic, uploads and signatures on the free plan", "Sends answers to Airtable, Notion and Google Sheets", "Results table with saved views, assignees and comments", "Approval steps" + NEW + " and a visual automation builder" + NEW],
      ["No portals or built-in no-code database", "No PDF generation", "No self-hosting or HIPAA"],
      "you want forms that feed the database and tools you already use.",
      "Haikuform is a form builder, not an app builder, so it suits Formaloo users who only ever used the forms. Payments are on its free plan, where Formaloo needs Pro, and answers go to Airtable, Notion or Google Sheets rather than into a new database you have to learn."),
     card(2, "Fillout", about="Fillout is built to sit on top of a database you already run. It can update existing Airtable, Notion and HubSpot records, not just add new ones, which is the nearest thing to Formaloo's linked records without moving your data.",
          verdict="your records live in Airtable or Notion and forms need to edit them."),
     card(3, "Airtable Forms", about="Airtable Forms are the simplest swap if Airtable would replace Formaloo's database, because answers land straight in a base. Logic is basic below Business and each base holds up to 50 forms, and seats cost $20 a month each on Team.",
          verdict="you're moving your records to Airtable and your forms are simple."),
     card(4, "Notion Forms", about="Notion Forms come free with every Notion plan and save to a Notion database, so they suit teams who'd rather keep records next to their documents. Conditional logic needs Notion Business, which makes them weaker than Formaloo's forms.",
          verdict="your team works in Notion and the forms are short."),
     card(5, "Jotform", about="Jotform is the closest all-rounder to Formaloo, with Jotform Tables for records, approvals and PDFs. Its free plan allows only 5 forms and 100 submissions a month, much less than Formaloo's unlimited free plan.",
          verdict="you want approvals, PDFs and tables in one tool and volume is modest."),
     card(6, "Tally", about="Tally matches Formaloo's free plan on volume, with unlimited submissions under fair use, and sends answers to Notion, Airtable or Sheets. It has no database or portals of its own.",
          verdict="you want free forms that feed a database you already have."),
     card(7, "Cognito Forms", about="Cognito Forms is a good fit for Formaloo users who build calculated forms, such as orders or registrations with repeating sections. Its free plan allows 100 entries a month and Pro is $19 a month billed yearly.",
          verdict="your forms do sums, repeat sections and take payments."),
    ])

    body = f'''
<h2>Why people look for a Formaloo alternative</h2>
<p>Formaloo combines forms with a no-code database, client portals and AI agents, so it's closer to a small app builder than a plain form tool. The free plan is generous for one person: unlimited forms and submissions with 1 GB of storage. People compare it with other tools for a few reasons:</p>
{ul(["<b>Payments and branding removal need Pro.</b> That's $29 a month as listed for monthly billing.",
     "<b>The free plan has one seat.</b> Team features start on Business at $99 a month for 5 seats.",
     "<b>Not everyone wants another database.</b> Teams already on Airtable, Notion or Google Sheets often want forms that feed those instead.",
     "<b>It's a lot of product for a form.</b> Portals and agents are powerful, but more to learn if you just need intake.",
     "<b>Self-hosting and HIPAA are Enterprise.</b> Useful if you need them, by quote."])}
{figure(pay)}

<h2>Formaloo pricing</h2>
{fp}
<p>Formaloo makes sense when you'll use its database and portals: a client portal that shows each client their own records, for example. If you mainly need forms that take payments and send data on, you'll pay for features you don't use.</p>
{figure(route)}

<h2>Formaloo alternatives compared</h2>
{cmp}

{how_chosen("Formaloo", ["<b>Where records live</b>: the tool's own database or yours.",
     "<b>Payments</b> and which plan includes them.",
     "<b>Seats</b> for a small team.",
     "<b>Portals and logged-in views</b>, if you need them.",
     "<b>Compliance</b>: self-hosting and HIPAA."])}

<h2>The best Formaloo alternatives in detail</h2>
{tools}

<h2>Do you need a portal, or just a form?</h2>
{table(["You need", "Choose", "Why"], [
  ("Clients to log in and see their own records", "Formaloo", "Portals"),
  ("Forms that write to an Airtable base", "Fillout, Airtable Forms or Haikuform", "Direct connection"),
  ("Forms inside a Notion workspace", "Notion Forms, Tally or Haikuform", "Native or connected"),
  ("Payment and booking forms", "Haikuform", "Free plan with payments"),
  ("Approvals after a form is submitted", "Jotform or Haikuform", "Approval steps" + NEW + " in Haikuform"),
], hl=-1, caption="Our suggestions by need.")}
<p>Look at which parts of Formaloo your team opened in the last month. If it was only forms and the response list, a form builder that feeds your existing tools is simpler and often cheaper. If clients log in to portals or staff work in Formaloo's database every day, you're replacing an app, not a form, and the tools on this page cover only part of it.</p>

{team_advice([
  ("Operations teams", "If your source of truth is Airtable or Notion, keep it there and use forms that feed it, rather than adding a second database. Two databases drift apart, and someone ends up copying records between them."),
  ("Agencies", "Formaloo's portals suit client reporting. For client forms with their own branding and logins" + NEW + ", look at Haikuform's Agency plan, and keep reporting in the tool your clients already read."),
  ("Healthcare and regulated teams", "Formaloo offers HIPAA on Enterprise. Haikuform doesn't offer HIPAA, so it isn't the right home for patient information. Check each tool's compliance pages before you move health data anywhere."),
])}

{privacy("If you move records to another database, check who has access there. Formaloo keeps forms and records in one place; once forms send answers to Airtable or Notion, the permissions of that base decide who sees personal details, so review its sharing settings first.")}

{mistakes("Formaloo", ["<b>Forgetting portal users.</b> If clients log in to a Formaloo portal, tell them before you switch.",
     "<b>Losing linked records.</b> Export database tables as well as form responses."])}

{migrate("Formaloo", "Export responses and database tables from Formaloo as CSV or Excel.",
   ["<b>Import tables into Airtable or Notion</b> if that's your new home for records.",
    "<b>Connect Haikuform to that base</b> from Starter and map fields."])}

<h2>When to stay with Formaloo</h2>
<p>Stay if you use its portals, database or AI agents, or need self-hosting or HIPAA on Enterprise. Those are things plain form builders don't do. Stay too if you work alone and its free plan, with unlimited forms and submissions, already covers you; the main reasons to move are payments, team seats or a database you'd rather keep elsewhere.</p>

<h2>Our verdict</h2>
<p>Formaloo is more than a form builder, and that's its strength and its cost. If you need forms that feed the database you already use, Fillout and Haikuform are the closest alternatives, and Haikuform takes payments on its free plan. Airtable Forms and Notion Forms are free for teams already in those tools. Stay with Formaloo for portals.</p>
'''
    faq = [
     ("What is the best alternative to Formaloo?", "For forms that feed Airtable or Notion, Fillout or Haikuform. For teams already in those tools, Airtable Forms or Notion Forms. For payments on a free plan, Haikuform."),
     ("Is Formaloo free?", "Yes. The free plan has 1 seat, 1 GB and unlimited forms and submissions."),
     ("How much does Formaloo cost?", f"Pro is listed at $29 a month and Business at $99 a month for 5 seats, with yearly billing saving up to 25%, checked {C}."),
     ("Which Formaloo plan takes payments?", "Pro, which also removes branding and adds PDFs, webhooks and the API."),
     ("Does Haikuform have portals like Formaloo?", "No. Haikuform is a form builder. It sends answers to Airtable, Notion, Google Sheets and CRMs."),
     ("Can Haikuform send answers to Airtable?", "Yes, from Starter. Google Sheets is also supported."),
     ("Is Haikuform HIPAA compliant?", "No. Formaloo lists HIPAA on its Enterprise plan."),
    ]
    alt_page("formaloo-alternatives", "7 best Formaloo alternatives in 2026 (forms that feed your database) | Haikuform",
      "Formaloo alternatives compared on databases, payments, seats and portals: Haikuform, Fillout, Airtable Forms, Notion Forms, Jotform, Tally and Cognito Forms, checked December 2026.",
      "The best Formaloo alternatives in 2026", "Formaloo is part form builder, part app builder. If you just need forms that feed your own tools, these fit better.",
      "If you need forms that feed a database you already use, the best Formaloo alternatives are Fillout and Haikuform. Haikuform takes payments on its free plan and sends answers to Airtable and Notion from $15 a month billed yearly. Airtable Forms and Notion Forms are free inside those tools. Formaloo's payments start on Pro at $29 a month, and portals are its unique strength.",
      body, faq, items=["Haikuform", "Fillout", "Airtable Forms", "Notion Forms", "Jotform", "Tally", "Cognito Forms"],
      related=("airtable-forms-alternatives", "notion-forms-alternatives", "fillout-alternatives", "client-intake-questionnaire"),
      lede_scene=figure(route))
