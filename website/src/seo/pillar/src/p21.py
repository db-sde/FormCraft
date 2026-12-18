from alt import *

def build():
    tp = table(["Plan", "Price", "What it adds"], [
        ("Free", "$0", "Unlimited forms and submissions within fair use, logic, file uploads and payments"),
        ("Pro", "$24 a month, billed monthly", "Removes Tally branding, adds custom domains, team members and more workflow options"),
        ("Business", "$74 a month, billed monthly", "Larger teams and more advanced controls"),
        ("Yearly billing", "Two months off", "So Pro works out at about $20 a month"),
    ], hl=-1, caption=f"From Tally's pricing page, checked {C}. Plan names and limits can change; check the page before you buy.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "One question at a time", "Payments"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "$15 a month yearly", "Yes, or classic page", "Stripe, Razorpay, PayPal; no Haikuform fee"),
        ("Tally", "Unlimited, fair use", "$24 a month monthly", "No, page by default", "Stripe"),
        ("Fillout", "1,000 responses a month", "$15 a month yearly", "Optional", "Stripe"),
        ("Youform", "Unlimited", "$20 a month yearly", "Yes", "Stripe"),
        ("Typeform", "10 responses a month", "$28 a month yearly", "Yes", "Stripe"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Card forms", "Many gateways"),
        ("Google Forms", "Free, no stated cap", "Free", "No", "Add-on only"),
        ("Paperform", "30 a month", "$49 a month yearly", "Optional", "Several"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "No", "Several"),
    ], hl=-1, caption=f"From each company's own pricing page, checked {C}. Payment options are those each tool lists on its site."))

    bars = scene_bars("Cost of a year without the free badge, one person", [
        ("Paperform", 588, "$588", False), ("Jotform", 408, "$408", False), ("Typeform", 336, "$336", False),
        ("Tally", 240, "$240", False), ("Youform", 240, "$240", False), ("Fillout", 180, "$180", False), ("Haikuform", 180, "$180", True)],
        "Bar chart of a year's cost on the cheapest plan that removes branding: Paperform $588, Jotform $408, Typeform $336, Tally $240, Youform $240, Fillout $180 and Haikuform $180",
        note=f"Cheapest plan that removes the maker's branding, billed yearly where offered, checked {C}. Tally's yearly price is its $24 monthly price with two months off.")

    tools = "".join([
     hk(1, "Best overall Tally alternative", [("Free plan", "Unlimited forms"), ("Style", "One at a time or page"), ("Payments", "Stripe, Razorpay, PayPal"), ("Paid from", "$15 a month yearly")],
      ["Conversational one-question-at-a-time forms as well as classic pages", "Payments and bookings on the free plan, with no Haikuform fee", "NPS, matrix, ranking, scoring and calculations in all 30 question types", "66 themes, 1,959 fonts and custom CSS"],
      ["No doc-style typing builder like Tally's", "Fair use of 5,000 responses a month on Free, where Tally's free plan has no stated cap", "Zapier and Make come after launch; webhooks, Google Sheets and Slack work now"],
      "you like Tally's generous free plan but want conversational forms, more design control or Razorpay and PayPal.", HK_ABOUT),
     card(2, "Fillout"), card(3, "Youform"), card(4, "Typeform"), card(5, "Jotform"),
     card(6, "Google Forms"), card(7, "Paperform"), card(8, "Cognito Forms"), card(9, "Formbricks"),
    ])

    build_s = scene_build("Workshop sign-up", "Which session would you like?", ("Morning, 10am", "Afternoon, 2pm", "Either is fine"), cap="Haikuform's builder: pick a question type, type the question, and the preview updates as you go.")
    split = scene_split(cap="Tally shows a page of fields by default. Haikuform can show one question at a time, which feels shorter on a phone.")

    body = f'''
<h2>Why people look for a Tally alternative</h2>
<p>Tally forms are popular for a good reason: the free plan is one of the most generous in the market, and building a form feels like writing a document. If you search for an alternative, it's rarely because Tally is bad. It's usually because a specific need has grown past it:</p>
{ul(["<b>You want forms that ask one question at a time.</b> Tally forms show a page of fields. Conversational forms often feel shorter on a phone and can lift completion on longer forms.",
     "<b>You need more design control.</b> Tally's clean look suits many brands, but teams that want a set of themes, many fonts or detailed styling often look elsewhere.",
     "<b>You take payments outside Stripe.</b> If your customers pay by UPI in India or by PayPal, you need a builder that connects to Razorpay or PayPal as well as Stripe.",
     "<b>You run surveys that need analysis.</b> NPS, matrix questions and cross-tabs matter for customer and employee research.",
     "<b>Your team has grown.</b> Removing branding, adding teammates and using a custom domain all need Pro, at $24 a month billed monthly.",
     "<b>You build for clients.</b> Agencies want separate client workspaces and white-label, which is a different product shape."])}
<p>A quick note on names: this guide is about Tally, the online form builder at tally.so, not TallyPrime, the accounting software. People in India in particular search for both.</p>
{figure(bars)}

<h2>Tally's pricing, explained</h2>
<p>Tally's pricing is simple, and the free plan is the headline:</p>
{tp}
<p>The free plan covers far more than most rivals' free plans, so the question isn't usually cost. It's whether you need what the paid plans unlock, or what Tally doesn't do at any price. If Tally's free plan already covers your forms and you're happy with the look, there's no strong reason to move.</p>

<h2>Tally alternatives compared</h2>
{cmp}

{how_chosen("Tally", ["<b>The free plan:</b> forms, responses and which features are included.",
     "<b>Price to remove the maker's branding</b> for one person, billed yearly where that's offered.",
     "<b>How the form feels to answer,</b> especially one question at a time on a phone.",
     "<b>Payments:</b> which gateways, and whether the builder takes its own fee.",
     "<b>Logic and calculations</b> for quotes, quizzes and qualifying questions.",
     "<b>Design control:</b> themes, fonts and custom CSS.",
     "<b>Where answers go:</b> sheets, chat, CRMs and webhooks."])}

<h2>The best Tally alternatives in detail</h2>
{tools}

<h2>What Tally does well, and where it stops</h2>
<p>It helps to be precise about what you'd be leaving. Tally's strengths are real:</p>
{ul(["<b>A typing builder.</b> You write a form like a note and add fields with a slash command. For people who think in text, nothing is faster.",
     "<b>A very generous free plan.</b> Unlimited forms and submissions within fair use, with logic and file uploads, is rare.",
     "<b>A calm, minimal look</b> that suits startups, creators and indie products.",
     "<b>A friendly company</b> with clear pricing and no sales calls."])}
<p>Where people tend to outgrow it:</p>
{ul(["<b>Form style.</b> If your audience answers on phones and your form is longer than a few fields, one question at a time is often easier to finish.",
     "<b>Design range.</b> Teams with brand guidelines may want more than a light, minimal look.",
     "<b>Regional payments.</b> Stripe isn't available or preferred everywhere. In India, UPI through Razorpay is usually what customers expect.",
     "<b>Survey analysis.</b> Tally's reporting is basic, so most survey analysis happens in a spreadsheet.",
     "<b>Agency work.</b> Keeping many clients' forms, brands and data apart is easier with separate workspaces."])}
{figure(split)}

<h2>Free plans compared in detail</h2>
<p>Because Tally's free plan is its main attraction, most people comparing alternatives are really comparing free plans. Here's what each one gives you before you pay anything:</p>
{table(["Tool", "Forms", "Responses", "Notable free features", "Main free limit"], [
  ("<b>Haikuform</b>", "Unlimited", "Fair use of 5,000 a month", "All 30 question types, logic, calculations, scoring, payments, bookings", "Small Haikuform badge"),
  ("Tally", "Unlimited", "Unlimited, fair use", "Logic, file uploads, payments", "Tally branding; teammates and custom domains on Pro"),
  ("Fillout", "Unlimited", "1,000 a month", "Unlimited seats, database links", "Response cap"),
  ("Youform", "Unlimited", "Unlimited", "Conversational style", "Fewer integrations"),
  ("Google Forms", "Unlimited", "No stated cap", "Google Sheets link", "No native payments; uploads need a Google sign-in"),
  ("Cognito Forms", "Unlimited", "100 entries a month", "Calculations, repeating sections", "Low entry cap"),
  ("Paperform", "Limited", "30 a month", "Page-like design", "Very low cap"),
  ("Typeform", "Limited", "10 a month", "Polished design", "Very low cap"),
  ("Jotform", "5 forms", "100 a month", "Templates and widgets", "Form and submission caps"),
], hl=-1, caption=f"From each pricing page, checked {C}. Fair use means the company can ask very heavy users to upgrade.").replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)}
<p>Three free plans stand out for volume: Tally, Youform and Google Forms have no stated response cap, and Haikuform's fair use of 5,000 a month covers most small businesses. Typeform, Paperform and Jotform's free plans are closer to trials, so plan on paying if you choose them.</p>

<h2>Five questions to answer before you switch</h2>
<p>Switching costs an afternoon per busy form, so it's worth being sure. Answer these first:</p>
{ol(["<b>What exactly is Tally not doing for you?</b> Write it down in one sentence. If you can't, you may not need to switch.",
     "<b>Where do your answers need to go?</b> List the sheets, CRMs, email tools and chat channels, and check each one in the new tool before you build anything.",
     "<b>How do your customers pay?</b> Cards, UPI, PayPal or bank transfer. The gateway matters more than the form builder's price.",
     "<b>Who answers your forms, and on what device?</b> Check your last month's responses. If most came from phones, test one question at a time.",
     "<b>How many responses do you get in your busiest month?</b> Compare that number, not your average, with each free plan's limit."])}
{figure(scene_checklist("Ready to switch from Tally?", ["The one thing Tally can't do is written down", "Integrations checked in the new tool", "Payment gateway confirmed", "Busiest month's responses fit the plan", "Test form filled in on a phone", "Old links listed for updating"], "A checklist ticking off six steps before switching from Tally", cap="A short checklist saves a messy switch."))}

<p>If you are deciding between Tally and Typeform, our <a href="/guides/typeform-vs-tally">Typeform vs Tally</a> guide compares just those two. Formester is another option people try; see our guide to <a href="/guides/formester-alternatives">Formester alternatives</a>.</p>

<p>Two other tools with generous free plans have guides of their own: <a href="/guides/youform-alternatives">Youform alternatives</a> and <a href="/guides/opnform-alternatives">OpnForm alternatives</a>, the second for teams that want open-source code they can host.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Lead forms and quotes", "Haikuform, Fillout", "Logic, calculations and CRM connections"),
  ("Customer surveys and NPS", "Haikuform, Typeform", "One question at a time, NPS and rating questions"),
  ("Orders and payments in India", "Haikuform", "Razorpay with UPI, plus Stripe and PayPal"),
  ("Data that lives in Airtable or Notion", "Fillout", "Deep database links"),
  ("Free internal forms", "Google Forms, Tally", "Free and simple"),
  ("Long calculated forms", "Cognito Forms", "Repeating sections and strong calculations"),
  ("Forms that look like a landing page", "Paperform", "Page-like layouts"),
  ("Surveys inside your own product", "Formbricks", "Open source, in-app"),
  ("Client forms for an agency", "Haikuform Agency", "10 client workspaces and white-label"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Building the same form in Tally and in Haikuform</h2>
<p>Here's how a common form, a workshop sign-up with a paid ticket, comes together in each tool. It shows where the experience differs, rather than which is better.</p>
<h3>In Tally</h3>
<p>You open a blank page and type a title. You add fields with a slash command: name, email, a multiple-choice question for the session, and a payment block connected to Stripe. Logic can show a dietary question only to people attending a lunch session. The result is a single page that people scroll through and submit.</p>
<h3>In Haikuform</h3>
<p>You start from the event registration template, or describe the form and let AI draft it on Starter. Each question appears on its own screen: name, then email, then the session, then the payment. Payments can go through Stripe, Razorpay or PayPal, and you can add a booking step if sessions have limited places. Answers go to Google Sheets and Slack on every plan.</p>
{figure(build_s)}
<p>Neither approach is wrong. A one-page form is quicker to scan for people at a desk. One question at a time is usually easier on a phone and for longer forms. In Haikuform you can switch between the two styles on the same form and compare completion rates.</p>

<h2>Tally and Haikuform side by side</h2>
{table(["", "Tally", "Haikuform"], [
  ("Free plan", "Unlimited forms and submissions, fair use", "Unlimited forms, fair use 5,000 responses a month"),
  ("Cheapest paid plan", "$24 a month monthly, about $20 yearly", "$15 a month yearly"),
  ("How you build", "Type like a document", "Pick question types; AI drafting on Starter"),
  ("Form style", "Page", "One question at a time, or classic page"),
  ("Payments", "Stripe", "Stripe, Razorpay and PayPal, with no Haikuform fee"),
  ("Bookings", "Through other tools", "Built in"),
  ("Survey questions", "Ratings and scales", "NPS, CSAT, matrix, ranking and opinion scales"),
  ("Analysis", "Basic", "Charts; cross-tabs and significance tests from Pro"),
  ("Design", "Minimal look", "66 themes, 1,959 fonts and custom CSS"),
  ("Agencies", "Not its focus", "Agency plan with 10 client workspaces and white-label"),
], hl=-1, caption=f"From each pricing and help page, checked {C}.")}

{team_advice([
  ("Startups and indie makers", "Tally's free plan is hard to beat for waitlists and feedback. Move when you need a polished brand, payments beyond Stripe or proper survey analysis, and test one form first."),
  ("Small businesses", "If your forms take money or bookings, check fees and gateways before anything else. A builder that takes no fee of its own and supports the way your customers pay will save more than a cheaper plan."),
  ("Businesses in India", "Most customers expect to pay by UPI. Haikuform connects to Razorpay as well as Stripe and PayPal, and our <a href=\"/guides/razorpay-upi-payments\">Razorpay and UPI guide</a> walks through the set-up."),
  ("Agencies and freelancers", "Separate client workspaces keep forms, brands and responses apart. Haikuform's Agency plan includes your own workspace plus 10 client workspaces with white-label at $119 a month billed yearly."),
  ("Teams running surveys", "If you send NPS or customer surveys every month, look for recurring surveys, NPS questions and cross-tabs, so you aren't rebuilding the same spreadsheet each time."),
])}

{mistakes("Tally", ["<b>Assuming free means the same.</b> Fair use limits differ. Check the number for your busiest month, not an average one."])}

<h2>What you might miss from Tally</h2>
{ul(["<b>The typing builder.</b> If you love writing a form like a note, structured builders feel slower at first.",
     "<b>A free plan with no stated response cap.</b> Haikuform's free plan is generous, but it has fair use of 5,000 responses a month.",
     "<b>Its community and templates</b> shared by makers and startups.",
     "<b>Simplicity.</b> Tools with more features have more settings to learn."])}

<h2>What a year costs</h2>
<p>If you want your forms without the maker's badge, this is what one person pays for a year on each tool's cheapest suitable plan:</p>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("Fillout", "Starter", "$180"),
  ("Tally", "Pro, yearly", "$240"),
  ("Youform", "Pro", "$240"),
  ("Typeform", "Basic (100 responses a month)", "$336"),
  ("Jotform", "Bronze", "$408"),
  ("Paperform", "Pro", "$588"),
], hl=-1, caption=f"Calculated from each pricing page, checked {C}. Taxes not included. Response limits differ, so check the plan that fits your volume."))}

{migrate("Tally", "Download each form's submissions as a CSV from its results page, and keep a copy of any uploaded files you still need.",
   ["<b>Map hidden fields and URL parameters</b> if you pass sources or IDs into your Tally forms, so your tracking keeps working."])}

{privacy()}

<p>If Fillout is the tool you are weighing against Tally, our <a href="/guides/fillout-vs-tally">Fillout vs Tally</a> comparison sets their free plans side by side.</p>

<h2>When to stay with Tally</h2>
<p>Stay if your forms are short, your audience fills them in at a desk, Stripe covers your payments and the free plan does everything you need. Tally is a good product, and switching only makes sense when you'll use what the new tool adds.</p>

<h2>Our verdict</h2>
<p>Tally is one of the best free form builders, so the best alternative depends on what you've outgrown. For conversational forms, more design control, Razorpay and PayPal payments, bookings or survey analysis, Haikuform covers the most ground, with a free plan close to Tally's and a cheaper paid plan. Fillout suits Airtable and Notion users, Youform suits people who want a Typeform style on a budget, and Typeform remains the design benchmark if your volume is low.</p>
'''
    faq = [
     ("What is the best alternative to Tally forms?", "For most people, Haikuform. It has a generous free plan like Tally's, plus one-question-at-a-time forms, more design control, and payments through Stripe, Razorpay and PayPal. Fillout suits Airtable and Notion users."),
     ("Is Tally really free?", f"Tally's free plan includes unlimited forms and submissions within fair use, according to its pricing page checked {C}. Pro, at $24 a month billed monthly, removes branding and adds custom domains and teammates."),
     ("Is there a Tally alternative with one question at a time?", "Yes. Haikuform, Typeform and Youform show one question at a time. Haikuform also lets you switch the same form to a classic page."),
     ("Which Tally alternative supports UPI payments?", "Haikuform connects to Razorpay, which supports UPI, as well as Stripe and PayPal, and takes no fee of its own on payments."),
     ("Is Tally the same as TallyPrime?", "No. Tally (tally.so) is an online form builder. TallyPrime is accounting software from Tally Solutions. This guide is about the form builder."),
     ("Can I move my Tally forms to Haikuform?", "There's no automatic import. Export your submissions from Tally as a CSV, rebuild each form from a Haikuform template, then update your links."),
    ]
    pillar("tally-alternatives", "9 best Tally forms alternatives in 2026 (free and paid) | Haikuform",
      "Tally forms alternatives compared on free plans, price, conversational forms, payments and design, with prices checked December 2026.",
      "The best Tally forms alternatives in 2026", "Tally's free plan is hard to beat, so here's what to use when you need conversational forms, more design control, other payment gateways or real survey analysis.",
      "The best Tally alternative for most people is Haikuform: a similarly generous free plan, plus one-question-at-a-time forms, 66 themes, and payments through Stripe, Razorpay and PayPal with no Haikuform fee. Fillout suits Airtable and Notion users, Youform is a budget Typeform-style choice, and Typeform is the design benchmark at low volume.",
      body, faq, kind="Comparison", items=["Haikuform", "Fillout", "Youform", "Typeform", "Jotform", "Google Forms", "Paperform", "Cognito Forms", "Formbricks"],
      related=("typeform-alternatives", "best-free-form-builders", "fillout-alternatives", "conversational-forms"),
      lede_scene=figure(scene_phone("payment", cap="A one-question-at-a-time order form with payment, something Tally users often look elsewhere for.")))
