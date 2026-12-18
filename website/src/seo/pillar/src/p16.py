from common import *
A = "/templates/agencies-freelancers/"

def sec(title, intro, qs):
    return f"<h3>{title}</h3><p>{intro}</p>" + ol(qs)

def build():
    core = "".join([
     sec("1. People and contacts", "Find out who you'll work with and who decides.", [
        "Who is your main contact for this project, and how do they prefer to be reached?",
        "Who else should be copied on updates?",
        "Who gives final approval on the work?",
        "Is there anyone we should not contact directly?"]),
     sec("2. Goals and success", "Agree what a good result looks like before you start.", [
        "What is the main goal of this project or retainer?",
        "How will you measure success in three and six months?",
        "What has prompted you to start this now?",
        "Is there a date or event this needs to be ready for?"]),
     sec("3. Background and history", "Learn from what came before, so you don't repeat it.", [
        "What have you tried before, and what worked or didn't?",
        "Have you worked with an agency or freelancer on this before? What would you like done differently?",
        "Are there internal reports, audits or research we should read?"]),
     sec("4. Brand and assets", "Collect everything you need to produce the work.", [
        "Please upload your logo files, brand guidelines and fonts.",
        "Share examples of work you like and dislike, and why.",
        "Which words or messages must we always or never use?",
        "Who are your main competitors?"]),
     sec("5. Access", "Get access to the tools the work depends on, safely.", [
        "Which accounts will we need access to (for example website, analytics, ad accounts, social profiles)?",
        "Who on your team can grant that access?",
        "Please invite us as a user rather than sharing passwords. Which email should invitations go to?"]),
     sec("6. Communication", "Set expectations for how you'll work together.", [
        "How often would you like updates, and in what format?",
        "Which tool do you prefer for day-to-day messages?",
        "What are your working hours and time zone?",
        "Would you like a regular check-in call? Which day suits you?"]),
     sec("7. Billing and admin", "Avoid invoice delays later.", [
        "What legal name and address should appear on invoices?",
        "Do you need a purchase order number or a tax number on invoices (for example GSTIN in India or a VAT number)?",
        "Who should receive invoices?"]),
    ])
    byb = table(["Business", "Extra questions to add", "Template"], [
        ("Marketing or SEO agency", "Target audience, markets and languages, priority keywords or products, current monthly traffic and leads, tracking set-up", f'<a href="{A}seo-services-project-brief-form">SEO services brief</a>'),
        ("Social media manager", "Platforms, posting frequency, approval process, tone of voice, accounts to tag or avoid", f'<a href="{A}social-media-management-brief-form">Social media brief</a>'),
        ("Web designer or developer", "Hosting and domain access, content status, pages and features, integrations, launch date", f'<a href="{A}website-design-project-brief-form">Website project brief</a>'),
        ("Brand designer", "Brand values, audience, where the logo will be used, colours to avoid, deliverables", f'<a href="{A}logo-branding-design-brief-form">Logo and branding brief</a>'),
        ("Video producer", "Purpose, length, platforms, script status, locations, people on camera, deadline", f'<a href="{A}video-production-brief-form">Video production brief</a>'),
        ("App developer", "Platforms, core features, users, existing designs, back-end systems, app store accounts", f'<a href="{A}mobile-app-development-brief-form">Mobile app brief</a>'),
        ("Accountant or bookkeeper", "Business structure, financial year end, accounting software, bank accounts to connect, outstanding filings", tbd("template to add")),
        ("Consultant or coach", "Goals for the engagement, current situation, stakeholders, preferred session times", '<a href="/templates/lead-generation/coaching-client-application-form">Coaching client application</a>'),
        ("Contractor working with an agency", "Rates, availability, tools, tax details, portfolio", f'<a href="{A}freelance-contractor-onboarding-form">Freelance contractor onboarding</a>'),
    ], hl=-1, caption="Extra onboarding questions by business, with a free Haikuform template to start from.")
    ex_table = table(["Page", "Question", "Type"], [
        ("Who's involved", "Your name and role", "Short text"),
        ("Who's involved", "Who gives final approval on the website?", "Short text"),
        ("Who's involved", "Anyone else who should see drafts?", "Email list"),
        ("Goals", "What should a visitor do on the new site?", "Choice: call, book, buy, enquire, other"),
        ("Goals", "How will you judge success after three months?", "Long text"),
        ("Goals", "Is there a launch date we must meet, and why?", "Date with note"),
        ("Brand", "Upload your logo files", "File upload"),
        ("Brand", "Upload your brand guide, if you have one", "File upload"),
        ("Brand", "Three websites you like, and what you like about them", "Long text"),
        ("Brand", "Words that describe how you want to come across", "Multiselect"),
        ("Content", "Who is writing the page text?", "Choice: you, us, a mix"),
        ("Content", "Do you have photos we can use?", "Yes/no, then upload"),
        ("Access", "Who manages your domain and hosting?", "Short text"),
        ("Access", "Which email should we use for account invitations?", "Email"),
        ("Working together", "How would you like updates?", "Choice: email, Slack, WhatsApp, call"),
        ("Working together", "Which day suits a weekly check-in?", "Choice"),
        ("Billing", "Company name and address for invoices", "Address"),
        ("Kickoff", "Book your kickoff call", "Booking"),
    ], hl=-1, caption="A sample 18-question onboarding questionnaire for a web design project.")
    chk = scene_checklist("New client onboarding", [
        "Contract signed and first invoice sent",
        "Onboarding questionnaire completed",
        "Brand files and access received",
        "Kickoff call booked",
        "Project set up in your tools",
        "Welcome email with next steps sent",
    ], "A six-step client onboarding checklist ticking itself off", cap="A simple onboarding checklist. The questionnaire drives most of it.")
    route = scene_route("Client onboarding", [("Client", "Northwind Foods"), ("Contact", "Leah Kim"), ("Files", "3 uploaded"), ("Kickoff", "Mon 11:00")],
        [("layers", "Project tool", "New project created"), ("grid", "Google Sheets", "Client record added"), ("chat", "Slack", "#new-clients ping")],
        cap="When the questionnaire is submitted, the project, client record and team alert are created at once.")

    ex_table=ex_table
    body = f'''
<h2>What is a client onboarding questionnaire?</h2>
<p>A client onboarding questionnaire is the form a new client fills in after they've agreed to work with you. It collects everything you need to start: who's involved, the goals, brand files, access to tools, how you'll communicate and billing details. Done well, it replaces a week of scattered emails with one structured set of answers, and it shows the client from day one that you're organised.</p>
<p>It's different from an intake questionnaire. An intake form comes before the sale and helps you decide whether and how to work together. The onboarding questionnaire comes after the contract and gets the work moving. Our <a href="{BASE}/client-intake-questionnaire">client intake questionnaire guide</a> covers the first step.</p>

<h2>Why onboarding questionnaires matter</h2>
<p>The first weeks with a client set the tone for the whole relationship. Most early problems in client work come from missing information: a logo file nobody sent, an approver nobody mentioned, a deadline that came up halfway through. A good questionnaire surfaces these at the start. It also:</p>
{ul(["saves hours of back-and-forth emails in the first weeks,",
     "gives everyone on your team the same picture of the client,",
     "makes the kickoff call about decisions, not admin,",
     "creates a written record of goals you can refer back to,",
     "and makes your process repeatable, so every client gets the same good start."])}

<h2>When to send it</h2>
<p>Send the questionnaire as soon as the contract is signed, ideally in the same email as your welcome message and first invoice. Give a clear deadline, such as three working days, and explain that the kickoff call is booked once it's complete. If you have a kickoff call already booked, send the questionnaire at least two working days before, so you have time to read the answers.</p>

<h2>The questions to ask, section by section</h2>
<p>These questions work for most service businesses: agencies, freelancers, consultants and studios. Use the sections as pages of your form, and drop any question you won't use.</p>
{core}
{callout("Never ask for passwords", "Don't ask clients to type passwords into a form. Ask them to invite you as a user, or to share access through a password manager. It's safer for both of you, and easy to remove access when the work ends.")}

<h2>Extra questions by type of business</h2>
<p>Add a few questions specific to your service. These are the ones we'd start with:</p>
{byb}

<h2>Collecting files and access without the chase</h2>
<p>Files and access are the parts of onboarding that drag on longest. A few habits help:</p>
{ul(["<b>Use file upload questions</b> in the form for logos, brand guides and documents, so everything arrives in one place. Haikuform allows files up to 10 MB each on Free, 50 MB on Starter and 100 MB on Pro and above.",
     "<b>List each account you need</b> as its own question, with a link to the provider's help page for adding a user.",
     "<b>Ask who can grant access</b>, because the main contact often can't.",
     "<b>Let clients save and come back.</b> Gathering files takes time. Haikuform saves answers as people go, so a client can finish later.",
     "<b>Follow up on what's missing</b>, not the whole form. Unfinished responses on paid plans show exactly which questions are still blank."])}

<h2>An onboarding checklist</h2>
<p>The questionnaire is one step in onboarding. Here's a simple checklist that works for most client businesses:</p>
{figure(chk)}
{ol(["Send the contract and first invoice, and get both back.",
     "Send the welcome email with the onboarding questionnaire and a deadline.",
     "Review the answers, and follow up on anything missing.",
     "Book the kickoff call, ideally inside the questionnaire with a booking question.",
     "Set up the project in your tools with the client's answers.",
     "Hold the kickoff, confirm goals and the first milestones, and share a summary."])}

<h2>Automating onboarding</h2>
<p>With a few connections, the questionnaire can do much of the set-up for you:</p>
{ul(["Send each submission to a client sheet or your CRM, so the client's details are in one place.",
     "Post a message to your team chat with a link to the answers.",
     "Create a project or task list in your project tool with a webhook or integration.",
     "Let the client book the kickoff call as the last question.",
     "Send a confirmation email that lists what happens next and when."])}
{figure(route)}
<p>Haikuform sends answers to Google Sheets, Slack and webhooks on every plan, and to HubSpot, Airtable, Notion and Google Drive from Starter. Zapier and Make connections are coming after launch.</p>

<h2>Tips for a questionnaire clients actually finish</h2>
<h3>Keep it to what you need now</h3>
<p>Onboarding forms tend to grow. Review yours every few months and remove questions you never use. If a question only matters later in the project, ask it later.</p>
<h3>Explain why you ask</h3>
<p>A short line under a question, like "So we can match the tone of your existing content", makes clients more willing to answer thoughtfully.</p>
<h3>Use logic for different services</h3>
<p>If you offer several services, one form with logic is easier to maintain than several forms. A client buying SEO only sees SEO questions.</p>
<h3>Pre-fill what you already know</h3>
<p>If you collected the company name and contact in the intake form or proposal, pre-fill them with hidden fields or prefilled links so the client only confirms.</p>
<h3>Brand it as yours</h3>
<p>The questionnaire is often the first thing a client sees after signing. Use your logo, colours and domain. Haikuform removes its badge and adds a custom domain from Starter; on the Agency plan, each client can see your branding only.</p>
<h3>Make it work on a phone</h3>
<p>Busy clients often fill forms on the move. One question at a time, large buttons and uploads that work from a phone's photo library help.</p>

<h2>A worked example: onboarding for a web design project</h2>
<p>Here's how the sections above come together for a small web design studio starting a five-page website. The form runs to 18 questions over five short pages, and takes most clients about 15 minutes, plus time to gather files.</p>
{ex_table}
<p>Notice what's missing: nothing about budget or scope, because those were agreed in the proposal. Onboarding is about starting the agreed work, not reopening it.</p>

<h2>The welcome email to send with it</h2>
<p>The email that carries the questionnaire matters almost as much as the form. Keep it short, warm and specific. Here's wording you can adapt:</p>
<div class="pp-quote"><p>Hi Leah,</p><p>Thanks for choosing us. We're looking forward to getting started on the new Northwind website.</p><p>To begin, please fill in our onboarding questionnaire by Thursday. It takes about 15 minutes, plus a few minutes to find your logo files and brand guide. You can save and come back to it at any time.</p><p>At the end you'll be able to book our kickoff call. Before then we'll read your answers, so the call can focus on decisions rather than admin.</p><p>If anything in the form is unclear, just reply to this email.</p></div>
<p>Three things make this email work: a named deadline, an honest time estimate, and a clear reason the form helps the client.</p>

<h2>Turning answers into a kickoff agenda</h2>
<p>A good kickoff call builds on the questionnaire instead of repeating it. Read the answers the day before and use them to plan a 45 to 60 minute agenda:</p>
{ol([
  "<b>Introductions (5 minutes).</b> Confirm the people and roles from section 1, especially the final approver.",
  "<b>Goals (10 minutes).</b> Read back the goals and success measures in your own words and ask if you've understood.",
  "<b>Gaps and questions (15 minutes).</b> Go through answers that were vague, contradictory or blank.",
  "<b>Plan and milestones (15 minutes).</b> Walk through the first few weeks and the next decision you'll need from them.",
  "<b>Admin (5 minutes).</b> Confirm communication channel, check-in day and anything still owed, such as access.",
])}
<p>Send a short written summary within a day of the call. Clients rarely remember every decision, and the summary gives both sides a record.</p>

<h2>One form or several?</h2>
<p>Most service businesses are better off with one onboarding questionnaire per service line, built from shared sections. Some guidelines:</p>
{table(["Situation", "What works best"], [
  ("One main service", "One questionnaire, five to seven short sections"),
  ("Several services, often bought together", "One questionnaire with logic that shows sections for the services chosen"),
  ("Very different services (for example web build and bookkeeping)", "Separate questionnaires that share the contact, communication and billing sections"),
  ("Large projects with many stakeholders", "A short main questionnaire, then focused follow-up forms for brand, technical access and content"),
  ("Retainers that renew each year", "A short annual refresh form instead of the full questionnaire"),
], hl=-1, caption="Choosing how many onboarding forms to run.")}
<p>Whatever you choose, keep the shared sections identical across forms. Your team learns where to find each answer, and your sheet or CRM columns stay consistent.</p>

<h2>Projects versus retainers</h2>
<p>A one-off project needs detail about deliverables, deadlines and launch. A monthly retainer needs more about rhythm: how often you'll report, how requests are made, how priorities are set and what happens with unused hours. If you offer both, add a short retainer section with questions like these:</p>
{ul([
  "How would you like to send new requests to us?",
  "Who decides priorities when there are more requests than hours?",
  "What monthly report would be most useful to you?",
  "Are there busy seasons when you'll need more support?",
])}
<p>For retainers, also send a short check-in form every quarter. It catches changes in goals or people before they become problems. Haikuform's <a href="{A}agency-retainer-renewal-form">retainer renewal template</a> is a starting point.</p>

<h2>Keeping client information safe</h2>
<p>Onboarding forms collect contact details, files and sometimes commercial information. Treat them with care:</p>
{ul([
  "Collect only what you need for the work.",
  "Never collect passwords or full payment card numbers in a form.",
  "Limit who on your team can see responses, and remove access when people leave.",
  "Delete files you no longer need when the project ends, and say so in your privacy notice.",
  "Use two-factor sign-in on the tool that stores the answers.",
])}
<p>Haikuform has two-factor sign-in on every plan, and SAML single sign-on, SCIM and an audit log on Business. Data is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2. Haikuform itself does not yet have its own SOC 2 report.</p>

<h2>Measuring how well onboarding works</h2>
<p>A few simple numbers tell you whether your onboarding is helping or slowing things down:</p>
{table(["Measure", "How to track it", "What to aim for"], [
  ("Days from contract to completed questionnaire", "Date signed vs response date in your sheet", "Your own target, for example under 3 working days"),
  ("Share of clients who complete it without a reminder", "Count follow-up emails sent", "Rising over time"),
  ("Questions most often left blank", "Unfinished responses or blank columns", "Rewrite or remove these"),
  ("Time from contract to kickoff", "Kickoff booking date", "Your own target"),
  ("Early-project rework caused by missing information", "A short note at each project review", "Falling over time"),
], hl=-1, caption="Simple onboarding measures. Set targets from your own history; we don't publish benchmarks for these.")}
<p>Ask every few clients, in the kickoff call, which question was hardest to answer. Their answers are the fastest way to improve the form.</p>

<h2>Three services in more depth</h2>
<h3>Accountants and bookkeepers</h3>
<p>Onboarding for an accountant is mostly about documents and deadlines. Ask for the business structure, the financial year end, the accounting software in use and who keeps the books today. Ask which tax registrations the business holds and when the next filings are due, so nothing is missed in the handover from the previous adviser. Ask for read-only access to bank feeds through the software's own invitation system, never bank passwords. A professional clearance letter from the previous accountant is common in some countries; ask for their contact details and the client's consent to contact them in the same form.</p>
<h3>Consultants and coaches</h3>
<p>Here the questionnaire is about the person or team you'll work with as much as the project. Ask what prompted them to seek help now, what a good outcome looks like in their words, and what they've already tried. Ask about the people around the work: a manager who needs to see progress, a team who will be affected. For coaching, ask how they like to receive feedback and what times suit sessions. Keep the tone personal, and use logic to skip business questions for individual clients.</p>
<h3>IT and managed services</h3>
<p>IT onboarding needs an inventory. Ask how many people and devices you'll support, which systems they use (email, file storage, accounting, line-of-business apps), who holds admin rights today and who the current provider is. Ask for any recent incidents and backup arrangements. As with every service, ask for admin invitations rather than passwords, and ask who can approve changes on the client's side, because you'll need that person quickly in an emergency.</p>

<p>If you run an agency or a coaching practice, our pages on <a href="/industries/agencies">forms for marketing agencies</a> and <a href="/industries/coaches">forms for coaches</a> show the other forms each business tends to need.</p>

<h2>Ending well: offboarding</h2>
<p>The same thinking applies at the end of a project. A short offboarding form asks what went well, what could be better, whether the client would recommend you and whether you can use the work in your portfolio. It's also a reminder to hand back access and close accounts you no longer need. Haikuform's <a href="{A}agency-project-feedback-survey">project feedback survey</a> template covers most of this.</p>

<h2>Common onboarding mistakes</h2>
{ul(["<b>Starting work before onboarding is done.</b> It feels faster, but missing information causes rework later.",
     "<b>Asking the same questions twice</b>, in the intake form and again at onboarding. Carry answers forward.",
     "<b>Long open questions with no prompts.</b> Give examples of the kind of answer you want.",
     "<b>No deadline.</b> Without one, the questionnaire drifts and so does the project start.",
     "<b>Answers that live in one person's inbox.</b> Put them where the whole team can see them.",
     "<b>Collecting passwords in a form.</b> Ask for user invitations instead."])}

<h2>Onboarding many clients: a note for agencies</h2>
<p>If you onboard clients often, treat the questionnaire as a product. Keep one master version, track how long clients take to complete it, and ask each new client what was unclear. Agencies running forms for clients as well as for themselves can keep each client's forms and answers separate with workspaces. Haikuform's Agency plan includes your workspace plus 10 client workspaces, a shared brand kit, full white-label and client logins, at $119 a month billed yearly. Our <a href="/onboarding">onboarding forms page</a> shows the features in one place.</p>
'''
    faq = [
     ("What should a client onboarding questionnaire include?", "Contacts and approvers, goals and success measures, background, brand files, access to tools, communication preferences and billing details, plus questions specific to your service."),
     ("What's the difference between intake and onboarding?", "Intake comes before the sale and helps you decide whether and how to work together. Onboarding comes after the contract and collects what you need to start."),
     ("How long should an onboarding questionnaire be?", "Long enough to start the work without chasing, usually 20 to 30 questions split into short sections. Use logic so each client sees only the questions for their service."),
     ("Should I ask clients for passwords?", "No. Ask clients to invite you as a user, or share access through a password manager. Never collect passwords in a form."),
     ("Can clients upload files in the questionnaire?", "Yes. Use file upload questions for logos, brand guides and documents. Haikuform allows 10 MB per file on Free and more on paid plans."),
     ("Is there a free client onboarding template?", "Yes. Haikuform's agency client onboarding template and project brief templates are free to use on the Free plan."),
    ]
    pillar("client-onboarding-questionnaire", "Client onboarding questionnaire: 30 questions and free templates | Haikuform",
      "The questions to ask new clients after they sign, section by section, with extra questions by business, an onboarding checklist and free templates.",
      "Client onboarding questionnaire: what to ask new clients", "Everything you need to start a client project well, in one questionnaire: who's involved, goals, brand files, access, communication and billing.",
      "A client onboarding questionnaire collects what you need to start work after a client signs: contacts and approvers, goals, brand files, access to tools, communication preferences and billing details. Send it with your welcome email, set a deadline, never ask for passwords and let clients book the kickoff call as the last question.",
      body, faq, kind="Guide", related=("client-intake-questionnaire", "booking-form", "conditional-logic-forms", "quote-request-form"),
      lede_scene=figure(scene_phone_custom([
        q(1, "Who gives final approval on the work?", field("Leah Kim, Marketing Director")),
        q(2, "Upload your logo and brand guide", '<div class="opt"><span class="k">↑</span>brand-guide.pdf ✓</div>'),
        q(3, "Pick a time for your kickoff call", opts("Mon 11:00", "Tue 15:00", "Wed 10:30", pick=0)),
        done("Thanks, Leah. Your kickoff is booked", "We'll send a short agenda the day before."),
      ], "A client onboarding questionnaire on a phone: approver, file upload, kickoff booking", "An onboarding questionnaire that ends with the kickoff call booked.")))
