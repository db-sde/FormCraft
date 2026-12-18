from vcommon import *

def build():
    vol = scene_bars("Monthly cost at 1,500 responses a month", [
        ("Google Forms", 0, "$0", False), ("Haikuform Free", 0, "$0", True), ("Jotform Silver", 39, "$39 yearly", False)],
        "Bar chart of monthly cost at 1,500 responses a month: Google Forms free, Haikuform free, Jotform Silver $39 billed yearly",
        note=f"Checked {C}. Jotform Bronze allows 1,000 submissions a month, so 1,500 needs Silver (2,500). Google Forms states no response cap. Haikuform's free plan has fair use of 5,000 a month.")

    order = scene_phone_custom([
        q(1, "Which T-shirt size?", opts("S", "M", "L", "XL", pick=2)),
        q(2, "How many?", field("2")),
        q(3, "Total", '<div class="field" style="font-size:24px;font-weight:700">$44.00</div>'),
        done("Order paid", "Your receipt is on its way."),
    ], "A club T-shirt order form on a phone that calculates a total and takes payment",
       cap="An order form that adds up a total and takes payment. Jotform does this natively; Google Forms needs an add-on or a link to another checkout.")

    need = scene_checklist("Does your form need any of these?", [
        "Payments or an order total",
        "Uploads from people without Google accounts",
        "Questions that depend on several earlier answers",
        "Your own branding instead of Google's",
        "More than 100 responses a month on a free plan"],
        "A checklist of five needs that decide between Jotform and Google Forms",
        cap="Tick none and Google Forms will do. Tick the first four and Jotform fits. Tick the last one too and look at the third option below.")

    side = table(["", "Jotform", "Google Forms"], [
        ("Price", "Free plan; paid from $34 a month yearly", "Free with a Google account"),
        ("Free limits", "5 forms, 100 submissions a month, 100 MB", "No stated cap on forms or responses"),
        ("Templates", "Very large library", "A small set of starters"),
        ("Logic", "Conditional logic on any field", "Go to a section based on a multiple-choice or dropdown answer"),
        ("Calculations", "Yes", "Quiz scores only"),
        ("Payments", "Many gateways; 10 payment submissions free", "No, add-ons or external links"),
        ("File uploads", "Yes, no sign-in needed", "Respondents must sign in to Google"),
        ("Design", "Themes, custom CSS, branding off on paid plans", "Colour, font and header image"),
        ("Responses go to", "Jotform Tables, Sheets and 100+ integrations", "Google Sheets, built in"),
        ("Close or limit a form", "Yes", "Yes, native limits and close dates since February 2026"),
        ("HIPAA", "Gold, $99 a month yearly", "No"),
        ("Collaboration", "Team features on paid plans", "Add editors like a Google Doc"),
    ], caption=f"From Jotform's pricing page and Google's help and announcements, checked {C}.")

    body = f'''
<h2>The short answer</h2>
<p>Use Google Forms for internal surveys, sign-ups and class quizzes where everyone has a Google account and you don't need payments or polish. It costs nothing, has no stated response limit and drops everything into Google Sheets. Use Jotform when the form faces customers: it takes payments, accepts uploads without a sign-in, has far more templates and lets you remove branding. Its free plan is tight, though: 5 forms and 100 submissions a month.</p>

<h2>Side by side</h2>
{side}

<h2>What each one costs</h2>
<p>Google Forms is free with any Google account, and Google Workspace plans add admin controls rather than form limits. Jotform's plans are priced by forms and submissions:</p>
{table(["Jotform plan", "Billed yearly", "Monthly", "Forms", "Submissions a month"], [
  ("Starter", "$0", "$0", "5", "100"),
  ("Bronze", "$34", "$39", "25", "1,000"),
  ("Silver", "$39", "$49", "50", "2,500"),
  ("Gold", "$99", "$129", "100", "10,000"),
], caption=f"From Jotform's own pricing page, checked {C}. Gold includes HIPAA features.")}
<p>At 1,500 responses a month, Google Forms is still free and Jotform needs Silver at $39 a month billed yearly, because Bronze stops at 1,000. Count forms too: a team with 30 active forms also needs Silver, even at low volume.</p>
{figure(vol)}

<h2>Building a form</h2>
<p>Google Forms is the faster tool for a plain form. You type questions in a list, choose a type and you're done; most people need no help. Jotform's drag-and-drop builder has many more field types and widgets (appointment slots, signature, product lists, calculations), which means more to learn and more to do. Templates close the gap: for an order form, a booking form or a job application, starting from a Jotform template is often quicker than building in Google Forms from scratch.</p>

<h2>Logic and calculations</h2>
<p>Google Forms branches by section: if someone picks "Yes", send them to section 3. It works for simple paths and gets awkward beyond a few branches, because it only branches on multiple-choice and dropdown answers. Jotform lets you show or hide individual fields, skip pages, change the thank-you message and calculate totals from any answers. For a form whose questions depend on several earlier answers, Jotform is in a different league.</p>

<h2>File uploads and the sign-in problem</h2>
<p>Google Forms requires respondents to sign in to a Google account before they can upload a file, and files go to the form owner's Google Drive. Inside a school or company on Google Workspace that's fine. For customers, applicants or parents without Google accounts, it stops the form. Jotform accepts uploads from anyone, within your plan's storage (100 MB on the free plan).</p>

<h2>Payments and orders</h2>
<p>Google Forms has no built-in payments. You can link to a checkout or use a third-party add-on, but the payment isn't tied to the response. Jotform connects to many gateways and adds product lists and totals, though the free plan allows only 10 payment submissions a month, which is a test allowance rather than a working limit.</p>
<p>The practical test is what happens after someone pays. With a payment tied to the response, the order, the amount and the receipt sit together, so nobody has to match a bank line to a form row by hand. With a link out to a separate checkout, someone does that matching every week, and refunds or missing details turn into email threads. If payments are occasional, the link works; if they are the reason the form exists, keep the payment inside the form.</p>
{figure(order)}

<h2>Where the responses go</h2>
<p>Google Forms writes each response into a Google Sheet as it arrives, with no setup. If your team lives in Sheets, that's hard to beat. Jotform stores responses in Jotform Tables and can send them to Google Sheets, CRMs, email tools and storage services through its integrations. More options, more setup.</p>
<p>Think about who reads the responses and where they already work. A school office or a small team that sorts and filters in a spreadsheet loses nothing with Google Forms. A sales or support team that works in a CRM or a help desk wants each response to land there as a record, with the right owner, and that's where Jotform's integrations, or a webhook, earn their setup time. Test the path with one real response before launch, because a field that maps wrongly fails without warning.</p>

<h2>Schools and quizzes</h2>
<p>For teachers on Google Workspace for Education, Google Forms is the natural choice: quiz mode with answer keys and auto-grading, results in Sheets, sign-in that identifies students, and nothing to buy. Jotform has quiz features and education templates, but most schools already have Google Forms paid for through Workspace.</p>
<p>The case for Jotform in a school is the forms that face parents rather than students: trip consent, club sign-ups with a fee, uniform orders and applications. Parents may not have a school account, may need to sign, and may need to pay. A common split is Google Forms for classroom quizzes and a separate builder for anything that goes home, as long as someone checks what the school's data policy says about each tool.</p>

<h2>Business and customer-facing forms</h2>
<p>When a form represents your business, Jotform's advantages add up: your branding instead of Google's, uploads without sign-in, payments, e-signatures, conditional logic and approval flows. The cost is the plan price, and the free plan won't last long for a business taking real orders.</p>

<h2>Cost at three sizes</h2>
{table(["Your volume", "Google Forms", "Jotform", "Haikuform"], [
  ("3 forms, 80 responses a month", "$0", "$0 (Starter)", "$0"),
  ("20 forms, 800 a month", "$0", "$34 a month yearly (Bronze)", "$0"),
  ("60 forms, 4,000 a month", "$0", "$99 a month yearly (Gold)", "$0, within fair use"),
], caption=f"Plan needed at each size, from each pricing page, checked {C}. Badge removal and extra seats can change the Haikuform and Jotform figures.")}
<p>Google Forms wins every row on price, which is why it's the default for so many teams. The question is whether what it lacks costs you more than a plan would: lost orders because there's no payment step, applicants who can't upload without a Google account, or staff time spent tidying responses that logic would have kept clean.</p>

<h2>Teams, permissions and privacy</h2>
<p>Google Forms shares like a Google Doc: add editors, and in Workspace, restrict a form to people in your organisation. Admins control it alongside the rest of Workspace. Jotform's paid plans add team workspaces, roles and, on Gold, HIPAA features for health data. If a form collects sensitive personal data, check each tool's data location and your organisation's rules before choosing; Google Workspace customers may already have an agreement that covers Forms.</p>

<h2>What respondents notice</h2>
<p>People filling in a form care about three things: it works on a phone, it doesn't ask for a login, and it looks like it belongs to you. Google Forms is reliable on phones but looks like Google and asks for sign-in on uploads. Jotform looks like your brand on paid plans and offers card-style layouts with one question per screen. Test the finished form on your own phone, on a slow connection, before sending it out.</p>

<h2>Which to choose</h2>
{ul(["<b>Choose Google Forms</b> for internal surveys, class quizzes, team sign-ups and anything where respondents have Google accounts and no payment is involved.",
     "<b>Choose Jotform</b> for customer orders, bookings, applications with uploads, and forms that need logic beyond simple sections, if 25 forms and 1,000 submissions on Bronze fit your volume.",
     "<b>Choose neither</b> if you need customer-facing features at Google Forms' price."])}

<h2>A third option</h2>
<p>Haikuform sits between the two. Like Google Forms, the free plan is generous: unlimited forms with fair use of 5,000 responses a month. Like Jotform, it has conditional logic, calculations, payments with no platform fee, uploads without sign-in and bookings, all on the free plan. It has fewer templates than Jotform (900+) and doesn't offer HIPAA, so it isn't a fit for health data. Haikuform is our product.</p>
{hl(table(["", "Google Forms", "Jotform", "Haikuform"], [
  ("Free plan", "No stated cap", "5 forms, 100 a month", "Unlimited forms, 5,000 a month fair use"),
  ("Payments", "No", "Yes, 10 free", "Yes, 0% platform fee"),
  ("Uploads without sign-in", "No", "Yes", "Yes, 10 MB per file free"),
  ("Logic", "By section", "Full", "Full, with a visual flow map"),
  ("Remove branding", "No", "Paid plans", "$15 a month yearly"),
], hl=-1, caption=f"From each company's pages, checked {C}."))}

<h2>Switching from one to the other</h2>
<p>Neither tool imports the other's forms in one click, though Jotform offers a Google Forms import (check its current steps), and Haikuform can import from Google Forms (new). Export responses as CSV or keep the Google Sheet, rebuild or import the form, re-create logic and test every path, then swap links.</p>
'''
    faq = [
     ("Is Jotform better than Google Forms?", "For customer-facing forms with payments, uploads and logic, yes. For free internal surveys and class quizzes, Google Forms is simpler and costs nothing."),
     ("Is Google Forms free?", "Yes, with a Google account, and Google states no limit on forms or responses."),
     ("How many submissions does Jotform's free plan allow?", f"100 a month across up to 5 forms, with 100 MB of storage and 10 payment submissions, per its pricing page checked {C}."),
     ("Can Google Forms take payments?", "Not natively. You can link to a checkout or use a third-party add-on."),
     ("Why do Google Forms uploads need a sign-in?", "Uploaded files go to the owner's Google Drive, so Google requires respondents to sign in to a Google account to upload."),
     ("Can Google Forms close automatically?", "Yes. Google added native response limits and close dates in February 2026."),
     ("Is there a free tool with Jotform's features?", "Haikuform's free plan includes logic, calculations, payments with no platform fee and uploads without sign-in, with fair use of 5,000 responses a month."),
    ]
    ypage(f"{BASE}/jotform-vs-google-forms", G, "Jotform vs Google Forms (2026): Free Limits, Payments, Uploads and Logic | Haikuform",
      "Jotform vs Google Forms compared on price, free limits, logic, file uploads, payments, templates and where responses go, with which to choose for school, team and business forms, checked December 2026.",
      "Jotform vs Google Forms: which should you use?", "Free and simple against powerful and priced by submission. Here's where each one wins.",
      "Choose Google Forms for free internal surveys and quizzes where respondents have Google accounts: it has no stated response cap and writes to Google Sheets. Choose Jotform for customer-facing forms that need payments, uploads without sign-in and full logic, but expect to pay, since its free plan allows 5 forms and 100 submissions a month. Bronze is $34 a month billed yearly.",
      body, faq, "Comparison", related=("typeform-vs-jotform-vs-google-forms", f"{BASE}/typeform-vs-jotform", "google-forms-vs-microsoft-forms", f"{BASE}/typeform-vs-google-forms"),
      lede_scene=figure(need), items=["Jotform", "Google Forms", "Haikuform"])
