from vcommon import *

def build():
    flow = scene_route("Purchase request", [("Item", "Laptop for new hire"), ("Cost", "A$2,150"), ("Cost centre", "Operations")],
        [("👤", "Line manager", "Approves or sends back"), ("💼", "Finance", "Second approval over A$1,000"), ("📄", "PDF copy", "Filed with the request")],
        cap="The kind of workflow Snapforms customers rely on: a request, two approvals and a PDF record. Check each alternative against your longest approval chain.")

    cost = scene_bars("Starting monthly price for 3 users", [
        ("Haikuform Starter", 15, "US$15 yearly", True), ("Jotform Bronze", 34, "US$34 yearly", False),
        ("Snapforms Business", 159, "A$159", False), ("Formstack Forms", 83, "US$83 yearly (1 user)", False)],
        "Bar chart of starting monthly price for 3 users: Haikuform Starter US$15 billed yearly, Jotform Bronze US$34 billed yearly, Snapforms Business A$159, Formstack Forms US$83 billed yearly for 1 user",
        note=f"Checked {C}. Prices are in each vendor's currency and not converted, so bar lengths are a rough guide. Snapforms Standard is A$89 for 1 user. Check Jotform's and Formstack's seat rules on their pages.")

    sf = table(["Snapforms plan", "Monthly (AUD)", "Forms", "Submissions a month", "Users"], [
        ("Standard", "A$89 (A$81.58 yearly)", "3", "1,000", "1"),
        ("Business", "A$159", "10", "10,000", "3"),
        ("Professional", "A$289", "Unlimited", "30,000", "10"),
    ], caption=f"From Snapforms' own pricing page, checked {C}. 30-day trial; no free plan. Hosted in Australia.")

    feat = hl(table(["Need", "Snapforms", "<b>Haikuform</b>", "Cognito Forms", "Jotform"], [
        ("Data stored in Australia", "Yes", "Yes, Sydney by default", "Check its page", "Check its page"),
        ("Multi-step approvals", "Yes", "Yes (new)", "Yes", "Yes"),
        ("PDF of each submission", "Yes", "Yes, PDF export", "Yes", "Yes"),
        ("Documents from templates", "Yes", "Yes (new)", "Yes", "Yes"),
        ("Payments", "Yes", "Yes, 0% fee", "Yes", "Yes"),
        ("Bookings", "Yes", "Yes", "Check its page", "Yes"),
        ("Free plan", "No", "Yes", "Yes, 100 entries", "Yes, 100 submissions"),
    ], hl=-1, caption=f"From each vendor's feature pages, checked {C}. 'Check its page' means we couldn't confirm it."))

    tools = "".join([
     hk(1, "Best Snapforms alternative for Australian teams on a budget", [("Data", "Sydney by default"), ("Free plan", "Fair use 5,000 a month"), ("Approvals", "New"), ("Paid from", "US$15 a month yearly")],
      ["Responses stored in Sydney by default", "Unlimited forms on every plan, against 3 on Snapforms Standard", "Payments with no platform fee, bookings and signatures", "3 seats on Starter, 10 on Pro"],
      ["Approval steps and document templates are new", "Priced in US dollars", "No own SOC 2 or ISO certificate; hosted on SOC 2 Type 2 infrastructure"],
      "you want Australian hosting and unlimited forms for much less.",
      "Snapforms' selling point is Australian hosting, and Haikuform matches it: responses are stored in Sydney by default, on SOC 2 Type 2 infrastructure. Every plan has unlimited forms, and Starter at US$15 a month billed yearly includes 3 seats. Approval steps and documents generated from templates are new in Haikuform, so test your longest approval chain before you move it."),
     card(2, "Cognito Forms", about="Cognito Forms is strong on calculations, repeating sections and document generation, with workflow and approval features on higher plans; check which plan you'd need. The free plan allows 100 entries a month and Pro is US$19 billed yearly. Check where your data would be stored.",
          verdict="your forms have complex maths or line items."),
     card(3, "Jotform", about="Jotform covers approvals, PDFs, payments and bookings, with a huge template library. Its free plan allows 5 forms and 100 submissions a month; Bronze is US$34 billed yearly. Check its data residency options for Australia.",
          verdict="you want templates for every kind of form."),
     card(4, "Formstack", about="Formstack is built for regulated workflows, with forms, document generation and e-signatures as a suite. Forms starts at US$83 a month billed yearly for 1 user and 25 forms.",
          verdict="forms feed into documents and signatures you must keep."),
     card(5, "Paperform", about="Paperform was founded in Australia and builds forms that read like web pages, with payments, bookings and calculations. The free plan allows 30 submissions a month and Pro is US$49 billed yearly. Ask where data is stored if that's your reason for choosing Snapforms.",
          verdict="your forms double as public pages and design matters."),
     card(6, "GoFormz", about="GoFormz turns existing paper or PDF forms into exact digital copies for field teams. It's sales-led, from US$499 a month, so it's for organisations with many fixed-layout forms.",
          verdict="your forms must look exactly like the paper version."),
    ])

    body = f'''
<h2>Snapforms plans</h2>
{sf}
<p>Snapforms is an Australian form builder used by schools, councils and businesses that want data kept in Australia. It does a lot beyond basic forms: PDFs, workflows, approvals, payments and bookings. The limits that push people to compare are form counts (3 on Standard, 10 on Business) and the price per user. A team of five needs Professional at A$289 a month.</p>

<h2>Australian data, compared</h2>
<p>For many Snapforms customers, Australian hosting is the reason they chose it, often because a privacy policy or a client contract asks for it. Ask every alternative where responses and uploaded files are stored, whether backups are in the same country, and whether that's guaranteed in the contract. Haikuform stores responses in Sydney by default.</p>
{feat}

<h2>The six alternatives</h2>
<p>We read each tool's pricing and feature pages on {C}. Haikuform is our product; its card says which features are new.</p>
{tools}

<h2>Cost for a small team</h2>
{figure(cost)}
<p>The difference comes mostly from form limits and seats. A school office with 12 forms and 4 staff would need Snapforms Professional. On Haikuform the same team would need Pro at US$39 a month billed yearly for 4 seats, or Starter at US$15 if only 3 people edit forms; both have unlimited forms. Check GST: Snapforms quotes in Australian dollars, the others in US dollars.</p>

<h2>Test your approval chain first</h2>
<p>Approvals are where form tools differ most and where moving goes wrong. Before you switch, write down your most complex workflow: who approves, in what order, what happens on rejection, who gets emailed and what gets filed. Build exactly that in a trial account and run a dozen test requests through it, including rejections and changes after rejection. If a tool can't do your longest chain, keep that workflow where it is.</p>

<h2>Moving off Snapforms</h2>
{ol(["Export submissions and generated PDFs for each form you need to keep, following your records policy.",
     "Rebuild forms in order of use, approvals first.",
     "Recreate email notifications and PDF templates, and check the output against old copies.",
     "Run the new workflow alongside the old one for a cycle, such as a month of purchase requests.",
     "Switch links and close old forms with a message pointing to the new ones."])}

<h2>When Snapforms remains the best fit</h2>
<p>Stay if your workflows are complex and work well today, if you value an Australian vendor and Australian support hours, or if staff are trained and happy. Form limits are a real cost, but so is retraining a school office in the middle of a term.</p>

<h2>Questions schools and councils should ask</h2>
{ul(["<b>Storage:</b> are responses, uploads and backups all kept in Australia, and does the contract say so?",
     "<b>Access:</b> can you limit who sees which form's responses, and remove a staff member's access in one step?",
     "<b>Accessibility:</b> can parents and residents complete forms with a keyboard and screen reader?",
     "<b>Records:</b> can you set how long responses are kept and delete them on schedule?",
     "<b>Billing:</b> can you pay by invoice, and is GST shown?"])}
<p>Haikuform is tested with keyboard and screen reader, has roles from Starter and data retention settings on Business. Ask each vendor the same five questions and keep their answers with your privacy assessment.</p>

<h2>Verdict</h2>
<p>Haikuform is the best Snapforms alternative for Australian teams that want data stored in Sydney, unlimited forms and a lower price, as long as your approval chains work with its new approval steps. Cognito Forms suits complex calculations, Jotform suits template variety, Formstack suits regulated document workflows and Paperform suits forms that double as web pages.</p>
'''
    faq = [
     ("How much does Snapforms cost?", f"Standard is A$89 a month for 3 forms, 1,000 submissions and 1 user; Business A$159; Professional A$289, per its pricing page checked {C}."),
     ("Does Snapforms have a free plan?", "No, it offers a 30-day trial."),
     ("Where does Haikuform store data?", "In Sydney, Australia, by default, on SOC 2 Type 2 infrastructure."),
     ("What is the best Snapforms alternative?", "Haikuform for Australian hosting with unlimited forms at a lower price. Cognito Forms for complex calculations."),
     ("Can Haikuform run approval workflows?", "Yes, approval steps are a new Haikuform feature. Test your longest approval chain in a trial before moving it."),
     ("Is Paperform Australian?", "It was founded in Australia. Ask where your data would be stored if that matters to you."),
     ("Are these prices in Australian dollars?", "Snapforms quotes in AUD. Haikuform, Cognito Forms, Jotform, Formstack, Paperform and GoFormz list prices in USD."),
    ]
    alt_page("snapforms-alternatives", "6 Snapforms alternatives with Australian hosting (2026) | Haikuform",
      "Snapforms alternatives compared on Australian data storage, approvals, form limits and price: Haikuform, Cognito Forms, Jotform, Formstack, Paperform and GoFormz, checked December 2026.",
      "The best Snapforms alternatives in 2026", "Keep data in Australia without paying per form.",
      "The best Snapforms alternative for Australian teams is Haikuform, which stores responses in Sydney by default, has unlimited forms on every plan and starts at US$15 a month billed yearly with 3 seats. Cognito Forms suits complex calculations and Jotform suits template variety. Snapforms starts at A$89 a month for 3 forms and 1 user.",
      body, faq, items=["Haikuform", "Cognito Forms", "Jotform", "Formstack", "Paperform", "GoFormz"],
      related=("cognito-forms-alternatives", f"{BASE}/goformz-alternatives", f"{BASE}/formstack-alternatives", "best-free-form-builders"),
      lede_scene=figure(flow))
