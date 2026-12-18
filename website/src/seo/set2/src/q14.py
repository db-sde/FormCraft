from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "What do you need cleaned?", opts("Whole home", "Kitchen only", "Bathrooms", "Move-out clean", pick=0)),
        q(2, "How many bedrooms?", opts("1", "2", "3", "4+", pick=2)),
        q(3, "Add a photo of the trickiest area (optional)", field("oven_and_hob.jpg")),
        done("Your estimate: $180 to $220", "Pick a date for a fixed quote visit, or book now with a $40 deposit."),
    ], "A cleaning quote form on a phone: type of clean, bedrooms, photo, then an instant estimate", "A quote form that works out an estimate as people answer, then lets them book with a deposit."))
    funnel = figure(scene_funnel([("Quote form views", "100%", 100), ("Start the form", "48%", 74), ("Get an estimate", "34%", 60), ("Book or request a visit", "16%", 38)],
        "Funnel from quote form views to bookings, with illustrative percentages", note="Illustrative numbers. See your own drop-off per question in Haikuform."))
    route = figure(scene_route("New job: 3-bed whole home clean", [("Customer", "Sam Patel"), ("Address", "14 Elm Road"), ("Estimate", "$180 to $220"), ("Deposit", "$40 paid")],
        [("calendar", "Google Calendar", "Crew B, Thursday"), ("chat", "Slack", "#bookings"), ("grid", "Google Sheets", "Jobs board")],
        cap="A booked job goes to the right crew's calendar and the team channel, with the address and photos attached."))
    uses = table(["Job", "Form", "Template"], [
        ("<b>Cleaning</b>", "Quote with rooms, extras and photos", tl("sales-quotes/cleaning-service-quote-form", "Cleaning service quote")),
        ("<b>Renovation and repairs</b>", "Job description, photos, budget, timing", tl("sales-quotes/home-renovation-quote-form", "Home renovation quote")),
        ("<b>Pest control</b>", "Pest type, property, urgency", tl("sales-quotes/pest-control-service-quote-form", "Pest control quote")),
        ("<b>Moving</b>", "From, to, home size, date", tl("sales-quotes/packers-and-movers-quote-form", "Packers and movers quote")),
        ("<b>Solar and energy</b>", "Roof, bill size, location", tl("sales-quotes/solar-installation-quote-form", "Solar installation quote")),
        ("<b>Home visits</b>", "Book a technician or surveyor", tl("bookings/home-visit-service-booking-form", "Home visit booking")),
        ("<b>Repairs</b>", "Appliance or device repair request", tl("customer-support/device-repair-request-form", "Device repair request")),
        ("<b>Feedback</b>", "After-visit feedback and reviews", tl("customer-feedback/home-service-visit-feedback-form", "Home service visit feedback")),
    ], hl=-1)
    body = f'''<h2>Forms that bring in and run jobs</h2>
<p>Home service businesses, from cleaners and plumbers to electricians, painters, pest control, movers and solar installers, live on quote requests. The faster and clearer the quote, the more jobs you win. But a vague "Contact us" form leads to phone tag: what's the job, where is it, how big, when, and can you send a photo? A good quote form asks all of that up front, often gives an estimate on the spot, and lets the customer book.</p>
{uses}
<h2>Quote forms that get the details right</h2>
<p>Start with the type of job, then ask the questions that decide the price: size, condition, access, location and timing. Use logic so a bathroom job asks about fixtures and a garden job asks about area. Address with suggestions fills in the full address as people type, and a GPS location or map pin helps when a job is somewhere hard to find. Photo uploads with the phone camera let customers show you the leak, the damage or the room, which often saves a visit.</p>
{phone}
<p>Our <a href="/guides/quote-request-form">quote request form guide</a> has question lists by type of business.</p>
<h2>Pricing questions by trade</h2>
{table(["Trade", "Questions that decide the price"], [
    ("<b>Cleaning</b>", "Type of clean, bedrooms and bathrooms, extras, how often, pets"),
    ("<b>Plumbing</b>", "Problem, where in the home, urgency, photos of the fixture"),
    ("<b>Electrical</b>", "Job type, number of points or fittings, age of wiring, access to the fuse box"),
    ("<b>Painting and decorating</b>", "Rooms or area, walls and ceilings, condition, who supplies paint"),
    ("<b>Landscaping</b>", "Garden size, work needed, waste removal, access for machinery"),
    ("<b>Pest control</b>", "Pest type, how long, property type, children or pets at home"),
    ("<b>Moving</b>", "From and to, home size, floor and lift, packing help, date"),
    ("<b>Appliance repair</b>", "Appliance, brand, fault, age, photos of the label"),
], hl=-1)}
<p>Ask only the questions you'd use to price the job. Everything else can wait for the visit. Multiple choice answers are easier for customers and easier to plug into a calculator field than free text.</p>
<h2>Instant estimates with calculator fields</h2>
<p>Calculator fields work out a price as people answer: a base price for the job, plus an amount per room or square metre, plus extras such as oven cleaning or a weekend slot. Show the result as a range, such as "$180 to $220", and say it'll be confirmed on the day or after a visit. Customers who see a fair estimate straight away are much more likely to book than those who have to wait for a callback. If the job is too complex to price online, the form can skip the estimate and offer a free survey visit instead.</p>
<h2>Book and take a deposit in the same form</h2>
<p>Once the customer is happy with the estimate, let them book. Booking types and team hosts let you offer slots by crew or technician, and Google Calendar sync (from Starter) keeps everyone's schedule current. Add a payment question to take a deposit through Stripe, Razorpay with UPI, or PayPal, with a 0% Haikuform fee. Pay-later links let you send the balance after the job, and coupons help with seasonal offers.</p>
{route}
<h2>Fewer wasted trips</h2>
<p>A wasted trip costs fuel, time and a slot you could have filled. Quote forms reduce them by asking for access details (parking, gate codes, pets, stairs), confirming the address and collecting photos before anyone sets off. Restrict by country, email and phone validation, and duplicate blocking keep fake and repeat requests out. For areas you don't cover, ask for the postcode first and end the form politely with a message for postcodes outside your area.</p>
{funnel}
<h2>Respond while the customer is still deciding</h2>
<p>People asking for home service quotes often contact two or three businesses at once. The first to reply with a clear price usually wins. Send every request to your phone through Slack or Microsoft Teams alerts or email notifications, and send the customer an instant confirmation that repeats what they asked for and says when you'll be in touch. Status, assignee and comments in the responses table let your office track each lead from new to quoted to booked.</p>
<h2>Busy seasons and emergency jobs</h2>
<p>Demand for many home services jumps with the weather: air conditioning in summer, heating and gutters in autumn, pest control after the rains. Before a busy season, open a seasonal form on a set date with a launch offer, and use per-option limits on booking slots so you don't take more jobs than your crews can handle. For emergency work, add an "Is this urgent?" question at the start that sends urgent requests straight to the on-call technician through a Slack or Microsoft Teams alert and shows the caller your emergency number on the ending page. Non-urgent jobs can follow the normal quote path.</p>
<h2>Feedback, reviews and repeat work</h2>
<p>After each job, send a short feedback form. Ask for a rating, what went well and anything that could be better, and use logic to send happy customers to your review page. Add "Would you like a reminder when your next service is due?" for repeat work such as cleaning, pest control, gutter clearing or boiler servicing. Recurring surveys can check in with regular customers on a schedule.</p>
<h2>On-site forms for your team</h2>
<p>Forms aren't only for customers. Technicians can fill in a job completion form on their phone: what was done, parts used, photos before and after, and the customer's signature. The Haikuform mobile app works offline, which helps in basements and new builds with no signal. Approval steps can send completion forms to the office before an invoice goes out, and safety checklists before work starts keep a record for insurers.</p>
<h2>Track which ads bring jobs</h2>
<p>Many home service businesses spend on Google and social ads. Hidden fields capture the source, campaign and keyword with every request, so you can see which ads bring booked jobs, not just enquiries. A/B tests on Pro let you compare two versions of a quote form, such as with and without an instant estimate. Our <a href="/lead-generation-form-template">lead generation form templates</a> include multi-step funnels built for ad traffic.</p>
<h2>Plans for home service businesses</h2>
<p>A sole trader can run quote forms, bookings and payments on Free. Starter adds Google Calendar sync, your own domain, no badge, three seats and HubSpot. Pro suits growing teams with ten seats, Zoho CRM, Pipedrive or Salesforce, A/B tests and AI lead scores. Business adds unlimited seats for larger companies with many crews.</p>
{HK_PLANS}
<h2>Get started</h2>
{ol(["<b>Pick the quote template</b> for your trade above.",
     "<b>List your services</b> and the questions that decide price.",
     "<b>Add a calculator field</b> to show an estimate, or a booking question for a survey visit.",
     "<b>Add a deposit</b> if you take one.",
     "<b>Connect your calendar and alerts</b> so jobs reach the right crew.",
     "<b>Put the form everywhere</b>: your website, Google Business Profile, ads and a QR code on your van."])}'''
    faq = [("What should a home service quote form ask?", "The type of job, size or scope, location, access details, timing and photos, then contact details. Use logic so each service asks its own pricing questions."),
           ("Can the form show an instant price?", "Yes. Calculator fields work out an estimate from the customer's answers. Show it as a range and confirm the final price on the day or after a visit."),
           ("Can customers book and pay a deposit online?", "Yes. Add a booking question and a payment question. Haikuform takes payments through Stripe, Razorpay with UPI and PayPal on every plan, with a 0% Haikuform fee."),
           ("Can customers upload photos of the job?", "Yes. File upload with the phone camera lets customers attach photos or short videos to their request."),
           ("Can my technicians use forms on site without signal?", "Yes. The Haikuform mobile app works offline and sends answers when the phone is back online.")]
    xpage("/industries/home-services", ("Industries", "/industries"), "Forms for home services: quotes with photos, instant estimates and bookings | Haikuform",
          "Haikuform for cleaners, plumbers, electricians, movers, pest control and other home services: quote forms with photos, instant estimates, bookings with deposits and on-site job forms.",
          "Forms for home service businesses", "Quote forms that collect photos and give instant estimates, then let customers book and pay a deposit in the same form.",
          "Home service businesses use forms for quote requests with photos and addresses, instant estimates with calculator fields, bookings with deposits, on-site job completion forms and after-visit feedback. Haikuform has all of these, with payments on every plan at a 0% Haikuform fee.",
          body, faq, "Industries", related=["/industries/salons-spas", "/lead-generation-form-template", ("/guides/quote-request-form", "Quote request forms", "Questions and pricing logic for quote forms."), ("/guides/booking-form", "Booking forms", "How to take bookings and payments in one form.")])
