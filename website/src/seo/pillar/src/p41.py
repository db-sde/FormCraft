from alt import *

T_ = "/templates/orders-payments"

def tl(slug, name):
    return f'<a href="{T_}/{slug}">{name}</a>'

def build():
    order = scene_phone_custom([
        q(1, "Which bouquet?", opts("Seasonal, $45", "Roses, $60", "Lilies, $55", pick=1)),
        q(2, "Delivery date", field("Saturday 14 June")),
        q(3, "Add a card message?", field("Happy birthday, Mum")),
        done("Total: $68 paid", "Roses $60 plus delivery $8. Receipt sent."),
    ], "A phone order form for flowers with a delivery date, a card message and a total", "An order form for a florist: pick a product, choose a date, add a message, pay the total.")

    route = scene_route("New order #1042", [("Customer", "Dana Lee"), ("Items", "2 custom tees, size M"), ("Total", "$54 paid"), ("Deliver", "Pickup, Friday")],
        [("tag", "Stripe", "Payment and receipt"), ("grid", "Google Sheets", "Order row for packing"), ("chat", "Slack", "#orders alert")],
        cap="Each order goes to payment, a packing sheet and a team alert at once.")

    chk = scene_checklist("Every order form needs", [
        "What they're ordering, with options",
        "How many, and the total",
        "How and when they get it",
        "How to reach them",
        "A secure payment step",
        "A confirmation they can keep",
    ], "A checklist of what every order form needs, ticking off one by one", cap="The six parts of a good order form.")

    gallery = table(["Template", "Good for", "What's included"], [
        (tl("product-order-form", "Product order form"), "Small shops and makers", "Products, quantities, delivery, total and payment"),
        (tl("product-pre-order-form", "Product pre-order form"), "Launches and limited runs", "Reservation, deposit or full payment, expected date"),
        (tl("grocery-order-form", "Grocery order form"), "Local shops and co-ops", "Item list with quantities, delivery slot"),
        (tl("custom-t-shirt-order-form", "Custom T-shirt order form"), "Print shops and teams", "Sizes, colours, artwork upload, names"),
        (tl("team-club-merchandise-order-form", "Team and club merchandise order"), "Clubs and schools", "Kit sizes, printed names, member details"),
        (tl("business-card-flyer-print-order-form", "Print order form"), "Printers", "Product, paper, quantity, artwork upload"),
        (tl("flower-bouquet-order-form", "Flower bouquet order form"), "Florists", "Bouquet, delivery date, card message"),
        (tl("custom-gift-hamper-order-form", "Custom gift hamper order"), "Gift businesses", "Hamper size, items, recipient address"),
        (tl("custom-jewellery-order-form", "Custom jewellery order form"), "Jewellers", "Metal, size, engraving, reference images"),
        (tl("art-commission-order-form", "Art commission order form"), "Artists", "Brief, size, references, deposit"),
        (tl("photo-print-framing-order-form", "Photo print and framing order"), "Photo labs and framers", "Photo upload, size, frame, finish"),
        (tl("laundry-dry-cleaning-pickup-order-form", "Laundry pickup order"), "Laundry services", "Items, pickup slot, address"),
        (tl("digital-product-purchase-form", "Digital product purchase"), "Creators", "Product, email for delivery, payment"),
        (tl("gift-card-purchase-form", "Gift card purchase form"), "Shops and studios", "Amount, recipient, message"),
        (tl("subscription-box-signup-form", "Subscription box sign-up"), "Box businesses", "Box choice, preferences, address"),
    ], hl=-1, caption="Order form templates you can copy and edit in Haikuform for free.")

    body = f'''
<h2>What is an order form?</h2>
<p>An order form collects everything you need to sell something: what the customer wants, how many, how they'll receive it, how to reach them and, usually, the payment. A good online order form replaces back-and-forth messages, mistakes in handwritten orders and the job of chasing payments.</p>
<p>Order forms suit businesses that don't need a full online shop: makers, caterers, florists, print shops, clubs selling kit, schools selling uniforms, and services that take bookings with a deposit. You can share an order form as a link, put it on your website, or print it as a QR code on a flyer.</p>
{figure(chk)}

<h2>Free order form templates</h2>
{gallery}
<p>Every template works on Haikuform's free plan, which includes calculations, payments through Stripe, Razorpay or PayPal, and file uploads. Haikuform adds no fee to payments.</p>

<h2>What to include in an order form</h2>
{table(["Section", "Fields", "Why it matters"], [
  ("Product choice", "Product, variant (size, colour), quantity", "The heart of the order; use choices, not free text, to avoid mistakes"),
  ("Personalisation", "Name to print, message, file upload", "Only for products that need it"),
  ("Price", "Subtotal, delivery, tax, discount, total", "Shown live so there are no surprises"),
  ("Delivery or pickup", "Method, date or slot, address", "Ask for an address only when you deliver"),
  ("Contact", "Name, email, phone", "To confirm and update them"),
  ("Payment", "Card, UPI, PayPal through a provider", "Never ask for card numbers in a text box"),
  ("Terms", "Refund and delivery policy", "Link to it; keep it short"),
  ("Confirmation", "Summary page and email receipt", "So they know it worked"),
], hl=-1, caption="The sections of a complete order form.")}
<p>Ask only for what you need to fulfil the order. Every extra field makes the form longer and gives people a reason to stop.</p>

<h2>Order form questions you can copy</h2>
<p>Use these as a starting point and change the wording to fit your business.</p>
{table(["Question", "Type", "Tip"], [
  ("Which product would you like?", "Picture or multiple choice", "Show the price on each option"),
  ("Which size or colour?", "Dropdown or choice", "Show only the options for that product"),
  ("How many?", "Number", "Set a minimum of 1 and a sensible maximum"),
  ("Would you like to add gift wrap?", "Yes or no", "Show the extra cost in the label"),
  ("Delivery or pickup?", "Choice", "Use logic to show the address question only for delivery"),
  ("When do you need it?", "Date", "Block dates you can't meet"),
  ("Anything we should know?", "Long text", "Optional; useful for allergies or special requests"),
  ("Your name, email and phone", "Contact", "Phone only if you'll call or text about delivery"),
], hl=-1, caption="Sample order form questions.")}

<h2>Pre-orders and deposits</h2>
<p>Pre-orders let you gauge demand and collect money before you make or buy stock. They work well for product launches, limited runs, seasonal items and group orders for clubs and schools.</p>
{ol(["<b>Say when the product will ship,</b> and what happens if that date moves.",
     "<b>Decide on full payment or a deposit.</b> A deposit lowers the barrier; full payment reduces chasing later.",
     "<b>Set a closing date</b> so you can place one order with your supplier.",
     "<b>Cap quantities</b> if you can only make a set number.",
     "<b>Send updates</b> from your email list or the spreadsheet of orders."])}
<p>The <a href="{T_}/product-pre-order-form">product pre-order template</a> includes the expected date, a deposit option and a closing message, and the <a href="{T_}/service-deposit-payment-form">service deposit form</a> suits custom work.</p>

<h2>Show the total as people order</h2>
<p>The most common complaint about simple order forms is that customers can't see what they'll pay until later. Use calculations so the total updates as people choose products, quantities and extras. A typical setup:</p>
{ol(["<b>Give each product a price</b> on its choice.",
     "<b>Multiply by quantity.</b>",
     "<b>Add extras,</b> such as gift wrap or printed names, as fixed amounts or per item.",
     "<b>Add delivery</b> based on the method or area.",
     "<b>Apply discounts</b> with logic, such as 10% off orders over a set amount.",
     "<b>Show the total</b> on the payment step and in the receipt."])}
{figure(order)}

<h2>Taking payment in the order form</h2>
<p>Taking payment inside the form means every order is paid before it reaches you. In Haikuform, you connect your own Stripe, Razorpay or PayPal account and the customer pays the calculated total at the end of the form. In India, Razorpay lets customers pay with UPI, cards or net banking; our <a href="/guides/razorpay-upi-payments">Razorpay and UPI guide</a> explains the setup.</p>
<p>If you'd rather invoice later, for example for wholesale or custom work, skip the payment step and say clearly in the confirmation when the invoice will arrive. Our guide to <a href="{BASE}/google-forms-payments">payments with Google Forms</a> covers the options if you're starting from a Google Form.</p>

<h2>Where orders go after they're placed</h2>
<p>An order isn't finished when it's paid. Someone needs to pack it, make it or deliver it. Send each order where your team works:</p>
{figure(route)}
{ul(["<b>Google Sheets</b> as a packing list, on every Haikuform plan.",
     "<b>Slack</b> for a new-order alert, on every plan.",
     "<b>Email</b> to the customer with a receipt, and to you with the order details.",
     "<b>Webhooks</b> to your own systems, on every plan.",
     "<b>A PDF</b> of each order for printing or records."])}

<h2>How to create an order form in Haikuform</h2>
{ol(["<b>Pick a template</b> from the gallery above, or start blank.",
     "<b>Add your products</b> as choices with prices, and add variants such as size or colour.",
     "<b>Add a quantity question</b> and a calculation for the total.",
     "<b>Add delivery or pickup options</b>, and show the address question only when someone picks delivery.",
     "<b>Connect a payment provider</b> and add the payment step.",
     "<b>Write the confirmation message</b> with what happens next and when.",
     "<b>Connect Google Sheets or Slack</b> so your team sees each order.",
     "<b>Place a test order</b> on your phone, pay, check the receipt, and refund yourself.",
     "<b>Share the link</b> or embed the form on your website."])}

<h2>Order form examples by business</h2>
<h3>Bakery or caterer</h3>
<p>Ask for the item, size and flavour, the date and time needed, pickup or delivery, and any allergy notes. Use logic to show a message field only for celebration cakes. Take a deposit for large orders and the balance on collection.</p>
<h3>Print shop</h3>
<p>Ask for the product, paper, size and quantity, and let customers upload artwork. Show a total that changes with quantity, and add a question about proof approval so you don't print without a yes.</p>
<h3>School or club kit</h3>
<p>Ask for the member's name, team, sizes for each item and any printed names. Close the form on a set date so you can place one bulk order with the supplier. Our <a href="{T_}/team-club-merchandise-order-form">merchandise order template</a> is set up for this.</p>
<h3>Florist</h3>
<p>Ask for the bouquet, delivery date, recipient's address and a card message. Add a cut-off time for same-day delivery in the form description.</p>
<h3>Custom or commissioned work</h3>
<p>Ask for a short brief, size, budget range and reference images, then take a deposit. Make clear in the confirmation that the final price will be agreed before work starts.</p>

<h2>Wholesale and business orders</h2>
<p>Business customers often order in bulk, pay by invoice and need a purchase order number. For a wholesale order form:</p>
{ul(["<b>Ask for the company name, billing contact and any purchase order number.</b>",
     "<b>Use a table-style layout</b> or a matrix question for many products with quantities.",
     "<b>Show trade prices</b> only to trade customers, for example through a separate form link.",
     "<b>Skip the payment step</b> if you invoice, and say in the confirmation when the invoice will arrive.",
     "<b>Send each order to your sales or accounts team</b> by email or Slack, and log it in Google Sheets."])}
<p>For custom quotes rather than fixed prices, a <a href="{BASE}/quote-request-form">quote request form</a> works better than an order form.</p>

<h2>Make your order form easy for everyone</h2>
<p>An accessible order form is easier for every customer, not only those using screen readers. Use clear labels rather than placeholder text, describe product pictures in words, make sure colours have enough contrast, and keep error messages specific, such as "Please choose a delivery date" rather than "Invalid input". Test by ordering with only a keyboard, and on a small phone.</p>

<h2>Order form vs online shop</h2>
{table(["", "Order form", "Online shop"], [
  ("Best for", "A few products, custom orders, clubs, pre-orders", "Large catalogues, stock tracking"),
  ("Setup time", "Minutes to an hour", "Days"),
  ("Monthly cost", "Free to low", "Usually a monthly plan plus apps"),
  ("Custom questions", "Easy", "Often limited"),
  ("Stock and shipping rules", "Basic", "Detailed"),
], hl=-1, caption="When an order form is enough, and when you need a shop.")}
<p>If you sell more than a few dozen products, need stock levels or complex shipping, an online shop platform is the better choice. For everything smaller or more custom, an order form is faster and cheaper.</p>

<h2>What an order form tool costs</h2>
{hl(table(["Tool", "Free plan", "Calculations", "Payments", "Paid from"], [
  ("<b>Haikuform</b>", "Fair use 5,000 responses a month", "Yes", "Stripe, Razorpay, PayPal, no Haikuform fee", "$15 a month yearly"),
  ("Jotform", "5 forms, 100 a month", "Yes", "Many gateways", "$34 a month yearly"),
  ("Cognito Forms", "100 entries a month", "Yes, strong", "Yes", "$19 a month yearly"),
  ("Paperform", "30 a month", "Yes", "Yes", "$49 a month yearly"),
  ("Google Forms", "Free", "No", "Add-on or link only", "Free"),
], hl=-1, caption=f"From each company's pricing page, checked {C}. Payment providers charge their own processing fees."))}
<p>For a small business taking a few hundred orders a month, a free plan with payments is often all you need. Check the free allowance against your busiest month, not your average one.</p>

<h2>Order forms for businesses in India</h2>
<p>Customers in India expect to pay by UPI, so connect Razorpay to offer UPI, cards and net banking in one checkout. Show prices in rupees, say whether GST is included, and ask for a GSTIN only from business customers who need a tax invoice. For local delivery, ask for a PIN code first and use logic to show delivery slots only for areas you serve. The <a href="{T_}/grocery-order-form">grocery order template</a> and <a href="{T_}/housing-society-maintenance-payment-form">housing society maintenance payment form</a> are good starting points for Indian businesses.</p>

<h2>Tips for more completed orders</h2>
{ul(["<b>Use pictures</b> on product choices so people know what they're getting.",
     "<b>Show the total live</b> and the delivery cost early.",
     "<b>Keep the form short</b> and use logic to hide questions that don't apply.",
     "<b>Make it work on a phone,</b> where most people will order. One question at a time helps on small screens.",
     "<b>Offer the payment methods your customers use,</b> such as UPI in India.",
     "<b>Say what happens next</b> on the confirmation page: when they'll hear from you and when they'll receive the order.",
     "<b>Put your brand on it</b> with your logo, colours and, from Starter, your own domain."])}

<h2>Mistakes to avoid</h2>
{ul(["<b>Free-text product fields,</b> which lead to typos and unclear orders.",
     "<b>Hidden costs</b> added after the order.",
     "<b>Asking for card details in a question.</b> Always use a payment provider's checkout.",
     "<b>No order cut-off</b> for bulk or dated orders.",
     "<b>No refund or change policy,</b> which causes disputes later."])}

<h2>Taxes, receipts and records</h2>
<p>Depending on where you trade, you may need to show sales tax, VAT or GST on orders and keep records of each sale. Rules differ by country and business type, so check with your accountant what your receipts must show. A calculation can add a tax line to the total, and each order can be saved as a PDF and in Google Sheets for your records.</p>
'''
    faq = [
     ("What should an order form include?", "The product and options, quantity, a live total, delivery or pickup details, contact details, a secure payment step and a confirmation with a receipt."),
     ("Is there a free order form template?", "Yes. Haikuform has free order form templates for products, pre-orders, groceries, custom T-shirts, print, flowers, gift hampers and more, all usable on the free plan."),
     ("Can an order form calculate the total?", "Yes. In Haikuform, calculations work out the total from products, quantities, extras, delivery and discounts as the customer answers."),
     ("Can customers pay in the order form?", "Yes. Haikuform takes Stripe, Razorpay and PayPal payments on every plan with no Haikuform fee. In India, Razorpay supports UPI."),
     ("Can I use Google Forms as an order form?", "You can, but Google Forms can't calculate totals or take payments. You'd add a payment link and match payments by hand."),
     ("Do I need an online shop or an order form?", "An order form suits a few products, custom orders and pre-orders. An online shop suits large catalogues with stock tracking and complex shipping."),
    ]
    pillar("order-form-template", "Free order form templates (with payment and live totals) | Haikuform",
      "Free order form templates for products, pre-orders, custom items and more, with live totals and payments. Plus what to include and how to build one.",
      "Free order form templates", "Copy a free order form, add your products and prices, and take payment in the same form. Here's what to include and how to set it up.",
      "An order form needs the product and options, quantity, a live total, delivery or pickup details, contact details, a secure payment step and a confirmation. Haikuform has free order form templates for products, pre-orders, custom T-shirts, print, flowers, gift hampers and more, with calculations and Stripe, Razorpay or PayPal payments on the free plan.",
      body, faq, kind="Templates", items=["Product order form", "Product pre-order form", "Grocery order form", "Custom T-shirt order form", "Team and club merchandise order", "Print order form", "Flower bouquet order form", "Custom gift hamper order"],
      related=("google-forms-payments", "quote-request-form", "cognito-forms-alternatives", "booking-form"),
      lede_scene=figure(order))
