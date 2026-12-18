# Batch 5: integration detail pages and the roadmap.
from lib import *

def steps(items): return '<ol class="doc-steps">' + "".join(f"<li>{s}</li>" for s in items) + "</ol>"

def plan_box(text, soon=False):
    cls = "callout" if soon else "callout good"
    return f'<div class="{cls}" style="margin-top:22px"><b>{"Availability" if soon else "Which plans"}</b>{text}</div>'

def integ_page(slug, name, title, desc, h1, lede, uses, connect, plan, faq, btn, soon=False, extra="", related=()):
    path = f"/integrations/{slug}"
    crumbs = [("Integrations", "/integrations"), (name, path)]
    rel = ""
    if related:
        rel = f'<section class="sec-tight"><div class="wrap">{sec_head("", "Related integrations")}' + cards(related, 3) + "</div></section>"
    body = f'''
{hero("Integration", h1, lede, (btn, SIGNUP), ("All integrations", "/integrations"), crumbs=crumbs)}
<section class="sec-silk"><div class="wrap">{sec_head("", "Ways teams use it")}{cards(uses, 3)}</div></section>
{extra}
<section><div class="wrap narrow-wrap">{sec_head("", "How to connect " + name if not soon else "How to connect today")}{steps(connect)}{plan_box(plan, soon)}</div></section>
{rel}
{faq_html(faq)}
{cta()}'''
    page(path, title, desc, body, crumbs=crumbs, faq=faq, priority=0.5 if soon else 0.7)

PLAN_ALL = "Every plan, including Free."
PLAN_STARTER = 'Starter, Pro, Business and Agency. See <a href="/pricing">pricing</a>.'

REL = {
 "google-sheets": ("file", "Google Sheets", "A new row for every response.", "/integrations/google-sheets"),
 "slack": ("chat", "Slack", "A message in a channel for each response.", "/integrations/slack"),
 "hubspot": ("users", "HubSpot", "Contacts created or updated from answers.", "/integrations/hubspot"),
 "notion": ("layers", "Notion", "A database page for each response.", "/integrations/notion"),
 "payments": ("pay", "Payments", "Stripe, Razorpay and PayPal, 0% Haikuform fee.", "/integrations/payments"),
 "webhooks": ("code", "Webhooks", "Signed, retried posts to your own URL.", "/developers/webhooks"),
 "n8n": ("plug", "n8n", "Send answers anywhere with a workflow.", "/integrations/n8n"),
}
def rel(*keys): return [REL[k] for k in keys]

def slack():
    integ_page("slack", "Slack", "Send form responses to Slack | Haikuform",
      "Get every new Haikuform response in a Slack channel the moment it arrives. Free on every plan.",
      "New responses, straight to Slack",
      "Don't wait to check a dashboard. Post each new response to the Slack channel where your team already works.",
      [("star", "Sales", "Post new leads to #sales so someone replies in minutes."),
       ("chat", "Support", "Send bug reports and feedback to #support."),
       ("users", "Hiring", "Share new applications with the hiring channel.")],
      ["Open your form and go to <b>Integrations</b>.", "Choose <b>Slack</b> and sign in to your workspace.", "Pick a channel and save.", "Send a test response and check the channel."],
      PLAN_ALL,
      [("Is the Slack integration free?", "Yes. It works on every plan, including Free."),
       ("Can different forms post to different channels?", "Yes. Each form has its own Integrations tab, so each form can post to its own channel."),
       ("What if the message stops arriving?", "Reconnect Slack from the form's Integrations tab. This can happen when the Slack app is removed from the workspace or the channel is archived."),
       ("Can I get alerts somewhere other than Slack?", 'Yes. Haikuform can also alert you in Microsoft Teams, Discord, WhatsApp or by email. See <a href="/integrations">all integrations</a>.')],
      "Connect Slack free", related=rel("google-sheets", "hubspot", "webhooks"))

def hubspot():
    integ_page("hubspot", "HubSpot", "Haikuform HubSpot integration: forms that create contacts",
      "Turn every Haikuform response into a HubSpot contact. Map fields once and let new leads flow into your CRM. From the Starter plan.",
      "Every response becomes a HubSpot contact",
      "Stop copying leads by hand. Map your form fields to HubSpot properties once, and every new response creates or updates a contact.",
      [("star", "Lead capture", "Send website leads into HubSpot with the source attached."),
       ("cal", "Event sign-ups", "Add attendees to HubSpot for follow-up."),
       ("chart", "Customer surveys", "Save NPS and feedback answers to the contact record.")],
      ["Open your form's <b>Integrations</b> tab and choose <b>HubSpot</b>.", "Sign in to HubSpot and allow access.", "Map each question to a HubSpot property.", "Turn it on and send a test response."],
      PLAN_STARTER,
      [("Which plan do I need for HubSpot?", 'Starter or higher. Starter is $15 a month billed yearly. See <a href="/pricing">pricing</a>.'),
       ("Does it create deals too?", "Yes. Haikuform can create or update contacts and deals."),
       ("Can I send UTM and source details?", 'Yes. Capture them with hidden fields and map them to HubSpot properties like any other answer. See <a href="/lead-generation">lead generation forms</a>.'),
       ("Do you connect to other CRMs?", 'Yes. Salesforce, Zoho CRM and Pipedrive are available from the Pro plan.')],
      "Try it on Starter", related=rel("slack", "notion", "webhooks"))

def sheets():
    integ_page("google-sheets", "Google Sheets", "Send form responses to Google Sheets | Haikuform",
      "Every Haikuform response lands as a new row in your Google Sheet, in real time. Free on every plan.",
      "Responses in Google Sheets, row by row",
      "Keep working in the spreadsheet your team already knows. Each new response adds a row the moment it arrives.",
      [("tag", "Orders and registrations", "Track every order or sign-up in one shared sheet."),
       ("chart", "Simple reporting", "Build charts and pivot tables on live responses."),
       ("users", "Sharing results", "Give results to people who don't use Haikuform.")],
      ["Open your form's <b>Integrations</b> tab and choose <b>Google Sheets</b>.", "Sign in with your Google account.", "Pick an existing sheet or create a new one.", "Send a test response and check the new row."],
      PLAN_ALL,
      [("Is the Google Sheets integration free?", "Yes. It works on every plan, including Free."),
       ("What if new rows stop appearing?", 'Reconnect Google Sheets from the form\'s Integrations tab. This happens when the Google sign-in expires or the sheet is moved. See the <a href="/help/google-sheets">help article</a>.'),
       ("Can I send old responses to the sheet?", 'You can export every response to CSV or Excel from the Responses tab and paste them in. See <a href="/help/view-and-export-responses">view and export responses</a>.'),
       ("Is there a guide?", 'Yes. <a href="/guides/google-sheets-guide">Our Google Sheets guide</a> covers set-up, formulas and sharing.')],
      "Connect Google Sheets free", related=rel("slack", "notion", "webhooks"))

def notion():
    integ_page("notion", "Notion", "Send form responses to Notion | Haikuform",
      "Add each Haikuform response as a page in a Notion database. From the Starter plan.",
      "Responses as Notion pages",
      "Run your content calendar, CRM or hiring tracker in Notion? Each response becomes a new page in the database you choose.",
      [("pen", "Content requests", "Turn each request into a card on your content calendar."),
       ("users", "Hiring tracker", "Add every application to your candidates database."),
       ("star", "Simple CRM", "Keep leads in the Notion database your team already uses.")],
      ["Open your form's <b>Integrations</b> tab and choose <b>Notion</b>.", "Sign in to Notion and share the database with Haikuform.", "Map each question to a database property.", "Turn it on and send a test response."],
      PLAN_STARTER,
      [("Which plan do I need for Notion?", 'Starter or higher. Starter is $15 a month billed yearly. See <a href="/pricing">pricing</a>.'),
       ("Does it work with any database?", "It works with Notion databases that you share with Haikuform when you connect."),
       ("Do you connect to Airtable too?", "Yes. Airtable is available from the Starter plan.")],
      "Try it on Starter", related=rel("google-sheets", "hubspot", "slack"))

PAY_USES = [("book", "Course and event fees", "Take the fee as people register."),
            ("cal", "Booking deposits", "Ask for a deposit when someone books a time."),
            ("tag", "Orders and donations", "Sell products or take donations from one form.")]
PAY_STEPS = ["Connect your Stripe, Razorpay or PayPal account from <b>Integrations</b>.", "Add a <b>Payment</b> question to your form.",
             "Set the amount, or link it to answers so the price adds up.", "Publish and make a test payment in your provider's test mode."]

def payments():
    pts = f'''<section><div class="wrap">{sec_head("", "What you get")}{cards([
      ("pay", "0% Haikuform fee", "We don't take a cut. Stripe, Razorpay or PayPal charge their own standard fees."),
      ("phone", "UPI in India", "Indian customers can pay with UPI, cards and net banking through Razorpay."),
      ("shield", "Your account, your money", "Payouts go from your provider to your bank. Haikuform never holds your funds.")], 3)}</div></section>'''
    integ_page("payments", "Payments", "Take payments in your forms with Stripe or Razorpay | Haikuform",
      "Collect payments, fees and deposits inside your form. Stripe, Razorpay or PayPal, UPI supported, and 0% Haikuform fee.",
      "Get paid inside your form",
      "Add a payment question and connect your own Stripe, Razorpay or PayPal account. The customer pays without leaving the form, and the money goes straight to your account.",
      PAY_USES, PAY_STEPS, PLAN_ALL,
      [("Does Haikuform take a fee on payments?", "No. Haikuform adds a 0% fee on every plan. Your payment provider's own fees still apply."),
       ("Does Haikuform store card details?", 'No. Card details are handled by Stripe, Razorpay or PayPal and never touch our servers. See <a href="/security">security</a>.'),
       ("Can I take recurring payments?", "Not yet. Payments are one-off for now. Recurring payments are coming after launch."),
       ("How do refunds work?", "Refund from your Stripe, Razorpay or PayPal dashboard. The money went to your account, not to Haikuform."),
       ("Is there a guide for UPI?", 'Yes. See <a href="/guides/razorpay-upi-payments">how to take UPI payments with Razorpay</a>.')],
      "Add payments to a form", extra=pts,
      related=[("pay", "Stripe", "Cards and wallets worldwide.", "/integrations/stripe"), ("phone", "Razorpay", "UPI, cards and net banking in India.", "/integrations/razorpay"), ("cal", "Bookings", "Take a deposit when someone books.", "/help/take-bookings")])

def stripe():
    integ_page("stripe", "Stripe", "Take Stripe payments in your forms | Haikuform",
      "Connect your Stripe account and take card and wallet payments inside any Haikuform form, with a 0% Haikuform fee on every plan.",
      "Stripe payments inside your form",
      "Connect your own Stripe account and take cards and wallets worldwide. Customers pay without leaving the form, and Stripe pays out to your bank.",
      PAY_USES, ["Open <b>Integrations</b> and choose <b>Stripe</b>.", "Sign in to Stripe and connect your account.", "Add a <b>Payment</b> question and set the amount.", "Make a test payment in Stripe's test mode."],
      PLAN_ALL,
      [("Does Haikuform take a fee on Stripe payments?", "No. Haikuform adds a 0% fee. Stripe's own standard fees still apply."),
       ("Where does the money go?", "To your Stripe account, then to your bank on Stripe's payout schedule. Haikuform never holds your funds."),
       ("Can I take subscriptions?", "Not yet. Recurring payments are coming after launch.")],
      "Add Stripe to a form", related=[("pay", "All payment options", "Stripe, Razorpay and PayPal compared.", "/integrations/payments"), ("phone", "Razorpay", "UPI, cards and net banking in India.", "/integrations/razorpay"), ("book", "Help: collect payments", "Step-by-step set-up.", "/help/collect-payments")])

def razorpay():
    integ_page("razorpay", "Razorpay", "Take UPI and Razorpay payments in your forms | Haikuform",
      "Connect Razorpay and take UPI, card and net banking payments inside any Haikuform form, with a 0% Haikuform fee on every plan.",
      "UPI and Razorpay payments inside your form",
      "Connect your own Razorpay account and let Indian customers pay by UPI, card or net banking without leaving the form.",
      PAY_USES, ["Open <b>Integrations</b> and choose <b>Razorpay</b>.", "Sign in to Razorpay and connect your account.", "Add a <b>Payment</b> question and set the amount in rupees.", "Make a test payment in Razorpay's test mode."],
      PLAN_ALL,
      [("Does Haikuform take a fee on Razorpay payments?", "No. Haikuform adds a 0% fee. Razorpay's own standard fees still apply."),
       ("Can customers pay with UPI?", 'Yes. UPI, cards and net banking work through Razorpay. See the <a href="/guides/razorpay-upi-payments">UPI payments guide</a>.'),
       ("Can I take recurring payments?", "Not yet. Recurring payments are coming after launch.")],
      "Add Razorpay to a form", related=[("pay", "All payment options", "Stripe, Razorpay and PayPal compared.", "/integrations/payments"), ("pay", "Stripe", "Cards and wallets worldwide.", "/integrations/stripe"), ("book", "Help: collect payments", "Step-by-step set-up.", "/help/collect-payments")])

def automation(slug, name, soon):
    if soon:
        lede = f"A {name} app for Haikuform is coming after launch. Until then, you can connect {name} today with a webhook: a new response starts your {name} workflow and sends the answers anywhere."
        connect = [f"In {name}, start a new workflow with a webhook trigger and copy its URL.", "In Haikuform, open the form's <b>Integrations</b> tab and choose <b>Webhooks</b>.", "Paste the URL and save.", f"Send a test response, then add the steps you need in {name}."]
        plan = f"Webhooks work on every plan, including Free. The {name} app is coming after launch."
        faq = [(f"Is there a Haikuform app in {name}?", f"Not yet. It's coming after launch. Until then, use {name}'s webhook trigger."),
               ("Do webhooks cost extra?", "No. Webhooks work on every plan, including Free."),
               ("Are the webhooks signed?", 'Yes. Each request carries an HMAC signature header, and failed deliveries are retried. See <a href="/developers/webhooks">webhooks</a>.')]
        title = f"Connect Haikuform to {name} with webhooks | Haikuform"
        desc = f"Send Haikuform responses to almost any app with {name}. Connect today with a webhook on every plan; a {name} app is coming after launch."
        h1 = f"Connect Haikuform to {name}"
    else:
        lede = f"If Haikuform doesn't have a direct integration for your tool, {name} almost certainly does. Use a new response as the trigger and send the answers anywhere."
        connect = [f"In {name}, add a <b>Webhook</b> trigger node and copy its URL.", "In Haikuform, open the form's <b>Integrations</b> tab and choose <b>Webhooks</b>.", "Paste the URL and save.", f"Send a test response, then add the nodes you need in {name}."]
        plan = PLAN_ALL + f" {name} itself can be self-hosted or used in the cloud."
        faq = [(f"Does {name} work on the Free plan?", "Yes. Webhooks work on every plan, including Free."),
               (f"Can I self-host {name}?", f"Yes. {name} runs in the cloud or on your own server. Haikuform only needs a webhook URL it can reach."),
               ("Are the webhooks signed?", 'Yes. Each request carries an HMAC signature header, and failed deliveries are retried. See <a href="/developers/webhooks">webhooks</a>.'),
               ("What about Zapier and Make?", 'Both can connect today with a webhook. Their Haikuform apps are coming after launch. See <a href="/integrations/zapier">Zapier</a> and <a href="/integrations/make">Make</a>.')]
        title = f"Connect Haikuform to your other apps with {name} | Haikuform"
        desc = f"Use {name} to send Haikuform responses to almost any app. Works through webhooks on every plan, including Free."
        h1 = "Connect Haikuform to the rest of your stack"
    others = [k for k in ("zapier", "make", "n8n") if k != slug]
    names = {"zapier": "Zapier", "make": "Make", "n8n": "n8n"}
    related = [("plug", names[k], "Connect through webhooks today.", f"/integrations/{k}") for k in others] + [REL["webhooks"]]
    integ_page(slug, name, title, desc, h1, lede,
      [("mail", "Email tools", "Add a lead to your email marketing list."),
       ("check", "Project tools", "Create a task when a request comes in."),
       ("bell", "Messaging", "Send an alert through a messaging service.")],
      connect, plan, faq, "Start free", soon=soon, related=related[:3])

ROAD_NOW = [("Public launch", "Opening Haikuform to everyone, with this website, the help centre and the developer docs."),
            ("Fixes from early users", "Smoothing the rough edges people tell us about.")]
ROAD_NEXT = [("Zapier app", "Connect Haikuform to Zapier without a webhook."),
             ("Make app", "A Haikuform app inside Make."),
             ("MCP connector", "Let AI assistants read and build your forms."),
             ("Recurring payments", "Subscriptions for memberships, classes and monthly giving."),
             ("Phone verification", "Check a phone number with a one-time code on the form.")]
ROAD_EXPLORING = [("More direct integrations", "Tell us which app you need and we'll weigh it up."),
                  ("Your idea", "Suggest a feature below. A person reads every one.")]

def roadmap():
    col = lambda h, sub, items, badge: f'''<div class="card"><h3 style="margin-bottom:2px">{h}</h3><p class="small muted" style="margin:0 0 14px">{sub}</p>
<ul class="road-list">{"".join(f"<li><b>{e(t)}</b>{badge}<span>{e(d)}</span></li>" for t, d in items)}</ul></div>'''
    grid = f'''<section style="padding-top:0"><div class="wrap"><div class="grid g3">
{col("Now", "What we're working on", ROAD_NOW, "")}
{col("Next", "Coming after launch", ROAD_NEXT, "")}
{col("Exploring", "Ideas we're looking at", ROAD_EXPLORING, "")}</div>
<div class="callout" style="margin-top:22px"><b>Nothing here is a promise</b>Plans change as we learn, so these aren't commitments or dates. For what has already shipped, see the <a href="/changelog">changelog</a>.</div></div></section>'''
    form = f'''<section class="sec-silk"><div class="wrap narrow-wrap">{sec_head("", "Suggest a feature", "Tell us what you need and why. It helps us decide what to build next.")}
<form class="card form-card" action="/api/feature-request" method="post">
<label>Your email (optional, if you'd like a reply)<input type="email" name="email" autocomplete="email"></label>
<label>What should Haikuform do?<textarea name="idea" rows="4" required placeholder="For example: send responses to my email tool"></textarea></label>
<label>What would it help you do?<textarea name="why" rows="3" placeholder="The job you're trying to get done"></textarea></label>
<button class="btn btn-red" type="submit">Send suggestion</button>
<p class="small muted" style="margin:0">Or email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p></form></div></section>'''
    crumbs = [("Roadmap", "/roadmap")]
    faq = [("Are roadmap items promised?", "No. Plans change as we learn, so nothing on the roadmap is a promise or a date."),
           ("How do I ask for a feature?", f"Use the form on this page or email {EMAIL}. A person reads every suggestion."),
           ("Where can I see what has shipped?", 'In the <a href="/changelog">changelog</a>, newest first.')]
    body = f'''{hero("Roadmap", "What we're building", "Here's what we're working on. Plans change as we learn, so nothing here is a promise or a date.", ("Start free", SIGNUP), ("See the changelog", "/changelog"), crumbs=crumbs)}
{grid}{form}{faq_html(faq)}{cta()}'''
    page("/roadmap", "Roadmap: what we're building next | Haikuform",
         "See what the Haikuform team is working on now, what's coming after launch and what we're exploring. Suggest what you need.",
         body, crumbs=crumbs, faq=faq, priority=0.5)

PLAN_PRO = 'Pro, Business and Agency. See <a href="/pricing">pricing</a>.'
MORE = [
 ("mailchimp", "Mailchimp", "Add form sign-ups to Mailchimp | Haikuform", "Add each Haikuform response to your Mailchimp audience with tags. Grow your list from any form. From the Starter plan.",
  "Grow your Mailchimp list from any form", "Every new response can add or update a subscriber in your Mailchimp audience, with tags so you know where they came from.",
  [("mail", "Newsletter sign-ups", "Add readers to your audience the moment they sign up."), ("tag", "Tagged leads", "Tag subscribers by the form or the answers they gave."), ("cal", "Event follow-up", "Add attendees so your follow-up email reaches them.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Mailchimp</b>.", "Sign in to Mailchimp and pick an audience.", "Map the email question and any other fields, and add tags.", "Turn it on and send a test response."],
  PLAN_STARTER, "Other email tools such as Klaviyo, Brevo and ConvertKit can connect through webhooks or n8n."),
 ("airtable", "Airtable", "Send form responses to Airtable | Haikuform", "Add each Haikuform response as a record in any Airtable base and table. From the Starter plan.",
  "Responses as Airtable records", "Keep your tracker in Airtable. Each response becomes a new record in the base and table you choose.",
  [("grid", "Trackers", "Run orders, applications or requests from one table."), ("layers", "Content and assets", "Collect submissions, with files, into a base."), ("users", "Lightweight CRM", "Keep leads where your team already works.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Airtable</b>.", "Sign in to Airtable and pick a base and table.", "Map each question to a field.", "Turn it on and send a test response."],
  PLAN_STARTER, "Haikuform can also fill a question's choices from an Airtable table."),
 ("google-drive", "Google Drive", "Save form uploads to Google Drive | Haikuform", "Save files people upload in your Haikuform forms to a Google Drive folder you choose. From the Starter plan.",
  "Uploaded files, saved to Google Drive", "When someone uploads a file to your form, Haikuform can save a copy to the Google Drive folder you pick.",
  [("file", "Applications", "Keep every CV and portfolio in one shared folder."), ("upload", "Client documents", "Collect contracts and briefs straight into Drive."), ("book", "Homework", "Gather student submissions in a class folder.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Google Drive</b>.", "Sign in with Google.", "Pick the folder for uploads.", "Send a test response with a file and check the folder."],
  PLAN_STARTER, "Dropbox, OneDrive, Box and your own S3 bucket are also supported."),
 ("google-calendar", "Google Calendar", "Sync form bookings with Google Calendar | Haikuform", "Take bookings on your form and sync them with Google Calendar both ways, with reminders. From the Starter plan.",
  "Bookings that sync with Google Calendar", "Add a booking question and connect Google Calendar. Booked times land on your calendar, and busy times stop showing as free.",
  [("cal", "Consultations", "Let clients book a call after they fill in your form."), ("pay", "Paid sessions", "Take payment and the booking in one form."), ("users", "Team hosts", "Spread bookings across the people on your team.")],
  ["Add a <b>Booking</b> question to your form.", "Open <b>Integrations</b>, choose <b>Google Calendar</b> and sign in.", "Pick the calendar to check and to add bookings to.", "Make a test booking and check your calendar."],
  PLAN_STARTER, 'Outlook calendars connect through Microsoft 365. See the <a href="/help/take-bookings">bookings help article</a>.'),
 ("salesforce", "Salesforce", "Send form responses to Salesforce | Haikuform", "Turn Haikuform responses into Salesforce leads and contacts with field mapping. From the Pro plan.",
  "Every response becomes a Salesforce lead", "Map your form fields to Salesforce once, and each new response creates a lead or contact for your sales team.",
  [("star", "Inbound leads", "Send website leads to Salesforce with their source."), ("cal", "Demo requests", "Create a lead when someone asks for a demo."), ("chart", "Qualification", "Bring lead scores and answers into Salesforce fields.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Salesforce</b>.", "Sign in to Salesforce and allow access.", "Map each question to a lead or contact field.", "Turn it on and send a test response."],
  PLAN_PRO, ""),
 ("zoho-crm", "Zoho CRM", "Send form responses to Zoho CRM | Haikuform", "Create Zoho CRM leads, contacts and deals from Haikuform responses. From the Pro plan.",
  "Responses straight into Zoho CRM", "Map your form once, and each new response creates a lead, contact or deal in Zoho CRM.",
  [("star", "Lead capture", "Send website enquiries to Zoho CRM."), ("tag", "Quote requests", "Create a deal when someone asks for a quote."), ("users", "Event leads", "Add attendees as leads for follow-up.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Zoho CRM</b>.", "Sign in to Zoho and allow access.", "Map each question to a Zoho CRM field.", "Turn it on and send a test response."],
  PLAN_PRO, ""),
 ("pipedrive", "Pipedrive", "Send form responses to Pipedrive | Haikuform", "Create Pipedrive people, organisations and deals from Haikuform responses. From the Pro plan.",
  "Responses as Pipedrive deals", "Map your form once, and each new response creates a person, organisation or deal in your Pipedrive pipeline.",
  [("star", "New deals", "Start a deal for every qualified enquiry."), ("tag", "Quote requests", "Turn quote forms into deals with the details attached."), ("users", "Partner sign-ups", "Add people and their companies in one go.")],
  ["Open your form's <b>Integrations</b> tab and choose <b>Pipedrive</b>.", "Sign in to Pipedrive and allow access.", "Map each question to a Pipedrive field.", "Turn it on and send a test response."],
  PLAN_PRO, ""),
]
def more_pages():
    for slug, name, title, desc, h1, lede, uses, connect, plan, note in MORE:
        tier = "Pro" if plan == PLAN_PRO else "Starter"
        faq = [(f"Which plan do I need for {name}?", f'{tier} or higher. See <a href="/pricing">pricing</a>.'),
               ("What if it stops working?", f"Reconnect {name} from the form's Integrations tab. This can happen when the sign-in expires or access is removed.")]
        if note: faq.append(("Anything else I should know?", note))
        faq.append(("Can I connect an app that isn't listed?", 'Yes, through webhooks, n8n or the REST API. See <a href="/integrations">all integrations</a>.'))
        integ_page(slug, name, title, desc, h1, lede, uses, connect, plan, faq, f"Try it on {tier}", related=rel("google-sheets", "hubspot" if slug != "hubspot" else "slack", "webhooks"))

def build():
    slack(); hubspot(); sheets(); notion(); payments(); stripe(); razorpay()
    automation("zapier", "Zapier", True); automation("make", "Make", True); automation("n8n", "n8n", False)
    more_pages(); roadmap()
