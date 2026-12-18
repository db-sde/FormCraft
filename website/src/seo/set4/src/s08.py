from zcommon import *

def build():
    ep = table(["EmailMeForm plan", "Listed price", "Adds"], [
        ("Free", "$0", "A free version; reviewers mention branding and fewer features"),
        ("Beginner", "$35 a month", "Payments, QR codes, Zapier, premium email sending, DPA"),
        ("Experienced", "$60 a month", "Audit trail, HIPAA compliance, workflow redundancy"),
        ("Veteran", "$100 a month", "Small team, enhanced monitoring"),
        ("Agency", "By quote", "Dedicated account manager"),
    ], hl=-1, caption=f"From EmailMeForm's Capterra pricing listing, checked {C}. EmailMeForm's own pricing page didn't load for us, so confirm figures there before buying.")

    bars = scene_bars("Yearly cost for a small business with payments", [
        ("Haikuform Free", 0, "$0", True), ("Haikuform Starter", 180, "$180", False),
        ("Jotform Bronze", 408, "$408", False), ("EmailMeForm Beginner", 420, "$420", False)],
        "Bar chart of yearly cost for a small business taking payments: Haikuform Free $0, Haikuform Starter $180, Jotform Bronze $408, EmailMeForm Beginner $420",
        note=f"List prices checked {C}. EmailMeForm from its Capterra listing at $35 a month. Jotform Bronze and Haikuform Starter billed yearly.")

    pay = scene_phone_custom([
        q(1, "Choose your class pack", opts("5 classes, $60", "10 classes, $110", pick=1)),
        q(2, "Your name and email", field("Ana Ruiz, ana@mail.com")),
        q(3, "Pay securely", '<div class="field">Card ending 4242: $110.00</div>'),
        done("You're booked in", "Your receipt is on its way."),
    ], "A class-pack order on a phone with a choice of pack, contact details and a card payment, then a receipt",
       cap="An order form with payment. On EmailMeForm, payment integration is listed from Beginner; on Haikuform, payments are on the free plan with no Haikuform fee.")

    cmp = hl(table(["Tool", "Free plan", "Payments from", "HIPAA", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Free plan, 0% Haikuform fee", "No", "Small businesses taking payments and bookings"),
        ("Jotform", "5 forms, 100 a month", "Free plan, with limits", "Yes, on its HIPAA plans", "Templates and HIPAA options"),
        ("Cognito Forms", "100 entries a month", "Free plan", "Check its pricing page", "Calculated order forms"),
        ("Formstack", "No, 14-day trial", "Forms plan", "Check its pricing page", "Workflows and documents"),
        ("Wufoo", "5 forms, 100 a month", "Professional, $33.25 a month yearly", "No", "Simple classic forms"),
        ("123FormBuilder", "5 forms, 100 submissions", "Paid plans", "Enterprise", "HIPAA on a budget-friendly brand"),
        ("Tally", "Unlimited, fair use", "Free plan, through Stripe", "No", "Free simple forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Where we couldn't confirm a plan, we say so."))

    tools = "".join([
     hk(1, "Best EmailMeForm alternative for small businesses", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Payments", "Free, 0% Haikuform fee"), ("Hosting", "Sydney")],
      ["Payments, bookings, logic, uploads and signatures on the free plan", "One question at a time or classic layout", "Results with filters, assignees and comments", "Webhooks, REST API, n8n, Google Sheets, Airtable and Notion"],
      ["No HIPAA; don't use it for patient health data", "No Zapier until after launch", "No fillable PDFs or document generation"],
      "you take orders, bookings or enquiries and don't need HIPAA.",
      "Haikuform puts card payments on the free plan, where EmailMeForm starts them at $35 a month, and adds bookings so one form can take an order and a time slot together. It has no HIPAA plan, so it is not a replacement for health forms."),
     card(2, "Jotform", about="Jotform is the closest all-round match for EmailMeForm users, with payments, uploads and HIPAA plans. Its free plan allows 5 forms and 100 submissions a month, so a busy account will need a paid plan.",
          verdict="you need HIPAA options or a template for almost any form."),
     card(3, "Cognito Forms", about="Cognito Forms takes payments on its free plan and handles long calculated order forms well, with repeating sections for multiple items. The free plan allows 100 entries a month.",
          verdict="your order forms add up prices across many items."),
     card(4, "Formstack", about="Formstack is for EmailMeForm users whose forms start a workflow, such as an approval or a generated document. There's no free plan, and the Forms plan is $83 a month billed yearly, more than EmailMeForm.",
          verdict="each form starts an approval or creates a document."),
     card(5, "Wufoo", about="Wufoo is the nearest like-for-like swap: an older, simple hosted builder with classic forms. Payments start on Professional at $33.25 a month billed yearly, about the same as EmailMeForm Beginner.",
          verdict="you want a familiar classic builder and the price is similar."),
     card(6, "123FormBuilder", about="123FormBuilder is another long-standing builder that offers HIPAA, but only on Enterprise. The free plan is tight, with 5 forms, 100 submissions and 10 fields per form.",
          verdict="you want a classic builder and may need HIPAA later."),
     card(7, "Tally", about="Tally takes Stripe payments on its free plan with unlimited responses under fair use, which makes it the cheapest way to keep a simple payment form running. It has no compliance plans.",
          verdict="you need simple free forms, sometimes with a payment."),
    ])

    body = f'''
<h2>Why people look for an EmailMeForm alternative</h2>
<p>EmailMeForm is one of the older hosted form builders, with payments, file uploads, QR codes and compliance options. Capterra reviewers rate it 4.6 out of 5 from about 150 reviews. It still gets compared with newer tools, usually for these reasons:</p>
{ul(["<b>Payments start on a paid plan.</b> Capterra lists payment integration from Beginner at $35 a month.",
     "<b>The free version is limited.</b> Reviewers mention branding and fewer features.",
     "<b>Plans are flat monthly prices.</b> That's simple, but $35 a month is more than many newer builders charge for similar features.",
     "<b>HIPAA starts on Experienced.</b> That's $60 a month as listed, which matters if you need it and is wasted if you don't.",
     "<b>The builder feels older.</b> Reviewers who compare it with newer tools often mention design and the editing experience."])}
{figure(bars)}

<h2>EmailMeForm pricing</h2>
{ep}
<p>EmailMeForm's plans are mostly separated by compliance and support, not by form features. If you need HIPAA, an audit trail or a dedicated account manager, that's what you're paying for. If you mainly need forms that take payments and send emails, newer builders often include that for less, or free.</p>

<h2>EmailMeForm alternatives compared</h2>
{cmp}

{how_chosen("EmailMeForm", ["<b>Payments</b>: which plan includes them and any platform fee.",
     "<b>Compliance</b>: HIPAA, audit trail and data agreements, if you need them.",
     "<b>Free plan limits</b> and branding.",
     "<b>Builder</b>: how quickly a non-technical person can make a good form.",
     "<b>Integrations</b> with your email, sheets and CRM."])}

<h2>The best EmailMeForm alternatives in detail</h2>
{tools}

<h2>If you need HIPAA</h2>
<p>Haikuform doesn't offer HIPAA, so it's the wrong tool for patient health information in the United States. If that's your use, look at Jotform's HIPAA plans or 123FormBuilder's Enterprise plan, check each provider will sign a business associate agreement for your plan, or stay on EmailMeForm Experienced. For everything else, such as orders, bookings, registrations and enquiries, you don't need to pay for HIPAA.</p>
{figure(pay)}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Orders and class packs with card payments", "Haikuform", "Payments on the free plan, no Haikuform fee"),
  ("Patient intake in the US", "Jotform HIPAA or EmailMeForm Experienced", "HIPAA options"),
  ("Order forms with heavy calculations", "Cognito Forms", "Calculation engine"),
  ("Approval workflows with documents", "Formstack", "Workflows and documents"),
  ("A free form for a one-off event", "Tally or Haikuform", "Generous free plans"),
], hl=-1, caption="Our suggestions by job.")}
<p>The split is mostly about compliance. If you collect patient health data in the US, your shortlist is EmailMeForm, Jotform's HIPAA plans or 123FormBuilder Enterprise, and price comes second. If you don't, you're likely paying for features you don't use, and the free or cheaper plans above will take the same payments.</p>

{team_advice([
  ("Small businesses", "Check whether you're paying for compliance you don't use. If not, a free or $15 plan may cover everything, including card payments, and the saving over a year is several hundred dollars."),
  ("Agencies", "Haikuform's Agency plan gives each client a branded workspace and login" + NEW + ". EmailMeForm's Agency plan is by quote."),
  ("Healthcare providers", "Choose a tool that signs a business associate agreement for your plan, and confirm it in writing. A cheaper builder without one isn't an option for patient forms, however good it is."),
])}

{privacy("If a form collects health or payment details, confirm in writing what the provider covers on your plan.")}

{mistakes("EmailMeForm", ["<b>Forgetting payment records.</b> Download payment history and receipts before closing the account.",
     "<b>Leaving old form links live.</b> Redirect or close each old form, so no one fills in a dead one."])}

{migrate("EmailMeForm", "Export each form's entries from EmailMeForm as CSV or Excel.",
   ["<b>Rebuild payment forms</b> and test a real low-value payment before going live.",
    "<b>Replace old links</b> on your site, emails and QR codes."])}

<h2>When to stay with EmailMeForm</h2>
<p>Stay if you rely on its HIPAA plan, its audit trail or its support, and your forms are working. Switching compliance tools takes care: you'd need a new business associate agreement, a review of where records are kept, and a plan for old entries. Reviewers on Capterra rate EmailMeForm 4.6 out of 5, so if it works for you, the main reason to move is price.</p>

<h2>Our verdict</h2>
<p>For small businesses that need payments, bookings and good-looking forms without HIPAA, Haikuform is the strongest EmailMeForm alternative, with payments on the free plan. If you need HIPAA, look at Jotform's HIPAA plans or 123FormBuilder Enterprise. For simple free forms, Tally works well.</p>
'''
    faq = [
     ("What is the best alternative to EmailMeForm?", "For payments, bookings and enquiries without HIPAA, Haikuform. If you need HIPAA, Jotform's HIPAA plans or 123FormBuilder Enterprise."),
     ("How much does EmailMeForm cost?", f"A Capterra listing shows Beginner at $35, Experienced at $60 and Veteran at $100 a month, with Agency by quote, checked {C}. Its own pricing page didn't load for us."),
     ("Does EmailMeForm have a free plan?", "Yes, a free version is listed. Reviewers mention branding and fewer features on it."),
     ("Is EmailMeForm HIPAA compliant?", "Its Capterra listing shows HIPAA compliance from the Experienced plan. Confirm with EmailMeForm for your account."),
     ("Is Haikuform HIPAA compliant?", "No. Don't use Haikuform for protected health information."),
     ("Can I take payments on Haikuform for free?", "Yes. The free plan takes payments through Stripe, Razorpay or PayPal, with no Haikuform fee. The payment provider's own fees apply."),
     ("Can I move my EmailMeForm entries to Haikuform?", "You can export them as a file and keep it, or import the data into a sheet or Airtable linked to your new forms."),
    ]
    alt_page("emailmeform-alternatives", "7 best EmailMeForm alternatives in 2026 (payments and HIPAA) | Haikuform",
      "EmailMeForm alternatives compared on payments, HIPAA, free plans and price: Haikuform, Jotform, Cognito Forms, Formstack, Wufoo, 123FormBuilder and Tally, checked December 2026.",
      "The best EmailMeForm alternatives in 2026", "Pay for compliance only if you need it. Here's how newer form builders compare.",
      "The best EmailMeForm alternative for small businesses that take payments is Haikuform: payments, bookings, logic and uploads are on the free plan, and paid plans start at $15 a month billed yearly. If you need HIPAA, look at Jotform's HIPAA plans or 123FormBuilder Enterprise. EmailMeForm lists $35 to $100 a month on Capterra.",
      body, faq, items=["Haikuform", "Jotform", "Cognito Forms", "Formstack", "Wufoo", "123FormBuilder", "Tally"],
      related=("jotform-alternatives", "cognito-forms-alternatives", "order-form-template", ("/compare/jotform", "Haikuform vs Jotform", "How the two builders compare on limits, payments and price.")),
      lede_scene=figure(pay))
