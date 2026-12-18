from zcommon import *

def build():
    kp = table(["Tool", "Free option", "Paid from", "Offline", "Who it's built for"], [
        ("KoboToolbox", "Community plan, 5,000 submissions a month, for nonprofits, government and humanitarian groups only", "About $21 to $25 a month for 1,000 submissions, as listed", "Yes, Android app", "Humanitarian and development field work"),
        ("ODK", "Self-host ODK Central for free", "$199 a month for 10,000 (ODK Cloud)", "Yes, Android app", "Field research with your own server"),
        ("SurveyCTO", "10 forms, 200 submissions a month", "$257 a month yearly for 5,000", "Yes", "Research and evaluation teams"),
        ("FastField", "No free plan listed", "$24 per seat a month", "Yes", "Inspections and field service"),
        ("Jotform", "5 forms, 100 submissions a month", "$34 a month yearly", "Yes, mobile app", "General forms with a mobile app"),
        ("Google Forms", "Free with a Google account", "Workspace plans", "No", "Simple online surveys"),
        ("<b>Haikuform</b>", "Fair use 5,000 a month, any organisation", "$15 a month yearly", "Mobile app with offline" + NEW, "Online forms with some field capture"),
    ], hl=-1, caption=f"From each company's pricing pages, checked {C}. KoboToolbox's paid column labels were hard to read, so treat its paid price as approximate.")

    field_ = scene_phone_custom([
        q(1, "Household ID", field("HH-0417")),
        q(2, "Water source", opts("Piped", "Borehole", "Surface water", pick=1)),
        q(3, "Location", '<div class="field">GPS: 12.97, 77.59 (captured)</div>'),
        done("Saved on this phone", "It will upload when you're back online."),
    ], "A household survey on a phone capturing an ID, the water source and a GPS location, saved offline to upload later",
       cap="A household survey saved on the phone and sent later. Kobo and ODK have done this for years; Haikuform's mobile app with offline and GPS is new.")

    cmp = hl(table(["Tool", "Best for", "Watch out for"], [
        ("ODK", "Teams that can host their own server", "Running a server is real work"),
        ("SurveyCTO", "Research with encryption and data checks", "Price rises fast with volume"),
        ("<b>Haikuform</b>", "Commercial teams mixing online forms and some field capture", "Mobile app and offline are new; less proven in the field"),
        ("Jotform", "General forms with a mature mobile app", "Low free limits"),
        ("FastField", "Inspections and work orders", "Per-seat pricing; no free plan"),
        ("Google Forms", "Quick online surveys", "No offline, no GPS"),
    ], hl=-1, caption="Our summary of each tool's fit."))

    bars = scene_bars("Monthly cost for about 5,000 submissions", [
        ("ODK self-hosted", 0, "$0 plus server", False), ("Haikuform Free", 0, "$0 (fair use)", True),
        ("SurveyCTO Basic", 257, "$257", False), ("ODK Cloud Standard", 199, "$199 (10k)", False)],
        "Bar chart of monthly cost for about 5,000 submissions: ODK self-hosted free plus server costs, Haikuform Free within fair use, SurveyCTO Basic $257, ODK Cloud Standard $199 for 10,000",
        note=f"List prices checked {C}. KoboToolbox is left out because its free plan depends on who you are, and its paid tiers are priced by submission bands we couldn't read reliably.")

    tools = "".join([
     card(1, "ODK"), card(2, "SurveyCTO"),
     hk(3, "Best KoboToolbox alternative for commercial teams with online and field forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Mobile app", "New, with offline"), ("Hosting", "Sydney")],
      ["Free plan open to any organisation, not only nonprofits", "Logic, calculations, uploads, signatures and payments on the free plan", "Share by link, QR code or embed, plus results with team comments", "GPS, barcode and QR scan questions" + NEW],
      ["Mobile app and offline are new, with far less field history than Kobo or ODK", "No XLSForm import", "Not self-hostable; data is hosted in Sydney"],
      "you're a business or a team whose work is mostly online, with some field capture.", HK_ABOUT),
     card(4, "Jotform"), card(5, "FastField"), card(6, "Google Forms"),
    ])

    body = f'''
<h2>Why people look for a KoboToolbox alternative</h2>
<p>KoboToolbox is one of the most trusted tools for field data collection. It's run by a nonprofit, built on the open-source ODK, and used across humanitarian, development and research work, often where there's no signal for days. Its forms work offline on Android, capture GPS, photos and barcodes, and handle complex surveys. People look for alternatives for a few specific reasons:</p>
{ul(["<b>The free plan isn't for everyone.</b> KoboToolbox's Community plan is free only for nonprofits, government and humanitarian groups. Businesses and many researchers pay.",
     "<b>Paid plans count submissions in small bands.</b> The paid plans we saw start at about 1,000 submissions a month.",
     "<b>It's built for field surveys, not customer-facing forms.</b> Branding, payments, bookings and lead handling aren't its job.",
     "<b>XLSForm has a learning curve.</b> Complex Kobo forms are often written in spreadsheets, which suits specialists better than marketing or operations teams.",
     "<b>Some teams need their own server.</b> ODK or a self-hosted setup gives full control of data."])}

<h2>KoboToolbox alternatives compared on price and offline use</h2>
{kp}
{figure(bars)}

<h2>Field work or online forms? Choose by where answers are collected</h2>
<p>The first question isn't which tool has the most features. It's where your answers are collected. If enumerators collect most answers on phones, in places without signal, you want a tool with years of field use: ODK, SurveyCTO or KoboToolbox itself. If most answers come from people filling in a link or a form on a website, with a smaller amount of field capture, a general form builder is cheaper and easier for the wider team.</p>
{figure(field_)}

{how_chosen("KoboToolbox", ["<b>Offline collection</b> and how proven it is in the field.",
     "<b>Who can use the free plan</b>, and the price at your volume.",
     "<b>Data control</b>: self-hosting, data location and encryption.",
     "<b>Form design</b>: XLSForm or a visual builder.",
     "<b>What happens after collection</b>: analysis, sharing and integrations."])}

<h2>The best KoboToolbox alternatives in detail</h2>
{tools}

<p>Teams that already use ArcGIS for maps often start with Survey123. Our guide to <a href="/guides/survey123-alternatives">ArcGIS Survey123 alternatives</a> covers when it is worth the licence and when a simpler tool will do.</p>

<h2>Which alternative for which job?</h2>
{cmp}

<h2>An honest note on Haikuform and field work</h2>
<p>We'd rather you choose the right tool than ours. Haikuform's mobile apps, offline mode in the app, GPS and barcode questions are new. Kobo and ODK have been used in difficult field conditions for many years. If your project depends on weeks of offline collection by large enumerator teams, choose ODK, SurveyCTO or KoboToolbox. Haikuform fits teams whose forms are mostly online, such as registrations, feedback, applications and lead forms, and who need some capture in the field without a second tool.</p>

<h2>Common jobs and the tool we'd pick</h2>
{table(["Job", "Good choice", "Why"], [
  ("Household surveys in remote areas", "ODK or KoboToolbox", "Long field history offline"),
  ("Impact evaluation with sensitive data", "SurveyCTO", "Encryption and data checks"),
  ("Site inspections with photos and sign-off", "FastField", "Built for inspections"),
  ("Event registration plus on-site check-in", "Haikuform", "Online forms, payments and QR in one tool"),
  ("Customer and donor feedback", "Haikuform or Google Forms", "Online, easy to share"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Nonprofits", "If you qualify for the Community plan, KoboToolbox's free tier is hard to beat for field work. Use a general builder alongside it for donor and volunteer forms."),
  ("Researchers", "Check what your ethics board requires for data location and encryption before choosing. SurveyCTO and self-hosted ODK give the most control."),
  ("Businesses", "You'll pay for Kobo. If your forms are mostly online, a general form builder costs less and is easier for non-specialists."),
])}

{privacy("For research with personal data, record where data is stored and who can see it, and check that against consent forms.")}

{mistakes("KoboToolbox", ["<b>Rebuilding complex skip logic by hand without testing.</b> Test every path with dummy answers.",
     "<b>Losing form versions.</b> Keep your XLSForm files and export all submissions before closing a project."])}

{migrate("KoboToolbox", "Export submissions from KoboToolbox's Data tab as CSV or XLS, and keep your XLSForm file.",
   ["<b>Rebuild forms in the visual builder</b>, using your XLSForm as the checklist of questions and logic.",
    "<b>Test offline capture on your real phones</b> before a field team relies on it."])}

<h2>When to stay with KoboToolbox</h2>
<p>Stay if you qualify for the free Community plan, collect most data offline in the field, or your team already works in XLSForm. It's one of the best tools in the world for that job.</p>

<h2>Our verdict</h2>
<p>For serious field data collection, the best KoboToolbox alternatives are ODK, if you can host it, and SurveyCTO, if you need encryption and checks. For commercial teams whose forms are mostly online, Haikuform gives a free plan to any organisation with logic, payments and team results, and adds a new mobile app for field capture. Be clear about which job you have before you switch.</p>
'''
    faq = [
     ("What is the best alternative to KoboToolbox?", "For field data collection, ODK (self-hosted or ODK Cloud) and SurveyCTO. For mostly online forms with some field capture, Haikuform, whose free plan is open to any organisation."),
     ("Is KoboToolbox free?", "Its Community plan is free for nonprofits, government and humanitarian groups, with 5,000 submissions a month. Other users pay."),
     ("How much does KoboToolbox cost for businesses?", f"Paid plans start at about $21 to $25 a month for 1,000 submissions as we read its pricing page on {C}. Check the page for your volume."),
     ("Is ODK the same as KoboToolbox?", "KoboToolbox is built on ODK. ODK is the open-source project; you can self-host ODK Central or pay for ODK Cloud."),
     ("Does Haikuform work offline?", "Haikuform's mobile app has an offline mode" + NEW + ". It's new, so test it on your own phones before relying on it in the field."),
     ("Can Haikuform import XLSForm files?", "No. You'd rebuild forms in the visual builder."),
     ("Which KoboToolbox alternative is best for research?", "SurveyCTO, for its encryption and data checks, or self-hosted ODK for full control of data."),
    ]
    alt_page("kobotoolbox-alternatives", "6 best KoboToolbox alternatives in 2026 (field and online) | Haikuform",
      "KoboToolbox alternatives for field data collection and online forms: ODK, SurveyCTO, Jotform, FastField and more, with prices and offline support checked December 2026.",
      "The best KoboToolbox alternatives in 2026", "Choose by where your answers are collected: in the field without signal, or online.",
      "For field data collection, the best KoboToolbox alternatives are ODK, which you can self-host for free, and SurveyCTO, for research needing encryption. For businesses whose forms are mostly online with some field capture, Haikuform has a free plan open to any organisation and a new mobile app with offline mode. KoboToolbox's free plan is only for nonprofits, government and humanitarian groups.",
      body, faq, items=["ODK", "SurveyCTO", "Haikuform", "Jotform", "FastField", "Google Forms"],
      related=("google-forms-alternatives", f"{BASE}/fastfield-alternatives", f"{BASE}/goformz-alternatives", ("/industries/education", "Haikuform for education", "Forms for schools, colleges and training providers.")),
      lede_scene=figure(field_))
