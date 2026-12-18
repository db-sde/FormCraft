from alt import *

def build():
    opts_tbl = table(["Method", "Setup", "Cost", "Payment linked to the response?", "Best for"], [
        ("Payment link in the form or confirmation message", "5 minutes", "Your payment provider's fees", "No, you match them by hand", "A few fixed-price payments"),
        ("Google Workspace add-on (for example PayForm)", "15 to 30 minutes", "Provider fees plus any add-on fee", "Yes, through the add-on", "Keeping the form in Google"),
        ("Form builder with built-in payments", "15 to 30 minutes", "Provider fees; some builders add a fee", "Yes", "Orders, fees and anything with a total"),
        ("Invoice after the form", "Per response", "Your invoicing tool", "Yes, by hand", "Large or custom amounts"),
    ], hl=-1, caption=f"Ways to take payments with or alongside Google Forms. Checked {C}.")

    pay = scene_phone_custom([
        q(1, "Which workshop?", opts("Beginner pottery, $45", "Wheel throwing, $60", pick=1)),
        q(2, "How many places?", field("2")),
        q(3, "Pay $120 to confirm", opts("Card", "PayPal", pick=0)),
        done("Paid and booked", "Receipt sent. See you on Saturday at 10."),
    ], "A phone form that works out a total and takes payment in the same form", "Payment inside the form: the total is worked out from the answers and paid before the form is sent.")

    route = scene_route("Workshop booking", [("Name", "Priya Shah"), ("Workshop", "Wheel throwing"), ("Places", "2"), ("Paid", "$120 by card")],
        [("tag", "Stripe", "Payment and receipt"), ("grid", "Google Sheets", "Booking row with payment status"), ("mail", "Email", "Confirmation to Priya")],
        cap="With built-in payments, the payment status lands in the same Google Sheets row as the answers.")

    body = f'''
<h2>Can Google Forms take payments?</h2>
<p>No. Google Forms has no built-in way to take card, UPI or PayPal payments, and Google hasn't announced one. You can still collect money alongside a Google Form in three ways: put a payment link in the form, install an add-on from the Google Workspace Marketplace, or build the form in a form builder that takes payments and sends answers to Google Sheets.</p>
{figure(pay)}

<h2>Your options compared</h2>
{opts_tbl}

<h2>Option 1: add a payment link</h2>
<p>This is the quickest method and costs nothing beyond your payment provider's fees.</p>
{ol(["<b>Create a payment link</b> in your payment provider. Stripe Payment Links, PayPal and Razorpay Payment Links all let you make a link for a fixed amount.",
     "<b>Add the link to your form.</b> Put it in the form description, in a section near the end, or in the confirmation message under Settings, Presentation.",
     "<b>Ask for a reference.</b> Add a question such as 'Payment reference' or ask people to use their email address at checkout, so you can match payments to answers.",
     "<b>Match payments by hand.</b> Compare your provider's payment list with your Google Sheet, and mark each row as paid."])}
<p>The problem is that the form and the payment aren't connected. Some people submit the form and never pay; others pay but mistype their email. For a handful of payments that's manageable. For dozens a week, the matching becomes a job of its own.</p>
{callout("Tip", "If the amount depends on answers, such as number of tickets or add-ons, a fixed payment link won't work. Use a builder with calculations, or create one link per option.")}

<h2>Option 2: use a Google Forms payment add-on</h2>
<p>Add-ons from the Google Workspace Marketplace add a payment step to a Google Form. PayForm is one of the better-known: its Marketplace listing describes it as free with paid features and charging a 0.6% platform fee, with payments through PayPal or Stripe. Payable Forms is another. Before you install any add-on:</p>
{ul(["<b>Read the permissions it asks for.</b> Add-ons can ask to see and edit your forms, sheets and email address.",
     "<b>Check every fee:</b> the add-on's own fee, any platform percentage and your payment provider's fees.",
     "<b>Check which providers and currencies it supports,</b> especially if you need UPI, local cards or a currency other than US dollars.",
     "<b>Test on a phone</b> with a real payment, then refund it.",
     "<b>Ask who supports it.</b> If payments stop, you'll be talking to the add-on maker, not Google."])}
<p>Add-ons keep your form in Google, which helps if your team relies on Google Workspace. The trade-off is another company handling your payment flow, plus extra fees.</p>

<h2>Option 3: use a form builder with built-in payments</h2>
<p>If payments are central to the form, a form builder that takes payments directly is usually simpler and more reliable. The answers and the payment are recorded together, totals can be worked out from the answers, and the receipt goes out automatically.</p>
<p>Haikuform includes payments on every plan, including the free one, through Stripe, Razorpay and PayPal, and adds no fee of its own. You pay only your payment provider's fees. Calculations work out totals from quantities and options, and answers still go to Google Sheets on every plan, with the payment status in the same row.</p>
{figure(route)}
{table(["", "Google Forms with a link", "Google Forms with an add-on", "<b>Haikuform</b>"], [
  ("Payment inside the form", "No", "Yes", "Yes"),
  ("Total from answers", "No", "Depends on the add-on", "Yes, with calculations"),
  ("Payment providers", "Any with links", "Add-on's choice", "Stripe, Razorpay, PayPal"),
  ("Extra fee", "None", "Add-on fee", "None from Haikuform"),
  ("Payment status in Google Sheets", "By hand", "Depends on the add-on", "Yes"),
  ("Free plan", "Yes", "Depends on the add-on", "Yes, fair use 5,000 responses a month"),
], hl=3, caption=f"Checked {C}.")}

<h2>How to build a paid form in Haikuform, step by step</h2>
{ol(["<b>Start from a template</b> such as an order form or a course registration form, or start blank.",
     "<b>Add the questions that set the price:</b> product or ticket type, quantity and any add-ons.",
     "<b>Add a calculation</b> that multiplies quantity by price and adds the extras, so the total updates as people answer.",
     "<b>Connect a payment provider:</b> Stripe, Razorpay or PayPal. You sign in to your own provider account, so the money goes straight to you.",
     "<b>Add a payment step</b> at the end of the form and point it at the calculated total.",
     "<b>Connect Google Sheets</b> if you want every answer and its payment status in a spreadsheet.",
     "<b>Test with a real payment</b> on your phone, check the receipt and the Sheets row, then refund yourself.",
     "<b>Share the link</b> or embed the form on your site."])}
<p>If you're moving an existing Google Form, you can copy the questions across in a few minutes and keep the same Google Sheet as the destination.</p>

<h2>Taking payments in India with UPI</h2>
<p>Many small businesses and schools in India want UPI, cards and net banking in the same checkout. Razorpay supports all of these. With Google Forms, you can add a Razorpay Payment Link or a UPI QR code to the form, but you'll still match payments to answers by hand. Haikuform connects to Razorpay directly, so the payment happens inside the form. Our <a href="/guides/razorpay-upi-payments">guide to Razorpay and UPI payments in forms</a> explains the setup.</p>

<h2>Understanding the fees</h2>
<p>Whatever method you choose, your payment provider charges its own processing fee on each payment, and the rate depends on the provider, your country, the card type and the currency. Check your provider's pricing page for your rate. On top of that:</p>
{ul(["<b>Payment links</b> add nothing extra, but cost you time matching payments.",
     "<b>Add-ons</b> may add a monthly fee, a percentage platform fee, or both.",
     "<b>Form builders</b> vary: some add a percentage on lower plans, and some, including Haikuform, add none."])}
<p>Illustrative example: on $5,000 of workshop fees in a month, a 0.6% platform fee adds $30 on top of provider fees. Over a year that's $360, more than a year of many paid form plans.</p>

<h2>Events with limited places</h2>
<p>A common problem with Google Forms and payment links is overselling: more people submit the form than there are places, and some have already paid. Google Forms can't stop accepting responses at a set number on its own. A form builder with bookings or response limits can close the form when places run out, and take payment only from people who got a place. Haikuform includes bookings on every plan, and our <a href="{BASE}/booking-form">booking form guide</a> covers setting it up.</p>

<h2>Which method should you use?</h2>
{table(["Situation", "Best method"], [
  ("A few fixed-price payments a month", "Payment link"),
  ("Your team must stay inside Google Workspace", "Add-on"),
  ("The price depends on answers", "Form builder with calculations and payments"),
  ("Dozens of payments a week", "Form builder with built-in payments"),
  ("Large or custom amounts", "Collect details, then send an invoice"),
  ("Donations with a chosen amount", "Form builder or a donation platform"),
], hl=-1, caption="Our suggestions.")}

<h2>Common uses and the template to start from</h2>
{table(["Use", "What the form needs", "Template"], [
  ("Event or workshop fees", "Ticket type, places, total", '<a href="/templates/education/course-registration-payment-form">Course registration and payment</a>'),
  ("Product orders", "Items, quantities, delivery", '<a href="/templates/orders-payments/product-order-form">Product order form</a>'),
  ("Club merchandise", "Sizes, names, total", '<a href="/templates/orders-payments/team-club-merchandise-order-form">Team merchandise order</a>'),
  ("Class fees", "Student, term, amount", '<a href="/templates/orders-payments/class-fee-payment-form">Class fee payment</a>'),
  ("Deposits for services", "Service, date, deposit", '<a href="/templates/orders-payments/service-deposit-payment-form">Service deposit payment</a>'),
  ("Invoices", "Invoice number, amount", '<a href="/templates/orders-payments/invoice-payment-form">Invoice payment form</a>'),
], hl=-1, caption="Payment forms you can start from in Haikuform.")}

<h2>Mistakes to avoid</h2>
{ul(["<b>No way to match payments.</b> Always ask for a reference or the email used at checkout.",
     "<b>Confirming before payment.</b> With a link, a submitted form doesn't mean a paid order; wait for the payment before you confirm.",
     "<b>Hidden fees.</b> Add up the add-on fee, platform percentage and provider fees before you choose.",
     "<b>Collecting card details in the form.</b> Never ask for card numbers in a Google Form question. Always use a payment provider's checkout.",
     "<b>No refund plan.</b> Decide how refunds work and say so in the form."])}

<h2>Security and card data</h2>
<p>Card details should only ever be entered on your payment provider's checkout, never typed into a form question. Stripe, PayPal and Razorpay handle card data under their own security standards, and a good form builder passes people to that checkout or embeds it securely. If you see a form asking for a card number in a text box, don't use it.</p>

<h2>Our verdict</h2>
<p>Google Forms can't take payments on its own. For a few fixed payments, a payment link is fine. If you want to stay in Google, an add-on works but adds fees and another company. If payments matter, especially when the total depends on answers, use a form builder with built-in payments. Haikuform does this on its free plan with Stripe, Razorpay and PayPal, adds no fee, and still sends every answer to Google Sheets.</p>
'''
    faq = [
     ("Can you accept payments on Google Forms?", "Not natively. You can add a payment link, install an add-on such as PayForm, or use a form builder with built-in payments."),
     ("How do I add a PayPal or Stripe link to Google Forms?", "Create a payment link in PayPal or Stripe, then paste it into the form description or the confirmation message under Settings, Presentation. Ask for a reference so you can match payments."),
     ("Is there a free way to take payments with Google Forms?", "A payment link costs nothing beyond your provider's fees. Haikuform's free plan also takes Stripe, Razorpay and PayPal payments with no Haikuform fee."),
     ("Does PayForm charge a fee?", f"PayForm's Marketplace listing, checked {C}, describes it as free with paid features and a 0.6% platform fee. Check its current terms before you install."),
     ("Can Google Forms take UPI payments?", "Not inside the form. You can add a Razorpay Payment Link or UPI QR code, or use a builder like Haikuform that connects to Razorpay directly."),
     ("Can I calculate a total in Google Forms?", "No. Google Forms has no calculations. Use a form builder with calculations so the total comes from the answers."),
    ]
    pillar("google-forms-payments", "How to accept payments on Google Forms (3 ways, 2026) | Haikuform",
      "Google Forms has no built-in payments. Here are three ways to collect money with it, their costs and catches, and when to use a builder instead.",
      "How to accept payments with Google Forms", "Google Forms can't take payments on its own. Here are three ways around that, what each costs, and which to choose.",
      "Google Forms has no built-in payments. You can add a payment link from Stripe, PayPal or Razorpay to the form or confirmation message, install a Workspace add-on such as PayForm, or use a form builder with payments built in. If the total depends on the answers or you take many payments, a builder such as Haikuform is simplest: payments on every plan, no Haikuform fee, and answers still go to Google Sheets.",
      body, faq, kind="Guide", items=["Add a payment link", "Use a payment add-on", "Use a form builder with payments"],
      related=("google-forms-alternatives", "order-form-template", "google-forms-file-upload-without-sign-in", "booking-form"),
      lede_scene=figure(pay))
