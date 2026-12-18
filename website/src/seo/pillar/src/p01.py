from common import *

def build():
    C = PRICES_CHECKED
    tbl = table(["Tool", "Best for", "Free plan", "Entry paid plan, billed yearly", "One question at a time"], [
        ("<b>Haikuform</b>", "Conversational forms with payments and bookings", "Unlimited forms, fair use 5,000 responses a month", "$15 a month, 3 seats", "Yes, or a classic page"),
        ("Jotform", "Huge template and widget library", "5 forms, 100 submissions a month", "$34 a month (Bronze), 25 forms", "Card layout option"),
        ("Typeform", "Polished, brand-led forms", "10 responses a month", "$28 a month (Basic), 100 responses", "Yes"),
        ("Google Forms", "Free internal surveys", "Free with a Google account", "No paid form plan", "No"),
        ("Tally", "Doc-style builder, generous free plan", "Unlimited forms and submissions, fair use", "$24 a month billed monthly, 2 months off yearly", "Optional"),
        ("Fillout", "Teams on Airtable or Notion", "1,000 responses a month, unlimited seats", "$15 a month (Starter)", "Optional"),
        ("Paperform", "Forms that read like a web page", "30 submissions a month", "$49 a month (Pro)", "Optional"),
        ("Cognito Forms", "Calculations and repeating sections", "100 entries a month", "$19 a month (Pro)", "No"),
        ("Zoho Forms", "Teams already on Zoho", "3 forms, 500 submissions a month", "See Zoho's pricing page", "Card layout option"),
        ("Microsoft Forms", "Quick forms inside Microsoft 365", "Free personal accounts, up to 200 responses a form", "Comes with Microsoft 365", "No"),
        ("Youform", "Low-cost Typeform-style forms", "Unlimited forms and responses", "$20 a month (Pro)", "Yes"),
    ], hl=-1, caption=f"Free plan and price figures from each company's own pricing or help pages, checked {C}. Tally lists monthly prices only. Prices change, so check before you buy.")
    tbl = tbl.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)

    bars = scene_bars("Cheapest paid plan, per month, billed yearly", [
        ("Haikuform", 15, "$15", True), ("Fillout", 15, "$15", False), ("Cognito Forms", 19, "$19", False), ("Youform", 20, "$20", False),
        ("Tally", 20, "$20*", False), ("Typeform", 28, "$28", False), ("Jotform", 34, "$34", False), ("Paperform", 49, "$49", False)],
        "Bar chart of the cheapest paid plan for eight form builders, billed yearly: Haikuform $15, Fillout $15, Cognito Forms $19, Youform $20, Tally about $20, Typeform $28, Jotform $34, Paperform $49 a month",
        note=f"From each company's pricing page, checked {C}. *Tally lists $24 a month with 2 months off yearly, which works out at $20.")

    ABOUT.clear(); ABOUT.update({
     "Haikuform": "Haikuform is our form builder. It shows one question at a time by default, like a short conversation, and switches to a classic page with one setting. Everything a typical small business needs is on the Free plan: all 30 question types, logic, calculations, payments and bookings. Paid plans remove our badge, add seats, a custom domain, AI drafting and deeper integrations. The main difference from most builders here is pricing: paid plans don't count responses, so a busy month doesn't push you onto a bigger plan.",
     "Jotform": "Jotform has been around since 2006 and has grown into a broad suite: forms, PDF editing, approval flows, tables, apps and e-signatures. If you can think of a form feature, Jotform probably has a widget for it. That breadth comes with a busier builder and plans that limit both the number of forms and monthly submissions. The entry Bronze plan allows 25 forms and 1,000 submissions a month for one user.",
     "Typeform": "Typeform made conversational forms mainstream, and its forms still look and feel excellent. It's popular with marketing and research teams that care about the respondent's experience. The trade-off is cost per response: the Basic plan allows 100 responses a month and Plus 1,000, so busy forms need the Business plan or above. Typeform also lists industry plans such as Growth and Talent at higher prices.",
     "Google Forms": "Google Forms is the default for quick, free forms, and for good reason. It's free, familiar and sends answers to Google Sheets automatically. It's built for internal use, school quizzes and simple surveys, so it's light on branding, has no built-in payments or bookings and handles logic only by jumping between sections. For a customer-facing form, most teams eventually want more control over how it looks.",
     "Tally": "Tally builds forms like a document: you type, and slash commands add questions. Its free plan is famously generous, with unlimited forms and submissions within fair use, so it's a favourite with founders and indie makers. Paid plans add branding removal, custom domains and team features. Pricing is listed per month with two months off for yearly billing.",
     "Fillout": "Fillout is a newer builder that grew quickly among teams who keep their data in Airtable and Notion. Its free plan includes unlimited seats and 1,000 responses a month, which is generous for small teams. Paid plans start at $15 a month billed yearly, the same as Haikuform's Starter, and rise to $40 and $75.",
     "Paperform": "Paperform blends a form with a web page: you write text, add images and place questions in a free-flowing layout. That makes it good for order forms, small product pages and application pages. Its free plan is small at 30 submissions a month, and paid plans start at $49 a month billed yearly, with a 7-day trial.",
     "Cognito Forms": "Cognito Forms is a practical builder with strong maths. Calculated fields, repeating sections and conditional logic make it a good fit for order forms, quotes and applications with many rows. Plans cap entries each month, from 100 on the free plan to 25,000 on Business.",
     "Zoho Forms": "Zoho Forms is part of the Zoho suite, so it fits naturally with Zoho CRM, Zoho Desk and the rest. Paid plans include high submission limits. The free plan is tight, with 3 forms and 500 submissions a month for one user. Zoho's pricing page didn't show dollar prices when we checked, so confirm the cost in your region.",
     "Microsoft Forms": "Microsoft Forms comes with Microsoft accounts and Microsoft 365. It's simple, quick and links to Excel, which makes it popular for staff surveys, polls and classroom quizzes. Microsoft's own limits page lists up to 400 forms per person and 200 questions per form. Free personal accounts can collect up to 200 responses a form, paid personal accounts 1,000, and work or school accounts up to 5,000,000.",
     "Youform": "Youform is a newer, low-cost alternative to Typeform with a conversational style. Its free plan includes unlimited forms and responses. Stripe payments start on the Pro plan, and bookings work through Calendly, Cal.com or SavvyCal rather than a built-in booking question.",
    })
    tools = "".join([
     tool(1, "Haikuform", "Best all-round value", [("Free plan", "Unlimited forms, fair use 5,000 responses a month"), ("Paid from", "$15 a month, billed yearly"), ("Payments", "Stripe, Razorpay, PayPal, 0% Haikuform fee"), ("Style", "One question at a time or classic page")],
      ["All 30 question types, logic, payments and bookings on the Free plan", "Responses aren't capped on paid plans, only reviewed above fair use", "Razorpay with UPI for India, Stripe and PayPal elsewhere", "900+ templates and an AI form builder from Starter"],
      ["A newer product, so fewer third-party reviews and tutorials than older tools", "Zapier and Make apps arrive after launch; webhooks and n8n work today", "Data is hosted in Sydney, Australia, which some EU teams may need to review"],
      "you want conversational forms that look like your brand, take payments or bookings, and don't punish you for getting more responses.", us=True, link="/form-builder"),
     tool(2, "Jotform", "Best for range of features", [("Free plan", "5 forms, 100 submissions a month"), ("Paid from", "$34 a month (Bronze), billed yearly"), ("Forms on entry plan", "25"), ("Style", "Classic page, with a card layout")],
      ["A very large template library and many widgets", "PDF tools, approval flows, tables and apps in one account", "Long track record and plenty of help content"],
      ["Each plan caps forms and monthly submissions", "Paid plans are for one user", "The builder has a lot of menus, which takes time to learn"],
      "you need a toolbox that goes beyond forms, such as PDFs and approvals, and your volumes fit its caps."),
     tool(3, "Typeform", "Best for brand-led forms", [("Free plan", "10 responses a month"), ("Paid from", "$28 a month (Basic), billed yearly"), ("Responses on Basic", "100 a month"), ("Style", "One question at a time")],
      ["The tool that made one-question-at-a-time forms popular", "Strong design and a polished experience for respondents", "A big ecosystem of integrations"],
      ["Response caps are low for the price: 100 a month on Basic", "Its own badge stays on the Basic plan", "Seats are limited on lower plans"],
      "you send a modest number of high-value forms and the brand experience matters more than the cost per response."),
     tool(4, "Google Forms", "Best free option for internal use", [("Free plan", "Free with a Google account"), ("Paid plan", "None for forms alone"), ("Logic", "Go to a section based on an answer"), ("Style", "One page or sections")],
      ["Costs nothing and everyone knows how to use it", "Answers go straight into Google Sheets", "Good for internal surveys and quizzes"],
      ["Limited branding, so customer-facing forms look generic", "No built-in payments or bookings", "Logic works only at section level, from multiple choice and dropdown questions"],
      "the form is internal, simple and free matters more than how it looks."),
     tool(5, "Tally", "Best doc-style builder", [("Free plan", "Unlimited forms and submissions, fair use"), ("Paid from", "$24 a month billed monthly"), ("Yearly", "2 months off"), ("Style", "Doc-style page")],
      ["A very generous free plan", "You type a form like a document, which many people find fast", "Clean, simple forms"],
      ["Paid prices are listed monthly, with 2 months off for yearly", "The builder style suits people who like writing over dragging", "Fewer built-in extras for bookings"],
      "you want a free plan with almost no limits and like building a form the way you'd write a page."),
     tool(6, "Fillout", "Best for Airtable and Notion teams", [("Free plan", "Unlimited forms, 1,000 responses a month"), ("Paid from", "$15 a month (Starter), billed yearly"), ("Seats", "Unlimited on Free"), ("Style", "Classic or one question at a time")],
      ["Free plan has unlimited seats", "Popular with teams who keep data in Airtable or Notion", "Paid plans start at the same price as ours"],
      ["Free plan caps responses at 1,000 a month", "Higher plans climb to $40 and $75 a month billed yearly", "Many features sit on higher plans"],
      "your data lives in Airtable or Notion and you want the form to write straight into it."),
     tool(7, "Paperform", "Best for page-like forms", [("Free plan", "30 submissions a month"), ("Paid from", "$49 a month (Pro), billed yearly"), ("Trial", "7 days on paid plans"), ("Style", "Doc-style page or one question at a time")],
      ["Forms read like a web page, with images and text blocks", "Payments and product forms built in", "Unlimited submissions on paid plans, within fair use"],
      ["The most expensive entry plan in this list", "Free plan allows only 30 submissions a month"],
      "you want a form that doubles as a small landing page or order page and the price fits."),
     tool(8, "Cognito Forms", "Best for calculations", [("Free plan", "100 entries a month"), ("Paid from", "$19 a month (Pro), billed yearly"), ("Entries on Pro", "2,000 a month"), ("Style", "Classic page")],
      ["Strong calculations and repeating sections for complex forms", "Good for order forms and applications with many rows", "Clear plan tiers"],
      ["Entries are capped on every plan below Enterprise", "Looks more like a traditional form"],
      "your form does serious maths, such as quotes or order totals, and a classic layout is fine."),
     tool(9, "Zoho Forms", "Best for Zoho users", [("Free plan", "3 forms, 500 submissions a month, 1 user"), ("Paid plans", "Basic to Premium; see Zoho's pricing page"), ("Submissions", "10,000 to 150,000 a month on paid plans"), ("Style", "Classic or card layout")],
      ["Fits neatly into Zoho CRM and the rest of the Zoho suite", "Paid plans have high submission limits", "Offline and mobile options"],
      ["Free plan has only 3 forms", "Best value only if you already use Zoho"],
      "your team already runs on Zoho apps."),
     tool(10, "Microsoft Forms", "Best inside Microsoft 365", [("Free plan", "Personal accounts, up to 200 responses a form"), ("Work accounts", "Up to 5,000,000 responses a form"), ("Limits", "400 forms, 200 questions a form"), ("Style", "One page or sections")],
      ["Included with Microsoft 365 and works with Excel", "Familiar for staff in Microsoft workplaces", "Good for quick polls and quizzes"],
      ["Limited branding and design", "No built-in payments or bookings", "Free personal accounts stop at 200 responses a form"],
      "your team lives in Microsoft 365 and the form is internal."),
     tool(11, "Youform", "Best budget Typeform-style tool", [("Free plan", "Unlimited forms and responses"), ("Paid from", "$20 a month (Pro), billed yearly"), ("Payments", "Stripe, from Pro"), ("Style", "One question at a time")],
      ["Generous free plan for a conversational builder", "Low entry price"],
      ["Payments only from the Pro plan, through Stripe", "Bookings rely on Calendly, Cal.com or SavvyCal", "Business plan includes 5 users, then $10 each"],
      "you want a Typeform-style form on a tight budget and don't need payments on the free plan."),
    ])

    body = f'''
<h2>Quick comparison</h2>
<p>Here's how the eleven builders compare on the things that usually decide the choice: what the free plan allows, what the first paid plan costs and whether people see one question at a time. We make Haikuform, so we've tried to be fair: every figure about another tool comes from that company's own pricing or help page, with the date we checked it, and every review says where that tool beats us.</p>
{tbl}

<h2>How we compared them</h2>
<p>An online form builder is a tool for creating forms, surveys and quizzes in a browser, sharing them by link or on a website, and collecting the answers in one place. Most builders now cover the basics well: text and choice questions, a shareable link and a spreadsheet of answers. The differences that matter show up later, when you need more responses, a second teammate, a payment or a form that looks like your brand.</p>
<p>So we looked at eight things for each tool:</p>
{ul(["<b>Free plan:</b> how many forms and responses it allows, and whether it shows the tool's own branding.",
     "<b>Price as you grow:</b> the entry paid plan, billed yearly, and what it adds.",
     "<b>Response and form caps:</b> the limits that force an upgrade.",
     "<b>Seats:</b> how many teammates can work on forms without paying per user.",
     "<b>Logic and calculations:</b> showing the right next question, scoring and totals.",
     "<b>Payments and bookings:</b> whether you can take money or appointments inside the form, and any fee the builder adds.",
     "<b>Design and the phone experience:</b> how the form looks and feels, especially on a phone.",
     "<b>Integrations:</b> getting answers into Sheets, a CRM, Slack or your own systems."])}
<p>We read each tool's pricing page and help documents on {C}. We didn't run paid trials of every competitor, so where a detail depends on how a feature behaves in practice, we say so or leave it out.</p>

<h2>The four kinds of form builder</h2>
<p>Form builders fall into four broad styles. Knowing which style suits you narrows the list quickly.</p>
<div class="two-col">
<div class="mini"><h4>Conversational builders</h4><p>Show one question at a time, like a chat. Haikuform, Typeform and Youform work this way. They tend to suit customer-facing forms and phones, and many people find them more pleasant to fill in. Read more in our guide to <a href="{BASE}/conversational-forms">conversational forms</a>.</p></div>
<div class="mini"><h4>Classic page builders</h4><p>Show every field on one page, with drag-and-drop building. Jotform, Cognito Forms, Zoho Forms and the WordPress plugins mostly work this way. They suit long internal forms where people want to see everything at once.</p></div>
<div class="mini"><h4>Doc-style builders</h4><p>Let you type a form like a document. Tally and Paperform lead here. They're fast to build with if you like writing, and the result reads like a page.</p></div>
<div class="mini"><h4>Office suite forms</h4><p>Google Forms and Microsoft Forms come with your workplace account. They're free or already paid for, and simple by design, which makes them ideal for staff surveys and quizzes.</p></div>
</div>
<p>Haikuform lets you switch any form between one question at a time and a classic page, so you can use the style that fits each job without changing tools.</p>

<h2>The 11 best online form builders</h2>
<p>The list starts with Haikuform because it's our product and we think it's the best fit for most small and growing teams. The rest are ordered by how broadly useful they are. Each one is the right choice for someone.</p>
{tools}

<p>New to building forms without a developer? Our guide to the <a href="/no-code-form-builder">no-code form builder</a> explains what you can build without code and where code still helps.</p>

<h2>What does an online form builder cost?</h2>
<p>Most form builders have a free plan and three or four paid plans. Paid plans usually cost between $15 and $100 a month, billed yearly, with a 15 to 30% saving over monthly billing. The headline price matters less than what it includes, because the cap you hit first decides when you pay more.</p>
{figure(bars)}
<p>Three caps decide most upgrades:</p>
{ul(["<b>Responses.</b> Typeform's Basic plan allows 100 responses a month and Jotform's Bronze plan 1,000. If a single campaign can bring in a few thousand answers, a response cap turns a cheap plan into an expensive one. Haikuform's paid plans have no response cap, only a fair-use review above 10,000, 25,000 or 50,000 a month depending on the plan.",
     "<b>Forms.</b> Jotform limits forms on every plan, from 5 on its free plan to 100 on Gold. Zoho Forms allows 3 on its free plan. Most newer builders, including Haikuform, Tally, Fillout and Youform, don't limit the number of forms.",
     "<b>Seats.</b> Many entry plans are for one person. Haikuform's Starter plan includes 3 seats, Pro includes 10 and Business has unlimited seats."])}
<p>Payment fees are the hidden cost. Some builders add their own percentage on top of what Stripe or PayPal charge. Haikuform charges a 0% fee on every plan; your payment provider's own fees still apply. Before you choose, check the builder's fee on the plan you'd actually use.</p>

<h2>What to look for in an online form builder</h2>
<h3>Does it fit the job, not just the form?</h3>
<p>Start with the outcome. A lead form that books a call needs logic and a calendar. A workshop sign-up needs a payment. A customer survey needs a good summary of answers. Pick the builder that finishes the job inside the form, so you're not stitching three tools together.</p>
<h3>How does it feel on a phone?</h3>
<p>Most people now open forms on their phones. A long page of small fields is hard work on a small screen. One question at a time, with big tap targets, usually feels lighter. Open a sample form from each builder on your own phone before you decide.</p>
{figure(scene_phone("booking", "A booking form on a phone: one question per screen, then a time slot."))}
<h3>Can it show the right questions to the right people?</h3>
<p>Conditional logic, also called branching or skip logic, hides questions that don't apply. It's the single biggest way to make a long form feel short. Check whether rules can combine several answers, whether you can show or hide a single question or only jump between sections, and whether you can see all the paths in one view. Our guide to <a href="{BASE}/conditional-logic-forms">conditional logic in forms</a> goes into detail.</p>
{figure(scene_logic("A visual logic map: a budget question sends larger projects to a sales call and smaller ones to a guide."))}
<h3>Will it look like your brand?</h3>
<p>For customer-facing forms, the free plan's badge and a generic theme can cost trust. Look for your own colours, fonts and logo, a custom domain and the option to remove the builder's branding on the plan you can afford.</p>
<h3>Where do the answers go?</h3>
<p>Every builder has a responses table. The question is what happens next. Check for direct connections to the tools you use today, such as Google Sheets, Slack, HubSpot or Notion, plus webhooks or an API for anything else.</p>
<h3>Is your data handled properly?</h3>
<p>Read where the data is stored, who the tool's subprocessors are and what security reports it can share. Haikuform stores data in Sydney, Australia, on Supabase and Vercel, both of which hold SOC 2 Type 2 reports for their infrastructure. Haikuform hasn't completed its own SOC 2 audit yet, and we say so on our <a href="/security">security page</a>.</p>
<h3>Can everyone fill it in?</h3>
<p>Forms should work with a keyboard and a screen reader, with clear labels and error messages. Ask each vendor about accessibility and test a form with your keyboard alone.</p>

<h2>Features compared</h2>
<p>Prices are only half the story. This table shows which core features each builder offers on its own, without add-ons. Each entry is what the company describes on its own site or help docs.</p>
{table(["Tool", "Logic", "Payments in the form", "Bookings in the form", "Remove branding"], [
  ("<b>Haikuform</b>", "Every plan", "Every plan, 0% Haikuform fee", "Every plan", "From Starter"),
  ("Jotform", "Yes", "Yes", "Appointment field", "Paid plans"),
  ("Typeform", "Yes", "Yes, via Stripe", "Via integrations", "Not on Basic"),
  ("Google Forms", "Section jumps only", "No", "No", "No custom branding"),
  ("Tally", "Yes", "Yes, via Stripe", "Via integrations", "Pro"),
  ("Fillout", "Yes", "Yes", "Fillout Scheduling", "Paid plans"),
  ("Paperform", "Yes", "Yes", "Yes", "Paid plans"),
  ("Cognito Forms", "Yes", "Yes", "Possible, with its set-up guide", "Paid plans"),
  ("Microsoft Forms", "Branching", "No", "No", "No custom branding"),
], hl=-1, caption=f"From each company's feature pages and help docs, December 2026. We haven't tested every plan, and feature names differ between tools, so check the plan that includes each one.").replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)}

<h2>Mistakes to avoid when choosing</h2>
{ul(["<b>Choosing on the free plan alone.</b> Free plans are for trying. Look at the plan you'll need in six months, when responses and teammates grow.",
     "<b>Ignoring the response cap.</b> A $28 plan that allows 100 responses a month costs far more per answer than a $15 plan with no cap.",
     "<b>Forgetting payment fees.</b> A builder that adds 1 to 3% to each payment can cost more than its subscription if you sell through forms.",
     "<b>Testing only on a laptop.</b> Open each sample form on your phone, because that's where most people will fill it in.",
     "<b>Skipping the export.</b> Check that you can export responses to CSV or Excel at any time, so you're never locked in.",
     "<b>Not checking where data lives.</b> If you collect personal or health data, read the vendor's privacy terms and data location before you go live."])}

<h2>Which form builder should you choose?</h2>
{ul(["<b>For a small business or freelancer taking bookings or payments:</b> Haikuform, because both are on the Free plan with no Haikuform fee.",
     "<b>For a quick internal survey at no cost:</b> Google Forms, or Microsoft Forms if you work in Microsoft 365.",
     "<b>For a brand-led campaign with a modest number of responses:</b> Typeform or Haikuform.",
     "<b>For a toolbox with PDFs, approvals and thousands of templates:</b> Jotform.",
     "<b>For the most generous free plan:</b> Tally, with Haikuform and Youform close behind.",
     "<b>For forms that write into Airtable or Notion:</b> Fillout.",
     "<b>For complex calculations and repeating rows:</b> Cognito Forms.",
     "<b>For teams in India collecting fees by UPI:</b> Haikuform with Razorpay."])}

<h2>How to switch form builders</h2>
<p>Moving is easier than it looks, because a form is mostly its questions and settings. Here's the order we suggest:</p>
{ol(["Export your old responses to CSV or Excel, so you keep your history.",
     "List the forms that are live and still collecting answers. Move those first.",
     "Rebuild each form. In Haikuform, paste the old form's questions into the <a href=\"/ai-form-builder\">AI form builder</a> and it builds a draft with the right question types.",
     "Reconnect where answers go, such as your Google Sheet, CRM or Slack channel.",
     "Swap the old link or embed code on your website and in emails.",
     "Leave the old form open for a week with a note pointing to the new one, then close it."])}
<p>If you're coming from a specific tool, our comparisons cover the details: <a href="/compare/typeform">Haikuform vs Typeform</a>, <a href="/compare/jotform">vs Jotform</a>, <a href="/compare/google-forms">vs Google Forms</a> and <a href="/compare/tally">vs Tally</a>.</p>

<h2>Our verdict</h2>
<p>There's no single best form builder for everyone. Google Forms and Microsoft Forms are hard to beat for free internal forms. Jotform is the broadest toolbox. Typeform set the standard for design. Tally has the most generous free plan. For most small and growing teams that send forms to customers, we built Haikuform to be the best balance: the conversational feel people like, payments and bookings with no Haikuform fee, and pricing that doesn't climb as responses grow.</p>
'''
    faq = [
     ("What is the best online form builder?", "It depends on the job. For customer-facing forms with payments or bookings, we recommend Haikuform. For free internal forms, Google Forms or Microsoft Forms. For the widest range of extra tools, Jotform. For brand-led forms with low volumes, Typeform."),
     ("What is the best free online form builder?", f"Tally and Haikuform have the most generous free plans: both allow unlimited forms, and Haikuform's includes payments and bookings. Google Forms is free with no response limit for basic forms. See our guide to the <a href=\"{BASE}/best-free-form-builders\">best free form builders</a>."),
     ("Which form builder has no response limit?", f"Google Forms has no stated response cap. Tally and Youform offer unlimited responses on their free plans within fair use. Haikuform has no response cap on any plan, with a fair-use review above 5,000 responses a month on Free. Typeform, Jotform, Fillout, Paperform and Cognito Forms cap responses on some or all plans, as checked on {C}."),
     ("Is Typeform or Jotform better?", f"Typeform is better for polished, one-question-at-a-time forms. Jotform is better if you need many templates, widgets and PDF tools. We compare them in detail in <a href=\"{BASE}/typeform-vs-jotform-vs-google-forms\">Typeform vs Jotform vs Google Forms</a>."),
     ("Can I take payments in an online form?", "Yes, in most paid builders and in Haikuform's Free plan. Haikuform works with Stripe, Razorpay and PayPal, with a 0% Haikuform fee. Google Forms and Microsoft Forms need add-ons or other tools for payments."),
     ("Do online form builders work on phones?", "Yes, but the experience varies. One-question-at-a-time builders such as Haikuform, Typeform and Youform tend to feel easier on a small screen than long single-page forms."),
     ("How much should I pay for a form builder?", "Entry paid plans run from about $15 to $50 a month billed yearly. Compare what each plan includes, especially response caps, form caps, seats and payment fees, rather than the headline price."),
     ("Is Haikuform's ranking here biased?", "We make Haikuform, so read our view with that in mind. We've used each company's own published figures, dated every price, and said where each competitor does better than we do."),
    ]
    items = ["Haikuform", "Jotform", "Typeform", "Google Forms", "Tally", "Fillout", "Paperform", "Cognito Forms", "Zoho Forms", "Microsoft Forms", "Youform"]
    pillar("best-online-form-builders", "11 best online form builders in 2027, compared | Haikuform",
      "We compared 11 online form builders on free plans, prices, response limits, logic, payments and design. Prices checked December 2026.",
      "The 11 best online form builders in 2027", "We compared eleven popular form builders on what their free plans really include, what you pay as you grow, and which jobs each does best.",
      "For most small and growing teams sending forms to customers, Haikuform is the best value: conversational forms, payments and bookings on the Free plan, and paid plans from $15 a month with no response cap. Google Forms is best for free internal forms, Jotform for the widest toolbox and Typeform for brand-led forms with low volumes.",
      body, faq, kind="Comparison", items=items, related=("best-free-form-builders", "typeform-vs-jotform-vs-google-forms", "google-forms-alternatives", "typeform-alternatives"),
      lede_scene=figure(scene_build("Workshop sign-up", "Which day will you attend?", ("Saturday", "Sunday", "Both days"), "Building a form in Haikuform: add a question, add logic, pick a theme and publish.")))
