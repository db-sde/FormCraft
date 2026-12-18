from zcommon import *

def build():
    ap = table(["AidaForm plan", "Yearly billing", "Monthly billing", "Responses", "Adds"], [
        ("Free", "$0", "$0", "100 a month", "Unlimited forms; results shown in real time for 1 hour"),
        ("Starter", "$12 a month", "$15 a month", "1,000 a month", "Logic jumps"),
        ("Expert", "$24 a month", "$30 a month", "5,000 a month", "File uploads, e-signatures, logo removal"),
        ("Ultimate", "$40 a month", "$50 a month", "10,000 a month", "Highest limits"),
    ], hl=-1, caption=f"From AidaForm's pricing page, checked {C}. A sale price was shown until 9 January 2027; we use the regular prices.")

    upload = scene_phone_custom([
        q(1, "Which role are you applying for?", opts("Barista", "Shift lead", "Kitchen", pick=0)),
        q(2, "Upload your CV", '<div class="field">cv_maria.pdf (212 KB)</div>'),
        q(3, "Sign to confirm your details are true", '<div class="field" style="font-style:italic">signed</div>'),
        done("Application sent", "We'll reply within 3 working days."),
    ], "A job application on a phone with a role choice, a CV upload and a signature",
       cap="A job application with a CV upload and a signature. On AidaForm both need Expert; on Haikuform both are on the free plan.")

    bars = scene_bars("Yearly cost for logic, uploads and no logo", [
        ("Haikuform Starter", 180, "$180", True), ("Formester Personal", 144, "$144 (no seats)", False),
        ("AidaForm Expert", 288, "$288", False), ("Typeform Plus", 672, "$672", False)],
        "Bar chart of yearly cost for a plan with logic, file uploads and no tool logo: Haikuform Starter $180, Formester Personal $144, AidaForm Expert $288, Typeform Plus $672",
        note=f"Billed yearly, list prices checked {C}. Haikuform's free plan already has logic and uploads; Starter removes the badge. Formester Personal has no team seats.")

    cmp = hl(table(["Tool", "Free plan", "Logic free?", "Uploads free?", "Paid from (yearly)"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Yes", "Yes", "$15 a month"),
        ("Formester", "Unlimited responses", "No", "Yes, 100 MB", "$12 a month"),
        ("Tally", "Unlimited, fair use", "Yes", "Yes, 10 MB per file", "$24 a month (monthly)"),
        ("Jotform", "5 forms, 100 a month", "Yes", "Yes", "$34 a month"),
        ("Typeform", "10 a month", "Yes", "Paid plans", "$28 a month"),
        ("Google Forms", "Free", "Section jumps", "Needs Google sign-in", "Free"),
        ("Paperform", "30 a month", "Yes", "Yes", "$49 a month"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    tools = "".join([
     hk(1, "Best AidaForm alternative for most small businesses", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Logic", "Free"), ("Uploads", "Free, 1 GB storage")],
      ["Logic, uploads, signatures, payments and bookings on the free plan", "Results always available, with filters and saved views", "Badge removal and custom domain on Starter", "Drop-off per question"],
      ["Paid plans start higher than AidaForm Starter", "No fillable PDFs", "Fewer question templates than the biggest builders"],
      "you've hit AidaForm's free limits and want logic and uploads without paying for Expert.",
      "Haikuform covers the three things AidaForm keeps for paid plans (logic jumps, file uploads and signatures) on its free plan, and its results stay visible instead of disappearing after an hour. You pay only when you want the badge gone or need more responses."),
     card(2, "Formester", about="Formester is the obvious move if AidaForm's 100 responses a month is your only problem, because its free plan lists unlimited responses. Logic still needs a paid plan, so it swaps one limit for another.",
          verdict="your forms are simple, you need lots of free responses and you can live without logic."),
     card(3, "Tally", about="Tally gives you logic and uploads free, like Haikuform, and builds forms by typing. Files are capped at 10 MB each on the free plan, which is fine for CVs but tight for videos or large photos.",
          verdict="you want a generous free plan for text forms and CV uploads."),
     card(4, "Jotform", about="Jotform has logic and uploads free too, but its free plan stops at 5 forms and 100 submissions a month, which is no more room than AidaForm gives you. Its strength is the template library.",
          verdict="you want a ready template for almost any form and only need a few of them."),
     card(5, "Typeform", about="Typeform is the most polished of these, but uploads sit on paid plans and the free plan allows 10 responses a month. For an AidaForm user it costs more, not less.",
          verdict="the look of the form matters more than the price and your volume is low."),
     card(6, "Google Forms", about="Google Forms is free with no response cap, which beats AidaForm's free plan on volume. File uploads need every applicant to sign in to Google, which puts many people off a job application.",
          verdict="the form is internal and everyone filling it in has a Google account."),
     card(7, "Paperform", about="Paperform suits AidaForm users who build order forms, because it combines payments, calculations and a page-like design. The free plan allows 30 submissions a month and paid plans start at $49, so it's a step up in price.",
          verdict="you sell through your form and want it to double as a product page."),
    ])

    body = f'''
<h2>Why people look for an AidaForm alternative</h2>
<p>AidaForm is a hosted builder for forms, surveys, quizzes and order forms, with a clean editor and simple pricing. It's a fair choice for small jobs. People look for alternatives once their forms grow, mostly for these reasons:</p>
{ul(["<b>The free plan shows results for an hour.</b> AidaForm's pricing page says free accounts see results in real time for one hour only.",
     "<b>100 responses a month is tight.</b> A single newsletter or social post can use that up.",
     "<b>Logic needs Starter.</b> Even simple skips cost $12 a month billed yearly.",
     "<b>Uploads and signatures need Expert.</b> A job application with a CV is a $24-a-month form.",
     "<b>The logo stays until Expert.</b> Removing AidaForm branding also needs Expert."])}
{figure(bars)}

<h2>AidaForm pricing</h2>
{ap}
<p>AidaForm's plans are clear, and the yearly prices are modest. The issue is which features sit where. Most real business forms need at least one of logic, file uploads or a clean brand. On AidaForm, that usually means Expert. Compare that with builders that put those features on the free plan.</p>

<h2>AidaForm alternatives compared</h2>
{cmp}

{how_chosen("AidaForm", ["<b>Free plan limits</b>: responses, results access and branding.",
     "<b>Logic and uploads</b> and which plan includes them.",
     "<b>Price for a clean, branded form.</b>",
     "<b>Results tools</b>: filters, exports and team access.",
     "<b>Payments and bookings</b> if you sell or schedule."])}
{figure(upload)}

<h2>The best AidaForm alternatives in detail</h2>
{tools}

<h2>Feature check against AidaForm Expert</h2>
{table(["AidaForm Expert feature", "Haikuform", "Haikuform plan"], [
  ("Logic jumps", "Show, skip and jump on any answer", "Free"),
  ("File uploads", "File upload question", "Free"),
  ("E-signatures", "Signature question", "Free"),
  ("Logo removal", "Badge removal", "Starter"),
  ("5,000 responses a month", "Fair use 5,000 a month", "Free"),
  ("Payments", "Stripe, Razorpay, PayPal, 0% Haikuform fee", "Free"),
], hl=-1, caption=f"From AidaForm's pricing page and Haikuform's features page, checked {C}.")}
<p>In money terms, AidaForm Expert is $288 a year. Everything in the table except logo removal is free on Haikuform, and Starter, which removes the badge, is $180 a year. If you keep AidaForm's logo, you can run the same forms for nothing.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Job applications with CV upload", "Haikuform or Tally", "Uploads on the free plan"),
  ("Unlimited free responses for simple forms", "Formester", "Unlimited responses free"),
  ("Order forms with payment", "Haikuform or Paperform", "Payments in the form"),
  ("Quick internal polls", "Google Forms", "Free and familiar"),
  ("Brand-led surveys", "Typeform", "Polished design"),
], hl=-1, caption="Our suggestions by job.")}
<p>If you use AidaForm for one job only, pick the tool from that row and stop there. If you run several kinds of form, choose the tool that covers your most demanding one, usually the form with uploads or payments, and build the simpler forms there too.</p>

{team_advice([
  ("Small businesses", "Pick a plan by the one feature you can't do without. For most AidaForm users that's uploads or logic, and Haikuform, Tally and Jotform include both free. Then check the response cap against a busy month, not an average one."),
  ("Teachers and trainers", "If you run quizzes, check scoring is on the free plan. It is on Haikuform and Formester. Also check how long results stay visible, since AidaForm's free plan shows them for an hour."),
  ("Teams", "Look at who can see results. A shared results table with comments saves forwarding emails, and on AidaForm's lower plans one person usually ends up exporting spreadsheets for everyone else."),
])}

{privacy("If you collect CVs, decide how long you keep them, tell applicants on the form, and delete the rest. A CV holds a home address, a phone number and a work history, so treat it as personal data from the moment it's uploaded.")}

{mistakes("AidaForm", ["<b>Losing results you can't see.</b> On the free plan, export results before they leave the real-time window, or upgrade first to download everything.",
     "<b>Forgetting form links in emails.</b> Replace old links before you close the account."])}

{migrate("AidaForm", "Download each form's results from AidaForm as a spreadsheet.",
   ["<b>Rebuild forms</b>, adding logic and uploads that were blocked on your old plan.",
    "<b>Replace links and embeds</b> on your site and in emails."])}

<h2>When to stay with AidaForm</h2>
<p>Stay if your forms are simple, your volume is low, and you're happy on Starter or Expert. AidaForm's yearly prices are fair for that: Starter at $144 a year is less than Haikuform Starter, and if logic is all you need beyond the free plan, it's a reasonable deal. Stay too if your team knows the editor and your forms rarely change, since a move costs an afternoon of rebuilding for little gain.</p>

<h2>Our verdict</h2>
<p>AidaForm is simple, but logic, uploads, signatures and logo removal all sit on paid plans. Haikuform includes logic, uploads, signatures and payments free, and removes the badge on Starter. Formester is the pick if unlimited free responses matter most and you don't need logic. Tally is a strong free option for simple forms.</p>
'''
    faq = [
     ("What is the best alternative to AidaForm?", "Haikuform, which includes logic, uploads, signatures and payments on its free plan. Formester suits unlimited free responses without logic, and Tally suits simple free forms."),
     ("Is AidaForm free?", "There's a free plan with 100 responses a month. AidaForm's pricing page says free accounts see results in real time for one hour."),
     ("How much does AidaForm cost?", f"Starter is $12, Expert $24 and Ultimate $40 a month billed yearly, or $15, $30 and $50 monthly, checked {C}."),
     ("Which AidaForm plan has file uploads?", "Expert, which also adds e-signatures and logo removal."),
     ("Can I build a job application with uploads for free?", "Yes, on Haikuform's free plan, with a file upload question and a signature question."),
     ("Does Haikuform remove its badge for free?", "No. Badge removal is on Starter, from $15 a month billed yearly."),
     ("Which form builder has unlimited free responses?", "Formester's free plan lists unlimited responses. Tally's is unlimited within fair use, and Haikuform's has fair use of 5,000 a month."),
    ]
    alt_page("aidaform-alternatives", "7 best AidaForm alternatives in 2026 (more on the free plan) | Haikuform",
      "AidaForm alternatives compared on free plan limits, logic, uploads and price: Haikuform, Formester, Tally, Jotform, Typeform, Google Forms and Paperform, checked December 2026.",
      "The best AidaForm alternatives in 2026", "Logic, uploads and logo removal shouldn't need a top plan. These builders include more for less.",
      "The best AidaForm alternative for most small businesses is Haikuform: logic, file uploads, signatures and payments are on the free plan, and badge removal starts at $15 a month billed yearly. Formester has unlimited free responses but no free logic, and Tally is good for simple free forms. On AidaForm, uploads, signatures and logo removal need Expert at $24 a month billed yearly.",
      body, faq, items=["Haikuform", "Formester", "Tally", "Jotform", "Typeform", "Google Forms", "Paperform"],
      related=("best-free-form-builders", f"{BASE}/formester-alternatives", "job-application-form-template", "tally-alternatives"),
      lede_scene=figure(upload))
