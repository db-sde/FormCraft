from ycommon import *

def build():
    pt = table(["Plan", "Price", "Users", "What's included"], [
        ("GoFormz Starter", "$499 a month, or $4,999 a year", "Up to 10", "30 templates, unlimited internal submissions, pay-per-use public forms"),
        ("GoFormz Enterprise", "By quote", "By quote", "Custom"),
        ("GoCanvas Essentials", "About $29 per user a month (listing)", "3 minimum", "Billed yearly"),
        ("GoCanvas Pro", "About $39 per user a month (listing)", "3 minimum", "Billed yearly"),
        ("GoCanvas Max", "About $49 per user a month (listing)", "3 minimum", "Billed yearly"),
    ], hl=-1, caption=f"GoFormz prices from its pricing page; GoCanvas billing rules from its help centre and prices from a Capterra listing, checked {C}. GoCanvas doesn't show prices on its own site, so treat its figures as estimates.")

    cmp = hl(table(["Tool", "Offline mobile app", "Free plan", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Yes" + NEW, "Fair use 5,000 a month", "$15 a month yearly", "Small field teams and mixed web and mobile forms"),
        ("GoFormz", "Yes", "No", "$499 a month", "Exact copies of PDF forms"),
        ("GoCanvas", "Yes", "Trial", "About $29 per user (listing)", "Inspection checklists"),
        ("Zoho Forms", "Yes", "3 forms, 500 a month", "About $12 a month (listing)", "Teams on Zoho"),
        ("Jotform", "Yes, Jotform app", "5 forms, 100 a month", "$34 a month yearly", "Template variety"),
        ("Microsoft Forms", "No", "Included in 365", "Included in 365", "Simple internal checklists"),
        ("Google Forms", "No", "Free", "Free", "Simple forms with signal"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. 'Listing' means the price comes from a review site, not the vendor."))

    bars = scene_bars("Yearly cost for a crew of 5", [
        ("Haikuform Starter", 180, "$180", True), ("Haikuform Pro", 468, "$468", True), ("GoCanvas Essentials", 1740, "About $1,740", False), ("GoFormz Starter", 4999, "$4,999", False)],
        "Bar chart of yearly cost for five users: Haikuform Starter $180 for 3 seats, Haikuform Pro $468 for 10 seats, GoCanvas Essentials about $1,740, GoFormz Starter $4,999",
        note=f"Checked {C}. Haikuform Starter includes 3 seats and Pro 10. GoCanvas is 5 users at about $29 a month from a listing.")

    insp = scene_phone_custom([
        q(1, "Site inspection: which site?", opts("Depot A", "Depot B", "Warehouse 3", pick=2)),
        q(2, "Fire exits clear?", opts("Yes", "No", pick=1)),
        q(3, "Photo of the blocked exit", field("IMG_2041.jpg")),
        done("Saved on your phone", "It uploads when you're back online."),
    ], "A site inspection checklist on a phone that asks for a photo when an exit is blocked", "An inspection form in Haikuform: a 'No' answer asks for a photo, and the response waits on the phone until there's signal" + NEW + ".")

    tools = "".join([
     hk(1, "Best low-cost GoFormz and GoCanvas alternative", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Mobile app", "iOS and Android" + NEW), ("Offline", "Yes" + NEW)],
      ["Priced per team, not per user: Pro includes 10 seats", "Photos, signatures, GPS location" + NEW + " and barcode scans" + NEW, "Repeating groups for line items and defects", "The same forms work on the web, in emails and on QR codes"],
      ["Doesn't reproduce a PDF layout field for field", "Mobile apps and offline mode are new", "No dispatch or job scheduling"],
      "you run a small field team and want inspection and job forms without an enterprise contract.", HK_ABOUT),
     card(2, "GoCanvas", verdict="you run inspections or safety checks with crews in the field and can commit to a yearly per-user plan."),
     card(3, "GoFormz", verdict="your teams must fill exact digital copies of existing paper or PDF forms."),
     card(4, "Zoho Forms"), card(5, "Jotform"), card(6, "Microsoft Forms"), card(7, "Google Forms"),
    ])

    body = f'''
<h2>Why people look for GoFormz and GoCanvas alternatives</h2>
<p>GoFormz and GoCanvas both help field teams swap paper for tablets and phones. GoFormz is best known for turning existing PDF forms into fillable digital copies. GoCanvas focuses on inspections, checklists and safety. Both work, but small teams often find them heavier than they need:</p>
{ul(["<b>High entry price.</b> GoFormz Starter is $499 a month, or $4,999 a year.",
     "<b>Per-user billing.</b> GoCanvas charges per user, billed yearly, with a minimum of 3 users.",
     "<b>Prices behind a sales call.</b> GoCanvas doesn't publish prices, and GoFormz Enterprise is by quote.",
     "<b>Field only.</b> Customer-facing forms, payments and website enquiries usually need another tool.",
     "<b>Template caps.</b> GoFormz Starter includes 30 templates."])}
{figure(bars)}

<h2>GoFormz and GoCanvas pricing, explained</h2>
{pt}
<p>GoCanvas doesn't charge per submission or per form, which is fair for busy crews. GoFormz includes unlimited internal submissions but charges per use for public forms on Starter. Its pricing page also gave conflicting details on API calls and public forms when we checked, so confirm the terms in writing before you sign.</p>
<p>Haikuform is priced per team, with seats included:</p>
{HK_PLANS}

<h2>What field teams actually need from a form</h2>
{table(["Need", "Why it matters", "Haikuform"], [
  ("Works offline", "Basements, rural sites and plant rooms lose signal", "Yes, in the mobile app" + NEW),
  ("Photos from the camera", "Evidence of defects and finished work", "Yes, file upload with camera"),
  ("Signatures", "Customer sign-off on site", "Yes, signature question"),
  ("GPS location", "Proves where the form was filled in", "Yes" + NEW),
  ("Barcode and QR scan", "Asset tags and parts", "Yes" + NEW),
  ("Repeating sections", "Several defects or line items in one report", "Yes, repeating groups"),
  ("Conditional questions", "Ask for a photo only when something fails", "Yes, every plan"),
  ("PDF of each response", "Send a report to the customer", "Yes, PDF export"),
  ("Exact copy of a paper form", "Regulators sometimes require a set layout", "No; GoFormz is better here"),
], hl=-1)}
{figure(insp)}

<h2>GoFormz and GoCanvas alternatives compared</h2>
{cmp}

{how_chosen("GoFormz and GoCanvas", ["<b>Offline use</b> in a mobile app.",
     "<b>Photos, signatures and location</b> on a phone.",
     "<b>Price for a crew of five,</b> billed yearly.",
     "<b>Minimum users and contract length.</b>",
     "<b>Whether the same tool handles web and customer forms.</b>"],
   "Haikuform's mobile apps and offline mode are new, so we've said so wherever they matter.")}

<h2>The best alternatives in detail</h2>
{tools}

<p>For surveys and data collection in places with weak signal, see our guides to <a href="/guides/kobotoolbox-alternatives">KoboToolbox alternatives</a> and <a href="/guides/fastfield-alternatives">FastField alternatives</a>.</p>

<p>If your field forms need maps and locations more than PDFs, see our guide to <a href="/guides/survey123-alternatives">ArcGIS Survey123 alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Daily vehicle and equipment checks", "Haikuform, GoCanvas", "Offline checklists with photos"),
  ("Government or insurer PDF forms", "GoFormz", "Fills the exact PDF layout"),
  ("Job sheets with customer sign-off", "Haikuform", "Signatures, photos and PDF export"),
  ("Large safety programmes", "GoCanvas", "Built for inspection workflows"),
  ("Teams already on Zoho or Microsoft", "Zoho Forms, Microsoft Forms", "Fits the tools you have"),
  ("Customer bookings and payments too", "Haikuform", "One tool for field and web forms"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Tips for field forms people actually finish</h2>
{ol(["<b>Put the most common answer first</b> and use big tap targets for gloved hands.",
     "<b>Ask for a photo only when something fails,</b> using a conditional question.",
     "<b>Prefill the site and worker</b> from the link or a hidden field.",
     "<b>Keep each checklist to one job;</b> link to the next form rather than building one giant form.",
     "<b>Test offline</b> in airplane mode before the first shift.",
     "<b>Agree who reviews each report</b> and set a notification rule for failures."])}

{privacy("Photos from sites can show people, number plates or customer homes; tell your crews what to photograph and what to avoid.")}

{team_advice([
  ("Trades and home services", "Job sheets, quotes and sign-offs fit Haikuform well, and customers can book and pay on the same tool."),
  ("Facilities and property managers", "Use QR codes on each room or asset that open the right checklist with the location filled in."),
  ("Construction and safety teams", "If an inspector or insurer needs a fixed form layout, keep GoFormz for that form and use a lighter tool for the rest."),
  ("Large fleets", "If you need dispatch, routing or deep enterprise reporting, stay with a field-service platform."),
])}

{mistakes("GoFormz or GoCanvas", ["<b>Moving mid-contract.</b> Both bill yearly in many cases; plan the switch for renewal.",
     "<b>Skipping offline tests.</b> Fill a form with no signal and check it uploads later, photos included."])}

{migrate("GoFormz or GoCanvas", "Both let you export submissions and reports; ask support for a full export of photos as well as data.",
   ["<b>Pilot with one crew for two weeks</b> before rolling out to everyone."])}

<h2>When to stay with GoFormz or GoCanvas</h2>
<p>Stay with GoFormz if your forms must match a regulator's PDF exactly. Stay with GoCanvas if you run a large inspection programme with dispatch and deep reporting. Both are built for that work and Haikuform's field features are newer.</p>

<h2>Our verdict</h2>
<p>GoFormz and GoCanvas are strong field tools priced for bigger teams. For a small crew that needs checklists, photos, signatures and offline use, Haikuform is the best-value alternative, with 10 seats on Pro for $39 a month billed yearly and web forms in the same tool. Zoho Forms suits Zoho users, Jotform suits people who want many templates, and Microsoft Forms works for simple internal checks.</p>
'''
    faq = [
     ("What is the best alternative to GoFormz?", "For small teams, Haikuform: offline mobile forms (new) with photos, signatures and GPS from $15 a month billed yearly. Keep GoFormz if you must reproduce an exact PDF layout."),
     ("How much does GoFormz cost?", f"Starter is $499 a month, or $4,999 a year, for up to 10 users and 30 templates. Enterprise is by quote (checked {C})."),
     ("How much does GoCanvas cost?", "GoCanvas bills per user, yearly, with at least 3 users. It doesn't publish prices; a Capterra listing shows about $29 to $49 per user a month."),
     ("Is there a free alternative to GoCanvas?", "Haikuform's free plan includes all 30 question types, photos and signatures within fair use of 5,000 responses a month. Google Forms and Microsoft Forms are free but don't work offline."),
     ("Can Haikuform forms work offline?", "Yes, in the Haikuform mobile app (new). Responses are saved on the phone and upload when there's signal."),
     ("Can Haikuform fill my existing PDF forms?", "Not as an exact copy. You rebuild the questions as a form and export each response as a PDF. GoFormz is better when a fixed layout is required."),
    ]
    alt_page("goformz-alternatives", "7 best GoFormz and GoCanvas alternatives in 2026 | Haikuform",
      "GoFormz and GoCanvas alternatives for field teams compared on offline use, photos, signatures and price, checked December 2026.",
      "The best GoFormz and GoCanvas alternatives in 2026", "GoFormz and GoCanvas are built for field teams, with prices to match. These alternatives cover inspections and job sheets for less.",
      "For small field teams, the best GoFormz and GoCanvas alternative is Haikuform: offline mobile forms (new) with photos, signatures, GPS and barcode scans, and 10 seats on Pro for $39 a month billed yearly. Keep GoFormz for exact PDF layouts and GoCanvas for large inspection programmes. Zoho Forms and Jotform are other good options.",
      body, faq, items=["Haikuform", "GoCanvas", "GoFormz", "Zoho Forms", "Jotform", "Microsoft Forms", "Google Forms"],
      related=("zoho-forms-alternatives", "jotform-alternatives", "microsoft-forms-alternatives", "formstack-alternatives"),
      lede_scene=figure(insp))
