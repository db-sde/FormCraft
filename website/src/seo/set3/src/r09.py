from ycommon import *

def build():
    pp = table(["123FormBuilder plan (listing)", "Price a month", "Forms", "Submissions a month"], [
        ("Free", "$0", "5", "100, with 10 fields per form"),
        ("Entry paid plan", "$37 per user", "25", "5,000"),
        ("Middle plan", "$49 per user", "100", "20,000"),
        ("Top listed plan", "$99 per user", "200", "100,000"),
        ("Enterprise", "Custom", "Custom", "Custom, with HIPAA"),
    ], hl=-1, caption=f"From a Capterra listing, checked {C}. 123FormBuilder's own blog names the plans in a different order, so we've left plan names out. HIPAA on Enterprise is from 123FormBuilder's own blog.")

    cmp = hl(table(["Tool", "Free plan", "Fields per form", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Unlimited forms, fair use 5,000 a month", "No limit", "$15 a month yearly", "Modern forms with payments on free"),
        ("123FormBuilder", "5 forms, 100 a month", "10 free", "$37 per user (listing)", "HIPAA by quote"),
        ("Jotform", "5 forms, 100 a month", "No stated limit", "$34 a month yearly", "Template variety"),
        ("Cognito Forms", "100 entries a month", "No stated limit", "$19 a month yearly", "Calculated forms"),
        ("Wufoo", "5 forms, 100 a month", "Check plan", "$16.25 a month yearly", "Simple legacy forms"),
        ("Tally", "Unlimited, fair use", "No stated limit", "$24 a month, monthly", "Generous free forms"),
        ("Google Forms", "Free", "No stated limit", "Free", "Simple free forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. 'No stated limit' means we found no field cap on the vendor's pages."))

    bars = scene_bars("Free submissions a month", [
        ("Haikuform", 5000, "5,000 (fair use)", True), ("Cognito Forms", 100, "100", False), ("123FormBuilder", 100, "100", False), ("Jotform", 100, "100", False)],
        "Bar chart of free monthly submissions: Haikuform 5,000 fair use, Cognito Forms 100, 123FormBuilder 100, Jotform 100",
        note=f"Checked {C}. 123FormBuilder's figure is from a Capterra listing; its free forms are also limited to 10 fields.")

    reg = scene_phone_custom([
        q(1, "Full name", field("Sam Okafor")),
        q(2, "Which sessions will you attend?", opts("Morning keynote", "Afternoon workshop", "Evening dinner", pick=1)),
        q(3, "Any dietary needs?", opts("None", "Vegetarian", "Vegan", "Gluten-free", pick=1)),
        done("You're registered", "Your ticket is in your inbox."),
    ], "An event registration form on a phone", "A conference registration in Haikuform, with as many fields as you need on the free plan.")

    tools = "".join([
     hk(1, "Best free 123FormBuilder alternative", [("Free plan", "Unlimited forms"), ("Fields", "No limit"), ("Responses", "Fair use 5,000 a month"), ("Payments", "0% Haikuform fee")],
      ["No cap on forms or fields", "Logic, calculations, payments and bookings on the free plan", "Pro includes 10 seats, so no per-user pricing", "One question at a time or a classic page"],
      ["No HIPAA", "Younger product with fewer years of enterprise use", "No offline kiosk app for events yet"],
      "you've hit the 10-field or 5-form limit and want more room for free.", HK_ABOUT),
     card(2, "Jotform"), card(3, "Cognito Forms"), card(4, "Wufoo"), card(5, "Tally"), card(6, "Google Forms"),
    ])

    body = f'''
<h2>Why people look for a 123FormBuilder alternative</h2>
<p>123FormBuilder has made forms for well over a decade and is used by schools, clinics and businesses. It offers conditional logic, payments and HIPAA on its top plan. These are the common reasons people move:</p>
{ul(["<b>10 fields per form on the free plan.</b> A simple registration or application passes that quickly.",
     "<b>5 forms and 100 submissions</b> a month on the free plan.",
     "<b>Per-user prices.</b> The listing shows paid plans from $37 per user a month.",
     "<b>Confusing plan names.</b> Its own blog and review listings name the plans differently.",
     "<b>A dated look</b> on phones unless you style forms yourself."])}
{figure(bars)}

<h2>123FormBuilder pricing, explained</h2>
{pp}
<p>Because 123FormBuilder's plan names and prices differ between its own pages and review sites, check its pricing page for your country before you compare. Haikuform publishes every plan:</p>
{HK_PLANS}

<h2>123FormBuilder alternatives compared</h2>
{cmp}

{how_chosen("123FormBuilder", ["<b>Free limits:</b> forms, fields and submissions.",
     "<b>Logic and calculations</b> on the free plan.",
     "<b>Payments</b> and which plan unlocks them.",
     "<b>Per-user or per-team pricing.</b>",
     "<b>Compliance</b> such as HIPAA, for teams that need it."])}

<h2>The best 123FormBuilder alternatives in detail</h2>
{tools}

<h2>Free plans side by side</h2>
{table(["On the free plan", "123FormBuilder", "Haikuform"], [
  ("Forms", "5", "Unlimited"),
  ("Fields per form", "10", "No limit"),
  ("Submissions", "100 a month", "Fair use 5,000 a month"),
  ("Conditional logic", "Yes", "Yes"),
  ("Payments", "Check plan", "Yes, 0% Haikuform fee"),
  ("File uploads", "Yes", "Yes"),
  ("Remove branding", "Paid", "Starter, $15 a month yearly"),
], hl=-1, caption=f"123FormBuilder from a Capterra listing; Haikuform from its pricing page, checked {C}.")}
{figure(reg)}

<p>AidaForm is another builder with a free plan. Our guide to <a href="/guides/aidaform-alternatives">AidaForm alternatives</a> compares its limits with other tools.</p>

<p>FormCrafts is another long-running builder with a free plan. Our guide to <a href="/guides/formcrafts-alternatives">FormCrafts alternatives</a> compares its limits with newer tools.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Event and course registrations", "Haikuform", "No field cap, payments and bookings free"),
  ("HIPAA patient forms", "123FormBuilder Enterprise, Jotform (check plan)", "Signed agreements needed"),
  ("Order and quote forms with maths", "Cognito Forms, Haikuform", "Strong calculations"),
  ("A template for an unusual job", "Jotform", "Very large library"),
  ("Simple free forms", "Tally, Google Forms", "Free and quick"),
  ("An old form that works", "Wufoo", "Stable and simple"),
], hl=-1, caption="Our suggestions by job.")}

<h2>A note on health forms</h2>
<p>If you collect patient information in the United States, you need a form tool that will sign a business associate agreement under HIPAA. 123FormBuilder offers HIPAA on Enterprise. Haikuform is not HIPAA compliant, so don't use it for protected health information. For general appointment requests without medical details, any good form builder works.</p>

<h2>Tips for long forms</h2>
{ol(["<b>Group questions into short pages</b> with a clear title on each.",
     "<b>Show questions only when they apply</b> with conditional logic.",
     "<b>Let people save and return</b> to long forms.",
     "<b>Use address suggestions</b> to save typing on phones.",
     "<b>Check how far people get</b> and shorten the page where most stop."])}
<p>Our <a href="/guides/completion-rate">completion rate guide</a> covers how to find and fix the questions that lose people.</p>

{privacy()}

{team_advice([
  ("Schools", "Registrations and permission slips often pass 10 fields. A free plan with no field cap saves upgrading for one form."),
  ("Clinics", "Keep patient forms on a HIPAA-ready tool; use any builder for marketing and feedback."),
  ("Event organisers", "Use per-option limits" + NEW + " to cap session places and take payments on the same form."),
  ("Small businesses", "Per-user pricing adds up; compare per-team plans if more than two people manage forms."),
])}

{mistakes("123FormBuilder", ["<b>Forgetting payment links.</b> Update any payment form links in emails and invoices.",
     "<b>Losing uploaded files.</b> Download file uploads as well as the spreadsheet of answers."])}

{migrate("123FormBuilder", "Export submissions to CSV or Excel from each form's submissions page, and download uploaded files.")}

<h2>When to stay with 123FormBuilder</h2>
<p>Stay if you need HIPAA with a signed agreement, if your forms fit the free limits, or if your organisation already pays for a plan that covers you.</p>

<h2>Our verdict</h2>
<p>123FormBuilder is dependable, but its free plan is tight at 10 fields per form and paid plans are priced per user. Haikuform is the best alternative for most people: unlimited forms and fields, payments and bookings free, and fair use of 5,000 responses a month. Jotform suits people who want many templates, Cognito Forms suits calculated forms, and clinics that need HIPAA should stay on a HIPAA-ready plan.</p>
'''
    faq = [
     ("What is the best alternative to 123FormBuilder?", "Haikuform: unlimited forms with no field limit, payments and bookings on the free plan, and fair use of 5,000 responses a month. Jotform and Cognito Forms are also strong."),
     ("Is 123FormBuilder free?", "Yes, with limits. A Capterra listing shows 5 forms, 100 submissions a month and 10 fields per form on the free plan."),
     ("How much does 123FormBuilder cost?", f"A Capterra listing ({C}) shows paid plans at $37, $49 and $99 per user a month, plus a custom Enterprise plan. Check its own page for your country."),
     ("Is 123FormBuilder HIPAA compliant?", "123FormBuilder's blog says HIPAA is available on its Enterprise plan. Haikuform is not HIPAA compliant."),
     ("Which alternative has no field limit on the free plan?", "Haikuform, Tally and Google Forms set no field limit on their free plans."),
     ("Can I move my 123FormBuilder forms?", "Export submissions to CSV or Excel and download uploads, then rebuild each form from a template in the new tool."),
    ]
    alt_page("123formbuilder-alternatives", "6 best 123FormBuilder alternatives in 2026 (no field limits) | Haikuform",
      "123FormBuilder alternatives compared on free limits, fields per form, payments and per-user pricing, checked December 2026.",
      "The best 123FormBuilder alternatives in 2026", "123FormBuilder caps free forms at 10 fields and prices paid plans per user. These alternatives give you more room.",
      "The best 123FormBuilder alternative is Haikuform: unlimited forms with no field limit, payments and bookings on the free plan, and fair use of 5,000 responses a month. Jotform suits people who want many templates, Cognito Forms suits calculated forms, and Tally and Google Forms suit simple free forms. Clinics that need HIPAA should stay on a HIPAA-ready plan.",
      body, faq, items=["Haikuform", "Jotform", "Cognito Forms", "Wufoo", "Tally", "Google Forms"],
      related=("jotform-alternatives", "best-free-form-builders", "wufoo-alternatives", f"{BASE}/formsite-alternatives"),
      lede_scene=figure(reg))
