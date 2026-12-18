from zcommon import *

def build():
    hp = table(["Marketing Hub plan", "Listed price", "What it means for forms"], [
        ("Free", "$0, up to 2 users", "Forms with HubSpot branding, sent to the free CRM"),
        ("Starter", "Listed at $20 per seat a month, lower when billed yearly", "Branding removed; HubSpot lists logic and multi-step among premium form features, so check your tier"),
        ("Professional", "$800 a month with 3 seats, plus $3,000 onboarding", "Full marketing automation"),
        ("Enterprise", "$3,600 a month, plus $7,000 onboarding", "For large teams"),
    ], hl=-1, caption=f"From HubSpot's Marketing Hub pricing page and forms page, checked {C}. Seat labels on the pricing page were hard to read, so confirm the Starter price for your billing period.")

    route = scene_route("Demo request", [("Work email", "sam@acme.co"), ("Team size", "11 to 50")],
        [("🟠", "HubSpot", "Contact created, owner assigned"), ("💬", "Slack", "Sales alerted"), ("📅", "Booking", "Demo slot picked")],
        cap="Keep HubSpot as the CRM and use a form builder for the form. Haikuform sends answers to HubSpot from Starter.")

    multi = scene_phone_custom([
        q(1, "What brings you here?", opts("Replace our forms", "Collect payments", "Run surveys", pick=0)),
        q(2, "How many forms do you run?", opts("1 to 5", "6 to 20", "More than 20", pick=1)),
        q(3, "Work email", field("sam@acme.co")),
        done("Thanks, Sam", "Pick a time for your demo on the next screen."),
    ], "A three-step demo request on a phone that asks about needs and volume before the work email",
       cap="A multi-step lead form with logic. HubSpot lists multi-step and conditional logic among premium form features; Haikuform includes both free.")

    cmp = hl(table(["Tool", "HubSpot connection", "Logic free?", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Native, from Starter", "Yes", "$15 a month yearly", "Lead forms with logic, bookings and payments"),
        ("Typeform", "Native", "Yes", "$28 a month yearly", "Polished one-question forms"),
        ("Jotform", "Native", "Yes", "$34 a month yearly", "Template variety"),
        ("Tally", "Native", "Yes", "$24 a month", "Fast, free forms"),
        ("Paperform", "Native", "Yes", "$49 a month yearly", "Page-style forms with payments"),
        ("Fillout", "Native", "Yes", "$15 a month yearly", "Updating CRM records from forms"),
        ("Google Forms", "Through a connector", "Section jumps only", "Free", "Internal quick forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Check which plan each tool's HubSpot connection needs."))

    bars = scene_bars("Yearly cost of better forms on top of HubSpot Free", [
        ("Haikuform Starter", 180, "$180", True), ("Typeform Basic", 336, "$336", False),
        ("Paperform Pro", 588, "$588", False), ("HubSpot Professional", 12600, "$12,600 first year", False)],
        "Bar chart of yearly cost: Haikuform Starter $180, Typeform Basic $336, Paperform Pro $588, and HubSpot Marketing Hub Professional $12,600 in the first year including onboarding",
        note=f"Yearly billing at list price, checked {C}. HubSpot Professional: $800 a month for 12 months plus $3,000 onboarding. Typeform Basic includes 100 responses a month.")

    tools = "".join([
     hk(1, "Best HubSpot Forms alternative that still feeds HubSpot", [("Free plan", "Fair use 5,000 a month"), ("HubSpot sync", "From Starter"), ("Paid from", "$15 a month yearly"), ("Logic", "Free")],
      ["Logic, multi-step, calculations, uploads, bookings and payments on the free plan", "Sends answers to HubSpot from Starter, Salesforce from Pro", "Hidden fields, UTM and prefill for attribution", "Drop-off per question shows where leads give up"],
      ["Not a CRM; it sends leads to one", "HubSpot sync needs Starter", "No HubSpot smart fields or progressive profiling"],
      "HubSpot is your CRM but its forms are holding back your lead capture.",
      "Haikuform gives HubSpot users the form features HubSpot lists as premium, such as conditional logic and multi-step forms, on its free plan, and sends answers to HubSpot from Starter at $15 a month billed yearly. HubSpot stays your CRM; only the form changes.", link="/integrations/hubspot"),
     card(2, "Typeform", about="Typeform is the most common outside form among HubSpot users who want a better-looking lead magnet, and it connects to HubSpot natively. Pricing by response, from 100 a month on Basic, makes it costly for high-traffic landing pages.",
          verdict="your form is a brand moment and volume is modest."),
     card(3, "Jotform", about="Jotform connects to HubSpot and adds things HubSpot's forms can't do, such as approvals, PDFs and payments. The free plan allows 100 submissions a month, so most lead forms will need Bronze at $34 a month billed yearly.",
          verdict="you need approvals or PDFs alongside lead capture."),
     card(4, "Tally", about="Tally gives you logic free and a native HubSpot connection, which makes it the cheapest way past HubSpot's premium form features. Branding removal and some integrations need Pro at $24 a month.",
          verdict="you want free logic and a quick builder, and branding isn't a worry."),
     card(5, "Paperform", about="Paperform suits HubSpot users whose forms are also landing pages, with payments and bookings built in. At $49 a month billed yearly it costs more than the others here, but it can replace a landing page tool too.",
          verdict="the form is the whole page and it takes payments."),
     card(6, "Fillout", about="Fillout stands out for HubSpot users because it can update existing contact records, not just create new ones. That helps with forms sent to known contacts, such as onboarding or renewal forms.",
          verdict="your forms go to existing contacts and must update their records."),
     card(7, "Google Forms", about="Google Forms is free but reaches HubSpot only through a connector tool, and it has section jumps rather than real logic. It works for internal forms, not for lead capture on your site.",
          verdict="the form is internal and doesn't need to reach HubSpot directly."),
    ])

    body = f'''
<h2>Why people look for a HubSpot Forms alternative</h2>
<p>HubSpot's form builder is the default for teams on HubSpot's CRM. It's free, every submission becomes a contact, and lists and workflows pick it up straight away. But plenty of HubSpot users build their forms elsewhere and send the answers in. The common reasons:</p>
{ul(["<b>Key form features sit on paid tiers.</b> HubSpot's own forms page lists conditional logic, dependent fields, form shortening and multi-step forms among premium features.",
     "<b>Free forms carry HubSpot branding.</b> Removing it needs a paid plan.",
     "<b>Design is plain.</b> HubSpot forms are built to work, not to stand out on a landing page.",
     "<b>The jump to Professional is large.</b> Marketing Hub Professional is listed at $800 a month plus a $3,000 onboarding fee.",
     "<b>Forms can't do much else.</b> Payments, bookings, quizzes and calculators need other tools or apps.",
     "<b>Not everyone is on HubSpot.</b> Some teams use the free CRM briefly and outgrow it."])}
{figure(bars)}

<h2>HubSpot Marketing Hub pricing and what it means for forms</h2>
{hp}
<p>You don't have to choose between HubSpot and a better form. Most form builders in this list send answers straight into HubSpot contacts, so the CRM, lists and workflows keep working while the form itself does more.</p>
{figure(route)}

<h2>HubSpot Forms alternatives compared</h2>
{cmp}

{how_chosen("HubSpot Forms", ["<b>The HubSpot connection</b>: native, which plan it needs, and field mapping.",
     "<b>Logic and multi-step forms</b> without a premium tier.",
     "<b>Attribution</b>: hidden fields and UTM capture passed to HubSpot.",
     "<b>Extras</b>: payments, bookings, quizzes and calculators.",
     "<b>Price</b> compared with upgrading HubSpot."])}

<h2>The best HubSpot Forms alternatives in detail</h2>
{tools}

<h2>What you keep and what you lose</h2>
{table(["HubSpot form feature", "With an outside form builder"], [
  ("New contact on submit", "Kept, through the HubSpot connection"),
  ("Lists and workflows", "Kept; they run off the contact properties you map"),
  ("Source and UTM attribution", "Kept if you pass UTMs in hidden fields"),
  ("HubSpot cookie and page-view history", "Usually lost or partial; check each tool"),
  ("Progressive profiling and smart fields", "Lost"),
  ("HubSpot form analytics", "Replaced by the builder's own reports"),
], hl=-1, caption="What changes when you build forms outside HubSpot. Check your own setup before switching.")}
<p>The cookie row is the one to test. HubSpot links a form fill to a visitor's earlier page views through its tracking cookie. Outside forms create the contact but may not join that history, so first-touch reports can change. Test with a few real visits before moving your main lead forms.</p>
{figure(multi)}

<p>If your email and CRM are in ActiveCampaign instead, our guide to <a href="/guides/activecampaign-forms-alternatives">ActiveCampaign forms alternatives</a> covers the same choice.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Demo requests with routing and a booking step", "Haikuform", "Logic, bookings and HubSpot sync"),
  ("Brand-led lead magnets", "Typeform", "Polished design"),
  ("Updating existing HubSpot records", "Fillout", "Built around CRM records"),
  ("Event or order forms with payment", "Paperform or Haikuform", "Payments in the form"),
  ("Simple contact forms", "HubSpot Forms", "Free, native, no setup"),
], hl=-1, caption="Our suggestions by job.")}
<p>You don't have to move every form. Most HubSpot teams get the most from moving the two or three forms that bring in revenue, such as demo requests, quote requests and event sign-ups, and leaving the newsletter and simple contact forms in HubSpot where they already work.</p>

{team_advice([
  ("Marketing teams", "Keep HubSpot's form for the simple newsletter sign-up and move high-value forms, such as demo requests and quotes, to a builder with logic and drop-off data."),
  ("RevOps", "Map fields once and agree on property names before switching, so workflows keep firing. Workflows that trigger on a named HubSpot form need changing to trigger on a property or a list instead."),
  ("Founders on HubSpot Free", "A $15 form plan often removes the need to upgrade HubSpot just for better forms. Compare $180 a year with Marketing Hub Professional's first year of $12,600 including onboarding before you upgrade for form features alone."),
])}

{privacy("Map only the fields you need into HubSpot, and keep consent checkboxes mapped to HubSpot's subscription properties.")}

{mistakes("HubSpot Forms", ["<b>Breaking workflows.</b> Workflows that trigger on a specific HubSpot form won't fire on an outside form. Trigger on a property instead.",
     "<b>Losing attribution.</b> Pass UTMs and the page URL in hidden fields."])}

{migrate("HubSpot Forms", "Submissions already live on contact records, so there's little to export.",
   ["<b>Connect Haikuform to HubSpot</b> and map each question to a contact property.",
    "<b>Swap embeds page by page</b> and compare conversion for two weeks."])}

<h2>When to stay with HubSpot Forms</h2>
<p>Stay if your forms are short, you rely on smart fields or progressive profiling, or you're on Professional anyway. HubSpot's own forms fit its CRM most closely: every submission creates or updates a contact with no mapping, and reporting on form performance sits next to the rest of your marketing data. An outside form adds a connection to look after, which is only worth it when the form does more.</p>

<h2>Our verdict</h2>
<p>The best HubSpot Forms alternative for most teams is a builder that feeds HubSpot rather than replacing it. Haikuform gives you logic, multi-step forms, bookings and payments free, and sends answers to HubSpot from $15 a month billed yearly. Typeform suits brand-led forms and Fillout suits record updates. Keep HubSpot's forms for simple sign-ups.</p>
'''
    faq = [
     ("What is the best alternative to HubSpot Forms?", "For lead forms with logic, bookings and payments that still feed HubSpot, Haikuform. For polished design, Typeform. For updating existing HubSpot records, Fillout."),
     ("Are HubSpot forms free?", "Yes, with HubSpot's free CRM, but free forms carry HubSpot branding, and HubSpot lists logic and multi-step forms among premium features."),
     ("Can I use another form builder with HubSpot?", "Yes. Haikuform, Typeform, Jotform, Tally, Paperform and Fillout all connect to HubSpot. Haikuform's HubSpot connection is on Starter and above."),
     ("Will outside forms break my HubSpot workflows?", "Workflows triggered by a named HubSpot form won't fire. Trigger them on a contact property set by the form instead."),
     ("Does HubSpot attribution still work with outside forms?", "Contact creation works. Link to earlier page views through HubSpot's cookie may be partial, so pass UTMs in hidden fields and test."),
     ("How much does HubSpot Marketing Hub Professional cost?", f"HubSpot listed $800 a month with 3 seats plus a $3,000 onboarding fee when we checked on {C}."),
     ("Is Haikuform a CRM?", "No. Haikuform is a form builder. It sends answers to CRMs such as HubSpot, Salesforce, Zoho CRM and Pipedrive."),
    ]
    alt_page("hubspot-forms-alternatives", "7 best HubSpot Forms alternatives in 2026 (that still feed HubSpot) | Haikuform",
      "HubSpot Forms alternatives with logic, multi-step forms and payments that still send leads to HubSpot: Haikuform, Typeform, Jotform, Tally and more, checked December 2026.",
      "The best HubSpot Forms alternatives in 2026", "Keep HubSpot as your CRM and use a better form. Here's how the options compare.",
      "The best HubSpot Forms alternative for most teams is a form builder that sends answers into HubSpot rather than replacing it. Haikuform includes logic, multi-step forms, bookings and payments free, and syncs to HubSpot from $15 a month billed yearly. Typeform suits brand-led forms and Fillout suits updating CRM records. HubSpot lists logic and multi-step among premium form features.",
      body, faq, items=["Haikuform", "Typeform", "Jotform", "Tally", "Paperform", "Fillout", "Google Forms"],
      related=(("/integrations/hubspot", "Haikuform and HubSpot", "Send form answers to HubSpot contacts."), "typeform-alternatives", "/lead-capture-form", f"{BASE}/utm-tracking-forms"),
      lede_scene=figure(multi))
