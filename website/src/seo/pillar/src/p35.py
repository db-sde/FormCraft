from alt import *

def build():
    cp = table(["Cognito Forms plan", "Billed yearly", "Billed monthly"], [
        ("Free", "$0", "$0, 100 entries a month"),
        ("Pro", "$19 a month", "$24 a month"),
        ("Team", "$49 a month", "$62 a month"),
        ("Business", "$99 a month", "$129 a month"),
        ("Enterprise", "$149 a month", "$199 a month"),
    ], hl=-1, caption=f"From Cognito Forms' pricing page, checked {C}. Entry limits and features rise with each plan.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Calculations", "Payments", "Style"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Yes, every plan", "Stripe, Razorpay, PayPal on every plan", "One at a time or classic page"),
        ("Cognito Forms", "100 entries a month", "$19 a month yearly", "Strong", "Yes", "Classic page"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Widgets and conditions", "Many gateways", "Classic or cards"),
        ("Paperform", "30 a month", "$49 a month yearly", "Yes", "Yes", "Page-like"),
        ("Formstack", "None, 14-day trial", "$83 a month yearly", "Yes", "Yes", "Classic page"),
        ("Zoho Forms", "3 forms, 500 a month", "About $12 (listing)", "Formula fields", "Yes", "Classic page"),
        ("Fillout", "1,000 a month", "$15 a month yearly", "Yes", "Stripe", "Classic or one at a time"),
        ("Typeform", "10 a month", "$28 a month yearly", "Basic scoring", "Stripe", "One at a time"),
        ("Google Forms", "Free", "Free", "No", "Add-on only", "Classic page"),
    ], hl=-1, caption=f"From each company's pricing and help pages, checked {C}. Zoho's paid price is from a Capterra listing because Zoho's page didn't show it."))

    bars = scene_bars("Responses included free each month", [
        ("Haikuform (fair use)", 5000, "5,000", True), ("Fillout", 1000, "1,000", False), ("Zoho Forms", 500, "500", False),
        ("Cognito Forms", 100, "100", False), ("Jotform", 100, "100", False), ("Paperform", 30, "30", False)],
        "Bar chart of free monthly responses: Haikuform 5,000 fair use, Fillout 1,000, Zoho 500, Cognito 100, Jotform 100, Paperform 30",
        note=f"Free plan allowances, checked {C}.")

    calc = scene_phone_custom([
        q(1, "How many team shirts?", field("12")),
        q(2, "Which size mix?", opts("Mostly S and M", "Mostly L and XL", "Mixed", pick=2)),
        q(3, "Add printed names?", opts("Yes, +$4 each", "No", pick=0)),
        done("Total: $348", "12 shirts at $25, plus names at $4. Pay now to confirm."),
    ], "A phone form that works out a total from quantity and add-ons", "A calculated order form in Haikuform: the total updates from the answers, then the customer pays.")

    tools = "".join([
     hk(1, "Best free alternative to Cognito Forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Calculations", "Every plan"), ("Payments", "Every plan, no Haikuform fee")],
      ["50 times Cognito's free entry allowance, within fair use", "Calculations, scoring, logic and payments on the free plan", "One-question-at-a-time or classic page layout", "66 themes, 1,959 fonts and custom CSS"],
      ["No HIPAA compliance", "Check that your repeating-section patterns work before you move", "Zapier and Make come after launch"],
      "you want Cognito-style calculations and payments with a far larger free allowance.", HK_ABOUT),
     card(2, "Jotform", verdict="you want a template for every situation plus PDFs and signatures."),
     card(3, "Paperform", verdict="you want calculated forms that look like landing pages."),
     card(4, "Formstack", verdict="you're a regulated organisation that needs documents and signatures too."),
     card(5, "Zoho Forms"), card(6, "Fillout"), card(7, "Typeform"), card(8, "Google Forms"),
    ])

    body = f'''
<h2>Why people look for a Cognito Forms alternative</h2>
<p>Cognito Forms is one of the most capable classic form builders, especially for calculations, repeating sections and payments. Teams start comparing alternatives for a few common reasons:</p>
{ul(["<b>The free plan is small.</b> 100 entries a month runs out fast for a public form.",
     "<b>Design is plain.</b> Cognito forms look like traditional web forms, and some teams want a more modern, branded look.",
     "<b>Prices climb with features.</b> Workflow and team features sit on Team ($49 a month yearly) and above.",
     "<b>Phone experience.</b> Long classic forms can feel heavy on a small screen, where one-question-at-a-time forms often do better.",
     "<b>Fewer marketing tools.</b> Lead scoring, quizzes and A/B tests aren't Cognito's focus."])}
{figure(bars)}

<h2>Cognito Forms pricing, explained</h2>
{cp}
<p>Pro at $19 a month billed yearly is fair value for calculated forms. The jump comes when you need team features or higher entry limits: Team is $49 and Business $99 a month billed yearly. Enterprise, at $149 a month yearly, is the plan where Cognito's help pages say it offers HIPAA compliance with a business associate agreement.</p>

<h2>Cognito Forms alternatives compared</h2>
{cmp}

{how_chosen("Cognito Forms", ["<b>Calculations</b> for totals, quotes and scores.",
     "<b>Payments</b> and which gateways are supported.",
     "<b>Free plan size</b> and what the first paid plan costs.",
     "<b>Long forms on a phone:</b> layout, save and resume, and page breaks.",
     "<b>Team features:</b> seats, roles, approvals and single sign-on."])}

<h2>The best Cognito Forms alternatives in detail</h2>
{tools}

<h2>Calculations and totals: how the alternatives compare</h2>
<p>Most people who choose Cognito do so for its calculations. If that's you, test these patterns in any alternative before you commit:</p>
{table(["Pattern", "Example", "What to test"], [
  ("Quantity times price", "12 shirts at $25", "Does the total update live, and can it go straight to payment?"),
  ("Add-ons", "+$4 for a printed name", "Can a choice add a fixed amount or an amount per item?"),
  ("Discounts", "10% off over $500", "Can logic apply a discount at a threshold?"),
  ("Tax and fees", "Sales tax or GST", "Can you add a percentage, and show it as its own line?"),
  ("Scores", "Points for each answer", "Can a score decide which ending or email someone gets?"),
  ("Repeating items", "Add another child or line item", "Can people add rows, and do totals include every row?"),
], hl=-1, caption="Calculation patterns to check in any Cognito Forms alternative.")}
<p>Haikuform supports calculations, scoring and logic on every plan, and the result can be passed to Stripe, Razorpay or PayPal at the end of the form. Repeating rows are where Cognito is strongest, so test that pattern carefully if your forms depend on it.</p>
{figure(calc)}

<h2>Questions to ask before you switch</h2>
{ol(["<b>Which forms use calculations?</b> List each one with its formulas, because these take the longest to rebuild.",
     "<b>Do people save and come back later?</b> If long forms rely on saving part-way, check how each alternative handles it, or split the form into shorter steps.",
     "<b>Which payment gateway do you use?</b> Keep the same gateway if you can, so refunds and reports stay in one place.",
     "<b>Who edits the forms?</b> Count editors, because seat limits change the real price.",
     "<b>Where do entries go next?</b> Spreadsheets, CRMs, email lists and Slack all need reconnecting and testing.",
     "<b>Do any forms collect health data?</b> If so, keep those on a HIPAA-ready provider."])}

<h2>Example: moving a club registration form</h2>
<p>Illustrative example. A youth sports club runs one Cognito form each season: parent details, one section per child, a kit size for each child, a sibling discount and a card payment. Around 400 families register in two weeks, which is well beyond Cognito's free 100 entries a month.</p>
{ol(["<b>Map the form on paper:</b> parent details, children, kit, medical notes, consent, payment.",
     "<b>Decide how to handle several children.</b> Either use repeating rows, if the tool supports your pattern, or ask how many children and show one short group for each.",
     "<b>Rebuild the price:</b> fee per child, kit cost, and a sibling discount applied by logic from the second child.",
     "<b>Test with real past entries:</b> one child, three children, and a family that skips the kit.",
     "<b>Ask only what's needed:</b> keep medical notes short and visible only to the people running sessions.",
     "<b>Open the new form to a few families first,</b> then send the link to everyone."])}
<p>On Haikuform's free plan, 400 registrations a month sit well inside the fair use allowance, and the club pays only its payment gateway's fees.</p>

<p>Snapforms is another builder with approvals and document output. Our guide to <a href="/guides/snapforms-alternatives">Snapforms alternatives</a> compares it with the tools here.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Order forms with totals", "Haikuform, Cognito Forms", "Calculations and payments together"),
  ("Event registrations with fees", "Haikuform, Jotform", "Payments, bookings and confirmation emails"),
  ("Forms with many repeating rows", "Cognito Forms", "Repeating sections are its strength"),
  ("Branded, page-like forms", "Paperform", "Forms that read like a web page"),
  ("Health forms needing HIPAA", "Cognito Forms, Jotform, Formstack", "HIPAA options on certain plans"),
  ("Zoho CRM users", "Zoho Forms", "Native Zoho links"),
  ("Simple internal forms", "Google Forms", "Free"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Cognito Forms and Haikuform side by side</h2>
{table(["", "Cognito Forms", "Haikuform"], [
  ("Free plan", "100 entries a month", "Fair use 5,000 responses a month"),
  ("Cheapest paid plan", "$19 a month yearly", "$15 a month yearly"),
  ("Calculations", "Yes, very strong", "Yes, every plan"),
  ("Repeating sections", "Yes", "Test your pattern first"),
  ("Payments", "Yes", "Stripe, Razorpay, PayPal, no Haikuform fee"),
  ("Layout", "Classic page", "One at a time or classic page"),
  ("Design", "Themes", "66 themes, 1,959 fonts, custom CSS"),
  ("Quizzes and scoring outcomes", "Scoring through calculations", "Timers, certificates, leaderboards, outcomes"),
  ("HIPAA", "Enterprise, with a business associate agreement", "No"),
  ("Single sign-on", "Higher plans", "Business, with SCIM and audit log"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<h2>Cognito Forms features you may miss, and what to do instead</h2>
{table(["Cognito feature", "In Haikuform", "What to do"], [
  ("Repeating sections", "Test your pattern", "Ask how many items first, then show a short group for each"),
  ("HIPAA with a business associate agreement", "Not available", "Keep health forms on a HIPAA-ready provider"),
  ("Document output", "PDF of each response", "Use the response PDF, or a document tool for contracts"),
  ("Entry sharing and editing", "Approval steps, status and comments", "Use review status and comments for back-and-forth"),
  ("Calculated fields", "Calculations on every plan", "Rebuild each formula and test with real numbers"),
], hl=-1, caption="How common Cognito features map to Haikuform.")}
<p>Most teams depend on two or three of these at most. Check which ones your busiest forms use before you compare prices.</p>

<h2>Long forms on a phone</h2>
<p>Cognito is often used for long forms: registrations, applications and orders with many sections. On a phone, a long classic page can feel like a wall. Three things help in any tool:</p>
{ol(["<b>Show one question or one short group at a time,</b> so people always see where they are.",
     "<b>Use logic to skip whole sections</b> that don't apply to this person.",
     "<b>Put the most important questions first</b> and the optional ones last, so a half-finished form still tells you something."])}
<p>Haikuform lets you choose either layout per form, so you can keep a classic page for staff and use one question at a time for the public.</p>

{team_advice([
  ("Schools and clubs", "Registrations with fees, sibling discounts and medical notes are common Cognito uses. Check that each alternative handles your discount rules and stores medical notes only where they're needed."),
  ("Small businesses taking orders", "If you sell a few products with options, a calculated form with payments may be all you need. Try the order form templates linked below."),
  ("Nonprofits", "Donation forms with suggested amounts and recurring giving need careful testing. Check which payment gateways and recurring options each tool offers."),
  ("Government and regulated teams", "Compliance terms matter more than features. Check data location, HIPAA where relevant, and your own procurement rules."),
])}

{mistakes("Cognito Forms", ["<b>Rebuilding calculations from memory.</b> Copy every formula into a document first, then rebuild and test with real numbers.",
     "<b>Forgetting saved entries.</b> If people have half-finished entries in Cognito, tell them before you close the old form."])}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Free", "$0"),
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("Cognito Forms", "Pro", "$228"),
  ("Typeform", "Basic", "$336"),
  ("Jotform", "Bronze", "$408"),
  ("Cognito Forms", "Team", "$588"),
  ("Paperform", "Pro", "$588"),
  ("Formstack", "Forms", "$996"),
], hl=-1, caption=f"Calculated from each pricing page at the yearly price, checked {C}. Taxes not included."))}

{migrate("Cognito Forms", "Cognito lets you export entries to a spreadsheet; download them for each form you use.",
   ["<b>Write down every calculation</b> and test the new form with three or four real past entries to check the totals match."])}

{privacy()}

<h2>When to stay with Cognito Forms</h2>
<p>Stay if your forms depend on deep repeating sections, nested calculations across those rows, or Cognito's document and compliance features. Cognito is very good at this kind of structured data, and a move only makes sense if another tool does what you need for less or looks better to your audience.</p>

<h2>Our verdict</h2>
<p>Cognito Forms is excellent for calculated, structured forms. If you want a much larger free plan, a more modern look and one-question-at-a-time forms on a phone, Haikuform is the closest match, with calculations and payments on every plan. Paperform suits page-like branded forms, Jotform suits teams that want templates, PDFs and signatures, and Formstack suits regulated organisations. Test your hardest calculation in any tool before you switch.</p>

<h2>Related templates</h2>
{ul(['<a href="/templates/orders-payments/product-order-form">Product order form</a>',
     '<a href="/templates/orders-payments/team-club-merchandise-order-form">Team and club merchandise order form</a>',
     '<a href="/templates/education/summer-camp-registration-form">Summer camp registration form</a>',
     '<a href="/templates/education/course-registration-payment-form">Course registration and payment form</a>'])}
'''
    faq = [
     ("What is the best alternative to Cognito Forms?", "For a bigger free plan and modern design, Haikuform: fair use 5,000 responses a month free, with calculations and payments on every plan. Paperform and Jotform are good paid options."),
     ("How much does Cognito Forms cost?", f"From Cognito's pricing page, checked {C}: Free with 100 entries a month, Pro $19, Team $49, Business $99 and Enterprise $149 a month billed yearly."),
     ("Is there a free alternative to Cognito Forms with calculations?", "Yes. Haikuform includes calculations, scoring and logic on its free plan. Fillout and Tally also have free plans; check their calculation features for your use."),
     ("Which Cognito Forms alternative handles repeating sections?", "Cognito is especially strong at repeating sections. Test your exact pattern, such as adding another child or line item, in any alternative before you switch."),
     ("Is Cognito Forms HIPAA compliant?", "Cognito's help pages say it offers HIPAA compliance with a business associate agreement to Enterprise customers. Haikuform doesn't offer HIPAA compliance."),
     ("Can I take payments with a Cognito Forms alternative?", "Yes. Haikuform supports Stripe, Razorpay and PayPal on every plan with no Haikuform fee; Jotform, Paperform and Fillout also take payments."),
    ]
    pillar("cognito-forms-alternatives", "8 best Cognito Forms alternatives in 2026 (free and paid) | Haikuform",
      "Cognito Forms alternatives compared on free plans, calculations, payments and design, with prices checked December 2026.",
      "The best Cognito Forms alternatives in 2026", "Cognito is great at calculated forms. These alternatives offer bigger free plans, modern design or extra features, and here's how to test them.",
      "The best Cognito Forms alternative is Haikuform if you want a bigger free plan and modern design: fair use 5,000 responses a month free, with calculations, scoring, logic and payments on every plan. Paperform suits page-like forms, Jotform suits template-heavy teams, and Cognito itself stays best for deep repeating sections.",
      body, faq, kind="Comparison", items=["Haikuform", "Jotform", "Paperform", "Formstack", "Zoho Forms", "Fillout", "Typeform", "Google Forms"],
      related=("formstack-alternatives", "paperform-alternatives", "jotform-alternatives", "order-form-template"),
      lede_scene=figure(calc))
