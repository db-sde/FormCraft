from common import *

def build():
    C = PRICES_CHECKED
    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Haikuform is built for forms that face customers and the public. The Free plan has unlimited forms, all 30 question types, logic, calculations, file uploads from anyone, payments through Stripe, Razorpay or PayPal with no Haikuform fee, and bookings, with fair use of 5,000 responses a month. Starter, at $15 a month billed yearly, removes the badge and adds a custom domain. Its integrations page lists Microsoft Teams alerts, Outlook calendar and contacts, and OneDrive for uploaded files.",
     "Google Forms": "Google Forms is the other free default. It allows file uploads, but respondents must sign in to a Google account to upload, and answers go to Google Sheets. It's a sideways move rather than an upgrade if you need design or payments.",
     "Jotform": "Jotform covers almost every kind of form: payments, approvals, PDFs, signatures and a large template library. Its free plan allows 5 forms and 100 submissions a month, and paid plans start at $34 a month billed yearly.",
     "Typeform": "Typeform's one-question-at-a-time forms feel far more polished than Microsoft Forms. Pricing is by response: 10 a month free, 100 on Basic at $28 a month billed yearly.",
     "Tally": "Tally's free plan has unlimited forms and submissions within fair use, and you build by typing, like a document. It's the quickest step up in design from Microsoft Forms at no cost. Pro is $24 a month billed monthly.",
     "Fillout": "Fillout has a free plan with 1,000 responses a month and unlimited seats, and connects well with Airtable, Notion and other databases. Paid plans start at $15 a month billed yearly.",
     "Cognito Forms": "Cognito Forms is strong at calculations, repeating sections and document output, which suits order forms and applications. The free plan allows 100 entries a month; Pro is $19 a month billed yearly.",
     "Zoho Forms": "Zoho Forms fits teams on Zoho CRM. The free plan allows 3 forms and 500 submissions a month for one user, and it adds approvals and offline mobile forms.",
     "SurveyMonkey": "If you mainly used Microsoft Forms for surveys and now need deeper analysis, SurveyMonkey adds cross-tabs and benchmarks, from $39 a month billed yearly on its Advantage Annual plan.",
     "Paperform": "Paperform's forms read like web pages, which suits small shops and event pages. The free plan allows 30 submissions a month; paid plans start at $49 a month billed yearly.",
    })
    lim = table(["Limit", "Microsoft Forms"], [
        ("Forms per account", "Up to 400"),
        ("Questions per form", "Up to 200"),
        ("Responses per form, free personal account", "Up to 200"),
        ("Responses per form, paid personal account", "Up to 1,000"),
        ("Responses per form, work or school account", "Up to 5,000,000"),
        ("File upload questions", "Only when only people in your organisation can respond; files go to OneDrive for Business"),
        ("Upload size", "Up to 10 files per question; 10 MB, 100 MB or 1 GB per file"),
    ], hl=-1, caption=f"From Microsoft's support pages, checked {C}.")
    cmp = table(["Tool", "Free plan", "Paid from (yearly)", "Uploads from anyone", "Payments"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month", "Yes", "Yes, 0% fee"),
        ("Microsoft Forms", "With a Microsoft account", "Included in Microsoft 365", "No, organisation only", "No"),
        ("Google Forms", "Free, no stated cap", "Free", "Google sign-in needed", "No"),
        ("Jotform", "5 forms, 100 a month", "$34 a month", "Yes", "Yes"),
        ("Typeform", "10 responses a month", "$28 a month", "Check plan", "Yes"),
        ("Tally", "Unlimited, fair use", "$24 a month monthly", "Yes", "Yes, via Stripe"),
        ("Fillout", "1,000 a month", "$15 a month", "Yes", "Yes"),
        ("Cognito Forms", "100 entries a month", "$19 a month", "Yes", "Yes"),
        ("Zoho Forms", "3 forms, 500 a month", "See Zoho", "Yes", "Yes"),
        ("SurveyMonkey", "10 questions per survey", "$39 a month", "Check plan", "Check plan"),
    ], hl=-1, caption=f"From each company's own pricing and help pages, checked {C}. Upload and payment details for rivals are as listed on their sites and may depend on plan.")
    cmp = cmp.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    bars = scene_bars("Responses a month on the free plan", [
        ("Typeform", 10, "10", False), ("Jotform", 100, "100", False), ("Cognito", 100, "100", False),
        ("Zoho Forms", 500, "500", False), ("Fillout", 1000, "1,000", False), ("Haikuform", 5000, "5,000", True)],
        "Bar chart of free plan responses a month: Typeform 10, Jotform 100, Cognito Forms 100, Zoho Forms 500, Fillout 1,000 and Haikuform 5,000 within fair use",
        note=f"Checked {C}. Haikuform's figure is fair use. Microsoft Forms limits responses per form instead; Tally and Google Forms state no monthly cap.")

    tools = "".join([
     tool(1, "Haikuform", "Best overall Microsoft Forms alternative", [("Free plan", "Unlimited forms"), ("Uploads", "From anyone"), ("Payments", "0% fee"), ("Paid from", "$15 a month yearly")],
      ["File uploads, payments and bookings from people outside your organisation", "One question at a time, or a classic page", "Logic, calculations and scoring on every plan", "Teams alerts and OneDrive for uploads listed on the integrations page"],
      ["Not part of your Microsoft 365 licence, so it's another tool to approve", "Single sign-on needs the Business plan", "Small badge on free forms"],
      "your forms face customers, applicants or the public.", us=True, link="/form-builder"),
     tool(2, "Google Forms", "Best free swap for simple forms", [("Cost", "Free"), ("Data", "Google Sheets"), ("Uploads", "Sign-in needed"), ("Design", "Basic")],
      ["Free and familiar"], ["Similar limits to Microsoft Forms", "Uploaders need a Google account"],
      "you're moving to Google Workspace anyway.", link="/compare/google-forms"),
     tool(3, "Jotform", "Best for complex business forms", [("Free plan", "5 forms, 100 a month"), ("Paid from", "$34 a month yearly"), ("Extras", "Approvals, PDFs, signatures"), ("Templates", "Very large library")],
      ["Handles almost any form", "Many payment providers"], ["Low free limits", "Busy builder"], "you need approvals or signed PDFs.", link="/compare/jotform"),
     tool(4, "Tally", "Best free step up in design", [("Free plan", "Unlimited, fair use"), ("Builder", "Doc-style"), ("Paid from", "$24 a month monthly"), ("Logic", "Yes")],
      ["Generous free plan", "Clean, modern forms"], ["Branding removal is paid"], "you want better-looking forms at no cost.", link="/compare/tally"),
     tool(5, "Typeform", "Best for polished customer forms", [("Free plan", "10 a month"), ("Paid from", "$28 a month yearly"), ("Style", "One at a time"), ("Integrations", "Many")],
      ["Beautiful forms", "Wide integrations"], ["Response caps are low"], "design matters and volume is small.", link="/compare/typeform"),
     tool(6, "Fillout", "Best for database-driven forms", [("Free plan", "1,000 a month"), ("Seats", "Unlimited"), ("Paid from", "$15 a month yearly"), ("Databases", "Airtable, Notion")],
      ["Unlimited seats free"], ["1,000 free responses a month"], "your data lives in Airtable or Notion."),
     tool(7, "Cognito Forms", "Best for calculations and documents", [("Free plan", "100 entries a month"), ("Paid from", "$19 a month yearly"), ("Strength", "Calculations"), ("Output", "Documents")],
      ["Strong calculations and repeating sections"], ["Low free allowance"], "you build order forms or applications with documents."),
     tool(8, "Zoho Forms", "Best for Zoho teams", [("Free plan", "3 forms, 500 a month"), ("Users", "1 free"), ("Extras", "Approvals, offline"), ("CRM", "Zoho")],
      ["Fits Zoho well"], ["Only 3 free forms"], "you already use Zoho."),
     tool(9, "SurveyMonkey", "Best for research surveys", [("Free plan", "10 questions per survey"), ("Paid from", "$39 a month yearly"), ("Analysis", "Cross-tabs"), ("Extra responses", "$0.15 each")],
      ["Deep survey analysis"], ["Expensive for occasional use"], "your Microsoft Forms were mostly research surveys.", link=f"{BASE}/surveymonkey-alternatives"),
     tool(10, "Paperform", "Best for forms that read like web pages", [("Free plan", "30 a month"), ("Paid from", "$49 a month yearly"), ("Style", "Page or one at a time"), ("Trial", "7 days")],
      ["Mix text, images and questions"], ["Pricier than most"], "your form is a small sales or event page."),
    ])

    upload = scene_phone_custom([
        q(1, "Upload your CV", '<div class="opt"><span class="k">↑</span>cv-aisha-r.pdf ✓</div>'),
        q(2, "Which role are you applying for?", opts("Store manager", "Sales associate", "Warehouse", pick=1)),
        q(3, "When could you start?", field("1 February")),
        done("Application sent", "No account or sign-in needed to apply."),
    ], "A job application on a phone: CV upload, role choice and start date, with no sign-in", "An application anyone can fill in, with a file upload and no sign-in.")
    route = scene_route("Job application", [("Name", "Aisha R."), ("Role", "Sales associate"), ("CV", "1 file"), ("Start", "1 Feb")],
        [("chat", "Microsoft Teams", "Alert in #hiring"), ("upload", "OneDrive", "CV saved to folder"), ("plug", "Webhook", "Sent to your HR system")],
        cap="Answers can still reach the Microsoft tools your team uses: a Teams alert, files in OneDrive, and a webhook to anything else.")
    embed = scene_site_embed("inline", cap="Embed the form on your website, so it sits on your own page instead of a Microsoft link.", head="Apply to join our team", q1="Which role interests you?", o=("Store manager", "Sales associate", "Warehouse"))

    body = f'''
<h2>Why look for a Microsoft Forms alternative?</h2>
<p>Microsoft Forms is a good tool for what it was designed for: quick quizzes, polls and internal surveys inside an organisation that already uses Microsoft 365. It's simple, it's already paid for, and answers land in Excel. People start looking elsewhere when their forms move outside the organisation, to customers, applicants, parents or the public. That's where its limits show:</p>
{ul(["<b>File uploads only work for internal respondents.</b> Microsoft's own help page says file upload questions are available only when just people in your organisation can respond. A public job application with a CV upload isn't possible.",
     "<b>Low response limits on personal accounts.</b> Free personal accounts are limited to 200 responses per form, and paid personal accounts to 1,000.",
     "<b>No payments.</b> You can't take a deposit, fee or order payment in the form.",
     "<b>No bookings.</b> People can't pick a time slot as part of the form.",
     "<b>Limited branding.</b> Forms carry Microsoft's look and address, with a small set of themes and no custom domain.",
     "<b>Basic logic.</b> Branching exists, but calculations, scoring beyond quizzes and complex conditions are limited."])}
<p>If your forms are internal and simple, none of this matters and you should keep using it. If they face the outside world, a dedicated form builder will do more.</p>

<h2>Microsoft Forms limits, at a glance</h2>
{lim}

<h2>Microsoft Forms alternatives compared</h2>
{cmp}
{figure(bars)}

<h2>Microsoft Forms and Haikuform side by side</h2>
{table(["", "Microsoft Forms", "Haikuform"], [
  ("Cost", "Included with Microsoft 365", "Free plan; Starter $15 a month billed yearly"),
  ("Who can answer", "Anyone, or only your organisation", "Anyone; single sign-on restrictions on Business"),
  ("File uploads", "Only from people in your organisation", "From anyone, on every plan"),
  ("Responses", "200 per form on free personal accounts; up to 5,000,000 on work accounts", "Fair use of 5,000 a month on Free, 10,000 on Starter"),
  ("Payments", "No", "Stripe, Razorpay and PayPal, 0% Haikuform fee"),
  ("Bookings", "No", "Yes, every plan"),
  ("Question types", "Core types plus quiz features", "30 types, including NPS, matrix, ranking and file upload"),
  ("Design", "Themes and a header image", "66 themes, 1,959 fonts, custom CSS"),
  ("Your own domain", "No", "From Starter"),
  ("Answers go to", "Excel", "Sheets, Slack and webhooks on every plan; Teams, OneDrive and more listed"),
], hl=-1, caption=f"Microsoft details from its support pages; Haikuform from its pricing page. Checked {C}.")}

<p>For a full feature-by-feature look, see our <a href="/compare/microsoft-forms">Haikuform vs Microsoft Forms comparison</a>.</p>

<h2>Four forms people often move</h2>
<p>These are common situations rather than stories about named customers.</p>
<h3>A job application</h3>
<p>Say a shop chain uses Microsoft Forms for staff surveys and wants applicants to upload a CV. Applicants aren't in the organisation, so the upload question isn't available. Moving the application form to a builder that accepts uploads from anyone solves it, while staff surveys stay in Microsoft Forms.</p>
<h3>A paid workshop sign-up</h3>
<p>A training team that takes sign-ups in Microsoft Forms has to send a separate payment link afterwards and chase anyone who forgets. A form that takes the fee as the last step means a sign-up isn't complete until it's paid.</p>
<h3>A customer feedback survey</h3>
<p>A plain page of questions can feel long on a phone. Showing one question at a time, skipping questions that don't apply and adding your logo and colours makes the same survey feel shorter and more trustworthy.</p>
<h3>A booking request</h3>
<p>A clinic that collects appointment requests in Microsoft Forms has to phone people back to agree a time. A form with a booking question lets people pick a free slot themselves, with their details attached.</p>

<h2>How we chose these tools</h2>
<p>We read each tool's own pricing and help pages, built a sample form in the ones with free plans, and compared them on the things people most often say Microsoft Forms can't do:</p>
{ol(["<b>Forms for people outside your organisation,</b> including file uploads without a sign-in.",
     "<b>Free plan limits</b> on forms and responses.",
     "<b>Payments and bookings</b> inside the form.",
     "<b>Design and branding:</b> themes, fonts, your logo and your own domain.",
     "<b>Logic and calculations.</b>",
     "<b>Where answers go,</b> including Microsoft tools such as Teams and OneDrive."])}
<p>Haikuform is our own product. We list it first because it was built for exactly these jobs, and we've said plainly where it falls short.</p>

<h2>The best Microsoft Forms alternatives in detail</h2>
{tools}

<h2>Collecting files from people outside your organisation</h2>
<p>The most common reason people outgrow Microsoft Forms is a file upload: a CV, a photo of damage for a claim, a signed document, a portfolio. With Microsoft Forms, the respondent has to be in your organisation. With a dedicated form builder, anyone can upload without signing in.</p>
{figure(upload)}
<p>In Haikuform, file upload questions work on every plan, with files up to 10 MB each on Free, 50 MB on Starter and 100 MB on Pro and above. Files can be sent on to Google Drive, Dropbox, OneDrive, Box or your own storage, as listed on the integrations page. Our <a href="/templates/hr-recruiting/job-application-form">job application template</a> is a ready starting point.</p>

<h2>Keeping your Microsoft tools in the loop</h2>
<p>Leaving Microsoft Forms doesn't mean leaving Microsoft 365. What changes is where the form lives, not where the answers end up:</p>
{ul(["<b>Teams alerts:</b> Haikuform's integrations page lists alerts in a Microsoft Teams channel.",
     "<b>OneDrive:</b> uploaded files can be saved to OneDrive, as listed on the integrations page.",
     "<b>Outlook calendar and contacts:</b> listed under the Microsoft 365 integration.",
     "<b>Power Automate and other systems:</b> send answers by webhook to any tool that can receive one. Power Automate can receive webhooks with its HTTP request trigger, which Microsoft treats as a premium connector, so check your licence.",
     "<b>Excel:</b> export responses to Excel or CSV at any time, or send them to Google Sheets on every plan."])}
{figure(route)}

<h2>What you give up by leaving</h2>
<p>Be clear about the trade before you switch:</p>
{ul(["<b>It's already paid for.</b> A new tool is a new line in the budget, even if a free plan covers you.",
     "<b>Sign-in with work accounts.</b> Microsoft Forms can restrict answers to your organisation and record who answered. Other tools need single sign-on to do the same, which in Haikuform means the Business plan with SAML single sign-on and SCIM.",
     "<b>Approval by IT.</b> Many organisations require new tools to be reviewed. Allow time for it, and have the provider's security and privacy pages ready.",
     "<b>Live Excel workbooks.</b> Forms linked to an Excel workbook update it as answers arrive; elsewhere you'll use an export, Google Sheets or an integration."])}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Job applications with CV upload", "Haikuform, Jotform", "Uploads from anyone, no sign-in"),
  ("Event registration with payment", "Haikuform, Jotform, Tally", "Take the fee in the form"),
  ("Customer feedback and NPS", "Haikuform, Typeform", "Friendly one-question style and logic"),
  ("Quizzes for training", "Microsoft Forms, Haikuform", "Microsoft Forms is fine internally; Haikuform adds scoring, logic and branding"),
  ("Order forms with totals", "Haikuform, Cognito Forms", "Calculations and payments"),
  ("Appointment requests", "Haikuform", "Bookings built into the form"),
  ("Internal staff surveys", "Microsoft Forms", "Already approved and tied to work accounts"),
  ("Applications with signed PDFs", "Jotform", "PDF and signature features"),
], hl=-1, caption="Our suggestions by job.")}
{figure(embed)}

<h2>Quizzes: a note for schools and trainers</h2>
<p>Microsoft Forms quizzes are popular in schools and workplace training because they mark answers automatically and work with Teams. For internal quizzes, that's hard to beat. Look elsewhere when you need quizzes for the public, such as a lead-generation quiz on your website, a personality quiz or a skills test for job applicants. Haikuform's <a href="/quiz-maker">quiz maker</a> adds scoring, results pages based on the score, logic and your own branding, and there are templates such as an <a href="/templates/hr-recruiting/excel-skills-assessment-quiz">Excel skills test</a>.</p>

<h2>Design and branding</h2>
<p>A form is often the first thing a customer or applicant sees from you. Microsoft Forms offers a set of themes and the option to add an image, which is fine for colleagues but looks generic to the public. Haikuform includes 66 themes, 1,959 fonts and custom CSS, and from Starter you can remove the badge and use your own domain. Agencies can use full white-label on the Agency plan.</p>

<h2>How to move your forms</h2>
{ol(["<b>Export your responses</b> from Microsoft Forms to Excel before you change anything.",
     "<b>Decide which forms move.</b> Keep internal quizzes and staff surveys where they are if they work.",
     "<b>Rebuild the forms that face the public,</b> starting from a template. Plan to recreate the questions in the new tool, and use the move to cut any you don't need.",
     "<b>Add what you couldn't do before:</b> uploads from anyone, payments, bookings, your branding.",
     "<b>Connect answers</b> to Teams, OneDrive, Google Sheets or a webhook.",
     "<b>Test on a phone and a laptop,</b> then replace old links on your website and in emails."])}

<h2>Security and compliance</h2>
<p>Microsoft Forms benefits from your organisation's Microsoft 365 agreements. If you move forms elsewhere, check where data is stored, who can see it and whether the provider signs a data processing agreement. Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform does not yet have its own SOC 2 report. Every plan has two-factor sign-in, and Business adds SAML single sign-on, SCIM and an audit log. Our <a href="/security">security page</a> has details.</p>

<h2>When to keep Microsoft Forms</h2>
<p>Keep it for internal surveys, polls and training quizzes where everyone has a work account, where you need to know who answered, and where answers going into Excel is all you need. Many organisations do both: Microsoft Forms for staff, and a dedicated form builder for customers and the public.</p>

<h2>Our verdict</h2>
<p>Microsoft Forms is the right tool inside your organisation and the wrong one outside it. For forms that face customers, applicants or the public, Haikuform gives you uploads from anyone, payments, bookings, logic and your own branding on a free plan, while still alerting Teams and saving files to OneDrive. Tally is a good free step up for simple forms, and Jotform suits complex business forms with approvals and PDFs.</p>
'''
    faq = [
     ("What is the best alternative to Microsoft Forms?", "For forms that face customers or the public, Haikuform, because it allows file uploads from anyone, payments and bookings on its free plan. Tally is a good free choice for simple forms, and Jotform for complex business forms."),
     ("Can people outside my organisation upload files in Microsoft Forms?", "No. Microsoft's help page says file upload questions are available only when just people in your organisation can respond."),
     ("How many responses can Microsoft Forms collect?", f"From Microsoft's support pages, checked {C}: up to 200 per form on free personal accounts, 1,000 on paid personal accounts and 5,000,000 on work or school accounts."),
     ("Can Microsoft Forms take payments?", "No. You'd need a separate payment link. Form builders such as Haikuform, Jotform and Tally take payments inside the form."),
     ("Can I keep sending answers to Microsoft Teams?", "Yes. Haikuform's integrations page lists Microsoft Teams alerts, OneDrive for files and Outlook calendar and contacts, and webhooks can reach Power Automate."),
     ("Is there a free alternative to Microsoft Forms?", "Yes. Haikuform, Tally and Google Forms all have free plans, and Haikuform's includes uploads, payments and bookings."),
    ]
    pillar("microsoft-forms-alternatives", "10 best Microsoft Forms alternatives in 2026 (free and paid) | Haikuform",
      "Microsoft Forms alternatives for forms that face customers and the public: file uploads from anyone, payments, bookings and branding, with prices checked December 2026.",
      "The best Microsoft Forms alternatives in 2026", "Microsoft Forms is great inside your organisation. Here are the best tools for forms that go to customers, applicants and the public.",
      "The best Microsoft Forms alternative for public-facing forms is Haikuform, which allows file uploads from anyone, payments and bookings on its free plan and still sends alerts to Teams and files to OneDrive. Tally is a good free choice for simple forms, and Jotform suits complex business forms. Keep Microsoft Forms for internal surveys and quizzes.",
      body, faq, kind="Comparison", items=["Haikuform", "Google Forms", "Jotform", "Tally", "Typeform", "Fillout", "Cognito Forms", "Zoho Forms", "SurveyMonkey", "Paperform"],
      related=("google-forms-alternatives", "surveymonkey-alternatives", "best-free-form-builders", "typeform-vs-jotform-vs-google-forms"),
      lede_scene=figure(scene_split(cap="A plain page form next to a one-question-at-a-time form with your own branding.")))
