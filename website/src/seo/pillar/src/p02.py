from common import *

def build():
    C = PRICES_CHECKED
    tbl = table(["Tool", "Forms", "Responses on the free plan", "Payments on free", "Good to know"], [
        ("<b>Haikuform</b>", "Unlimited", "Unlimited, fair use 5,000 a month", "Yes, 0% Haikuform fee", "All 30 question types, logic and bookings; small Haikuform badge"),
        ("Tally", "Unlimited", "Unlimited, fair use", "See Tally's pricing page", "Doc-style builder; 10 MB file uploads on free"),
        ("Google Forms", "Unlimited", "No stated cap", "No", "Free with a Google account; limited branding"),
        ("Youform", "Unlimited", "Unlimited", "No, Stripe from Pro", "Conversational style"),
        ("Fillout", "Unlimited", "1,000 a month", "See Fillout's pricing page", "Unlimited seats; 20 MB file uploads"),
        ("Microsoft Forms", "Up to 400", "Up to 200 a form (free personal account)", "No", "Up to 200 questions a form"),
        ("Zoho Forms", "3", "500 a month", "10 payment submissions", "1 user, 200 MB storage"),
        ("Jotform", "5", "100 a month", "Yes", "Large template library"),
        ("Cognito Forms", "Unlimited", "100 entries a month", "See Cognito's pricing page", "1 user, 100 MB storage"),
        ("Paperform", "See Paperform's site", "30 a month", "See Paperform's pricing page", "Page-style forms"),
        ("Typeform", "Unlimited", "10 a month", "See Typeform's pricing page", "Polished one-question style"),
    ], hl=-1, caption=f"From each company's own pricing or help page, checked {C}. Where a page didn't state a detail for the free plan, we say so rather than guess.")
    tbl = tbl.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    bars = scene_bars("Monthly responses on the free plan", [
        ("Haikuform", 5000, "5,000 fair use", True), ("Fillout", 1000, "1,000", False), ("Zoho Forms", 500, "500", False),
        ("Jotform", 100, "100", False), ("Cognito Forms", 100, "100", False), ("Paperform", 30, "30", False), ("Typeform", 10, "10", False)],
        "Bar chart of monthly responses on free plans: Haikuform 5,000 under fair use, Fillout 1,000, Zoho Forms 500, Jotform 100, Cognito Forms 100, Paperform 30, Typeform 10",
        note=f"Checked {C}. Tally, Youform and Google Forms don't cap free responses. Haikuform's 5,000 is a fair-use review point, not a hard stop.")

    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Our Free plan is built to be useful for good, not to push you into an upgrade in week one. You get unlimited forms, all 30 question types, logic and calculations, payments through Stripe, Razorpay or PayPal with no Haikuform fee, bookings, 1 GB of storage and 500 emails a month. Responses aren't capped; above 5,000 a month we review fair use and talk to you before anything changes. The trade-offs are a small Haikuform badge, one seat and no custom domain, which arrive on Starter at $15 a month billed yearly.",
     "Tally": "Tally's free plan is the one other builders get measured against. It offers unlimited forms and unlimited submissions within its fair-use guidelines, and you build by typing, like a document. Paid features include removing Tally's branding, custom domains and team workspaces. The free plan caps file uploads at 10 MB each.",
     "Google Forms": "Google Forms is free with any Google account and has no stated response cap for normal use. It's ideal for internal surveys, sign-up sheets and classroom quizzes, and answers land in Google Sheets. It's not designed for customer-facing branding, payments or bookings, and its logic jumps between sections rather than showing or hiding single questions.",
     "Youform": "Youform's free plan includes unlimited forms and responses with a one-question-at-a-time style, which makes it one of the most generous conversational free plans. Payments arrive on the Pro plan, which costs $20 a month billed yearly, through Stripe.",
     "Fillout": "Fillout's free plan stands out for unlimited seats, so a whole team can build forms at no cost. It allows 1,000 responses a month and 20 MB file uploads. If your data lives in Airtable or Notion, Fillout is worth a look.",
     "Microsoft Forms": "Microsoft Forms is free with a personal Microsoft account and included in Microsoft 365. Microsoft's own limits page lists up to 400 forms per person and 200 questions per form. Free personal accounts can collect up to 200 responses a form; work and school accounts go much higher. It's simple and links to Excel, but has little branding and no payments.",
     "Zoho Forms": "Zoho Forms' free plan suits a small team trying Zoho: 3 forms, 500 submissions a month, 1 user, 200 MB of storage and 10 payment submissions. If you already use Zoho CRM, it connects neatly.",
     "Jotform": "Jotform's free Starter plan gives you its full builder and template library, limited to 5 forms and 100 submissions a month. It's a good way to try Jotform's many widgets, but most active users outgrow it quickly.",
     "Cognito Forms": "Cognito Forms' free plan gives unlimited forms and 100 entries a month for one user, with 100 MB of storage. Its calculations are strong, so it's a good free choice for a small order or quote form.",
     "Paperform": "Paperform's free plan allows 30 submissions a month. It's enough to try Paperform's page-style editor, which mixes text, images and questions, but not to run a busy form.",
     "Typeform": "Typeform's free plan includes 10 responses a month across all your forms, according to its pricing page. It's a way to try the builder, not to run live forms. Paid plans start at $28 a month billed yearly for 100 responses.",
    })
    tools = "".join([
     tool(1, "Haikuform", "Best free plan for customer forms", [("Forms", "Unlimited"), ("Responses", "Fair use 5,000 a month"), ("Payments", "Yes, 0% Haikuform fee"), ("Bookings", "Yes")],
      ["Payments and bookings on the free plan", "All 30 question types and full logic", "One question at a time or a classic page"], ["Small Haikuform badge on free forms", "1 seat; more seats from Starter", "AI drafting starts on Starter"],
      "you need customer-facing forms that take money or appointments without paying for a plan.", us=True, link="/form-builder"),
     tool(2, "Tally", "Best for unlimited free use", [("Forms", "Unlimited"), ("Submissions", "Unlimited, fair use"), ("File uploads", "10 MB each"), ("Style", "Doc-style")],
      ["Very few limits", "Fast, writing-style builder"], ["Branding removal and custom domains are paid", "Not a one-question-at-a-time builder by default"],
      "you want the fewest limits and like building by typing."),
     tool(3, "Google Forms", "Best for free internal forms", [("Forms", "Unlimited"), ("Responses", "No stated cap"), ("Payments", "No"), ("Logic", "Section jumps")],
      ["Free and familiar", "Sends answers to Google Sheets"], ["Little branding", "No payments or bookings"],
      "the form is for colleagues, classmates or a quick poll."),
     tool(4, "Youform", "Best free conversational builder runner-up", [("Forms", "Unlimited"), ("Responses", "Unlimited"), ("Payments", "From Pro"), ("Style", "One question at a time")],
      ["Unlimited responses free", "Typeform-style experience"], ["No payments on free", "Bookings through third-party tools"],
      "you want conversational forms free and don't need to take money yet."),
     tool(5, "Fillout", "Best free plan for teams", [("Forms", "Unlimited"), ("Responses", "1,000 a month"), ("Seats", "Unlimited"), ("File uploads", "20 MB")],
      ["Unlimited seats on free", "Good Airtable and Notion links"], ["1,000 responses a month cap"],
      "several people need to build forms and volumes are modest."),
     tool(6, "Microsoft Forms", "Best free option in Microsoft workplaces", [("Forms", "Up to 400"), ("Responses", "Up to 200 a form, free personal"), ("Questions", "Up to 200 a form"), ("Payments", "No")],
      ["Included with Microsoft accounts", "Links to Excel"], ["Free personal accounts stop at 200 responses a form", "Little branding"],
      "your organisation runs on Microsoft 365."),
     tool(7, "Zoho Forms", "Best free plan for Zoho users", [("Forms", "3"), ("Submissions", "500 a month"), ("Users", "1"), ("Payments", "10 submissions")],
      ["Connects to Zoho CRM", "500 submissions a month"], ["Only 3 forms"], "you already use Zoho."),
     tool(8, "Jotform", "Best free trial of a big toolbox", [("Forms", "5"), ("Submissions", "100 a month"), ("Payments", "Yes"), ("Templates", "Very large library")],
      ["Full builder and widgets", "Payments on free"], ["5 forms and 100 submissions"], "you want to try Jotform's range before you pay."),
     tool(9, "Cognito Forms", "Best free plan for calculations", [("Forms", "Unlimited"), ("Entries", "100 a month"), ("Users", "1"), ("Storage", "100 MB")],
      ["Strong calculations", "Unlimited forms"], ["100 entries a month"], "you need a small calculated form, such as a quote."),
     tool(10, "Paperform", "Best for trying page-style forms", [("Submissions", "30 a month"), ("Paid from", "$49 a month, yearly"), ("Trial", "7 days on paid plans"), ("Style", "Page-style")],
      ["Lovely page-like layouts"], ["30 submissions a month"], "you're testing Paperform before buying."),
     tool(11, "Typeform", "Best for trying Typeform", [("Responses", "10 a month"), ("Paid from", "$28 a month, yearly"), ("Responses on Basic", "100 a month"), ("Style", "One question at a time")],
      ["Polished experience"], ["10 responses a month is a trial, not a plan"], "you want to see Typeform before paying."),
    ])

    body = f'''
<h2>Free form builders compared</h2>
<p>"Free" means very different things in form builders. Some free plans are real plans you can run a small business on. Others are trials with a time limit hidden as a response cap. The table shows what each free plan allows, from each company's own pages.</p>
{tbl}
{figure(bars)}


<p>forms.app is not in the table, but people often compare it with free builders like these. Our <a href="/compare/forms-app">Haikuform vs forms.app comparison</a> covers its free plan, prices and features.</p>

<h2>How we picked and ranked them</h2>
<p>We started from the builders that show up most when people search for free form builders, then read each company's own pricing page and help docs in December 2026. We left out tools whose free version is only a time-limited trial, and tools that only work inside one other app. We ranked the rest on five questions, in this order:</p>
{ol(["How many responses can a real form collect each month without paying?",
     "Are logic, file uploads and every question type included, or held back?",
     "Can the free form take payments or bookings?",
     "How many forms and how many people can use the free plan?",
     "How visible is the builder's branding on your form?"])}
<p>We built Haikuform, so we've tried to be fair by listing the places where other free plans beat ours, such as Fillout's unlimited free seats and Tally's and Youform's uncapped free responses. Prices and limits change often, so every figure on this page is dated. Check each company's own pricing page before you commit.</p>

<h2>What to check in a free form builder</h2>
<h3>Response limits, and what happens when you hit them</h3>
<p>The response limit is the number that matters most. Ten or thirty responses a month is enough to test a builder, not to run a form. Check what happens at the limit, too. Some builders stop accepting answers. Some keep collecting but hide them until you upgrade. Haikuform keeps collecting and reviews fair use with you above 5,000 a month, so a busy week never loses you a lead.</p>
<h3>Form limits</h3>
<p>Jotform's free plan allows 5 forms and Zoho Forms 3. That sounds like plenty until you need a contact form, a feedback survey, an event sign-up and a job application at the same time. Haikuform, Tally, Fillout, Youform, Cognito Forms and Google Forms don't limit the number of forms.</p>
<h3>Features held back for paid plans</h3>
<p>Many builders keep logic, payments, file uploads or integrations for paid plans. A free plan that has every question type and logic lets you build the form you actually need. Haikuform's Free plan includes all 30 question types, logic, calculations, payments and bookings.</p>
<h3>Branding</h3>
<p>Free plans almost always show the builder's badge or link. For an internal survey that doesn't matter. For a sales or booking form, decide whether the badge is acceptable; if not, budget for the first paid plan. Haikuform removes its badge from Starter, at $15 a month billed yearly.</p>
<h3>Payment fees</h3>
<p>If you take money through a form, check whether the builder adds its own fee on top of Stripe or PayPal. Haikuform's fee is 0% on every plan, including Free. Your payment provider's own fees still apply.</p>
<h3>Seats</h3>
<p>Most free plans are for one person. If several people need to edit forms, Fillout's free plan stands out with unlimited seats, and Haikuform includes 3 seats from Starter.</p>

<h2>The 11 best free form builders</h2>
<p>We've ranked these by how far the free plan goes before you need to pay. Haikuform is first because we built its Free plan to run real customer forms. If your forms are internal, Google Forms or Tally may suit you better.</p>
{tools}


<h2>The best free form builder for each job</h2>
<p>The right free plan depends on what the form is for. This is how we'd choose, job by job.</p>
{table(["If you need", "Start with", "Why"], [
  ("A contact or enquiry form on your website", "Haikuform or Tally", "Unlimited forms and responses, easy embeds"),
  ("To take payments for a class, order or deposit", "Haikuform", "Payments on the free plan with no Haikuform fee"),
  ("Appointment bookings", "Haikuform", "Booking questions are on the free plan"),
  ("A staff survey or sign-up sheet", "Google Forms or Microsoft Forms", "Free with the account you already have"),
  ("A classroom quiz", "Google Forms", "Built-in quiz grading and Google Classroom links"),
  ("A team of builders on a budget", "Fillout", "Unlimited seats on the free plan"),
  ("Forms that feed Airtable or Notion", "Fillout", "Deep links to both"),
  ("A calculated order or quote form", "Haikuform or Cognito Forms", "Calculator fields on free plans"),
  ("A one-question-at-a-time form", "Haikuform or Youform", "Conversational style free, unlimited forms"),
], caption=f"Our recommendations, based on free-plan limits checked {C}.")}
<p>If your form is for customers, weigh how it looks on a phone. Most form traffic now comes from phones, and a free builder that shows one clear question at a time usually feels easier there than a long page of fields. Our <a href="{BASE}/conversational-forms">guide to conversational forms</a> explains when that style helps and when it doesn't.</p>

<h2>Free plan vs first paid plan: what changes</h2>
<p>Most people start free and upgrade once a form starts to matter. It helps to know in advance what the first paid plan adds, so the upgrade is a choice rather than a surprise. Here's what changes when you move from Haikuform Free to Starter, our first paid plan.</p>
{table(["", "Haikuform Free", "Haikuform Starter"], [
  ("Price", "$0", "$15 a month billed yearly, $19 monthly"),
  ("Forms", "Unlimited", "Unlimited"),
  ("Responses", "Fair use 5,000 a month", "Fair use 10,000 a month"),
  ("Seats", "1", "3"),
  ("Haikuform badge", "Shown", "Removed"),
  ("AI form drafting", "Not included", "100 credits a month"),
  ("Google Calendar for bookings", "Not included", "Included"),
  ("Payments, logic, all question types", "Included", "Included"),
], caption="Haikuform plans as listed on our pricing page, December 2026.")}
<p>For other builders, the jump is often bigger. Typeform's free plan allows 10 responses a month and its first paid plan 100, so a busy form moves to a higher tier quickly. Jotform's first paid plan, Bronze, costs $34 a month billed yearly for 25 forms and 1,000 submissions. Fillout's Starter plan is $15 a month billed yearly. All figures checked {C}.</p>

<h2>The hidden costs of free form builders</h2>
<p>A free plan costs nothing to sign up for, but it can cost you in other ways. These are the ones we see most often.</p>
{ul(["<b>Lost responses at the cap.</b> If a builder stops collecting when you reach the free limit, the people who tried to reply in that window are gone. Check what happens at the limit before you share a form widely.",
     "<b>Time spent working around missing features.</b> Without logic, people answer questions that don't apply to them, and you clean up the data by hand. Without payments, you chase money by email.",
     "<b>Lower trust from someone else's branding.</b> A builder's badge on a sales or booking form can make a small business look smaller. It matters less on internal forms.",
     "<b>Fees on payments.</b> Some builders add a percentage on top of your payment provider's fees on lower plans. Over a year of orders, that adds up.",
     "<b>Moving later.</b> Rebuilding forms and changing every link when you outgrow a free plan takes time. Choosing a free plan you won't outgrow quickly saves that work."])}

<h2>Can you take payments on a free form builder?</h2>
<p>Yes, on a few. Haikuform's Free plan includes payment questions through Stripe, Razorpay and PayPal, with no Haikuform fee. Jotform's free plan includes payments within its 100 submissions. Zoho Forms' free plan allows 10 payment submissions. Google Forms and Microsoft Forms don't take payments on their own.</p>
{figure(scene_phone("payment", "Taking a workshop fee by UPI or card inside a Haikuform form, on the Free plan."))}
<p>Collecting money in the form keeps the order and the payment together, so you don't have to match bank transfers to names later. It also lets you add coupons, quantities and totals that update as people answer. See our guide on <a href="/guides/razorpay-upi-payments">collecting payments with Razorpay and UPI</a>.</p>

<h2>When does a free plan stop being enough?</h2>
<p>A free plan is enough while your forms are simple, your volumes are modest and the builder's badge is fine. These are the usual signs it's time to pay:</p>
{ul(["You need to remove the builder's branding from customer-facing forms.",
     "You want forms on your own domain, such as forms.yourcompany.com.",
     "A teammate needs to edit forms or see responses.",
     "You want answers sent to a CRM like HubSpot, or unfinished answers saved so you can follow up.",
     "You've hit the free response or form cap."])}
<p>When you do upgrade, compare the plan you'll need, not the cheapest plan. Our guide to the <a href="{BASE}/best-online-form-builders">best online form builders</a> compares paid plans in detail.</p>

<h2>How to get the most from a free form builder</h2>
{ol(["Start from a template, so the questions and order are already tested. Haikuform has <a href=\"/templates\">900+ free templates</a>.",
     "Keep forms short. Ask only what you'll use, and use logic to skip questions that don't apply.",
     "Send answers to a Google Sheet so your team can see them without logging in.",
     "Turn on email notifications for new responses, so nothing sits unread.",
     "Embed the form on your website rather than only sharing a link, so people stay on your site.",
     "Export your responses regularly, so you always have your own copy."])}

<h2>Are free form builders safe?</h2>
<p>The well-known free builders use encrypted connections and store data with major cloud providers. Read each one's privacy policy and data location before collecting personal details, and avoid collecting sensitive data like card numbers in a text field; use a proper payment question instead. Haikuform stores data in Sydney, Australia, on Supabase and Vercel infrastructure, and our <a href="/security">security page</a> explains what we have and haven't certified.</p>

<h2>Our pick</h2>
<p>For free internal forms, Google Forms and Tally are excellent. For free customer-facing forms that take payments or bookings, we built Haikuform's Free plan to be the most useful: unlimited forms, every question type, logic, payments with no Haikuform fee and bookings, with fair use of 5,000 responses a month.</p>
'''
    faq = [
     ("What is the best free form builder?", "For customer-facing forms with payments or bookings, Haikuform. For the fewest limits on simple forms, Tally. For free internal forms, Google Forms or Microsoft Forms."),
     ("Is there a completely free form builder with no limits?", f"No builder is completely without limits, but Tally, Youform and Google Forms don't cap responses on their free plans, and Haikuform reviews fair use only above 5,000 responses a month. Checked {C}."),
     ("Is Google Forms really free?", "Yes. Google Forms is free with a Google account, with no stated response cap for normal use."),
     ("Is Typeform free?", f"Typeform has a free plan with 10 responses a month across all forms, according to its pricing page on {C}. Paid plans start at $28 a month billed yearly."),
     ("Is Jotform free?", "Jotform's free Starter plan allows 5 forms and 100 submissions a month."),
     ("Which free form builder takes payments?", "Haikuform's Free plan takes payments through Stripe, Razorpay and PayPal with a 0% Haikuform fee. Jotform's free plan includes payments within its submission limit, and Zoho Forms' free plan allows 10 payment submissions."),
     ("Can I remove the branding on a free form builder?", "Usually not. Most builders, including Haikuform, show a small badge on free forms. Haikuform removes it from the Starter plan."),
     ("Do free form builders own my data?", "No reputable builder claims ownership of your responses. Check the terms, and export your data regularly."),
    ]
    pillar("best-free-form-builders", "Best free form builders in 2027: what each free plan includes | Haikuform",
      "We compared the free plans of 11 form builders: form and response limits, payments, logic, seats and branding. Checked December 2026.",
      "The best free form builders in 2027", "What each free plan really includes, where the limits bite, and which free form builder fits your job.",
      "Haikuform has the most useful free plan for customer-facing forms: unlimited forms, all 30 question types, logic, payments with no Haikuform fee and bookings, with fair use of 5,000 responses a month. Tally has the fewest limits for simple forms, and Google Forms is the easiest free choice for internal surveys.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Google Forms", "Youform", "Fillout", "Microsoft Forms", "Zoho Forms", "Jotform", "Cognito Forms", "Paperform", "Typeform"],
      related=("best-online-form-builders", "google-forms-alternatives", "typeform-alternatives", "jotform-alternatives"),
      lede_scene=figure(scene_ai(cap="On paid plans, Haikuform's AI form builder drafts a form from one line. Every question type, logic and payments are free.")))
