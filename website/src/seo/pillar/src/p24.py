from alt import *

def build():
    phone = scene_phone_custom([
        q(1, "What's your work email?", field("dana@northwind.io")),
        q(2, "How big is your team?", opts("1 to 10", "11 to 50", "51 to 200", "201+", pick=2)),
        q(3, "What would you like to see?", opts("Reporting", "Integrations", "Security and SSO", pick=0)),
        done("Pick a time for your demo", "Tue 15:30 · Wed 11:00 · Thu 16:00"),
    ], "A phone showing a demo request form: work email, team size, demo focus, then a calendar to pick a time",
       cap="Qualify in three questions, then let the buyer book the call straight away.")

    route = scene_route("Demo request", [("Name", "Dana Ortiz"), ("Company", "Northwind"), ("Team", "51 to 200"), ("Call", "Tue 15:30")],
        [("users", "HubSpot", "Contact and deal created"), ("chat", "Slack", "#demos ping to the account owner"), ("mail", "Email", "Calendar invite sent")],
        cap="Each request is in your CRM, the right rep knows, and the buyer has an invite, within seconds.")

    split = scene_split(cap="A long demo form scares buyers off; the same questions one at a time feel like a short conversation.")

    body = f'''
<h2>What a demo request form needs to do</h2>
<p>A demo request is one of the strongest signals a B2B buyer can send: they've seen enough to want a conversation. The form has three jobs, in this order:</p>
{ol(["<b>Make it easy to ask.</b> Every extra field loses some buyers who were ready to talk.",
     "<b>Give sales enough context</b> to route the request and run a useful first call.",
     "<b>Get a meeting booked,</b> ideally before the buyer leaves the page."])}
<p>Most demo forms fail at the third job. They thank the buyer and promise that someone will be in touch. By the time a rep emails back, the buyer has booked a call with a competitor whose form let them pick a time on the spot.</p>

<h2>Demo form, contact form or free trial?</h2>
<p>Many sites offer all three, and buyers choose based on how ready they are. It's worth being clear about what each is for, so the demo form doesn't try to do everything:</p>
{table(["", "Contact form", "Demo request", "Free trial sign-up"], [
  ("Buyer's intent", "A question, often not about buying", "Wants to see the product with a person", "Wants to try it alone"),
  ("Who replies", "Support, sales or whoever owns the inbox", "A sales rep or product specialist", "The product itself, with onboarding emails"),
  ("Questions", "Name, email, message", "About five, including team size and focus", "Email and password, sometimes company"),
  ("What happens next", "A reply by email", "A booked call", "Immediate access"),
  ("Best for", "Partnerships, press, support", "Complex or expensive products", "Simple products with fast value"),
], hl=-1, caption="Three ways buyers start a conversation.")}
<p>If your product can be understood in ten minutes alone, lead with a trial and offer a demo as a second option. If it needs set-up, data or a team decision, lead with the demo. See also our <a href="{BASE}/contact-form-template">contact form templates</a> and the <a href="/templates/lead-generation/free-trial-signup-form">free trial sign-up template</a>.</p>

<h2>The fields to include</h2>
{table(["Field", "Why", "Required?"], [
  ("Name", "Personal follow-up", "Yes"),
  ("Work email", "Identifies the company and lets you reply", "Yes"),
  ("Company", "Can often be worked out from the email domain", "Optional if you enrich data"),
  ("Team or company size", "Routes the request and sets the demo's depth", "Yes"),
  ("Role", "Tells you if you're talking to a user, a manager or a buyer", "Optional"),
  ("What they want to see", "Lets the rep tailor the demo", "Yes, as a short list"),
  ("Current tool", "Shows what you're replacing and the pain", "Optional"),
  ("Timeline", "Separates research from active buying", "Optional"),
  ("Phone", "Only if your team really calls", "Optional"),
  ("Hidden fields: source, campaign, page", "Tells you which marketing worked", "Hidden, no typing"),
], hl=-1, caption="Fields for a B2B demo request form.")}
<p>Five visible questions is a good target for most products. Use lists rather than text boxes, so the buyer taps rather than types. Hidden fields capture the campaign and page the buyer came from without asking them anything; see <a href="/glossary/hidden-fields">hidden fields</a> in our glossary.</p>
{figure(phone)}

<h2>Qualifying without adding friction</h2>
<p>Sales teams want to know budget, authority, need and timeline before a call. Buyers want to see the product before they answer any of that. The trick is to ask a little, in a way that helps the buyer too:</p>
{ul(["<b>Ask about the demo, not the budget.</b> \"What would you like to see?\" qualifies need and makes the demo better.",
     "<b>Use team size to route,</b> not to reject. Small teams can go to a recorded demo or a group session; larger teams to a rep.",
     "<b>Ask timeline as a choice:</b> \"This month\", \"This quarter\", \"Just researching\". Nobody minds tapping one.",
     "<b>Leave hard questions for the call.</b> Budget and decision process are easier to discuss than to type into a box."])}
<p>Our guide to <a href="{BASE}/lead-qualification-questions">lead qualification questions</a> covers BANT, CHAMP and MEDDIC in detail, and which questions belong in a form versus a call.</p>
{figure(split)}

<h2>Book the meeting in the form</h2>
<p>The single biggest improvement to most demo forms is a calendar at the end. When the buyer finishes the questions, show available times for the right rep and let them pick one. The meeting is booked while interest is highest, and nobody plays email tag.</p>
<p>Haikuform includes bookings on every plan, so the last step of the demo form can be a time picker. Use logic to show different calendars by team size, region or product: enterprise requests to an account executive, small teams to a shared demo calendar, partners to the partnerships team.</p>

<p>Save the campaign that brought each demo request with hidden fields. Our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> explains the setup and the mistakes that break it.</p>

<h2>Routing and follow-up</h2>
<p>Decide where each request goes before you publish the form:</p>
{ol(["<b>Create the contact and deal in your CRM.</b> Haikuform connects to HubSpot from Starter and to Salesforce, Zoho CRM and Pipedrive from Pro.",
     "<b>Tell the owner straight away,</b> for example in a Slack channel for demo requests. Slack works on every plan.",
     "<b>Send the buyer a confirmation</b> with the meeting time, who they'll meet and what to prepare.",
     "<b>Follow up quickly if they didn't book a time.</b> A same-day reply is a good target.",
     "<b>Record the outcome,</b> so you can see which sources lead to deals, not just demos."])}
{figure(route)}
<p>For other destinations, webhooks and Google Sheets work on every plan; Zapier and Make are coming after launch. See the <a href="/integrations/hubspot">HubSpot integration</a> page for how fields map to contacts.</p>

<h2>Where to put the demo form</h2>
{ul(["<b>Its own page,</b> linked from every \"Book a demo\" button, with a short summary of what the demo covers.",
     "<b>Embedded on the pricing page,</b> for buyers comparing plans.",
     "<b>As a pop-up</b> from a button in the site header, so buyers don't lose their place.",
     "<b>In product,</b> for trial users who hit a feature that needs a conversation, such as single sign-on."])}
<p>Keep the page itself short: what they'll see, how long it takes and who they'll talk to. A line such as \"A 30-minute call with a product specialist, no slides\" removes a lot of doubt.</p>

<h2>Demo request form examples</h2>
<h3>SaaS product</h3>
<p>Work email, team size, the area they want to see (reporting, integrations, security), current tool, then a calendar. Enterprise-sized teams are routed to an account executive with a 45-minute slot; small teams to a 20-minute session.</p>
<h3>Equipment or hardware</h3>
<p>Name, company, site location, the equipment they're interested in, whether they want an on-site or video demo, and preferred dates. The <a href="/templates/sales-quotes/equipment-demo-request-form">equipment demo request template</a> covers this.</p>
<h3>Home products</h3>
<p>Name, phone, area or pin code, the product, a preferred date and time for a home demo, and any access notes. See the <a href="/templates/lead-generation/free-home-demo-request-form">free home demo request template</a>.</p>
<h3>Agency or consultancy</h3>
<p>For services, the \"demo\" is usually a discovery call. Ask about the project, budget range and timeline, then book the call. The <a href="/templates/sales-quotes/sales-discovery-call-form">sales discovery call form</a> is a good starting point.</p>

<h2>Writing the page around the form</h2>
<p>The words around the form matter as much as the fields. A buyer about to give their work email wants to know three things: what they'll get, how long it takes and whether they'll be pressured. A simple page answers all three:</p>
{ul(["<b>A clear heading</b> that names the outcome, such as \"See how your team would use it, in 20 minutes\".",
     "<b>Three short lines</b> on what the demo covers, tailored to the questions they'll answer.",
     "<b>Who they'll meet,</b> such as a product specialist rather than a salesperson, if that's true.",
     "<b>Proof that's real,</b> such as the logos of customers who've agreed to be named, or a short quote with permission.",
     "<b>A note on privacy:</b> what you'll do with their details and how to opt out of emails."])}
<p>Avoid promising things the call won't deliver. If the first call is a qualification call rather than a full demo, say so; buyers forgive a short first call more easily than a surprise.</p>

<h2>Make the call match the form</h2>
<p>The fastest way to waste a good form is to ignore its answers. If a buyer said they want to see reporting and that their team is 51 to 200 people, the rep should open with reporting for a team that size, not a generic slide deck. Show each answer in the CRM record or the calendar invite, so the person running the call sees it before they join.</p>
<p>It also helps to send a short note after booking: \"You said you'd like to see reporting and integrations with HubSpot. We'll start there.\" It proves the form wasn't a box-ticking exercise and makes no-shows less likely.</p>

<h2>Demo forms for product-led companies</h2>
<p>If most customers sign up on their own, the demo form is for the few buyers who need more: larger teams, security reviews, custom contracts. In that case:</p>
{ul(["Show the demo option inside the product when a team grows past a set size or opens the security settings.",
     "Pre-fill what you already know, such as name, email and workspace size, using hidden fields.",
     "Ask only what you don't know: the goal of the call and the timeline.",
     "Route straight to the account team, with the workspace's usage attached."])}

<h2>Testing and improving your demo form</h2>
<p>Track how many visitors start the form, how many finish, how many book a time and how many demos turn into deals. If completion is low, remove a question and test again. If many finish but few book, show more times or shorten the meeting.</p>
{ul(["Test one question at a time against a classic page.",
     "Test with and without the phone field.",
     "Test a 20-minute meeting against a 30-minute one.",
     "Test the button text: \"Book a demo\" against \"See it in 20 minutes\"."])}
<p>Haikuform Pro includes A/B tests, so you can split traffic between two versions of a form and compare completion. Our <a href="{BASE}/form-conversion-rate-benchmarks">form conversion benchmarks</a> explain what good looks like.</p>

<h2>Spam and fake requests</h2>
<p>Popular demo forms attract spam and the occasional competitor. A few measures help without annoying real buyers:</p>
{ul(["Ask for a work email, and flag free email domains for a quick check rather than blocking them.",
     "Block duplicate submissions from the same person in a short period.",
     "Use a hidden field to record the page and campaign, which helps spot bot traffic.",
     "Review requests from unknown companies before assigning a senior rep."])}

<h2>Privacy and consent</h2>
<p>A demo form collects personal data, so say what you'll do with it. Link to your privacy policy, don't pre-tick marketing consent boxes, and keep marketing consent separate from the demo request itself, which buyers in the European Union and United Kingdom in particular expect. Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform does not yet have its own SOC 2 report. Business plans add SAML single sign-on and an audit log.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Asking for a phone number nobody calls.</b> It costs completions and adds nothing.",
     "<b>A required budget field.</b> Most buyers don't know yet, and many will guess or leave.",
     "<b>A thank-you page that only says thanks.</b> Offer a calendar, a recorded demo or a case study.",
     "<b>No owner.</b> Requests that land in a shared inbox wait. Route them to a person.",
     "<b>Ignoring small companies.</b> Give them a lighter path, not a dead end."])}

<h2>Build it in Haikuform</h2>
<p>Start from the <a href="/templates/lead-generation/lead-capture-form">lead capture form</a> or the <a href="/templates/sales-quotes/sales-discovery-call-form">discovery call form</a>, add a booking step and connect your CRM. Our <a href="/lead-generation">lead generation</a> page and the <a href="/industries/saas">SaaS page</a> show more ways teams use Haikuform for pipeline. For more examples, see our <a href="{BASE}/lead-generation-form-examples">lead generation form examples</a>.</p>
'''
    faq = [
     ("What fields should a demo request form have?", "Name, work email, team or company size and what they'd like to see, plus optional fields for role, current tool and timeline. Add hidden fields for source and campaign, and a calendar to book the call."),
     ("How many fields should a demo request form have?", "About five visible questions is a good target. Use lists instead of text boxes, and leave budget and decision process for the call."),
     ("Should a demo request form ask for a phone number?", "Only if your team actually calls. Otherwise it costs completions without adding value."),
     ("Can buyers book the demo time in the form?", "Yes. In Haikuform, bookings are on every plan, so the last step can be a time picker, with logic to show the right rep's calendar."),
     ("How fast should we follow up on a demo request?", "Ideally the buyer books a time in the form. If they don't, reply the same day, before they book with a competitor."),
     ("Can a demo form send leads to HubSpot or Salesforce?", "Yes. Haikuform connects to HubSpot from Starter and to Salesforce, Zoho CRM and Pipedrive from Pro. Webhooks, Google Sheets and Slack work on every plan."),
    ]
    pillar("demo-request-form", "Demo request form: fields, examples and best practices | Haikuform",
      "How to build a demo request form that qualifies buyers and books the meeting: the fields to include, routing, booking, examples, testing and mistakes to avoid.",
      "Demo request form: the fields, flow and follow-up that book more calls", "How to ask just enough to route and prepare a demo, then let the buyer book a time before they leave the page.",
      "A good demo request form asks about five questions (name, work email, team size, what they want to see and, optionally, timeline), captures the source in hidden fields, then shows a calendar so the buyer books the meeting on the spot. Route each request to the right rep and your CRM automatically, and follow up the same day if they don't book.",
      body, faq, kind="Guide", related=("lead-qualification-questions", "lead-generation-form-examples", "quote-request-form", "conversational-forms"),
      lede_scene=figure(scene_site_embed("popup", cap="A demo form opening as a pop-up from the site header.", head="See Haikuform in 20 minutes", q1="How big is your team?", o=("1 to 10", "11 to 50", "51+"))))
