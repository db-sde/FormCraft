from alt import *

def build():
    head = table(["", "Google Forms", "Microsoft Forms"], [
        ("Cost", "Free with a Google account; part of Google Workspace", "Free with a Microsoft account; part of Microsoft 365"),
        ("Where answers go", "Google Sheets", "Excel"),
        ("Response limit per form", "No stated cap", "200 free personal, 1,000 paid personal, 5,000,000 work or school"),
        ("Forms per account", "No stated cap", "Up to 400"),
        ("Questions per form", "No stated cap", "Up to 200"),
        ("File uploads", "Respondents must sign in to Google; files go to the owner's Drive", "Only for forms limited to your organisation; files go to OneDrive for Business"),
        ("Branching", "Go to a section based on an answer", "Branching to a question or section"),
        ("Quizzes", "Quiz mode with answer keys and points", "Quiz mode with points and feedback"),
        ("Payments", "No, add-on only", "No"),
        ("Design", "Header image, colours and a few fonts", "Themes and background images"),
    ], hl=-1, caption=f"From Google and Microsoft help pages, checked {C}. Microsoft's limits are from its published limits page.")

    bars = scene_bars("Responses per form on a free personal account", [
        ("Google Forms", 100, "No stated cap", False), ("Microsoft Forms", 4, "200", False)],
        "Bar chart: Google Forms has no stated response cap, Microsoft Forms allows 200 responses per form on a free personal account",
        note=f"Microsoft allows 1,000 on paid personal and 5,000,000 on work or school accounts. Checked {C}. Bars are not to scale.")

    chk = scene_checklist("Which one should you use?", [
        "Your team uses Gmail and Drive: Google Forms",
        "Your team uses Outlook and Teams: Microsoft Forms",
        "Outsiders must upload files: neither works well",
        "You need to take payments: neither works",
        "You need a branded form for customers: look beyond both",
    ], "A checklist that ticks off which form tool suits which situation", cap="A quick way to decide between Google Forms and Microsoft Forms.")

    quiz = scene_phone_custom([
        q(1, "What is the capital of Australia?", opts("Sydney", "Canberra", "Melbourne", pick=1)),
        q(2, "Which planet is largest?", opts("Saturn", "Jupiter", "Neptune", pick=1)),
        done("You scored 2 of 2", "Answers reviewed. Your certificate is on its way."),
    ], "A short quiz on a phone that scores the answers at the end", "A self-marking quiz with answer review and a certificate, built in Haikuform.")

    body = f'''
<h2>The short answer</h2>
<p>Both tools are free, simple and good enough for internal forms. The right one is usually the one your organisation already uses: Google Forms if you live in Gmail, Drive and Sheets; Microsoft Forms if you live in Outlook, Teams and Excel. The differences that matter most are response limits on personal Microsoft accounts, how file uploads work, and how each one handles people outside your organisation.</p>
{figure(chk)}

<h2>Google Forms vs Microsoft Forms at a glance</h2>
{head}

<h2>Price and accounts</h2>
<p>Both tools cost nothing extra if you already have the account. Google Forms works with any free Google account and is part of every Google Workspace plan. Microsoft Forms works with a free Microsoft account and is part of Microsoft 365 for work, school and home.</p>
<p>The catch is in the account type. Microsoft's published limits allow 200 responses per form on a free personal account, 1,000 on a paid personal account and 5,000,000 on a work or school account. If you're a sole trader running a public form from a free Outlook address, that 200 cap is easy to reach. Google doesn't publish a response cap for Forms.</p>
{figure(bars)}

<h2>Building forms</h2>
<p>Both builders are simple. You add a question, pick its type and type the options. Google Forms has short answer, paragraph, multiple choice, checkboxes, dropdown, file upload, linear scale, rating, grids, date and time. Microsoft Forms has choice, text, rating, date, ranking, Likert, file upload and Net Promoter Score questions.</p>
{table(["Question type", "Google Forms", "Microsoft Forms"], [
  ("Multiple choice and checkboxes", "Yes", "Yes"),
  ("Short and long text", "Yes", "Yes"),
  ("Dropdown", "Yes", "Yes, as a choice setting"),
  ("Rating and scale", "Linear scale and rating", "Rating"),
  ("Grid or matrix", "Multiple choice and checkbox grids", "Likert"),
  ("Ranking", "No", "Yes"),
  ("Net Promoter Score", "Build with a scale", "Yes"),
  ("File upload", "Yes, respondents sign in", "Yes, inside your organisation only"),
], hl=-1, caption="Question types as listed in each tool's help pages.")}
<p>Microsoft Forms has a slight edge for surveys thanks to ranking, Likert and Net Promoter Score questions. Google Forms has the edge for data work because of its live link to Google Sheets.</p>

<h2>Branching and logic</h2>
<p>Google Forms branches by section: you split the form into sections and choose which section comes next based on a multiple-choice or dropdown answer. Microsoft Forms lets you branch from a choice question to a later question or section. Neither offers calculations, hidden fields or answer piping in the way dedicated form builders do, so complex forms such as quotes or scored assessments quickly outgrow both.</p>

<h2>File uploads: the biggest practical difference</h2>
<p>File uploads are where most people get stuck with both tools.</p>
{ul(["<b>Google Forms:</b> anyone who uploads a file must be signed in to a Google account. Files are saved to the form owner's Google Drive. The owner sets allowed file types, the maximum number of files and a maximum size per file, plus a total cap; once the cap is reached, the form stops accepting responses.",
     "<b>Microsoft Forms:</b> Microsoft's help says file upload questions are only available when the form is limited to people in your organisation. Files are saved to the author's OneDrive for Business. You can allow up to 10 files per question, with a single-file size limit of 10 MB, 100 MB or 1 GB."])}
<p>So if customers, job applicants or parents outside your organisation need to send you a file, Microsoft Forms can't take it, and Google Forms will ask them to sign in to Google first, which many people won't do. Our guide to <a href="{BASE}/google-forms-file-upload-without-sign-in">collecting files without a Google sign-in</a> explains the options.</p>

<h2>Forms for people outside your organisation</h2>
<p>This is the second big difference. Microsoft Forms can be set so anyone can respond, but then file upload questions aren't available, and free personal accounts hit the 200-response cap quickly. Google Forms lets anyone respond without signing in, unless you add a file upload question or turn on settings that need a Google sign-in, such as limiting responses to one per person.</p>
{table(["Setting", "Google Forms", "Microsoft Forms"], [
  ("Anyone can respond", "Yes, no sign-in by default", "Yes"),
  ("Only my organisation", "Limit to your Workspace domain", "Only people in my organisation"),
  ("Specific people", "Share with chosen accounts", "Specific people in my organisation"),
  ("One response per person", "Needs a Google sign-in", "Available for organisation-only forms"),
  ("File upload from the public", "Needs a Google sign-in", "Not available"),
], hl=-1, caption="Sharing settings as described in each tool's help pages.")}
<p>If most of your respondents are customers, parents, applicants or volunteers, plan around these limits from the start.</p>

<h2>Quizzes</h2>
<p>Both tools have a quiz mode. You set the correct answers and points, and the form marks itself. Teachers like both. Google Forms works closely with Google Classroom; Microsoft Forms works closely with Microsoft Teams for education. Neither offers timers, certificates or leaderboards on its own.</p>
{figure(quiz)}

<h2>Design and branding</h2>
<p>Google Forms lets you add a header image, choose a theme colour and pick from a short list of fonts. Microsoft Forms offers a set of themes and lets you upload a background image. Both look like Google or Microsoft products, and neither lets you remove that look, add custom CSS or use your own domain. For internal forms that's fine. For customer-facing forms, it can make a business look less polished.</p>

<h2>On a phone</h2>
<p>Most people now open forms on a phone. Both tools show a scrolling page that works on small screens, and Microsoft Forms has a slightly cleaner mobile layout out of the box. Neither shows one question at a time, which tends to feel shorter on a phone, and neither lets you change the layout beyond the theme. For long public forms, keep questions short, split them into sections, and put the most important ones first.</p>

<h2>Templates and getting started</h2>
<p>Google Forms has a small template gallery covering contact details, event registration, RSVPs, feedback, simple orders, job applications and quizzes. Microsoft Forms offers a set of templates and can suggest questions as you build. Both are fine for a first draft. For more specific needs, such as a parent consent form, a quote request with a calculated price or a lead qualification form, you'll usually start from scratch in either tool, or use a dedicated builder with a larger library.</p>

<h2>Responses and reporting</h2>
<p>Google Forms shows charts for each question and sends every response to a Google Sheet that updates live, which is its biggest strength. Microsoft Forms shows charts too and opens responses in Excel; with a work account, responses can sync to an Excel file in OneDrive or SharePoint. Neither offers cross-tabs, significance tests or A/B tests.</p>

<h2>Collaboration and sharing</h2>
<p>Both let you add co-editors and share a link, a QR code or an embed code. Microsoft Forms can be set so only people in your organisation, or specific people, can respond, which is useful for internal surveys. Google Forms can be limited to people in your Workspace domain, and can collect respondents' email addresses.</p>

<h2>Privacy and accessibility</h2>
<p>Both companies publish accessibility guidance for their form tools, and both store data under your Google or Microsoft agreement. If your organisation already has a data agreement with one of them, keeping forms in that same system is often the simplest choice for privacy reviews.</p>

<h2>Which one wins for each job?</h2>
{table(["Job", "Better choice", "Why"], [
  ("Staff survey in a Microsoft 365 company", "Microsoft Forms", "Organisation-only responses and Excel"),
  ("Staff survey in a Google Workspace company", "Google Forms", "Domain sign-in and Sheets"),
  ("Classroom quiz", "Either", "Match your school's platform"),
  ("Public sign-up from a free personal account", "Google Forms", "No 200-response cap"),
  ("Customers uploading files", "Neither", "Sign-in or organisation-only limits"),
  ("Order or registration with payment", "Neither", "No native payments"),
  ("Branded lead form", "Neither", "Limited design, no custom domain"),
], hl=-1, caption="Our view by job.")}

<h2>Common problems and how to fix them</h2>
{table(["Problem", "Tool", "Fix"], [
  ("Form stopped at 200 responses", "Microsoft Forms, free personal account", "Use a work or school account, or a builder with higher free limits"),
  ("File upload option is greyed out", "Microsoft Forms", "Limit the form to your organisation, or use another tool for outside uploads"),
  ("People say they can't open the form", "Google Forms", "Check that sign-in and domain limits are off for public forms"),
  ("Form stopped accepting files", "Google Forms", "The owner's upload cap or Drive storage is full; raise the cap or free space"),
  ("Answers missing from the spreadsheet", "Both", "Re-link the response sheet or Excel file and check the owner's account"),
  ("Branching skips a question", "Both", "Check each section's 'go to' setting and test every path"),
], hl=-1, caption="Common issues and the usual fix.")}

<h2>Example: a school choosing between the two</h2>
<p>Illustrative example. A school uses Microsoft 365 for staff and pupils. For a staff wellbeing survey and pupil quizzes, Microsoft Forms is the natural choice: only people in the school can respond, results open in Excel and quizzes appear in Teams.</p>
<p>The same school also runs an admissions enquiry form for parents, a summer camp sign-up with a fee, and a form where applicants send a portfolio. Microsoft Forms can't take payments or files from parents, and Google Forms would ask parents to sign in to Google for the uploads. For those public forms, a dedicated builder works better, such as Haikuform's <a href="/templates/education/school-admission-enquiry-form">school admission enquiry form</a> or <a href="/templates/education/summer-camp-registration-form">summer camp registration form</a>.</p>
<p>Many organisations end up using both: the built-in tool for internal forms, and a dedicated builder for anything public, paid or branded.</p>

<h2>Switching between Google Forms and Microsoft Forms</h2>
<p>There's no official converter between the two. To move a form, rebuild it in the other tool and export your old responses first: Google Forms responses download from Google Sheets, and Microsoft Forms responses download as an Excel file. Microsoft Forms can also import a quiz or form from a Word or PDF file with its import feature, which can save typing for long question lists.</p>

<p>If Jotform is the other tool you are weighing, our <a href="/guides/jotform-vs-google-forms">Jotform vs Google Forms</a> guide compares the two.</p>

<h2>When to use something else</h2>
<p>Google Forms and Microsoft Forms are made for quick, internal forms. Look at a dedicated form builder when:</p>
{ul(["<b>People outside your organisation must upload files</b> without signing in.",
     "<b>You need to take payments</b> for orders, fees or deposits.",
     "<b>The form represents your brand</b> to customers, so design and your own domain matter.",
     "<b>You need calculations,</b> such as quotes, totals or scores that decide what happens next.",
     "<b>You want deeper reporting</b>, such as cross-tabs, A/B tests or per-question drop-off."])}
<p>Haikuform is free for unlimited forms, with fair use up to 5,000 responses a month, all 30 question types, logic, calculations, payments and file uploads that need no sign-in. Answers can go to Google Sheets on every plan, so Google users keep their spreadsheet. See our comparisons of <a href="{BASE}/google-forms-alternatives">Google Forms alternatives</a> and <a href="{BASE}/microsoft-forms-alternatives">Microsoft Forms alternatives</a>.</p>

<h2>Google Forms, Microsoft Forms and Haikuform side by side</h2>
{hl(table(["", "Google Forms", "Microsoft Forms", "<b>Haikuform</b>"], [
  ("Free", "Yes", "Yes", "Yes, fair use 5,000 a month"),
  ("Payments", "Add-on only", "No", "Stripe, Razorpay, PayPal"),
  ("File uploads from outsiders", "Need a Google sign-in", "Not available", "No sign-in; 10, 50 or 100 MB by plan"),
  ("Calculations", "No", "No", "Yes"),
  ("One question at a time", "No", "No", "Yes, or classic page"),
  ("Custom domain", "No", "No", "From Starter"),
  ("Spreadsheet link", "Google Sheets", "Excel", "Google Sheets on every plan"),
], hl=-1, caption=f"Checked {C}."))}

<p>If you are weighing Microsoft Forms against Haikuform alone, our <a href="/compare/microsoft-forms">Haikuform vs Microsoft Forms comparison</a> goes into each difference.</p>

<h2>Our verdict</h2>
<p>Pick the one that matches your organisation's tools. Google Forms wins for public forms from a personal account and for live spreadsheet work. Microsoft Forms wins for internal surveys in Microsoft 365, with ranking, Likert and NPS questions built in. When you need payments, file uploads from outsiders, calculations or a branded look, both fall short and a dedicated builder is the better choice.</p>
'''
    faq = [
     ("Is Google Forms better than Microsoft Forms?", "Neither is better for everyone. Google Forms suits Google Workspace users and public forms from personal accounts. Microsoft Forms suits Microsoft 365 organisations and internal surveys."),
     ("What is the response limit in Microsoft Forms?", f"Microsoft's limits page, checked {C}, lists 200 responses per form on a free personal account, 1,000 on a paid personal account and 5,000,000 on a work or school account."),
     ("Can people outside my organisation upload files to Microsoft Forms?", "No. Microsoft's help says file upload questions are only available when a form is limited to people in your organisation."),
     ("Do respondents need a Google account to upload files to Google Forms?", "Yes. Anyone answering a file upload question in Google Forms must sign in to Google. Files are saved to the form owner's Drive."),
     ("Can Google Forms or Microsoft Forms take payments?", "Neither has built-in payments. Google Forms needs an add-on or a payment link; dedicated builders such as Haikuform take Stripe, Razorpay and PayPal payments."),
     ("Which is better for quizzes, Google Forms or Microsoft Forms?", "Both have self-marking quiz modes. Choose the one that matches your school's platform: Google Classroom or Microsoft Teams."),
    ]
    pillar("google-forms-vs-microsoft-forms", "Google Forms vs Microsoft Forms (2026): limits, uploads and which to use | Haikuform",
      "Google Forms vs Microsoft Forms compared on limits, file uploads, quizzes, branching, design and price, checked December 2026.",
      "Google Forms vs Microsoft Forms", "Both are free and simple. Here's where they differ on limits, file uploads, quizzes and design, and when to use something else.",
      "Use Google Forms if your organisation runs on Google Workspace or you need public forms from a personal account. Use Microsoft Forms for internal surveys in Microsoft 365. Free personal Microsoft accounts are capped at 200 responses per form, and file uploads in Microsoft Forms only work inside your organisation. For payments, outside file uploads or branded forms, neither is a good fit.",
      body, faq, kind="Comparison", items=["Google Forms", "Microsoft Forms"],
      related=("google-forms-alternatives", "microsoft-forms-alternatives", "google-forms-file-upload-without-sign-in", "google-forms-payments"),
      lede_scene=figure(chk))
