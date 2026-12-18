from ycommon import *

def build():
    build_scene = scene_build("Workshop sign-up", "Which day will you attend?", ("Saturday", "Sunday", "Both days"))

    route = scene_route("Quote request", [("Name", "Lena Fox"), ("Service", "Office cleaning"), ("Rooms", "8"), ("Estimate", "$640")],
        [("grid", "Google Sheets", "Row added"), ("chat", "Slack", "#sales ping"), ("mail", "Email", "Estimate sent to Lena")],
        cap="A no-code quote form in Haikuform: the price is worked out in the form and sent to three places, with no code.")

    cmp = hl(table(["Tool", "Free plan", "Logic", "Payments", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Every plan, with formulas", "Yes, 0% Haikuform fee", "Most no-code form jobs in one tool"),
        ("Tally", "Unlimited, fair use", "Yes", "Stripe", "Quick forms typed like a doc"),
        ("Typeform", "10 a month", "Yes", "Stripe", "Polished conversational forms"),
        ("Jotform", "5 forms, 100 a month", "Yes", "Many gateways", "A template for everything"),
        ("Fillout", "1,000 a month", "Yes", "Stripe", "Airtable and Notion users"),
        ("Google Forms", "Free", "Section branching", "Add-on only", "Simple free forms"),
        ("Cognito Forms", "100 entries a month", "Yes, strong calculations", "Yes", "Long calculated forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))


    tools = "".join([
     hk(1, "Best all-round no-code form builder", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Question types", "30"), ("Payments", "0% Haikuform fee")],
      ["Logic, calculations and scoring on the free plan", "Payments and bookings on the free plan", "Hidden fields, UTM capture and prefill", "AI drafts a form from a sentence"],
      ["Zapier and Make apps come after launch", "No HIPAA", "Younger product than some rivals"],
      "you want one tool for forms, surveys, quizzes, orders and bookings.", HK_ABOUT),
     card(2, "Tally"), card(3, "Typeform"), card(4, "Jotform"), card(5, "Fillout"), card(6, "Google Forms"), card(7, "Cognito Forms"),
    ])

    body = f'''
<h2>What is a no-code form builder?</h2>
<p>A no-code form builder lets you make forms, surveys and quizzes by picking question types, typing your text and setting rules in plain language, without writing HTML, JavaScript or server code. The builder hosts the form, stores the answers, sends emails and connects to your other apps.</p>
<p>That's the easy part. The real test of a no-code tool is what happens when the form gets clever: when it has to skip questions, work out a price, take a payment, book a time or send a lead to the right salesperson. Good no-code builders handle all of that with settings you can read.</p>
{figure(build_scene)}

<h2>What you can build without code</h2>
{table(["You want to", "No-code feature", "Example"], [
  ("Skip questions that don't apply", "Conditional logic", "Show business questions only to business buyers"),
  ("Work out a price or score", "Calculations and variables", "Room count times price per room"),
  ("Take money", "Payment question", "Deposit for a class"),
  ("Book a time", "Booking question", "A 30-minute discovery call"),
  ("Know where a lead came from", "Hidden fields and UTM capture", "utm_source=linkedin saved with the lead"),
  ("Send answers to other apps", "Integrations and webhooks", "New row in Google Sheets, alert in Slack"),
  ("Repeat a section", "Repeating group", "Add each child attending camp"),
  ("Collect proof", "File upload and signature", "Photo ID and a signed consent"),
  ("Reply automatically", "Confirmation emails and endings", "Different thank-you pages by answer"),
], hl=-1)}

<h2>How to build a form without code, step by step</h2>
{ol(["<b>Start from a template</b> close to your job, or describe the form and let AI draft it.",
     "<b>Cut the questions you don't need.</b> Every question costs some people.",
     "<b>Add logic</b> so people only see what applies to them.",
     "<b>Add the clever parts:</b> a calculation, a payment, a booking.",
     "<b>Set where answers go:</b> email, Google Sheets, your CRM or a webhook.",
     "<b>Style it</b> with your logo, colours and font.",
     "<b>Test every path</b> on your phone, including a test payment.",
     "<b>Share it</b> as a link, an embed, a popup or a QR code."])}
<p>In Haikuform, logic rules read like sentences: “If Budget is over $5,000, go to Book a call.” Our <a href="/guides/conditional-logic-forms">conditional logic guide</a> has more examples.</p>
{figure(route)}

<h2>No-code form builders compared</h2>
{cmp}

<h2>How to choose a no-code form builder</h2>
{ol(["<b>Logic on the free or entry plan.</b> Some tools keep logic for higher plans.",
     "<b>Calculations</b> if you quote prices, score leads or run quizzes.",
     "<b>Payments and fees.</b> Check whether the builder adds its own fee on top of Stripe or PayPal.",
     "<b>Limits:</b> forms, responses, fields and seats.",
     "<b>Integrations</b> with the tools you already use.",
     "<b>How it looks on a phone,</b> where most people will answer.",
     "<b>Data location and security</b> if you collect personal details."])}


<h2>No-code, low-code or custom code?</h2>
{table(["", "No-code builder", "Low-code platform", "Custom code"], [
  ("Who builds it", "Anyone on the team", "A technical user", "A developer"),
  ("Time to first form", "Minutes", "Hours to days", "Days to weeks"),
  ("Logic and calculations", "Settings and formulas", "Formulas and scripts", "Anything"),
  ("Hosting, security and spam", "Handled for you", "Mostly handled", "Your job"),
  ("Changes later", "Edit and publish", "Edit, test, deploy", "A developer ticket"),
  ("Best for", "Forms, surveys, quizzes, orders", "Internal apps with forms inside", "Unusual products"),
], hl=-1)}
<p>Most teams find that a no-code builder covers nine forms in ten, and the tenth is better handled with a webhook to a developer's system than with a full custom build.</p>

<h2>Three forms built without code</h2>
<h3>1. A cleaning company's quote calculator</h3>
<p>The form asks for the type of property, the number of rooms and how often. A variable multiplies rooms by a price per room and adds a frequency discount. The estimate shows on the screen before the form asks for an email, and the lead lands in Google Sheets and Slack with the estimate attached.</p>
<h3>2. A yoga studio's class booking with payment</h3>
<p>People pick a class, choose a time with the booking question and pay a deposit through Stripe or Razorpay. Per-option limits{NEW} stop a class from overbooking, and a confirmation email goes out with the time and the studio address.</p>
<h3>3. A software company's demo request</h3>
<p>Hidden fields save the campaign the visitor came from. Logic sends companies with more than 50 staff to a booking page and smaller ones to a self-serve trial. On Pro, AI lead scores rank each request and the lead goes to Salesforce, Zoho CRM or Pipedrive.</p>

<h2>No-code checklist: what your plan includes</h2>
{table(["Feature", "Haikuform Free", "Haikuform Starter", "Haikuform Pro"], [
  ("Conditional logic and calculations", "Yes", "Yes", "Yes"),
  ("Payments and bookings", "Yes", "Yes", "Yes"),
  ("Google Sheets, Slack and webhooks", "Yes", "Yes", "Yes"),
  ("HubSpot, Notion, Airtable and Mailchimp", "No", "Yes", "Yes"),
  ("Salesforce, Zoho CRM and Pipedrive", "No", "No", "Yes"),
  ("Unfinished responses", "No", "Yes", "Yes"),
  ("Remove the Haikuform badge", "No", "Yes", "Yes"),
  ("A/B tests and cross-tabs", "No", "No", "Yes"),
  ("Seats", "1", "3", "10"),
], hl=-1, caption="From Haikuform's pricing page.")}

<h2>The best no-code form builders in detail</h2>
{tools}

<h2>Where no-code stops and code helps</h2>
<p>No-code covers most forms. Code still helps when you need to:</p>
{ul(["<b>Read or write your own database</b> in the middle of a form. Haikuform can look up data from an outside API without code, but writing complex records may need a developer.",
     "<b>Match a strict design system</b> pixel for pixel. Custom HTML and JavaScript blocks" + NEW + " cover small cases.",
     "<b>Put a form inside your own app.</b> An SDK" + NEW + " or API is usually simpler than a rebuild.",
     "<b>Run unusual workflows</b> after submission. Webhooks and n8n bridge the gap."])}
<p>A good no-code builder gives you these escape hatches without making you use them for everyday forms.</p>

<h2>No-code form ideas by team</h2>
{table(["Team", "Forms to build first"], [
  ("Sales and marketing", "Lead capture, demo requests, quote calculators, webinar sign-ups"),
  ("Operations", "Order forms, supplier onboarding, incident reports"),
  ("HR", "Job applications, onboarding checklists, pulse surveys"),
  ("Education", "Admissions enquiries, course registration with fees, quizzes"),
  ("Agencies and freelancers", "Client intake, project briefs, feedback forms"),
  ("Nonprofits", "Volunteer sign-ups, donations, event registrations"),
], hl=-1)}
<p>Browse <a href="/templates">900+ templates</a>, or start with the <a href="/templates/lead-generation/lead-capture-form">lead capture form</a>, <a href="/guides/order-form-template">order form</a> or <a href="/guides/client-intake-questionnaire">client intake questionnaire</a>.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Building everything into one long form.</b> Split jobs, or use logic so each person sees a short form.",
     "<b>Not testing every branch.</b> A broken path loses people silently.",
     "<b>Forgetting mobile.</b> Check tap targets, keyboards and file uploads on a phone.",
     "<b>Copying paper forms field for field.</b> Ask only what you'll use.",
     "<b>Ignoring drop-off.</b> Look at where people stop and fix that question first."])}

{privacy()}

<h2>Why Haikuform for no-code forms</h2>
<p>Haikuform puts the clever parts on the free plan: all 30 question types, logic, calculations, scoring, payments through Stripe, Razorpay or PayPal with 0% Haikuform fee, and bookings, with fair use of 5,000 responses a month. You can show one question at a time or a classic page, and paid plans start at $15 a month billed yearly.</p>
{HK_PLANS}
'''
    faq = [
     ("What is a no-code form builder?", "A tool that lets you build forms, surveys and quizzes by choosing questions and setting rules in plain language, without writing code. It hosts the form, stores answers and connects to other apps."),
     ("What is the best no-code form builder?", "For most jobs, Haikuform: logic, calculations, payments and bookings on the free plan. Tally suits quick free forms, Typeform suits polished design and Fillout suits Airtable users."),
     ("Can I take payments on a no-code form?", "Yes. Haikuform takes payments through Stripe, Razorpay or PayPal on every plan with 0% Haikuform fee; gateways charge their own fees."),
     ("Can a no-code form calculate prices?", "Yes. Use variables and calculator fields to work out totals, quotes or scores as people answer."),
     ("Do no-code forms work on WordPress?", "Yes. Embed them with a code snippet or, in Haikuform's case, a WordPress plugin (new)."),
     ("Is there a free no-code form builder?", "Yes. Haikuform, Tally and Google Forms all have free plans; Haikuform's includes logic, payments and bookings."),
     ("When do I need a developer for forms?", "When the form must write complex records to your own database, match a strict design system exactly or run inside your own app. Webhooks, APIs and custom code blocks cover many of these cases."),
    ]
    ypage("/no-code-form-builder", ("Form builder", "/form-builder"), "No-Code Form Builder: Logic, Payments and Workflows | Haikuform",
      "Build forms with logic, calculations, payments and integrations without code. What no-code form builders can do, how to choose one and where code still helps.",
      "No-code form builder: build clever forms without code", "Logic, calculations, payments, bookings and integrations, set up in plain language. Here's what a no-code form builder can do and how to choose one.",
      "A no-code form builder lets you build forms with logic, calculations, payments and integrations by choosing settings instead of writing code. Haikuform includes all of these on its free plan, with fair use of 5,000 responses a month. Tally suits quick free forms, Typeform suits polished design and Fillout suits Airtable users.",
      body, faq, "Guide", related=("conditional-logic-forms", "best-free-form-builders", "/lead-capture-form", "best-online-form-builders"),
      lede_scene=figure(build_scene), items=["Haikuform", "Tally", "Typeform", "Jotform", "Fillout", "Google Forms", "Cognito Forms"])
