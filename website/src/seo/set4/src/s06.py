from zcommon import *

def build():
    cost = scene_bars("Monthly list cost for a team of 10", [
        ("Haikuform Pro", 39, "$39 (10 seats)", True), ("FastField Core", 240, "$240", False),
        ("FastField Pro", 360, "$360", False), ("GoFormz Starter", 499, "$499", False)],
        "Bar chart of monthly list cost for ten users: Haikuform Pro $39 a month billed yearly with 10 seats, FastField Core $240, FastField Pro $360, GoFormz Starter $499",
        note=f"List prices checked {C}. FastField: $24 or $36 per seat a month before its yearly discount of up to 20%. GoFormz Starter covers up to 10 users. Haikuform Pro billed yearly.")

    insp = scene_phone_custom([
        q(1, "Site", field("Warehouse 3, Bay 12")),
        q(2, "Fire extinguisher in date?", opts("Yes", "No", "Not present", pick=1)),
        q(3, "Photo of the issue", '<div class="field">IMG_2041.jpg attached</div>'),
        q(4, "Inspector signature", '<div class="field" style="font-style:italic">signed</div>'),
        done("Inspection saved", "The site manager has been alerted about 1 failed item."),
    ], "A safety inspection on a phone with a site field, a pass or fail check, a photo and a signature, then an alert to the manager",
       cap="A safety inspection with a photo and a signature. Field apps like FastField are built for this; Haikuform's mobile app is new.")

    cmp = hl(table(["Tool", "Pricing model", "Paid from", "Offline", "Best for"], [
        ("FastField", "Per seat", "$24 per seat a month", "Yes", "Inspections and work orders"),
        ("GoCanvas", "Per user, minimum 3", "About $29 per user a month (Capterra)", "Yes", "Safety and compliance checklists"),
        ("GoFormz", "Team plan", "$499 a month for 10 users", "Yes", "Turning paper and PDF forms into digital ones"),
        ("Jotform", "Per account", "$34 a month yearly", "Yes, mobile app", "General forms with a mature mobile app"),
        ("KoboToolbox", "Per submission band", "Free for eligible nonprofits", "Yes", "Humanitarian field surveys"),
        ("<b>Haikuform</b>", "Per account, seats included", "$15 a month yearly", "Mobile app with offline" + NEW, "Teams mixing online forms with some field work"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    route = scene_route("Inspection report", [("Site", "Warehouse 3"), ("Result", "1 failed item")],
        [("📧", "Email", "Site manager alerted"), ("📊", "Google Sheets", "Row added"), ("🔗", "Webhook", "Ticket opened")],
        cap="What happens after the inspection matters as much as the form: alerts, a sheet for records and a ticket for the fix.")

    tools = "".join([
     card(1, "GoCanvas"),
     hk(2, "Best FastField alternative for teams whose forms are mostly online", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Seats", "3 on Starter, 10 on Pro"), ("Mobile app", "New, with offline")],
      ["Seats included in the plan, not charged one by one", "Photos, signatures, file upload and logic on the free plan", "Public forms by link or QR code, so customers don't need an account", "Approval steps and barcode or QR scan questions" + NEW],
      ["Mobile app and offline are new, with less field history than FastField", "No fillable PDF output or document generation", "No dispatching of jobs to workers"],
      "your team fills some forms on site but most of your forms are public, such as bookings, requests and feedback.", HK_ABOUT),
     card(3, "GoFormz"), card(4, "Jotform"), card(5, "KoboToolbox"),
    ])

    body = f'''
<h2>Why people look for a FastField alternative</h2>
<p>FastField, now part of Quickbase, is a mobile forms app for field teams: inspections, work orders, delivery checks and audits, with offline capture, photos, signatures and barcode scans. It's well liked by the teams that use it every day. People look for alternatives mainly for these reasons:</p>
{ul(["<b>Per-seat pricing grows with the team.</b> Core is $24 and Pro $36 per seat a month, so ten users cost $240 to $360 a month before the yearly discount.",
     "<b>It's built for staff, not the public.</b> Jotform's own comparison page says FastField respondents usually need an account, with anonymous submissions as an extra. That's a competitor's claim, so check it for your plan.",
     "<b>No free plan is listed.</b> Small teams have to start with a trial.",
     "<b>Some teams need both.</b> Staff inspections and customer forms, such as quote requests, end up in two tools.",
     "<b>The Quickbase move.</b> Some customers want to check how pricing and plans develop after the acquisition."])}
{figure(cost)}

<h2>FastField pricing in one paragraph</h2>
<p>FastField lists Core at $24 per seat a month and Pro at $36 per seat a month, with up to 20% off for yearly billing and Enterprise by quote. Offline capture is on Core. For a crew of three that's reasonable. For a team of twenty, it's $480 to $720 a month at list price, and that's when people start comparing.</p>

<h2>FastField alternatives compared</h2>
{cmp}

{how_chosen("FastField", ["<b>Offline capture</b> and how proven it is on real job sites.",
     "<b>Pricing model</b>: per seat, per team or per account.",
     "<b>Who fills in forms</b>: only staff, or customers too.",
     "<b>Photos, signatures and scans</b> in one form.",
     "<b>What happens next</b>: alerts, approvals and records."])}
{figure(insp)}

<h2>The best FastField alternatives in detail</h2>
{tools}

<h2>An honest note on Haikuform for field teams</h2>
<p>Haikuform's mobile apps, offline mode in the app, GPS and barcode questions and approval steps are new. FastField, GoCanvas and GoFormz have years of use on job sites and features such as dispatching and PDF reports that we don't have. If your business runs on daily field inspections, stay with a field app. Haikuform suits teams where field forms are a smaller part of the work, and where customers fill in forms too.</p>
{figure(route)}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Daily safety inspections with PDF reports", "GoCanvas or FastField", "Built for compliance"),
  ("Digitising existing paper forms exactly", "GoFormz", "Keeps the paper layout"),
  ("Quote requests from customers and site checks by staff", "Haikuform", "Public forms and team seats in one plan"),
  ("Humanitarian or research field surveys", "KoboToolbox", "Offline surveys at scale"),
  ("General forms with a mobile app", "Jotform", "Mature apps and templates"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Facilities and property teams", "If inspections are the main job, compare GoCanvas and FastField on PDF reports. If tenant requests matter as much, a tool with public forms saves a second subscription."),
  ("Trades and home services", "Customers fill in quote and booking forms; crews fill in job sheets. Haikuform covers both, with bookings and payments on the free plan."),
  ("Operations managers", "Count seats you'll need in a year, not today, before comparing per-seat prices."),
])}

{privacy("Photos from sites can show people and addresses, so set who can see responses.")}

{mistakes("FastField", ["<b>Switching in the middle of an audit cycle.</b> Move at the start of a period so records stay in one place.",
     "<b>Skipping a field test.</b> Try the new app offline, on site, on the phones your team really uses."])}

{migrate("FastField", "Export submissions from FastField's portal as CSV or Excel, and keep PDF copies of reports you're required to retain.",
   ["<b>Rebuild checklists</b> with the same pass and fail rules.",
    "<b>Run both apps for two weeks</b> before switching off the old one."])}

<h2>When to stay with FastField</h2>
<p>Stay if your team fills in forms on site every day, needs dispatching or PDF reports, or works offline for long stretches. It's built for that.</p>

<h2>Our verdict</h2>
<p>For dedicated field teams, GoCanvas and GoFormz are the closest FastField alternatives. If your forms are split between customers and staff, Haikuform includes seats in the plan, public forms by link or QR code, and a new mobile app with offline mode, for far less than per-seat pricing at ten users. Test any new app offline before you switch.</p>
'''
    faq = [
     ("What is the best alternative to FastField?", "For dedicated field teams, GoCanvas or GoFormz. For teams that also need customer-facing forms, Haikuform, which includes seats in its plans."),
     ("How much does FastField cost?", f"FastField lists Core at $24 and Pro at $36 per seat a month, with up to 20% off yearly, when we checked on {C}."),
     ("Is there a free FastField alternative?", "Haikuform has a free plan with photos, signatures, logic and uploads. KoboToolbox is free for eligible nonprofits and government groups."),
     ("Does Haikuform work offline?", "Haikuform's mobile app has an offline mode" + NEW + ". It's new, so test it on site first."),
     ("Can customers fill in Haikuform forms without an account?", "Yes. Public forms work by link, QR code or embed, with no sign-in."),
     ("Does Haikuform make PDF inspection reports?", "No. Haikuform doesn't generate PDFs or fillable documents. Field apps such as GoCanvas do."),
     ("Who owns FastField?", "FastField is part of Quickbase, and its pricing page sits on Quickbase's site."),
    ]
    alt_page("fastfield-alternatives", "5 best FastField alternatives in 2026 (field and customer forms) | Haikuform",
      "FastField alternatives compared on pricing model, offline capture and who fills in forms: GoCanvas, GoFormz, Jotform, KoboToolbox and Haikuform, checked December 2026.",
      "The best FastField alternatives in 2026", "Per-seat field apps get expensive as teams grow. Here's what else fits, depending on who fills in your forms.",
      "For dedicated field teams, the best FastField alternatives are GoCanvas and GoFormz. If your forms are split between staff on site and customers online, Haikuform includes seats in its plans, works by public link or QR code, and has a new mobile app with offline mode. FastField lists $24 to $36 per seat a month.",
      body, faq, items=["GoCanvas", "Haikuform", "GoFormz", "Jotform", "KoboToolbox"],
      related=(f"{BASE}/goformz-alternatives", f"{BASE}/kobotoolbox-alternatives", "quote-request-form", "jotform-alternatives"),
      lede_scene=figure(insp))
