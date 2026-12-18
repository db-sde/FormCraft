from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "What's your enquiry about?", opts("A product or price", "Booking or availability", "Partnership", "Something else", pick=0)),
        q(2, "Which product are you interested in?", opts("Standing desk", "Office chair", "Bulk order for a team", pick=2)),
        q(3, "Roughly how many do you need?", field("40 desks, Mumbai office")),
        done("Thanks, Priya. Our sales team will reply today.", "We reply to bulk enquiries within 4 working hours."),
    ], "An enquiry form on a phone: topic, product, quantity, then a confirmation with a reply time", "One enquiry form, routed by topic: a bulk order goes to sales with the details they need to quote."))
    route = figure(scene_route("New enquiry: bulk order", [("Name", "Priya Shah"), ("Topic", "Product or price"), ("Detail", "40 desks, Mumbai"), ("Reply by", "Today")],
        [("chat", "Slack", "#sales alert"), ("grid", "Google Sheets", "Enquiries log"), ("users", "HubSpot", "New contact and deal")],
        cap="Each enquiry is routed by topic: sales enquiries alert the sales channel, log to a sheet and create a CRM contact."))
    flds = fields([
        ("What's your enquiry about?", "Multiple choice", "Routes the enquiry and decides which questions come next"),
        ("Details for that topic", "Short questions, shown by logic", "Gives the person replying what they need to answer in one go"),
        ("Your message", "Long text", "Lets people explain in their own words; prompt them with an example"),
        ("Name", "Short text", "So your reply can be personal"),
        ("Email", "Email, validated", "Where you'll reply"),
        ("Phone (optional)", "Phone, validated", "Only if you'll call; say so on the form"),
        ("How did you hear about us? (optional)", "Multiple choice", "Marketing insight; better captured with hidden UTM fields"),
        ("Consent to be contacted", "Checkbox", "Needed in some countries for marketing follow-up, not for answering the enquiry"),
    ])
    gallery = table(["Template", "Good for"], [
        (tl("contact-website/contact-sales-form", "Contact sales form"), "Product and pricing enquiries"),
        (tl("contact-website/business-partnership-inquiry-form", "Business partnership inquiry"), "Partners, resellers and collaborations"),
        (tl("contact-website/advertise-with-us-inquiry-form", "Advertise with us inquiry"), "Publishers and media sites"),
        (tl("contact-website/press-media-inquiry-form", "Press and media inquiry"), "Journalists and PR"),
        (tl("contact-website/product-catalogue-request-form", "Product catalogue request"), "Manufacturers and wholesalers"),
        (tl("education/school-admission-enquiry-form", "School admission enquiry"), "Schools and colleges"),
        (tl("real-estate/property-inquiry-form", "Property inquiry"), "Estate agents and developers"),
        (tl("events/event-venue-booking-inquiry-form", "Event venue booking inquiry"), "Venues and banquet halls"),
        (tl("hospitality-retail/restaurant-private-dining-inquiry-form", "Private dining inquiry"), "Restaurants"),
        (tl("hospitality-retail/corporate-gifting-inquiry-form", "Corporate gifting inquiry"), "Gift and hamper businesses"),
        (tl("events/event-sponsorship-inquiry-form", "Event sponsorship inquiry"), "Event organisers"),
        (tl("nonprofit/foundation-grant-inquiry-form", "Foundation grant inquiry"), "Nonprofits and foundations"),
    ], hl=-1, caption="Free Haikuform templates. Each one is fully editable.")
    body = f'''<h2>Enquiry or inquiry?</h2>
<p>Both spellings mean the same thing: a question someone asks before they buy, book or join. "Enquiry" is the usual spelling in British and Indian English, and "inquiry" in American English, so the template is the same whichever word your customers use. Use the spelling your audience expects on the form itself.</p>
<p>An enquiry form is different from a general contact form in one way: it expects to start a conversation that leads somewhere, usually a quote, a booking or a sale. That's why a good enquiry form asks a few questions about the request itself, not just for a name and a message. (For general contact forms, see our <a href="/guides/contact-form-template">contact form templates</a>.)</p>
{phone}
<h2>What to include in an enquiry form</h2>
<p>Start with the topic, because everything else depends on it. A product enquiry needs a product and a quantity; a booking enquiry needs dates and numbers of people; a partnership enquiry needs a company and a website. Use logic so each person only sees the questions for their topic, then collect contact details at the end.</p>
{flds}
<p>Keep required fields to what you need to reply. Every extra required field loses some people, and an enquiry is the moment someone has decided to talk to you. If you'd ask it on the phone anyway, you don't need it on the form.</p>
<h2>Free enquiry form templates</h2>
<p>Pick the closest template, then change the topics and questions to match your business.</p>
{gallery}
<h2>How to build an enquiry form in Haikuform</h2>
{ol(["<b>Start from a template</b> above, or describe your form to the <a href='/ai-form-builder'>AI form builder</a>, such as an enquiry form for a furniture shop that asks for product, quantity and delivery city.",
     "<b>Add a topic question</b> as the first question, with the four to six reasons people actually get in touch.",
     "<b>Add jump rules</b> so each topic leads to its own two or three questions, then rejoins for contact details.",
     "<b>Write a helpful ending</b> for each topic that says who will reply and by when.",
     "<b>Set notification rules</b> so each topic emails the right person or posts to the right Slack or Microsoft Teams channel.",
     "<b>Embed it</b> on your contact page inline, or open it from a button on product pages, and test it on your phone."])}
{route}
<h2>Write questions people can answer quickly</h2>
<p>Most enquiries come from phones. Use multiple choice wherever there's a short list of likely answers, such as budget ranges, numbers of guests or delivery cities, and keep free text for the message. Give the message box an example, like "e.g. We need 40 desks for a new office in Mumbai by March", which gets you far more useful messages than an empty box.</p>
<p>Say why you ask for anything personal. "Phone (optional): we'll only call if it's quicker than email" gets more numbers than a bare required phone field, and the people who give one are happy to take the call.</p>
<h2>Reply fast, and say when you will</h2>
<p>The speed of your reply matters as much as the form. People who send an enquiry are often comparing two or three businesses, and the first useful reply has an advantage. Tell people on the ending page when you'll reply, set up an automatic confirmation email that repeats what they asked, and route enquiries straight to whoever answers them.</p>
<div class="pp-quote"><p><b>Confirmation email example</b></p><p>Hi Priya,</p><p>Thanks for your enquiry about 40 standing desks for your Mumbai office. Arjun from our sales team will reply today with prices and delivery dates.</p><p>If anything changes, just reply to this email.</p></div>
<h2>Stop spam without stopping customers</h2>
<p>Public enquiry forms attract spam. Haikuform includes CAPTCHA and duplicate blocking, email and phone validation, and you can restrict a form by country if you only serve one market. Start with the checks people don't see, and add a visible CAPTCHA only if spam gets through.</p>
<h2>Track which enquiries turn into sales</h2>
<p>Add hidden fields to capture the page, campaign and source of every enquiry, then mark each one's status in the responses table (new, replied, quoted, won, lost) with an assignee and comments. Over a few months you'll see which pages and campaigns bring enquiries that buy, not just enquiries. From Starter, send enquiries to HubSpot; from Pro, to Salesforce, Zoho CRM or Pipedrive.</p>
<h2>Topic questions that work, by business</h2>
<p>The first question decides the whole form, so word its options the way customers think, not the way your departments are named. These are starting points you can copy.</p>
{table(["Business", "What's your enquiry about?", "Follow-up for the main topic"], [
    ("<b>Shop or manufacturer</b>", "Prices, bulk order, delivery, returns, something else", "Product, quantity, delivery city, date needed"),
    ("<b>School or training institute</b>", "Admissions, fees, courses, visits, something else", "Course or class, start date, student's current level"),
    ("<b>Venue or restaurant</b>", "Private event, table booking, catering, something else", "Date, number of guests, budget range, type of event"),
    ("<b>Agency or consultancy</b>", "New project, pricing, partnership, careers, something else", "Service, budget range, timeline, website"),
    ("<b>Clinic or wellness studio</b>", "New appointment, services and fees, group classes, something else", "Service, preferred days, first visit or returning"),
    ("<b>Property business</b>", "Buying, renting, selling, a listed property, something else", "Area, budget range, move-in date"),
], hl=-1, caption="Always include something else, with a message box, so nobody gets stuck.")}
<p>Keep the list to six options or fewer. If you have more, group them, then use a second question to narrow down. When most enquiries are about one thing, such as admissions for a school, put that option first.</p>
<h2>Measure how well the form works</h2>
<p>Haikuform shows drop-off for every question, so you can see where people give up. If many leave at the phone number, make it optional. If they leave at the message, make it optional or add an example. Watch three numbers each month: how many people start the form, how many finish it, and how many enquiries turn into customers. When finishes fall after a change, undo it. From Pro, you can run an A/B test of two versions of the form and keep the one that gets more finished enquiries.</p>
<p>If you want to compare your numbers with others, our <a href="/guides/form-conversion-rate-benchmarks">form conversion benchmarks</a> explain what typical completion rates look like and why short contact forms finish more often than long applications.</p>
<h2>Mistakes to avoid</h2>
{ul(["<b>One message box for everything.</b> You'll spend your first reply asking for details the form could have collected.",
     "<b>Too many required fields.</b> Ask only what you need to reply well.",
     "<b>No reply time.</b> Silence after submitting makes people enquire elsewhere.",
     "<b>Enquiries to a shared inbox nobody owns.</b> Route by topic to a named person or channel.",
     "<b>Hiding the form.</b> Put it on product, pricing and contact pages, not only in the footer."])}'''
    faq = [("What should an enquiry form include?", "A topic question first, a few details for that topic, a message box, name, email and an optional phone number. Use logic so people only see questions for their topic."),
           ("Is it enquiry form or inquiry form?", "Both are correct. Enquiry is common in British and Indian English and inquiry in American English. Use the spelling your customers use."),
           ("How do I send enquiries to different people?", "Add a topic question and set notification rules so each topic emails a different person or posts to a different Slack or Microsoft Teams channel."),
           ("Can I make an enquiry form for free?", "Yes. Haikuform's Free plan has unlimited forms, logic and notifications. Starter removes the Haikuform badge and adds a custom domain."),
           ("How do I stop spam on an enquiry form?", "Use CAPTCHA and duplicate blocking, validate emails and phone numbers, and restrict the form by country if you serve one market.")]
    schema = [{"@type": "ItemList", "name": "Enquiry form templates", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n} for i, n in enumerate(["Contact sales form", "Business partnership inquiry", "Advertise with us inquiry", "Press and media inquiry", "Product catalogue request", "School admission enquiry", "Property inquiry", "Event venue booking inquiry", "Private dining inquiry", "Corporate gifting inquiry", "Event sponsorship inquiry", "Foundation grant inquiry"])]}]
    xpage("/enquiry-form-template", ("Templates", "/templates"), "Enquiry form template: free inquiry forms that route every request | Haikuform",
          "Free enquiry and inquiry form templates for sales, bookings, partnerships, admissions and more. What to ask, how to route enquiries and how to reply faster.",
          "Enquiry form templates", "Free enquiry and inquiry form templates that ask the right questions for each kind of request and send it to the person who can answer.",
          "A good enquiry form asks what the enquiry is about first, then shows two or three questions for that topic, then asks for name, email and an optional phone number. Route each topic to the right person, tell people when you'll reply, and send a confirmation email that repeats what they asked.",
          body, faq, "Templates", related=["/course-enquiry-form", "/lead-generation-form-template", ("/guides/contact-form-template", "Contact form templates", "What to ask on a contact form and how to keep spam out."), ("/guides/quote-request-form", "Quote request forms", "Questions and pricing logic for quote forms.")], lede_scene="", schema=schema)
