from common import *

def build():
    C = PRICES_CHECKED
    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Haikuform removes the two limits that push most people off Jotform: the number of forms and the number of people. Every plan, including Free, has unlimited forms, all 30 question types, logic, calculations, payments through Stripe, Razorpay and PayPal with no Haikuform fee, and bookings, with fair use of 5,000 responses a month on Free. Starter, at $15 a month billed yearly, adds 3 seats, removes the badge, adds a custom domain and AI drafting, with fair use of 10,000 responses. The builder is calmer than Jotform's, with one question at a time or a classic page.",
     "Tally": "Tally is the simplest move away from Jotform's busy builder. You type your form like a document, and the free plan has unlimited forms and submissions within fair use. You give up Jotform's huge widget and template range, but most everyday forms don't need it.",
     "Fillout": "Fillout is a strong all-round alternative with a free plan of 1,000 responses a month and unlimited seats, so a team can share the work without paying per person. It connects deeply to Airtable, Notion and other databases, and its paid plans start at $15 a month billed yearly.",
     "Typeform": "If what bothers you about Jotform is how its forms look and feel, Typeform's one-question-at-a-time forms are a big step up in experience. The trade-off is volume: 10 responses a month free and 100 on Basic at $28 a month billed yearly.",
     "Cognito Forms": "Cognito Forms is the closest to Jotform for complex business forms: calculations, repeating sections, document generation and workflows. Its free plan allows 100 entries a month with unlimited forms, and paid plans start at $19 a month billed yearly.",
     "Paperform": "Paperform suits people who use Jotform for orders and simple shops. Its forms read like web pages, with products, images and text mixed in. The free plan allows 30 submissions a month; paid plans start at $49 a month billed yearly.",
     "Zoho Forms": "Zoho Forms covers much of Jotform's business toolkit, including approvals and offline mobile forms, and fits neatly with Zoho CRM. The free plan allows 3 forms and 500 submissions a month for 1 user.",
     "Google Forms": "For internal forms that don't need payments or branding, Google Forms is free, simple and has no stated response cap. Many teams use it alongside a business form builder rather than instead of one.",
     "Youform": "Youform offers Typeform-style forms with unlimited forms and responses on its free plan. Payments arrive on Pro at $20 a month billed yearly, and bookings work through Calendly, Cal.com or SavvyCal.",
     "Microsoft Forms": "In a Microsoft 365 workplace, Microsoft Forms handles quick internal surveys and quizzes at no extra cost, with answers in Excel. It isn't a full Jotform replacement: no payments and little branding.",
    })
    jp = table(["Jotform plan", "Price a month (yearly)", "Price a month (monthly)", "Forms", "Submissions a month"], [
        ("Starter (free)", "$0", "$0", "5", "100"),
        ("Bronze", "$34", "$39", "25", "1,000"),
        ("Silver", "$39", "$49", "50", "2,500"),
        ("Gold", "$99", "$129", "100", "10,000"),
    ], hl=-1, caption=f"From Jotform's pricing page, checked {C}. Each plan is for one user. Plans also limit other things, such as storage; check the full table on Jotform's site.")
    cmp = table(["Tool", "Forms on free plan", "Free responses a month", "Seats on free plan", "Paid from (yearly)"], [
        ("<b>Haikuform</b>", "Unlimited", "Fair use 5,000", "1 (3 on Starter)", "$15 a month"),
        ("Jotform", "5", "100", "1", "$34 a month"),
        ("Tally", "Unlimited", "Unlimited, fair use", "See Tally's site", "$24 a month monthly"),
        ("Fillout", "Unlimited", "1,000", "Unlimited", "$15 a month"),
        ("Typeform", "Unlimited", "10", "1", "$28 a month"),
        ("Cognito Forms", "Unlimited", "100", "1", "$19 a month"),
        ("Paperform", "See Paperform's site", "30", "See Paperform's site", "$49 a month"),
        ("Zoho Forms", "3", "500", "1", "See Zoho's site"),
        ("Google Forms", "Unlimited", "No stated cap", "Share with any Google user", "Free"),
        ("Youform", "Unlimited", "Unlimited", "See Youform's site", "$20 a month"),
    ], hl=-1, caption=f"From each company's own pricing page, checked {C} (Youform 11 December 2026). Where a page didn't state a detail, we say so.")
    cmp = cmp.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    bars = scene_bars("Forms you can run on the free plan", [
        ("Haikuform", 100, "Unlimited", True), ("Tally", 100, "Unlimited", False), ("Fillout", 100, "Unlimited", False), ("Google Forms", 100, "Unlimited", False), ("Jotform", 5, "5", False), ("Zoho Forms", 3, "3", False)],
        "Bar chart of forms allowed on free plans: Haikuform, Tally, Fillout and Google Forms unlimited, Jotform 5, Zoho Forms 3",
        note=f"Checked {C}.")
    tools = "".join([
     tool(1, "Haikuform", "Best overall Jotform alternative", [("Forms", "Unlimited on every plan"), ("Free responses", "Fair use 5,000 a month"), ("Payments", "Yes, 0% fee"), ("Paid from", "$15 a month yearly")],
      ["No form limits on any plan", "3 seats from Starter", "Payments and bookings on free"], ["Smaller template range than Jotform's", "No PDF generation or app builder"],
      "Jotform's form or seat limits are what's holding you back.", us=True, link="/compare/jotform"),
     tool(2, "Tally", "Best for simple forms, free", [("Forms", "Unlimited"), ("Submissions", "Unlimited, fair use"), ("Paid from", "$24 a month monthly"), ("Builder", "Doc-style")],
      ["Very generous free plan", "Fast, calm builder"], ["Fewer business features"], "your forms are simple and you want them quick and free.", link="/compare/tally"),
     tool(3, "Fillout", "Best for teams on a budget", [("Free responses", "1,000 a month"), ("Seats", "Unlimited on free"), ("Paid from", "$15 a month yearly"), ("Databases", "Airtable, Notion")],
      ["Unlimited seats free", "Strong database links"], ["1,000 free responses a month"], "several people need to build forms."),
     tool(4, "Typeform", "Best for the form experience", [("Free responses", "10 a month"), ("Paid from", "$28 a month yearly"), ("Basic responses", "100 a month"), ("Style", "One at a time")],
      ["Beautiful forms"], ["Tight response limits"], "how the form feels matters more than volume.", link=f"{BASE}/typeform-alternatives"),
     tool(5, "Cognito Forms", "Best for complex business forms", [("Free entries", "100 a month"), ("Paid from", "$19 a month yearly"), ("Extras", "Repeating sections, documents"), ("Forms", "Unlimited")],
      ["Strong calculations and documents"], ["Plain design"], "you rely on Jotform's calculations or documents."),
     tool(6, "Paperform", "Best for order forms and shops", [("Free", "30 a month"), ("Paid from", "$49 a month yearly"), ("Trial", "7 days"), ("Style", "Page-like")],
      ["Lovely product pages"], ["Pricier"], "you sell a few products through forms."),
     tool(7, "Zoho Forms", "Best for Zoho users", [("Free", "3 forms, 500 a month"), ("Users", "1 on free"), ("Extras", "Approvals, offline"), ("CRM", "Zoho CRM")],
      ["Approvals and offline forms"], ["Only 3 free forms"], "you run your business on Zoho."),
     tool(8, "Google Forms", "Best for free internal forms", [("Cost", "Free"), ("Responses", "No stated cap"), ("Payments", "No"), ("Logic", "Section jumps")],
      ["Free, familiar, unlimited"], ["No payments, little branding"], "the forms are internal.", link=f"{BASE}/google-forms-alternatives"),
     tool(9, "Youform", "Best free conversational option", [("Free", "Unlimited"), ("Payments", "From Pro"), ("Paid from", "$20 a month yearly"), ("Style", "One at a time")],
      ["Unlimited free responses"], ["No payments on free"], "you want conversational forms for free.", link="/compare/youform"),
     tool(10, "Microsoft Forms", "Best in Microsoft 365", [("Cost", "Included"), ("Forms", "Up to 400"), ("Questions", "Up to 200 a form"), ("Payments", "No")],
      ["Included already"], ["Basic features"], "your workplace uses Microsoft 365.", link=f"{BASE}/microsoft-forms-alternatives"),
    ])

    body = f'''
<h2>Why people look for a Jotform alternative</h2>
<p>Jotform is one of the most complete form builders available. It has an enormous template library, hundreds of widgets, many payment providers, approvals, PDF documents, tables and an app builder. If you use those features, it's hard to replace. Most people who look for an alternative aren't unhappy with what Jotform can do. They're running into how it's priced and how it feels:</p>
{ul(["<b>Form limits.</b> The free plan allows 5 forms. Paid plans allow 25, 50 or 100. If you run many small forms, you hit the cap before the submission limit.",
     "<b>One user per plan.</b> Jotform's individual plans are for one person, so sharing the work with a colleague means a team plan or shared logins.",
     "<b>Submission limits.</b> 100 a month on free, 1,000 on Bronze. A busy month can push you up a plan.",
     "<b>A busy builder.</b> All those features mean a lot of panels and settings. Some people find it slow to build simple forms.",
     "<b>Jotform branding</b> on forms built with the free plan."])}
{figure(bars)}

<h2>Jotform's pricing, explained</h2>
{jp}
<p>For someone with 10 forms and around 500 submissions a month, the cheapest Jotform plan that fits is Bronze, at $34 a month billed yearly. For 60 forms, it's Gold at $99 a month, even if submissions are low, because Silver stops at 50 forms. That's the pattern that sends many people looking: you pay for the number of forms, not just for how busy they are.</p>

<h2>Jotform alternatives compared</h2>
{cmp}

<h2>How we chose and ranked them</h2>
<p>We looked at tools that can replace Jotform for the forms most people run: contact and lead forms, registrations, orders, applications, surveys and bookings. We read each company's pricing and feature pages in December 2026 and ranked them on form and seat limits, what the free plan includes, how they handle payments and logic, how easy they are to build with, and how far they go on Jotform's specialist features. We make Haikuform, which is first; where another tool is better for a job, we say so.</p>

<h2>The 10 best Jotform alternatives</h2>
{tools}


<p>123FormBuilder is often weighed against Jotform. Our guide to <a href="/guides/123formbuilder-alternatives">123FormBuilder alternatives</a> looks at its limits on forms and fields.</p>

<h2>What it costs: three real setups</h2>
<p>Headline prices don't tell you much on their own, because each builder limits something different. Here's what three typical setups would pay each month, billed yearly, on the cheapest plan that fits.</p>
{table(["Setup", "Jotform", "Typeform", "Haikuform"], [
  ("Freelancer: 8 forms, 300 responses a month, 1 person", "$34 (Bronze)", "$56 (Plus, 1,000 responses)", "$0 (Free)"),
  ("Small business: 30 forms, 2,000 responses a month, 2 people", "$39 (Silver) for one user; a second user needs a team plan", "$91 (Business, 5 seats)", "$15 (Starter, 3 seats)"),
  ("Busy team: 80 forms, 6,000 responses a month, 4 people", "$99 (Gold) for one user; more users need a team plan", "$91 (Business, 5 seats)", "$39 (Pro, 10 seats)"),
], hl=3, caption=f"Our calculations from each company's pricing page, checked {C}. Haikuform response figures are fair-use review points.")}
<p>The pattern is clear: Jotform's cost is driven by the number of forms and people, Typeform's by responses, and Haikuform's mostly by seats and extras like custom domains. Price your own setup the same way before you decide.</p>

<h2>Building the same form: how it feels</h2>
<p>Ease of use is hard to put in a table, but it's often why people leave. In Jotform, building a simple contact form means choosing from a long list of fields and widgets, then adjusting settings across several panels. It's thorough, and it rewards people who build forms every day. In Tally you type the questions as text. In Haikuform you add questions from a short menu, set logic on the visual flow map and preview it as a phone or a page as you go. None of these is wrong; the right one depends on whether you build forms occasionally or all day.</p>

<h2>Templates</h2>
<p>Jotform's template library is one of its biggest strengths, with templates for almost every industry and purpose. No alternative on this list matches its size. Haikuform has 900+ templates in 22 categories, written to be used as they are, with logic and endings already set; Typeform's library is smaller and carefully designed. If you build a new kind of form every week, Jotform's library may save you time. If you run a steady set of forms, a smaller library of good templates is usually enough.</p>

<h2>Security and compliance</h2>
<p>If you collect sensitive information, compare security carefully rather than relying on a list. Jotform offers options for regulated industries, such as HIPAA-friendly features, on certain plans, and publishes its compliance details. Check where each alternative stores data and which certifications the company holds itself. Haikuform stores data in Sydney, Australia, on Supabase and Vercel infrastructure with SOC 2 Type 2 reports, offers two-factor sign-in on every plan and SSO on Business and Agency; Haikuform doesn't yet have its own SOC 2 report, as our <a href="/security">security page</a> explains.</p>

<p>If you are choosing between Jotform and one other tool, see our <a href="/guides/jotform-vs-google-forms">Jotform vs Google Forms</a> and <a href="/guides/typeform-vs-jotform">Typeform vs Jotform</a> comparisons.</p>

<h2>Which Jotform features are hard to replace?</h2>
<p>Before you switch, check which Jotform features you actually use. Some are common, some are rare:</p>
{table(["Jotform feature", "Easy to replace?", "Where to find it"], [
  ("Payments", "Yes", "Haikuform, Paperform, Cognito Forms, Typeform, Youform (Pro)"),
  ("Conditional logic", "Yes", "Every tool on this list except Microsoft Forms' simple branching"),
  ("Calculations", "Yes", "Haikuform, Cognito Forms, Typeform, Paperform"),
  ("Appointments", "Mostly", "Haikuform built in; others through scheduling tools"),
  ("PDF documents from answers", "Sometimes", "Cognito Forms; Haikuform exports responses as PDF"),
  ("Approval workflows", "Sometimes", "Zoho Forms, Cognito Forms; Haikuform approval steps are new"),
  ("Offline mobile forms", "Sometimes", "Zoho Forms; Haikuform's mobile app works offline (new)"),
  ("App builder and tables", "Rarely", "Specialist tools such as Airtable"),
  ("Very large template library", "Partly", "Haikuform has 900+ templates in 22 categories"),
], hl=-1, caption="Based on each company's feature pages, December 2026. Features marked new on Haikuform are part of our launch build.")}
<p>If you depend on Jotform's app builder, tables or a niche widget, it may be best to keep Jotform for those forms and move the rest. Many teams find that 80 to 90 percent of their forms are everyday contact, lead, order and feedback forms that any good builder can handle.</p>

<h2>The best Jotform alternative for each kind of form</h2>
<h3>Contact and lead forms</h3>
<p>These are simple, so the builder matters less than speed, design and where answers go. Haikuform, Tally and Fillout all make them quickly, and Haikuform's one-question style often feels more personal on a phone. See our <a href="{BASE}/lead-generation-form-examples">lead form examples</a>.</p>
<h3>Order and payment forms</h3>
<p>Check payment providers and fees. Haikuform supports Stripe, Razorpay and PayPal on every plan with no Haikuform fee, which suits businesses selling in India as well as elsewhere. Paperform is strong for product catalogues.</p>
<h3>Registrations and applications</h3>
<p>Look at file upload limits, saving progress and capacity limits on options. Haikuform allows 10 MB per file on Free and 50 MB on Starter, saves answers as people go, and can cap how many people pick each option.</p>
<h3>Bookings</h3>
<p>Jotform's appointment field works well. Haikuform's booking question is the closest equivalent built into a form, with Google Calendar sync from Starter. Our <a href="{BASE}/booking-form">booking form guide</a> compares the options.</p>
<h3>Internal forms</h3>
<p>For staff requests and quick polls, Google Forms or Microsoft Forms may be all you need, at no extra cost.</p>
{figure(scene_route("Order form", [("Name", "Meera Iyer"), ("Item", "Custom hamper x 2"), ("Total", "₹4,800"), ("Paid", "UPI ✓")], [("grid", "Google Sheets", "Order row added"), ("mail", "Email", "Receipt sent"), ("chat", "Slack", "#orders ping")], cap="An order form in Haikuform: payment, receipt and order sheet in one step."))}


<h2>Jotform alternatives for schools, nonprofits and agencies</h2>
<h3>Schools and training providers</h3>
<p>Admissions enquiries, course registrations and fee payments are the most common school forms. Google Forms and Microsoft Forms cover internal surveys and quizzes at no cost. For public-facing admissions and fee forms, look for payments, file uploads without sign-in and a way to cap places per class. Haikuform's per-option limits close a class automatically when it's full, and our <a href="/templates/education">education templates</a> cover admissions and class registrations.</p>
<h3>Nonprofits</h3>
<p>Volunteer sign-ups, donation forms and beneficiary intake usually need many forms with modest volumes, which is exactly where form limits hurt. A builder with unlimited forms and payments on the free plan keeps costs down. Check whether the payment provider you use offers nonprofit rates; that's usually a bigger saving than the form builder's price.</p>
<h3>Agencies</h3>
<p>Agencies often outgrow Jotform's single-user plans first, because several people build forms for several clients. Look for separate client workspaces, full white-label and client logins. Haikuform's Agency plan includes your own workspace and 10 client workspaces, full white-label and client logins at $119 a month billed yearly.</p>

<h2>Signs it's time to leave Jotform</h2>
{ul(["You keep deleting old forms to stay under your plan's form limit.",
     "Colleagues share one login because a second user costs more.",
     "You use a handful of Jotform's features and find the rest in the way.",
     "You're paying for a higher plan because of one busy month a year.",
     "Your forms look dated next to your website, and changing that takes longer than it should."])}
<p>If two or more of these are true, it's worth trying an alternative with one real form. If none are, Jotform is probably still the right tool for you.</p>

<h2>How to move from Jotform</h2>
{ol(["List your forms and mark which ones are still live. Many accounts have old forms that can simply be closed.",
     "Note which Jotform features each live form uses: payments, logic, calculations, PDFs, approvals.",
     "Export submissions for each form to CSV or Excel, so you keep your records.",
     "Rebuild the everyday forms first, from templates or with an AI form builder.",
     "Recreate logic and calculations, then test each path with practice answers.",
     "Reconnect payments, Google Sheets, your CRM and email notifications.",
     "Change links on your website and in emails, then disable the old Jotform forms with a message pointing to the new ones."])}

<h2>When to stay with Jotform</h2>
<p>Stay with Jotform if you rely on its app builder, tables, approval flows or a specialist widget that no alternative offers, or if you work in a regulated field and need options Jotform provides on its higher plans. Jotform also makes sense if you have a few busy forms and value its huge template library more than seat or form limits.</p>

<h2>Our verdict</h2>
<p>If Jotform's form limits, single-user plans or busy builder are what bother you, Haikuform is the most complete alternative for everyday business forms: unlimited forms on every plan, payments and bookings on Free, and 3 seats from $15 a month billed yearly. Tally is the best free choice for simple forms, Fillout is best for teams who want free seats and database links, and Cognito Forms is the closest match for Jotform's heavier calculations and documents.</p>
'''
    faq = [
     ("What is the best alternative to Jotform?", "Haikuform for everyday business forms with no form limits, Tally for simple free forms, Fillout for teams and Cognito Forms for complex calculated forms."),
     ("Is there a free alternative to Jotform?", f"Yes. Haikuform, Tally, Fillout, Youform and Google Forms all allow unlimited forms on their free plans, against Jotform's 5, checked {C}."),
     ("How many forms does Jotform's free plan allow?", "5 forms and 100 submissions a month."),
     ("Why is Jotform expensive?", f"Jotform prices by forms and submissions, and each plan is for one user. For 60 forms you need the Gold plan at $99 a month billed yearly, checked {C}."),
     ("Can I move my Jotform forms to another builder?", "Most builders don't import Jotform forms directly. Export your submissions, then rebuild the forms from templates or with an AI form builder."),
     ("Is there a Jotform alternative with appointments?", "Yes. Haikuform has a booking question on every plan, with Google Calendar sync from Starter."),
     ("Which Jotform alternative works best in India?", "Haikuform supports Razorpay, including UPI, alongside Stripe and PayPal, with no Haikuform fee on any plan."),
    ]
    pillar("jotform-alternatives", "10 best Jotform alternatives in 2027 (no form limits) | Haikuform",
      "Jotform alternatives compared on form and seat limits, free plans, payments, logic and price. Which to choose for each kind of form, and how to move. Checked December 2026.",
      "The 10 best Jotform alternatives in 2027", "Jotform can do almost anything. If its form limits, one-user plans or busy builder are slowing you down, here's what to use instead.",
      f"Haikuform is the best Jotform alternative for everyday business forms: unlimited forms on every plan, payments with no Haikuform fee and bookings on the Free plan, and 3 seats from $15 a month billed yearly. Tally is the best simple free option, and Cognito Forms is closest for complex calculated forms. Jotform's free plan allows 5 forms and 100 submissions a month, checked {C}.",
      body, faq, kind="Comparison", items=["Haikuform", "Tally", "Fillout", "Typeform", "Cognito Forms", "Paperform", "Zoho Forms", "Google Forms", "Youform", "Microsoft Forms"],
      related=("typeform-vs-jotform-vs-google-forms", "typeform-alternatives", "best-online-form-builders", "quote-request-form"),
      lede_scene=figure(scene_build("Event registration", "Which session will you join?", ("Morning", "Afternoon", "Both"), cap="Haikuform's builder: add a question, a logic rule and a theme, then publish.")))
