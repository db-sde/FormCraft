from vcommon import *

def build():
    brand = scene_bars("Yearly cost to remove branding", [
        ("Haikuform Starter", 180, "$180", True), ("Tally Pro", 240, "$240", False), ("Fillout Pro", 480, "$480", False)],
        "Bar chart of yearly cost to remove branding: Haikuform Starter $180, Tally Pro $240, Fillout Pro $480",
        note=f"Tally Pro is $24 a month with 2 months off yearly, so about $240. Fillout Pro is $40 a month, $480 a year. Haikuform Starter is $15 a month billed yearly. Checked {C}.")

    sync = scene_route("Event sign-up", [("Name", "Alex Kim"), ("Session", "Morning"), ("Dietary", "Vegetarian")],
        [("🗂️", "Airtable", "Record created, linked to session"), ("📝", "Notion", "Attendee page added"), ("📧", "Email", "Confirmation sent")],
        cap="Both tools send responses to Airtable and Notion. Fillout can also look up and update existing records; Tally adds new ones.")

    side = table(["", "Fillout", "Tally"], [
        ("Free responses", "1,000 a month", "Unlimited, fair use"),
        ("Free uploads", "Unlimited, 20 MB per file", "10 MB per file"),
        ("Free payments", "Yes", "Yes, Stripe"),
        ("Free signatures", "Check its page", "Yes"),
        ("Free PDFs and scheduling", "Yes, per Fillout", "No built-in scheduling"),
        ("Free seats", "Unlimited, per Fillout", "Team members on Pro"),
        ("Remove branding", "Pro, $40 a month", "Pro, $24 a month"),
        ("Partial submissions and drop-off", "Business has drop-off", "Pro"),
        ("Custom domain", "Business", "Pro"),
        ("Building style", "Visual editor with many layouts", "Type like a document"),
        ("Database link", "Reads and updates Airtable, Notion and more", "Sends new rows to Airtable, Notion, Sheets"),
        ("Salesforce", "Team plan, $300 a month", "Through Zapier or Make"),
    ], caption=f"From Fillout's and Tally's pricing pages, checked {C}. Rows marked 'per Fillout' come from Fillout's own comparison page, which is marketing; check them on Tally's side too.")

    body = f'''
<h2>The quick verdict</h2>
<p>Tally is the better free tool for most people: unlimited responses under fair use, logic, payments and signatures, and the cheapest way to remove branding of the two at $24 a month. Fillout is the better tool for forms that work with a database: it can look up, prefill and update records in Airtable, Notion and other tools, and its free plan includes unlimited seats, PDFs and scheduling. If your form is a front end for a base, choose Fillout. If it's a form, choose Tally.</p>

<h2>Compared row by row</h2>
{side}

<h2>Plans and prices</h2>
{table(["Plan", "Fillout", "Tally"], [
  ("Free", "1,000 responses a month", "Unlimited, fair use"),
  ("First paid", "Starter, $15 a month ($180 a year), 2,000 responses", "Pro, $24 a month, 2 months off yearly"),
  ("Next", "Pro, $40 a month ($480 a year), 5,000, branding off", "Business, $74 a month"),
  ("Top self-serve", "Business, $75 a month ($900 a year), unlimited responses", "Business"),
], caption=f"From each company's own pricing page, checked {C}. Tally's older help page showed $29 and $89; we use the current pricing page.")}
<p>Tally's single Pro plan unlocks most of what people pay for: branding off, custom domains, partial submissions, drop-off analytics, unlimited file size and team members. Fillout spreads those across Starter, Pro and Business, so the plan you need depends on which feature you want.</p>

<h2>Building a form</h2>
<p>Tally feels like writing a document. You type a question, press Enter, use slash commands to add fields and logic, and the form takes shape as you write. It's very fast once you know it. Fillout uses a visual editor with panels and many layout options, including one question per page, cover pages and grids. It's more familiar to anyone who has used a classic form builder and gives more control over layout.</p>

<h2>Working with Airtable and Notion</h2>
{figure(sync)}
<p>Both send responses to Airtable, Notion and Google Sheets. The difference is direction. Tally adds new rows. Fillout can also read from your base: prefill a form with a record's current values, let someone update their own record, or show options pulled from a table. For client portals, update forms and anything that edits existing data, Fillout is the stronger choice.</p>

<h2>Responses and limits</h2>
<p>Tally's free plan has no response cap, only a fair-use policy it doesn't quantify. Fillout's free plan is capped at 1,000 a month, with Starter at 2,000 and Pro at 5,000. For a busy public form on a free plan, Tally gives more room. Fillout's free plan is more generous on files: unlimited uploads at 20 MB each against Tally's 10 MB per file.</p>

<h2>Teams</h2>
<p>Fillout says its free plan includes unlimited seats and workspaces, which suits a small team where several people build forms without paying. Tally adds team members on Pro. If three people need to edit forms and none wants to pay, Fillout is ahead.</p>
<p>Seats matter less than who can see what. Before you invite anyone, decide who builds forms, who only reads responses, and who should never see payment or contact details. Check whether each tool lets you set that by person or only by workspace, because a shared login is the usual workaround and it removes any record of who changed a live form.</p>

<h2>Payments, signatures and scheduling</h2>
<p>Both take payments on the free plan. Tally includes signatures free. Fillout includes PDF generation and scheduling on its free plan, according to its own comparison page, which helps for bookings and documents. If people need to pick a time, Fillout does it without another tool.</p>
<p>Bundled features save a subscription only if they do the full job. For payments, check which providers each tool supports in your country and whether it takes a fee on top of the provider's. For signatures, check whether the signed copy is stored with the response and can be downloaded as a file. For scheduling, check calendar sync and time zones with a test booking before you send the form to anyone.</p>

<h2>Analytics</h2>
<p>Tally Pro shows partial submissions, drop-off and visit analytics. Fillout puts drop-off reports on Business at $75 a month. If you're tuning forms for completion on a small budget, Tally's Pro plan gets you there for less.</p>
<p>Drop-off reports are worth paying for only if someone will act on them. The usual pattern is simple: find the one question where most people leave, then shorten it, make it optional, move it later or split it in two, and compare the next few weeks. If nobody on the team will do that, the free plan's response list is enough.</p>

<h2>Cost at three volumes</h2>
{table(["Monthly responses", "Fillout", "Tally"], [
  ("500, branding fine", "Free", "Free"),
  ("3,000, branding fine", "Pro, $40 a month", "Free, within fair use"),
  ("3,000, branding off, custom domain", "Business, $75 a month", "Pro, $24 a month"),
], caption=f"Cheapest plan that fits, from each pricing page, checked {C}. Fillout Starter covers up to 2,000 responses; Pro covers 5,000.")}
<p>Tally is cheaper in every row once volume passes Fillout's free 1,000. Fillout earns its price when you use what Tally doesn't have: database updates, free seats for several editors, and scheduling.</p>

<h2>Common jobs</h2>
{table(["Job", "Better fit", "Why"], [
  ("Newsletter or waitlist sign-up", "Tally", "Unlimited free responses"),
  ("Customer updates their own Airtable record", "Fillout", "Prefill and update records"),
  ("Workshop booking with payment", "Fillout", "Scheduling and payments free"),
  ("Contract or consent with signature", "Tally", "Signatures free"),
  ("Team of four building internal forms", "Fillout", "Free seats"),
  ("Feedback survey with drop-off tuning", "Tally", "Drop-off on Pro at $24"),
], caption="Our view from building each kind of form in both tools.")}

<h2>Design</h2>
<p>Neither aims for Typeform-style polish, and both produce clean, modern forms. Tally's look is minimal, close to a well-formatted document, with custom CSS on Pro for teams that want more. Fillout offers more layouts and themes in its editor, including cover pages and one question per page. If brand control without code matters, Fillout's editor gets you further; if you're happy with clean and simple, Tally's default is hard to fault.</p>

<h2>Which to choose</h2>
{ul(["<b>Choose Tally</b> for unlimited free responses, fast building, signatures free and the cheapest route to branding off and drop-off analytics.",
     "<b>Choose Fillout</b> for forms that read and update Airtable or Notion records, for free seats for a small team, and for scheduling and PDFs on the free plan.",
     "<b>Look further</b> if you want both payments and bookings with more design options and no platform fee."])}

<h2>A third option: Haikuform</h2>
<p>Haikuform's free plan has fair use of 5,000 responses a month, logic, calculations, payments with no platform fee, signatures and bookings, and Starter removes the badge for $15 a month billed yearly, the lowest of the three. It sends responses to Sheets, Slack and webhooks free, and to Airtable and Notion from Starter, but doesn't update existing records like Fillout. The free plan has one seat. Haikuform is our product.</p>
{hl(table(["", "Fillout", "Tally", "Haikuform"], [
  ("Free responses", "1,000 a month", "Unlimited, fair use", "5,000 a month, fair use"),
  ("Bookings", "Yes, free", "No", "Yes, free"),
  ("Updates existing database records", "Yes", "No", "No"),
  ("Free seats", "Unlimited", "Team members on Pro", "1"),
  ("Badge off", "$480 a year", "About $240 a year", "$180 a year"),
], hl=-1, caption=f"From each company's pages, checked {C}."))}

<h2>Switching between them</h2>
<p>Neither imports the other's forms directly, so a move means rebuilding. Export responses as CSV, rebuild questions and logic, reconnect Airtable or Notion and test with a sample record, then swap links and embeds.</p>
'''
    faq = [
     ("Is Tally better than Fillout?", "For a free plan with unlimited responses, fast building and cheaper branding removal, yes. For forms that read and update Airtable or Notion records, Fillout is better."),
     ("How many responses does Fillout's free plan allow?", f"1,000 a month, per its pricing page checked {C}. Tally's free plan has no cap beyond fair use."),
     ("Which is cheaper to remove branding?", "Tally Pro at $24 a month. Fillout removes branding on Pro at $40 a month. Haikuform does it on Starter at $15 a month billed yearly."),
     ("Can Tally update Airtable records?", "Tally adds new records. Fillout can prefill from and update existing records."),
     ("Does Fillout have free seats?", "Fillout says its free plan includes unlimited seats and workspaces."),
     ("Which has signatures free?", "Tally includes signatures on its free plan. Haikuform does too."),
     ("Which has scheduling?", "Fillout includes scheduling free, per its comparison page. Haikuform includes bookings free. Tally has no built-in scheduling."),
    ]
    ypage(f"{BASE}/fillout-vs-tally", G, "Fillout vs Tally (2026): Free Plans, Databases and Price | Haikuform",
      "Fillout vs Tally compared on free plans, branding, building style, Airtable and Notion sync, seats, payments, scheduling and analytics, with which to choose, checked December 2026.",
      "Fillout vs Tally: which free form builder is better?", "Two generous free plans with different strengths. Here's which suits your forms.",
      "Choose Tally for unlimited free responses under fair use, fast document-style building and the cheaper route to removing branding, at $24 a month. Choose Fillout for forms that read and update Airtable or Notion records, free seats for a team and scheduling on the free plan, which allows 1,000 responses a month. Fillout removes branding on Pro at $40 a month.",
      body, faq, "Comparison", related=("tally-alternatives", "fillout-alternatives", f"{BASE}/typeform-vs-tally", "best-free-form-builders"),
      lede_scene=figure(brand), items=["Fillout", "Tally", "Haikuform"])
