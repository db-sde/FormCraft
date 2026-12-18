from common import *
T = "/templates/sales-quotes/"

def build():
    est = scene_phone_custom([
        q(1, "What kind of clean do you need?", opts("Regular clean", "Deep clean", "Move-out clean", pick=1)),
        q(2, "How many bedrooms?", opts("1", "2", "3", "4+", pick=2)),
        q(3, "Any extras?", opts("Inside oven", "Windows", "Balcony", pick=0)),
        done("Your estimate: $240", "Deep clean, 3 bedrooms, oven. We'll confirm by email within one working day."),
    ], "A quote request form on a phone that calculates an estimate of $240 from the type of clean, number of bedrooms and extras",
       "A calculator field turns three answers into an instant estimate.")
    emb = scene_site_embed("popup", "A quote form opens as a popup on a business website, so visitors ask for a quote without leaving the page.")
    route = scene_route("Quote request", [("Name", "Arjun Rao"), ("Service", "Kitchen renovation"), ("Budget", "$15k to $30k"), ("Visit", "Thu 10:00")],
        [("users", "Your CRM", "New deal created"), ("mail", "Email", "Auto-reply sent"), ("chat", "Slack", "#quotes ping")],
        cap="Each quote request lands in your CRM, sends the customer an auto-reply and alerts your team.")
    ind = table(["Business", "Questions that set the price", "Template"], [
        ("Cleaning", "Type of clean, bedrooms and bathrooms, extras, frequency, date", f'<a href="{T}cleaning-service-quote-form">Cleaning quote</a>'),
        ("Home renovation", "Rooms, scope, photos of the space, budget range, start date, site visit time", f'<a href="{T}home-renovation-quote-form">Renovation quote</a>'),
        ("Catering", "Event date, number of guests, service style, menu choices, dietary needs, venue", f'<a href="{T}catering-quote-form">Catering quote</a>'),
        ("Website design", "Number of pages, features, content ready or not, examples liked, deadline, budget", f'<a href="{T}website-design-quote-form">Website design quote</a>'),
        ("Removals", "Moving from and to, home size, floor and lift access, packing help, date", f'<a href="{T}packers-and-movers-quote-form">Packers and movers quote</a>'),
        ("Photography", "Type of shoot, date, hours, location, number of edited photos", f'<a href="{T}photography-videography-quote-form">Photography quote</a>'),
        ("Printing", "Product, size, paper, quantity, finish, artwork upload, delivery date", f'<a href="{T}printing-quote-form">Printing quote</a>'),
        ("Solar", "Property type, roof type and direction, monthly bill, photos, ownership", f'<a href="{T}solar-installation-quote-form">Solar installation quote</a>'),
        ("Pest control", "Pest, property size, how long the problem has lasted, access times", f'<a href="{T}pest-control-service-quote-form">Pest control quote</a>'),
        ("Interior design", "Rooms, style, budget, timeline, photos and floor plans", f'<a href="{T}interior-design-consultation-quote-form">Interior design quote</a>'),
        ("Corporate gifts", "Quantity, budget per gift, branding, delivery addresses, date", f'<a href="{T}corporate-gifting-quote-form">Corporate gifting quote</a>'),
    ], hl=-1, caption="Pricing questions by business, with a free Haikuform template for each.")

    body = f'''
<h2>What is a quote request form?</h2>
<p>A quote request form is a form on your website that lets a potential customer describe what they need so you can send them a price. It's sometimes called a request for quote form, an estimate request form or a free quote form. A good one collects exactly the details that set your price, and nothing else, so you can reply quickly with a quote the customer trusts.</p>
<p>For many service businesses, the quote form is the most valuable form on the site. Every submission is someone who already wants what you sell and is asking how much it will cost. The way the form is built affects how many of those people finish it, and how quickly and accurately you can respond.</p>

<h2>The fields every quote form needs</h2>
<p>Whatever you sell, most quote forms need the same core fields:</p>
{ol(["<b>Name</b> and <b>email</b>. Add a phone number only if you'll actually call.",
     "<b>The service they want</b>, as a choice question so you can route it to the right person.",
     "<b>The details that set your price</b>, such as size, quantity, rooms or hours. Use choices and number questions rather than open text.",
     "<b>Location</b>, if you travel to customers or price by area.",
     "<b>Timing</b>: when they need it and whether the date is fixed.",
     "<b>Budget range</b>, if your work varies widely in price.",
     "<b>Photos or files</b>, as an optional upload. A photo of a damaged wall or a room to paint can replace a site visit.",
     "<b>Anything else</b> they want you to know, as one optional open question at the end."])}
{callout("A useful test", "For every question, ask whether the answer changes the price or who handles the job. If it doesn't, move it to a later step or remove it.")}

<h2>Quote request questions by business</h2>
<p>The fields above are the base. Each business then needs a few questions that set its own price. Here's what to ask for common services, with a template to start from.</p>
{ind}

<p>For plumbers, electricians, cleaners and other trades, our page on <a href="/industries/home-services">forms for home service businesses</a> shows the quote, booking and feedback forms together.</p>

<h2>Show an instant estimate with calculator fields</h2>
<p>Many customers want a rough price before they give you their details. If your pricing follows rules, like a base price plus a fee per room plus extras, you can show an estimate as they answer. Haikuform's calculator fields add up prices from answers on every plan, and you can show the total on the last screen or in the confirmation email.</p>
{figure(est)}
<p>Instant estimates work best when you're clear that they're estimates. Show a range or a "from" price, and say when you'll confirm the final quote. For complex jobs, collect the details and send a proper quote instead; a wrong instant price can cost more trust than a slower accurate one.</p>


<h2>A complete example: a cleaning quote form</h2>
<p>Here's a full quote form for a home cleaning business, as you might build it in Haikuform. The question type is in the second column. Logic hides questions that don't apply, so a regular weekly clean sees fewer questions than a move-out clean.</p>
{table(["#", "Question", "Type"], [
  ("1", "What kind of clean do you need?", "Choice: regular, deep, move-out, after building work"),
  ("2", "How often? (only for regular cleans)", "Choice: weekly, every two weeks, monthly"),
  ("3", "How many bedrooms?", "Choice: 1 to 5+"),
  ("4", "How many bathrooms?", "Choice: 1 to 4+"),
  ("5", "Any extras?", "Checkboxes: oven, fridge, windows, balcony, carpets"),
  ("6", "Do you have pets?", "Yes or no"),
  ("7", "What's your postcode?", "Short text"),
  ("8", "When would you like the first clean?", "Date"),
  ("9", "Would you like to share photos of the space?", "File upload, optional"),
  ("10", "Your estimate", "Calculated total, shown on screen"),
  ("11", "Your name and email", "Contact"),
  ("12", "Anything else we should know?", "Long text, optional"),
], hl=-1, caption="An example cleaning quote form. The estimate uses a base price for the clean type, plus a price per bedroom and bathroom, plus extras.")}
<p>Notice that contact details come after the estimate. Many customers are happier to share their email once they've seen a price, and the ones who leave at that point weren't likely to book anyway. If you'd rather capture every lead, put the email first and the estimate after; test both on your own traffic.</p>

<h2>Where to put your quote form</h2>
<p>A quote form only works if people can find it at the moment they're ready to ask. These placements work well:</p>
{ul(["<b>On every service page</b>, embedded inline below the description, with the service already selected.",
     "<b>As a popup or slide-in</b> triggered by a \"Get a quote\" button in your header.",
     "<b>On a dedicated quote page</b> linked from your main menu, for people who come looking for it.",
     "<b>In your Google Business Profile, ads and social profiles</b>, as a direct link."])}
{figure(emb)}
<p>Haikuform forms can be embedded inline, as a popup, a slide-in, a side tab or a button, and you can pass the service name into the form from the page it's on with hidden fields. See <a href="/help/embed-a-form">how to embed a form</a>.</p>

<h2>Best practices for quote forms that convert</h2>
<h3>Keep it short, then ask more if needed</h3>
<p>The more fields a form has, the fewer people finish it. Ask what you need to give a price, then ask follow-up questions by email or on a call once the customer is engaged. Logic helps: only ask about bathrooms if they picked a full-home clean.</p>
<h3>Ask for budget as ranges</h3>
<p>Ranges get more answers than an open number, and they tell you whether the job fits. They also help you send the right option first.</p>
<h3>Let people upload photos</h3>
<p>For physical work like repairs, renovation or cleaning, a few photos can save a site visit and make your quote more accurate. Keep the upload optional so it doesn't block people on a phone.</p>
<h3>Offer a site visit or call slot</h3>
<p>For larger jobs, add a booking question so the customer picks a visit or call time as they finish. That removes a round of back-and-forth emails. Booking questions are on every Haikuform plan.</p>
<h3>Say what happens next</h3>
<p>On the thank-you screen and in the confirmation email, say when you'll reply and how. "We'll email your quote within one working day" sets expectations and reduces follow-up calls.</p>
<h3>Use the phone layout</h3>
<p>Many quote requests start on a phone, often straight from a search or an ad. Test your form on a phone before you publish. One question at a time with large buttons usually works better than a long page of small fields.</p>


<h2>Writing the intro and button</h2>
<p>The words around the form matter as much as the questions. A short intro tells people what they'll get and how long it takes, and a specific button label tells them what happens when they press it.</p>
{table(["Instead of", "Try"], [
  ("Contact us", "Get your free quote in 2 minutes"),
  ("Submit", "Send my quote request"),
  ("Fill in the form below", "Tell us about your space and we'll send a price within one working day"),
  ("Required fields are marked *", "Only the first four questions are required"),
], hl=-1)}

<h2>Common mistakes with quote forms</h2>
{ul(["<b>Asking for a phone number you won't call.</b> Many people hesitate to share a number. Ask for it only if a call is part of your process, and say why.",
     "<b>Long open questions up front.</b> ‘Describe your project in detail’ as the first question stops many people. Start with easy choices.",
     "<b>No sign of a reply time.</b> If people don't know when they'll hear back, they ask three other businesses too.",
     "<b>A form that only works on a computer.</b> Tiny dropdowns and wide tables are hard on a phone, where many quote requests start.",
     "<b>Answers that go only to one inbox.</b> If the person who checks it is away, quotes go out late. Send requests to a shared place too.",
     "<b>Never looking at the numbers.</b> Without tracking, you can't tell whether a change helped."])}

<h2>Quote forms for business buyers</h2>
<p>If you sell to other businesses, quote requests often need more detail: company size, the decision process, required documents and a deadline for proposals. For larger deals, a request for proposal (RFP) form collects the scope, evaluation criteria and submission date. Our <a href="{T}rfp-proposal-request-form">RFP proposal request template</a> and <a href="{T}sales-discovery-call-form">sales discovery call form</a> are good starting points. Use logic to show extra questions only to larger buyers, so a small business isn't faced with a procurement checklist.</p>

<h2>How to measure your quote form</h2>
<p>Three numbers tell you whether your quote form is working:</p>
{ul(["<b>Completion rate:</b> the share of people who start the form and finish it. A sudden drop at one question points to a problem with that question. See our <a href=\"/guides/completion-rate\">guide to completion rate</a>.",
     "<b>Response time:</b> how long it takes you to send a quote after a request arrives.",
     "<b>Win rate:</b> the share of quotes that turn into paid work. If it's low, look at whether the form attracts the right customers and whether your quotes are clear."])}
<p>Haikuform shows views, starts and completions for each form, and on paid plans you can see where people stopped. Our <a href="{BASE}/form-conversion-rate-benchmarks">form conversion benchmarks</a> give some context for what's typical.</p>

<h2>What to do when a quote request arrives</h2>
<p>The form is only half of the job. Speed matters: the first business to send a clear, accurate quote often wins the work. A simple process helps:</p>
{ol(["Send an automatic confirmation that repeats what they asked for and says when you'll reply.",
     "Route the request to the right person based on the service chosen.",
     "Add it to your CRM or quotes sheet, so nothing lives only in an inbox.",
     "Send the quote, ideally the same or next working day.",
     "Follow up once or twice if you don't hear back, and record why quotes are won or lost."])}
{figure(route)}


<h2>Following up on quotes that go quiet</h2>
<p>Many quotes get no reply at all. That rarely means no; more often the customer is busy, comparing options or waiting on someone else. A polite, planned follow-up wins a share of those back:</p>
{ol(["Two or three working days after the quote, send a short note asking whether they have questions, and repeat the key price and what's included.",
     "A week later, offer something useful: a slot that's free soon, a simpler option at a lower price, or an answer to a common question.",
     "After that, close the loop kindly. A line like \"I'll assume the timing isn't right, so I'll close this for now\" often prompts a reply, and it keeps your list honest."])}
<p>Record the outcome of each quote in your CRM or sheet. Over a few months, you'll see which services, areas and budgets turn into work, and you can adjust the form to ask the questions that predict a win.</p>

<h2>Keeping spam out of your quote form</h2>
<p>A public quote form attracts some spam, from bots and from people selling services to you. A few measures keep it manageable without making the form harder for real customers:</p>
{ul(["Use a form builder with built-in spam filtering rather than adding puzzles for every visitor. Haikuform forms include CAPTCHA and duplicate blocking.",
     "Ask a question bots answer badly, like a choice of service, before the open text boxes.",
     "Send obvious sales pitches to a separate folder using a rule on your email or CRM.",
     "Don't publish the form's email address in the page source; let the form send notifications for you."])}
<p>Our <a href="{BASE}/contact-form-template">contact form guide</a> has more on spam control.</p>

<h2>Quote form vs contact form</h2>
<p>A contact form is open-ended: "How can we help?" A quote form is specific: it asks for the details that set a price. If most people who contact you want a price, a quote form gets you better information with less back-and-forth. Many businesses keep both, a short contact form for general questions and a quote form for sales. Our <a href="{BASE}/contact-form-template">contact form guide</a> covers the first.</p>
'''
    faq = [
     ("What should a quote request form include?", "Name, email, the service wanted, the details that set your price, location, timing, an optional budget range, an optional photo upload and one open question at the end."),
     ("How do I make a free quote form?", "Start from a free template, such as Haikuform's cleaning, renovation or website design quote templates, edit the questions to match your pricing and embed it on your site. Haikuform's Free plan includes logic and calculator fields."),
     ("Can a quote form calculate a price automatically?", "Yes. Calculator fields add up prices from answers and can show an estimate on the last screen or in the confirmation email. Haikuform includes calculator fields on every plan."),
     ("Should I put prices on my quote form?", "If your pricing follows clear rules, an instant estimate or a 'from' price can help. If every job is different, collect the details and send a proper quote instead."),
     ("How many fields should a quote form have?", "As few as you need to give a price. For many services that's six to ten questions, with logic hiding the ones that don't apply."),
     ("What's the difference between a quote and an estimate?", "Wording varies by country and trade. Often an estimate is a rough price that may change, and a quote is a fixed price for the described work. Say which you're giving."),
    ]
    pillar("quote-request-form", "Quote request form: fields, examples and free templates | Haikuform",
      "How to build a quote request form that wins work: the fields to ask, questions by business, instant estimates with calculator fields, and where to put the form.",
      "Quote request forms: how to build one that wins work", "What to ask, how to show an instant estimate, and where to put the form so customers ask you for a price.",
      "A quote request form should ask only for the details that set your price: the service, size or quantity, location, timing and an optional budget range and photo. Use logic to skip questions that don't apply, show an instant estimate with calculator fields if your pricing follows rules, and reply with the quote the same or next working day.",
      body, faq, kind="Guide", related=("lead-generation-form-examples", "contact-form-template", "booking-form", "conditional-logic-forms"),
      lede_scene=figure(scene_build("Kitchen renovation quote", "What do you need done?", ("Full kitchen", "Cabinets only", "Worktops only"), cap="Building a quote form in Haikuform: questions, logic and a theme.")))
