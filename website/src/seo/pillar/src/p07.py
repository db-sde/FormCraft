from common import *

def build():
    C = PRICES_CHECKED
    glance = table(["", "Typeform", "Jotform", "Google Forms"], [
        ("Free plan", "10 responses a month", "5 forms, 100 submissions a month", "Free, no stated cap"),
        ("Cheapest paid plan", "Basic: $28 a month yearly, $39 monthly", "Bronze: $34 a month yearly, $39 monthly", "None needed"),
        ("Responses on cheapest paid plan", "100 a month", "1,000 a month, 25 forms", "n/a"),
        ("Seats on cheapest paid plan", "1", "1", "Share with any Google user"),
        ("Form style", "One question at a time", "Classic page or card form", "Classic page with sections"),
        ("Logic", "Branching, scoring, calculations", "Conditions, calculations, approvals", "Jump to section"),
        ("Payments in the form", "Yes, through Stripe", "Yes, many providers", "No"),
        ("Design control", "Strong", "Strong, with many themes", "Basic"),
        ("Templates", "Large library", "Very large library", "A handful"),
        ("Best for", "Polished, low-volume forms", "Feature-heavy business forms", "Free internal forms"),
    ], hl=-1, caption=f"From Typeform's and Jotform's pricing pages and Google's help pages, checked {C}.")
    cost = table(["Monthly responses you need", "Typeform", "Jotform", "Google Forms", "Haikuform"], [
        ("Up to 10", "Free", "Free (5 forms)", "Free", "Free"),
        ("Up to 100", "$28 (Basic)", "Free (5 forms)", "Free", "Free"),
        ("Up to 1,000", "$56 (Plus)", "$34 (Bronze, 25 forms)", "Free", "Free"),
        ("Up to 2,500", "$91 (Business)", "$39 (Silver, 50 forms)", "Free", "Free"),
        ("Up to 10,000", "$91 (Business)", "$99 (Gold, 100 forms)", "Free", "$15 (Starter, fair use)"),
    ], hl=4, caption=f"Monthly price billed yearly, for one person, in US dollars, checked {C}. Haikuform's limits are fair-use review points, not hard caps. Higher volumes on Typeform and Jotform need custom plans.")
    bars = scene_bars("Cost a month for 1,000 responses", [
        ("Typeform", 56, "$56", False), ("Jotform", 34, "$34", False), ("Haikuform", 0, "$0", True), ("Google Forms", 0, "$0", False)],
        "Bar chart of monthly cost for 1,000 responses: Typeform $56, Jotform $34, Haikuform $0, Google Forms $0",
        note=f"Billed yearly, one user, checked {C}.")

    body = f'''
<h2>Typeform vs Jotform vs Google Forms at a glance</h2>
<p>These three are the form builders people compare most, and they're built for different jobs. Typeform is about the experience of answering. Jotform is about having a feature for every business need. Google Forms is about being free and simple. The table shows how they differ on the points that usually decide it.</p>
{glance}


<h2>How we compared them</h2>
<p>We read each tool's pricing page, feature pages and help docs in December 2026, and compared the plans a small business or a solo professional would actually buy. We priced everything for one user, billed yearly, in US dollars. We haven't tested every feature on every plan, so where a detail depends on the plan, we say so and suggest checking the vendor's page. We make Haikuform, which we mention where it's relevant; the comparison of the three tools themselves stands on its own.</p>


<p>If you have already ruled out Jotform, our head-to-head <a href="/guides/typeform-vs-google-forms">Typeform vs Google Forms</a> guide compares just those two.</p>

<h2>Each tool in brief</h2>
<h3>Typeform: strengths and weaknesses</h3>
<p>Typeform started the trend for forms that ask one question at a time, and it still sets the standard for how a form can feel. Its builder is tidy, its templates are well designed, and features like hidden fields, scoring and calculations make it useful for lead qualification and quizzes as well as surveys.</p>
{ul(["<b>Strengths:</b> the best-known conversational style, strong design control, good integrations, logic that handles scoring and branching well.",
     "<b>Weaknesses:</b> response limits are tight on lower plans and count across all forms, seats cost more on the entry plan, and costs climb fast once a form gets busy."])}
<h3>Jotform: strengths and weaknesses</h3>
<p>Jotform has been around for many years and it shows in the depth of the product. Beyond forms it offers tables, reports, PDF generation, approval workflows, a mobile app and an app builder. For a business that wants its forms to drive a whole process, that range is valuable.</p>
{ul(["<b>Strengths:</b> very large template and widget library, many payment providers, approvals and documents, options for regulated industries on certain plans.",
     "<b>Weaknesses:</b> the builder can feel crowded, the free plan allows only 5 forms, paid plans limit the number of forms, and individual plans are for one user."])}
<h3>Google Forms: strengths and weaknesses</h3>
<p>Google Forms is free, quick and already in the hands of anyone with a Google account. Its tight link with Google Sheets and Google Classroom makes it the default for schools and internal teams.</p>
{ul(["<b>Strengths:</b> free with no stated response cap, very easy to use, automatic Google Sheets link, quiz grading.",
     "<b>Weaknesses:</b> plain design, logic limited to section jumps, no payments or bookings, file uploads require respondents to sign in to Google."])}

<h2>Price: what each costs as you grow</h2>
<p>Price is where the three differ most, because each one limits something different. Typeform limits responses, Jotform limits forms and submissions, and Google Forms limits features rather than volume. The best way to compare is by the number of responses you expect each month.</p>
{cost}
{figure(bars)}
<p>For low volumes, all three can be free. Once you pass 100 responses a month, Typeform needs a paid plan, and its price rises quickly with volume. Jotform's paid plans are cheaper per response but limit how many forms you can have. Google Forms stays free at any volume, but you get none of the business features. We've included Haikuform in the table because it's what we built for people stuck between these three: unlimited forms, fair use of 5,000 responses a month on the Free plan and 10,000 on Starter.</p>

<h2>Ease of use</h2>
<h3>Typeform</h3>
<p>Typeform's builder is clean and calm. You add one question at a time and see it as respondents will. It's easy to learn, though some advanced settings, like logic, sit in a separate view that takes a little getting used to.</p>
<h3>Jotform</h3>
<p>Jotform's drag-and-drop builder can do a great deal, and that shows. There are many panels, widgets and settings, which is powerful once you know your way around and a little overwhelming on day one.</p>
<h3>Google Forms</h3>
<p>Google Forms is the easiest of the three because it does the least. Most people can build a form in minutes without any help. The trade-off comes later, when you want something it doesn't do.</p>

<h2>Design and the respondent's experience</h2>
<p>Typeform's one-question-at-a-time style is its signature. On a phone it feels more like a conversation than paperwork, and for longer forms that often means more people finish. You can control fonts, colours, backgrounds and layouts in detail.</p>
<p>Jotform offers both a classic page and a card-style form that shows one question at a time, plus a large set of themes. Its forms can look as polished as Typeform's, though getting there takes more settings.</p>
<p>Google Forms lets you add a header image and change the colour and font. Every Google Form looks broadly the same, which is fine for internal use and less fine for a customer-facing form.</p>
{figure(scene_split("The same questions as a classic page and as one question at a time. Typeform defaults to the right, Google Forms to the left, Jotform and Haikuform offer both."))}
<p>Which style works better depends on the form. Our <a href="{BASE}/conversational-forms">guide to conversational forms</a> explains when one question at a time helps and when a classic page is quicker.</p>

<h2>Question types and logic</h2>
<p>All three cover the basics: short and long text, multiple choice, checkboxes, dropdowns, scales, dates and file uploads. Jotform goes furthest, with hundreds of widgets for things like signatures, product lists and appointment slots. Typeform covers the common types well and adds ranking, picture choice and payment questions. Google Forms covers the essentials plus grids and quiz grading.</p>
<p>Logic is where the gap is biggest. Google Forms can only jump to a different section based on a multiple-choice or dropdown answer. Typeform's logic can branch, score answers and calculate totals. Jotform's conditions can show or hide fields, calculate values, send different emails and route forms for approval. For anything beyond a simple branch, Typeform or Jotform will serve you better than Google Forms. See our <a href="{BASE}/conditional-logic-forms">guide to conditional logic</a> for examples.</p>

<h2>Payments</h2>
<p>If your form takes money, Google Forms is out unless you add a separate payment step. Typeform takes payments through Stripe. Jotform connects to many payment providers, including Stripe, PayPal and Square, which matters if you sell in countries where Stripe isn't available or your customers prefer another method. Check each one's pricing page for whether payment features are on your plan, and whether the builder adds its own fee on top of your payment provider's.</p>
{figure(scene_phone("payment", "A payment inside the form: the respondent pays as they finish, and the order and payment stay together."))}


<h2>The same form in all three</h2>
<p>To make the differences concrete, imagine a one-day workshop. You need each person's name and email, which session they want, any dietary needs, and a fee of $40 paid when they register. Here's how it goes in each tool.</p>
<h3>In Google Forms</h3>
<p>Building the questions takes a few minutes. You can't take the $40 in the form, so you add a line saying "We'll email you a payment link", then send links by hand and match payments to names in a spreadsheet. If someone picks a session that's full, you have to email them back.</p>
<h3>In Typeform</h3>
<p>The form looks great and asks one question at a time, and you add a payment question connected to Stripe. With a few dozen sign-ups, a lower plan may be enough. If 300 people register in a month, you'll need a plan that allows that many responses, which on Typeform's pricing means the Plus or Business plan.</p>
<h3>In Jotform</h3>
<p>You pick an event registration template, add a payment field with your provider and set a limit on each session. Jotform can generate a PDF ticket and send a confirmation. If this is one of many forms you run, keep an eye on the 25-form limit on Bronze.</p>
<h3>In Haikuform</h3>
<p>You start from an event template or describe it to the AI form builder on a paid plan, add a payment question with Stripe, Razorpay or PayPal, and the registration and payment arrive together. On the Free plan, 300 registrations a month is well within fair use, and there's no Haikuform fee on the payments.</p>

<h2>Limits and costs to watch for</h2>
{ul(["<b>Typeform counts responses across all your forms.</b> A busy month on one form uses up the allowance for the others.",
     "<b>Jotform limits forms as well as submissions.</b> Plans also limit other things, such as storage, so read the full plan table rather than just the headline number.",
     "<b>Google Forms has no business features to pay for</b>, so the cost shows up as time spent on manual work instead.",
     "<b>Seats cost extra</b> on Typeform and Jotform's individual plans. If three people need to build forms, compare team pricing, not the solo price.",
     "<b>Monthly billing costs more.</b> All the prices above are for yearly billing. Typeform's Basic plan is $39 billed monthly and Jotform's Bronze is $39."])}

<h2>Integrations and where answers go</h2>
<p>Google Forms sends answers to Google Sheets automatically, and that's its main integration. Typeform and Jotform both connect to the usual tools: Google Sheets, Slack, HubSpot, Mailchimp, Salesforce and many more, plus Zapier for everything else. Jotform also adds its own tools around forms, like tables, reports, PDF documents and an app builder.</p>

<h2>Templates</h2>
<p>Jotform has one of the largest template libraries of any form builder, covering almost every industry. Typeform's library is smaller but carefully designed. Google Forms has a few basic templates. If you want to start from something close to your exact use case, Jotform's library is hard to beat; Haikuform has 900+ templates in 22 categories, all usable on the Free plan.</p>

<h2>Teams and collaboration</h2>
<p>Google Forms lets you add any Google user as an editor, free. Typeform's Basic plan is for one person, and Plus adds 3 seats. Jotform's individual plans are for one user, with team features on higher or custom plans. If several people need to build forms, check the seat counts carefully; they can cost more than the plan itself.</p>

<h2>Security and data</h2>
<p>All three run on large, established infrastructure and use encrypted connections. Jotform offers options aimed at regulated industries, such as HIPAA-friendly features, on certain plans. Typeform and Jotform both publish details on where data is stored and their compliance certificates on their own security pages. Google Forms follows Google Workspace's policies. If you collect sensitive data, read each tool's security page and terms before you start, rather than relying on any comparison, including ours.</p>


<p>For the full two-way comparison, see our <a href="/guides/typeform-vs-jotform">Typeform vs Jotform</a> guide.</p>

<h2>Typeform vs Jotform: head to head</h2>
<p>This is the closest contest of the three, because both are built for business forms. The difference is philosophy. Typeform gives you fewer, well-designed pieces and focuses on how the form feels to answer. Jotform gives you a piece for almost everything and focuses on what the form can do afterwards: documents, approvals, tables and apps.</p>
{ul(["<b>Choose Typeform</b> for lead forms, brand surveys and quizzes where the experience is part of the message, and where volumes stay modest.",
     "<b>Choose Jotform</b> for operational forms such as orders, registrations with approvals, signed documents and anything that needs a specific widget or payment provider.",
     "<b>On price</b>, Jotform is cheaper per response at most volumes, while Typeform doesn't limit the number of forms the way Jotform does."])}

<h2>Typeform vs Google Forms: head to head</h2>
<p>Here the choice is about design and budget. Google Forms is free, unlimited and quick, but looks plain and can't take payments. Typeform looks far better, feels better on a phone and handles logic and payments, but starts at $28 a month billed yearly for just 100 responses. If your form is customer-facing and only gets a few dozen responses a month, Typeform's look can be worth it. If it gets hundreds, the cost adds up quickly, and a cheaper builder with the same style may be a better fit.</p>

<p>For the full two-way comparison, see our <a href="/guides/jotform-vs-google-forms">Jotform vs Google Forms</a> guide.</p>

<h2>Jotform vs Google Forms: head to head</h2>
<p>Jotform is what many people move to when they outgrow Google Forms, because it fills nearly every gap: payments, themes, detailed logic, uploads without a Google sign-in and thousands of templates. The catch is the free plan, which allows only 5 forms and 100 submissions a month, against Google Forms' no stated cap. If you have many forms with low volume, Google Forms or a builder with unlimited free forms may serve you better. If you have a few important forms that need business features, Jotform's Bronze plan at $34 a month billed yearly is a common step up.</p>


<h2>Questions to ask before you choose</h2>
{ol(["<b>Who answers the form?</b> Colleagues and students are happy with Google Forms. Customers judge your business by it.",
     "<b>How many responses a month, at your busiest?</b> Plan for your peak month, not your average. Per-response pricing hurts most in a good month.",
     "<b>Does the form take money or bookings?</b> If yes, Google Forms needs workarounds, and you should check which payment providers and fees each builder supports.",
     "<b>How many forms will you run?</b> If it's dozens, Jotform's form limits matter. If it's two or three busy ones, Typeform's response limits matter.",
     "<b>How many people will build forms?</b> Seat costs can be bigger than plan costs.",
     "<b>Where do answers need to go?</b> List the tools, then check each builder connects to them without paying for an extra service."])}

<h2>Which one should you choose?</h2>
{table(["Pick", "If"], [
  ("<b>Google Forms</b>", "The form is internal, free matters most and you don't need payments, branding or detailed logic."),
  ("<b>Typeform</b>", "The experience of answering matters most, your volumes are low and your budget allows for per-response pricing."),
  ("<b>Jotform</b>", "You need a specific advanced feature, like approvals, PDF output or a particular payment provider, and don't mind a busier builder."),
  ("<b>Haikuform</b>", "You want Typeform-style forms, payments and bookings without per-response pricing, starting on a free plan."),
], hl=-1)}


<h2>Switching between them</h2>
<p>None of the three imports forms from the others in a way that copies everything exactly. In practice, moving a form means rebuilding it from a template, then exporting your old responses to a spreadsheet so you keep the history. For a handful of forms, that's an afternoon's work. Plan the move for a quiet week, change your website links on the day you switch, and close the old form with a note pointing to the new one.</p>

<h2>Where Haikuform fits</h2>
<p>We built Haikuform for people who feel stuck between these three. Google Forms was too plain, Typeform got expensive as responses grew, and Jotform had more than they needed. Haikuform's Free plan includes unlimited forms, all 30 question types, logic, calculations, payments with no Haikuform fee and bookings, with fair use of 5,000 responses a month. Forms can be one question at a time or a classic page. Paid plans start at $15 a month billed yearly and add your own domain, more seats and the AI form builder.</p>
<p>We're newer than all three, so we have fewer third-party add-ons than Jotform or Typeform, and Zapier and Make connections are coming after launch. If you need those today, factor that in. Our full comparisons with <a href="/compare/typeform">Typeform</a>, <a href="/compare/jotform">Jotform</a> and <a href="/compare/google-forms">Google Forms</a> go into more detail.</p>

<h2>Our verdict</h2>
<p>There's no single winner, because these three tools were built for different people. Google Forms wins on cost and simplicity, and it's the right answer for internal and classroom forms. Typeform wins on the feel of the form and is worth its price when a small number of high-value responses matter more than volume. Jotform wins on range and suits businesses that want forms to run a whole process, from payment to PDF to approval.</p>
<p>If none of those fits exactly, because you want Typeform's style with Google Forms' generosity and some of Jotform's business features, that's the gap we built Haikuform to fill. Try the free plans side by side with one real form; you'll know within an afternoon which one suits you.</p>
'''
    faq = [
     ("Is Typeform better than Jotform?", "Typeform is better for polished, one-question-at-a-time forms at low volume. Jotform is better when you need many features, payment providers or templates. Neither is better for every job."),
     ("Is Jotform better than Google Forms?", "For business forms, usually yes: Jotform adds payments, detailed logic, themes and many integrations. For free internal forms, Google Forms is simpler and has no limits on responses."),
     ("Which is cheapest: Typeform, Jotform or Google Forms?", f"Google Forms is free. For 1,000 responses a month, Jotform's Bronze plan is $34 a month and Typeform's Plus plan is $56 a month, both billed yearly, checked {C}."),
     ("Can Google Forms do what Typeform does?", "Not fully. Google Forms doesn't show one question at a time, has limited design options and simpler logic, and can't take payments."),
     ("Does Typeform have a free plan?", f"Yes, with 10 responses a month across all forms, checked {C}."),
     ("Does Jotform have a free plan?", "Yes. Jotform's free Starter plan allows 5 forms and 100 submissions a month."),
     ("Is there an alternative that combines all three?", "Haikuform aims to: one-question-at-a-time or classic forms, payments and bookings, on a free plan with unlimited forms and fair use of 5,000 responses a month."),
    ]
    pillar("typeform-vs-jotform-vs-google-forms", "Typeform vs Jotform vs Google Forms (2027): price, features, verdict | Haikuform",
      "Typeform, Jotform and Google Forms compared on price at each response volume, design, logic, payments, integrations and teams, with a clear pick for each job.",
      "Typeform vs Jotform vs Google Forms: which should you use?", "Three of the most popular form builders, compared honestly on price, design, logic, payments and teams.",
      f"Use Google Forms for free internal forms, Typeform for polished one-question-at-a-time forms at low volume, and Jotform when you need many features or payment providers. For 1,000 responses a month, Google Forms is free, Jotform costs $34 a month and Typeform $56, billed yearly and checked {C}.",
      body, faq, kind="Comparison", items=["Typeform", "Jotform", "Google Forms"],
      related=("typeform-alternatives", "jotform-alternatives", "google-forms-alternatives", "best-online-form-builders"))
