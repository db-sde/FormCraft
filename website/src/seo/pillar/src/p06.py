from common import *

def build():
    C = PRICES_CHECKED
    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Haikuform is our form builder, and it's the alternative we'd suggest when your forms face customers. Everything Google Forms does for free, Haikuform's Free plan does too, plus payments through Stripe, Razorpay and PayPal with no Haikuform fee, bookings, full logic that shows or hides single questions, calculations, and a choice of one question at a time or a classic page. Answers can still go to Google Sheets. Paid plans add your own domain, no badge, more seats and an AI form builder, from $15 a month billed yearly.",
     "Tally": "Tally is the closest in spirit to Google Forms: free, quick and unlimited within fair use. You build by typing, like a document, and the result looks cleaner than a default Google Form. It suits people who want Google Forms' simplicity with better looks, and it's free for most uses.",
     "Jotform": "Jotform is the opposite of Google Forms in one way: it has a feature for almost everything. Thousands of templates, widgets, payment providers, PDF generation, approval flows and HIPAA options on higher plans. The free plan is limited to 5 forms and 100 submissions a month, and paid plans start at $34 a month billed yearly for one user.",
     "Typeform": "Typeform made one-question-at-a-time forms popular, and its forms still look polished. It's a big step up from Google Forms in design. The catch is response limits: 10 a month on the free plan and 100 on Basic at $28 a month billed yearly, so busy forms need a higher plan.",
     "Fillout": "Fillout's free plan allows 1,000 responses a month with unlimited seats, and it connects deeply to Airtable and Notion. It's a good step up for teams who've outgrown Google Forms and keep their data in those tools.",
     "Microsoft Forms": "If your organisation uses Microsoft 365, Microsoft Forms does a similar job to Google Forms and links to Excel. It has the same broad limits: little branding, no payments and simple branching. It's a sideways move rather than an upgrade.",
     "Zoho Forms": "Zoho Forms suits businesses that already use Zoho CRM or Zoho's other apps. The free plan allows 3 forms and 500 submissions a month. It adds approvals, offline mobile forms and payments.",
     "Cognito Forms": "Cognito Forms is strong at calculations, repeating sections and document generation, which Google Forms can't do. Its free plan allows 100 entries a month, and paid plans start at $19 a month billed yearly.",
     "Paperform": "Paperform turns forms into pages, with text, images and questions mixed freely. It's a good fit for product order forms and small online shops. The free plan allows 30 submissions a month, and paid plans start at $49 a month billed yearly.",
     "SurveyMonkey": "If your Google Forms are mostly surveys and you need deeper analysis, benchmarks or a survey panel, SurveyMonkey is the specialist. It's expensive for one person, starting at $39 a month on its Advantage Annual plan, and the free Basic plan limits surveys to 10 questions.",
    })
    cmp = table(["Tool", "Free plan", "Paid from (yearly)", "Best for"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 responses a month, payments and bookings", "$15 a month", "Customer-facing forms that take money or bookings"),
        ("Tally", "Unlimited forms and responses, fair use", "$24 a month monthly, 2 months off yearly", "Simple forms that look better than Google's"),
        ("Jotform", "5 forms, 100 submissions a month", "$34 a month", "The widest range of features"),
        ("Typeform", "10 responses a month", "$28 a month", "Polished one-question forms"),
        ("Fillout", "1,000 responses a month, unlimited seats", "$15 a month", "Airtable and Notion users"),
        ("Microsoft Forms", "Free with a Microsoft account", "Part of Microsoft 365", "Microsoft workplaces"),
        ("Zoho Forms", "3 forms, 500 submissions a month", "See Zoho's pricing page", "Zoho users"),
        ("Cognito Forms", "100 entries a month", "$19 a month", "Calculations and documents"),
        ("Paperform", "30 submissions a month", "$49 a month", "Page-style order forms"),
        ("SurveyMonkey", "Basic, 10 questions per survey", "$39 a month (Advantage Annual)", "Survey analysis"),
    ], hl=-1, caption=f"Prices and limits from each company's own pricing page, checked {C}. Google Forms itself is free.")
    cmp = cmp.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    gaps = table(["What you need", "Google Forms", "Haikuform"], [
        ("Take payments in the form", "Not built in; needs an add-on or a separate checkout", "Stripe, Razorpay, PayPal on every plan, 0% Haikuform fee"),
        ("Bookings and appointments", "Not built in", "Booking questions on every plan"),
        ("Show or hide one question based on an answer", "Jumps between sections only", "Show, hide, jump, require and calculate"),
        ("File uploads from people without a Google account", "Respondents must sign in to Google", "No sign-in needed"),
        ("Your brand: fonts, colours, layout", "Header image, colour and a few fonts", "Full themes; badge removed from Starter"),
        ("One question at a time", "No", "Yes, or a classic page"),
        ("Your own domain for forms", "No", "From Starter"),
        ("See answers from people who didn't finish", "No", "On paid plans"),
        ("Send answers to Google Sheets", "Yes", "Yes"),
        ("Price", "Free", "Free plan; paid from $15 a month yearly"),
    ], hl=2, caption=f"Google Forms features as described in Google's own help pages, and Haikuform's as listed on our site, {C}.")

    tools = "".join([
     tool(1, "Haikuform", "Best overall Google Forms alternative", [("Free plan", "Unlimited forms"), ("Payments", "Yes, 0% fee"), ("Bookings", "Yes"), ("Paid from", "$15 a month yearly")],
      ["Payments, bookings and full logic free", "Answers still go to Google Sheets", "One question at a time or a classic page"],
      ["Newer than Google Forms, with fewer third-party add-ons", "Small badge on free forms"],
      "your forms face customers and you've outgrown Google Forms' looks or features.", us=True, link="/form-builder"),
     tool(2, "Tally", "Best free, simple alternative", [("Free plan", "Unlimited, fair use"), ("Paid from", "$24 a month monthly"), ("Style", "Doc-style builder"), ("Logic", "Yes")],
      ["Generous free plan", "Feels as quick as Google Forms"], ["Branding removal is paid", "Fewer business features like bookings"],
      "you want Google Forms' simplicity with better design.", link="/compare/tally"),
     tool(3, "Jotform", "Best for the widest range of features", [("Free plan", "5 forms, 100 a month"), ("Paid from", "$34 a month yearly"), ("Users", "1 per plan"), ("Templates", "Very large library")],
      ["Huge feature list and template library", "Many payment providers"], ["Busy builder", "Low free limits; one user per plan"],
      "you need a specific feature like PDF output or approval flows.", link="/compare/jotform"),
     tool(4, "Typeform", "Best for polished design", [("Free plan", "10 a month"), ("Paid from", "$28 a month yearly"), ("Responses on Basic", "100 a month"), ("Style", "One at a time")],
      ["Beautiful one-question forms", "Strong brand"], ["Tight response caps", "Costs rise fast with volume"],
      "design matters most and volumes are low.", link="/compare/typeform"),
     tool(5, "Fillout", "Best for Airtable and Notion teams", [("Free plan", "1,000 a month"), ("Seats", "Unlimited"), ("Paid from", "$15 a month yearly"), ("Links", "Airtable, Notion")],
      ["Unlimited seats free", "Deep database links"], ["Fewer templates than Jotform"], "your data lives in Airtable or Notion."),
     tool(6, "Microsoft Forms", "Best for Microsoft 365 workplaces", [("Cost", "Included"), ("Forms", "Up to 400"), ("Questions", "Up to 200 a form"), ("Payments", "No")],
      ["Included with Microsoft 365", "Links to Excel and Teams"], ["Similar limits to Google Forms"], "your workplace runs on Microsoft.", link=f"{BASE}/microsoft-forms-alternatives"),
     tool(7, "Zoho Forms", "Best for Zoho users", [("Free plan", "3 forms, 500 a month"), ("Users", "1 on free"), ("Extras", "Approvals, offline forms"), ("CRM", "Zoho CRM")],
      ["Works well inside Zoho"], ["Only 3 free forms"], "you already use Zoho."),
     tool(8, "Cognito Forms", "Best for calculations", [("Free plan", "100 entries a month"), ("Paid from", "$19 a month yearly"), ("Extras", "Repeating sections, documents"), ("Logic", "Yes")],
      ["Strong calculations and repeating sections"], ["Plain design"], "you build order or quote forms with maths."),
     tool(9, "Paperform", "Best for page-style forms", [("Free plan", "30 a month"), ("Paid from", "$49 a month yearly"), ("Trial", "7 days"), ("Style", "Page-style")],
      ["Mix text, images and questions freely"], ["Expensive for small teams"], "your form is really a small sales page."),
     tool(10, "SurveyMonkey", "Best for survey analysis", [("Free plan", "10 questions per survey"), ("Paid from", "$39 a month, yearly"), ("Extra responses", "$0.15 each"), ("Focus", "Surveys")],
      ["Deep analysis and benchmarks"], ["Pricey; free plan is very limited"], "your forms are surveys that need serious analysis.", link=f"{BASE}/surveymonkey-alternatives"),
    ])
    sw = scene_checklist("Moving a form from Google Forms", [
        "Copy your questions into a new Haikuform form",
        "Turn section jumps into question logic",
        "Add a payment or booking question",
        "Connect the same Google Sheet",
        "Swap the old link for the new one",
    ], "A checklist of five steps to move a form from Google Forms to Haikuform, ticking off one by one",
       cap="Moving a typical Google Form takes five steps.")

    body = f'''
<h2>Why people look for a Google Forms alternative</h2>
<p>Google Forms is free, familiar and good at what it was built for: quick internal surveys, sign-up sheets and classroom quizzes. Answers land in a Google Sheet, sharing is easy and almost everyone has used one. For many forms, it's the right tool, and you shouldn't switch for the sake of it.</p>
<p>People look elsewhere when their forms start facing customers. A booking form, a paid workshop sign-up, a quote request or a lead form on a business website needs things Google Forms doesn't do well: payments, appointments, real branding, smarter logic and answers from people who started but didn't finish. These are the reasons we hear most often:</p>
{ul(["<b>No payments.</b> Google Forms can't take money on its own. You collect the order, then send a separate payment link and match the two by hand.",
     "<b>Limited design.</b> You can add a header image, change the colour and pick from a few fonts, but every Google Form still looks like a Google Form.",
     "<b>Simple branching.</b> Logic jumps between sections based on a multiple-choice or dropdown answer. You can't show or hide a single question, require a question only in some cases or calculate a price.",
     "<b>Uploads need a Google account.</b> If you add a file upload question, respondents must sign in to Google to answer it. Many customers won't.",
     "<b>No bookings.</b> There's no built-in way to let people pick an appointment time.",
     "<b>No custom domain.</b> Your form lives on a Google address, which some customers find less trustworthy than your own."])}

<h2>What Google Forms can't do, and what Haikuform does instead</h2>
{gaps}

<h2>The best Google Forms alternatives compared</h2>
{cmp}
{figure(scene_bars("Free responses a month", [("Haikuform", 5000, "5,000 fair use", True), ("Fillout", 1000, "1,000", False), ("Zoho Forms", 500, "500", False), ("Jotform", 100, "100", False), ("Cognito Forms", 100, "100", False), ("Paperform", 30, "30", False), ("Typeform", 10, "10", False)],
    "Bar chart of free monthly responses: Haikuform 5,000 under fair use, Fillout 1,000, Zoho Forms 500, Jotform and Cognito Forms 100, Paperform 30, Typeform 10",
    note=f"Checked {C}. Google Forms and Tally don't cap free responses."))}


<h2>How we chose these alternatives</h2>
<p>We looked at the tools people compare most often with Google Forms, then read each one's pricing page and help docs in December 2026. We left out tools that only work as an add-on inside Google Forms, and tools built for a single niche such as event ticketing. We judged the rest on five questions: does it fix Google Forms' main gaps (payments, branding, logic, uploads), how far does its free plan go, how easy is it for someone used to Google Forms, does it still send answers to Google Sheets, and what does it cost when you grow. Every price on this page is dated, and all of them can change, so check each company's own page before you buy.</p>

<h2>The 10 best Google Forms alternatives</h2>
<p>We've ranked these for someone moving from Google Forms who wants more without a big jump in price or complexity. We built Haikuform, so it's first; we've been plain about where others are better.</p>
{tools}

<h2>Which alternative should you choose?</h2>
{table(["If your main problem with Google Forms is", "Switch to", ""], [
  ("You need to take payments", "Haikuform", "0% Haikuform fee, Stripe, Razorpay or PayPal"),
  ("You need appointment bookings", "Haikuform", "Booking questions on every plan"),
  ("Your forms look too plain", "Haikuform, Typeform or Tally", "Themes and one question at a time"),
  ("You need smarter logic or calculations", "Haikuform or Cognito Forms", "Show, hide, require and calculate"),
  ("You need one specific advanced feature", "Jotform", "The largest feature list"),
  ("Your team works in Airtable or Notion", "Fillout", "Deep database links"),
  ("You run serious surveys", "SurveyMonkey", "Analysis and benchmarks"),
  ("Your company uses Microsoft 365", "Microsoft Forms", "Included already"),
], hl=-1, caption="Our suggestions. Most tools on this list have a free plan, so you can try two before deciding.")}
{figure(scene_phone("payment", "The same workshop sign-up as a Google Form, now taking a ₹2,000 fee by UPI or card inside the form."))}


<p>Before you switch, two guides may help you get more out of Google Forms: <a href="/guides/google-forms-conditional-logic">conditional logic in Google Forms</a> and <a href="/guides/embed-google-form-wordpress">embedding a Google Form in WordPress</a>.</p>

<h2>Google Forms alternatives for common jobs</h2>
<h3>Order forms and paid sign-ups</h3>
<p>This is the most common reason to leave Google Forms. When a form takes money, the order, the payment and the confirmation should happen in one place. Haikuform's payment question works with Stripe, Razorpay and PayPal, adds quantities, coupons and totals that update as people answer, and sends a receipt. Jotform and Paperform also handle payments well; Paperform is especially good when the form doubles as a small product page.</p>
<h3>Appointments and consultations</h3>
<p>Google Forms can collect a preferred time, but it can't check your calendar or stop two people booking the same slot. Haikuform's booking question shows only free times, and Google Calendar sync starts on Starter. If you need a dedicated scheduling tool with team rotas, a scheduler like Calendly may suit you better, with a form in front of it. Our <a href="{BASE}/booking-form">booking form guide</a> covers both setups.</p>
<h3>Lead and enquiry forms on a website</h3>
<p>A lead form represents your business, so design and trust matter more than on an internal survey. A form on your own domain, in your brand, with logic that asks qualified leads a few extra questions, usually performs better than a plain Google Form link. See our <a href="{BASE}/lead-generation-form-examples">lead generation form examples</a>.</p>
<h3>Surveys and feedback</h3>
<p>For short feedback surveys, Google Forms is fine, and Haikuform, Tally and Typeform make the same survey look more polished on a phone. For large research surveys with weighting, benchmarks or panels, SurveyMonkey and other specialist tools go further.</p>
<h3>Quizzes and classrooms</h3>
<p>Google Forms' quiz mode with Google Classroom is hard to beat for schools already on Google Workspace. For public quizzes with scored outcomes, personality results or lead capture at the end, a quiz maker like Haikuform's is a better fit.</p>

<h2>Before you switch: data, privacy and your team</h2>
<p>A few practical checks save trouble later:</p>
{ul(["<b>Where data is stored.</b> Google stores form data in its own data centres. Check where an alternative stores yours, especially if you collect personal details. Haikuform stores data in Sydney, Australia, on Supabase and Vercel infrastructure.",
     "<b>Who can see responses.</b> In Google Forms, anyone you add as an editor can see answers. In most paid builders, you can give teammates their own seats with limits on what they see.",
     "<b>Your Google Sheet routines.</b> If your team relies on a linked Sheet, make sure the new tool can write to the same Sheet in the same column order.",
     "<b>Old links.</b> Old Google Form links keep working until you close the form. Close it with a message that links to the new form, so nobody lands on a dead end."])}

<h2>When Google Forms is still the right choice</h2>
<p>Switching isn't always worth it. Keep using Google Forms if:</p>
{ul(["The form is internal, for colleagues, a club or a class, and branding doesn't matter.",
     "You're running a quick quiz with Google Classroom.",
     "Everyone who answers already has a Google account.",
     "You don't need payments, bookings or detailed logic.",
     "The form is temporary and you'll delete it in a week."])}
<p>Many teams use both: Google Forms for internal admin and a dedicated builder for anything customers see.</p>

<h2>How to move your forms from Google Forms</h2>
<p>There's no button that copies a Google Form into another builder exactly, but moving a typical form is quick.</p>
{ol(["List the forms that matter. Most people find two or three customer-facing forms are worth moving, and the rest can stay.",
     "Export your existing responses from Google Sheets, so you keep a full history.",
     "Rebuild each form from a similar template, or paste your questions into the AI form builder on a paid Haikuform plan to get a first draft.",
     "Recreate your section jumps as logic rules. In Haikuform you can show or hide single questions, which often removes the need for sections at all.",
     "Add what you were missing: a payment question, a booking question or a file upload that doesn't need a Google sign-in.",
     "Connect the same Google Sheet, so your team's routine doesn't change.",
     "Replace the old link on your website, emails and social profiles, and close the old form with a message pointing to the new one."])}
{figure(sw)}

<h2>What about the cost?</h2>
<p>Google Forms is free, and so are the free plans of every tool on this list except SurveyMonkey's limited Basic plan. Where costs differ is when you need more. If you only need payments and bookings, Haikuform's Free plan covers both. If you need to remove branding and use your own domain, expect to pay $15 to $50 a month depending on the tool and your volumes. Our <a href="{BASE}/best-free-form-builders">guide to free form builders</a> compares what each free plan allows.</p>

<h2>Our verdict</h2>
<p>Google Forms is still one of the best free tools for internal forms, and there's no need to replace the ones that work. The moment a form faces customers, though, its gaps start to cost you: payments handled outside the form, bookings handled by email, uploads that ask customers to sign in to Google and a look that doesn't match your brand.</p>
<p>If that's where you are, start with Haikuform's Free plan. It covers payments, bookings, full logic and both form styles at no cost, and your answers can keep flowing to the same Google Sheet. If you only want something simpler and better looking, Tally is a great free choice. If you need one specialist feature that no one else has, Jotform's large toolbox probably has it, at a higher price and with tighter free limits.</p>
<p>Whichever you pick, move one important form first, run it for a couple of weeks and compare completions against the old Google Form before you move the rest.</p>
'''
    faq = [
     ("What is the best alternative to Google Forms?", "For customer-facing forms that take payments or bookings, Haikuform. For simple free forms that look better, Tally. For the widest range of features, Jotform."),
     ("Is there a free alternative to Google Forms?", f"Yes. Haikuform, Tally, Youform and Fillout all have free plans with unlimited forms. Tally and Youform don't cap free responses, Haikuform's fair use is 5,000 a month and Fillout allows 1,000 a month, checked {C}."),
     ("Can Google Forms take payments?", "Not on its own. You need an add-on or a separate payment link. Haikuform takes payments inside the form on every plan, with no Haikuform fee."),
     ("Why do Google Forms file uploads need a Google account?", "Google stores uploaded files in the form owner's Google Drive, so it asks respondents to sign in. Builders like Haikuform accept uploads without a sign-in."),
     ("Can I keep sending answers to Google Sheets if I switch?", "Yes. Haikuform, Jotform, Tally, Typeform, Fillout and most others send responses to Google Sheets."),
     ("Is Microsoft Forms better than Google Forms?", "They're similar. Microsoft Forms suits Microsoft 365 workplaces, and Google Forms suits Google Workspace. Neither takes payments or has much branding."),
     ("Can I import a Google Form into another form builder?", "Most builders, including Haikuform, don't import Google Forms directly. Rebuilding from a template or with an AI form builder usually takes a few minutes per form."),
    ]
    pillar("google-forms-alternatives", "10 best Google Forms alternatives in 2027 (free and paid) | Haikuform",
      "When Google Forms stops being enough: 10 alternatives compared on payments, bookings, logic, design and price, with a clear pick for each job. Checked December 2026.",
      "The 10 best Google Forms alternatives in 2027", "Google Forms is great for quick internal forms. Here's what to use when your forms face customers and need payments, bookings, real branding or smarter logic.",
      "Haikuform is the best Google Forms alternative for customer-facing forms: its Free plan adds payments with no Haikuform fee, bookings, full question-level logic and one-question-at-a-time forms, and answers still go to Google Sheets. Tally is the best free, simple alternative, and Jotform has the widest range of features.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Jotform", "Typeform", "Fillout", "Microsoft Forms", "Zoho Forms", "Cognito Forms", "Paperform", "SurveyMonkey"],
      related=("best-free-form-builders", "microsoft-forms-alternatives", "typeform-vs-jotform-vs-google-forms", "conditional-logic-forms"),
      lede_scene=figure(scene_build(cap="Building a branded form in Haikuform: a question, a logic rule and a theme, then publish.")))
