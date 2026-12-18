from common import *
B = "/templates/bookings/"

def build():
    dep = scene_phone_custom([
        q(1, "Which treatment would you like?", opts("Haircut", "Colour", "Cut and colour", pick=2)),
        q(2, "Pick a time", opts("Sat 10:00", "Sat 11:30", "Sat 14:00", pick=1)),
        q(3, "Pay a ₹500 deposit to confirm", opts("UPI", "Card", pick=0)),
        done("You're booked for Saturday at 11:30", "Your ₹500 deposit is paid. See you then."),
    ], "A salon booking form on a phone: pick a treatment, pick a time, pay a deposit by UPI, booking confirmed",
       "Treatment, time and deposit in one booking form.")
    tpl = table(["Business", "What the form asks", "Template"], [
        ("Salon", "Service, stylist, time, contact details", f'<a href="{B}salon-appointment-booking-form">Salon appointment</a>'),
        ("Spa and massage", "Treatment, length, pressure preference, time", f'<a href="{B}spa-massage-appointment-booking-form">Spa and massage</a>'),
        ("Clinic", "Reason for visit, new or existing patient, time", f'<a href="{B}clinic-doctor-appointment-booking-form">Clinic appointment</a>'),
        ("Consultant", "Topic, call length, time, payment", f'<a href="{B}paid-consultation-booking-form">Paid consultation</a>'),
        ("Coach", "Goals, time for a discovery call", f'<a href="{B}coaching-discovery-call-booking-form">Coaching discovery call</a>'),
        ("Tutor", "Subject, level, time, online or in person", f'<a href="{B}tutoring-session-booking-form">Tutoring session</a>'),
        ("Fitness studio", "Class, date, first visit or member", f'<a href="{B}free-trial-class-booking-form">Free trial class</a>'),
        ("Photographer", "Shoot type, date, location, hours", f'<a href="{B}photography-session-booking-form">Photography session</a>'),
        ("Car service", "Vehicle, service, drop-off time", f'<a href="{B}car-service-appointment-booking-form">Car service</a>'),
        ("Pet grooming", "Pet, breed and size, service, time", f'<a href="{B}pet-grooming-appointment-form">Pet grooming</a>'),
        ("Home visits", "Address, service, time window", f'<a href="{B}home-visit-service-booking-form">Home visit</a>'),
        ("Venue or room hire", "Date, hours, guests, purpose", f'<a href="{B}venue-hall-hire-booking-form">Venue hire</a>'),
        ("Music or driving lessons", "Level, lesson length, time", f'<a href="{B}music-lesson-booking-form">Music lesson</a>'),
    ], hl=-1, caption="Free Haikuform booking templates. Each one works on the Free plan.")
    cmp = table(["", "Booking form", "Scheduling tool"], [
        ("Main job", "Collect details, then a time", "Offer times, with a few questions"),
        ("Questions before booking", "As many as you need, with logic", "Usually a few"),
        ("Payments or deposits", "Often built in", "Often built in"),
        ("Team rotas and round-robin", "Limited", "Usually strong"),
        ("Same tool for other forms", "Yes", "No"),
        ("Examples", "Haikuform, Jotform", "Calendly, Cal.com, Acuity"),
    ], hl=-1)

    body = f'''
<h2>What is a booking form?</h2>
<p>A booking form lets customers request or book an appointment, a class, a table, a room or a service online. A simple one collects contact details and a preferred time. A better one checks your real availability, shows only free slots, takes a deposit if you need one and sends a confirmation straight away, so the booking is done without any back-and-forth messages.</p>
<p>Booking forms replace phone tag and "what time works for you?" emails. For small businesses, they also work while you sleep: customers book at 11pm, and the appointment is on your calendar in the morning.</p>

<h2>Booking form or scheduling tool?</h2>
<p>There are two main ways to take bookings online, and the difference is where the emphasis lies.</p>
{cmp}
<p>Choose a booking form when you need to know something before the appointment, such as the service, the vehicle, the pet or the reason for a visit, or when the booking is part of a bigger form like a quote or an application. Choose a dedicated scheduling tool when you have a large team with rotas and the questions are simple. Some businesses use both: a form to qualify, then a scheduler link for qualified people.</p>

<h2>What to ask on a booking form</h2>
{ol(["<b>What they're booking</b>: the service, class or room, as a choice.",
     "<b>Details that change the appointment</b>, such as length, number of people or the size of the job.",
     "<b>The time</b>: a booking question that shows free slots, or a preferred day and time if you confirm by hand.",
     "<b>Name, email and phone</b>, so you can confirm and remind.",
     "<b>New or returning customer</b>, if you treat them differently.",
     "<b>Anything you need to prepare</b>, such as allergies for a salon or access notes for a home visit.",
     "<b>Payment or deposit</b>, if you charge up front.",
     "<b>Cancellation policy</b>, shown before they confirm."])}
{figure(dep)}

<h2>Booking form templates</h2>
<p>Start from a template made for your kind of business, then change the services, times and questions.</p>
{tpl}

<h2>Avoiding double bookings</h2>
<p>A booking form is only reliable if it knows when you're busy. Connect it to the calendar you actually use, so booked slots disappear for other customers and your own events block time on the form. In Haikuform, booking questions are on every plan, and Google Calendar sync, which keeps the form and your calendar in step both ways, starts on Starter. If you don't connect a calendar, treat bookings as requests and confirm each one by hand.</p>
<p>For classes and group sessions, set how many places each slot has. Haikuform's per-option limits close a slot or class automatically when it's full.</p>

<h2>Taking deposits and payments</h2>
<p>No-shows cost appointment businesses real money. Asking for a deposit or full payment when people book is the most direct way to reduce them, because people who've paid are more likely to turn up or reschedule properly.</p>
{ul(["<b>Full payment</b> suits fixed-price services like classes, consultations and lessons.",
     "<b>A deposit</b> suits longer or variable services, such as a colour treatment or a photo shoot.",
     "<b>No payment, but a clear policy</b>, suits businesses where most customers are regulars."])}
<p>Haikuform takes payments in the same form through Stripe, Razorpay (including UPI) and PayPal on every plan, with no Haikuform fee. Your payment provider's fees still apply. See <a href="/help/collect-payments">how to collect payments</a>.</p>

<h2>Confirmations, reminders and changes</h2>
<h3>Confirmations</h3>
<p>Send a confirmation email straight away with the service, date, time, address or joining link, and what to bring. Add the appointment to the customer's calendar with an invite where you can.</p>
<h3>Reminders</h3>
<p>A reminder a day before cuts no-shows. If your form builder doesn't send reminders, calendar invites carry their own reminders, and many booking businesses add a short text or WhatsApp message the day before.</p>
<h3>Cancelling and rescheduling</h3>
<p>Make changes easy, or people simply don't turn up. Link to a reschedule or cancellation form in every confirmation. Haikuform has free <a href="{B}appointment-reschedule-request-form">reschedule request</a> and <a href="{B}appointment-cancellation-form">cancellation</a> templates.</p>


<h2>A complete example: a salon booking form</h2>
<p>Here's a full salon booking form, question by question. Logic hides questions that don't apply, so a quick trim takes under a minute to book.</p>
{table(["#", "Question", "Type"], [
  ("1", "What would you like to book?", "Choice: haircut, colour, cut and colour, blow-dry, treatment"),
  ("2", "Do you have a preferred stylist?", "Choice, with \"No preference\""),
  ("3", "How long is your hair? (colour only)", "Choice: short, medium, long"),
  ("4", "Have you had a patch test with us in the last six months? (colour only)", "Yes or no"),
  ("5", "Pick a time", "Booking, slot length set by the service"),
  ("6", "Your name, email and phone", "Contact"),
  ("7", "Is this your first visit?", "Yes or no"),
  ("8", "Anything we should know?", "Long text, optional"),
  ("9", "Deposit (colour only)", "Payment, ₹500 or your amount"),
], hl=-1, caption="An example salon booking form. Colour bookings see a patch test question and a deposit; cuts skip both.")}

<p>Our page on <a href="/industries/salons-spas">forms for salons and spas</a> covers the other forms a salon uses beside the booking form, such as consultation and feedback forms.</p>

<h2>Writing your booking policies</h2>
<p>Clear policies, shown before people confirm, prevent most arguments later. Keep them short and put them right above the last button:</p>
{ul(["<b>Cancellation window:</b> how much notice you need, such as 24 hours, and what happens to a deposit if someone cancels later.",
     "<b>Late arrivals:</b> how late someone can be before the appointment is shortened or cancelled.",
     "<b>No-shows:</b> whether the deposit is kept, and whether future bookings need full payment.",
     "<b>Refunds:</b> when and how you refund, and how long it takes.",
     "<b>Rescheduling:</b> how to change a booking, with a link to the reschedule form."])}

<h2>Where to share your booking form</h2>
<p>A booking form works best when it's one tap away wherever customers find you:</p>
{ul(["Your <b>Google Business Profile</b>, as the booking or appointment link.",
     "Your <b>Instagram bio</b> and <b>Facebook page</b> button.",
     "<b>WhatsApp Business</b> quick replies, so you can send the link in one tap.",
     "A <b>QR code</b> at your front desk, on receipts and on flyers.",
     "Your <b>website</b>, embedded on the services page and as a \"Book now\" button in the header.",
     "Your <b>email signature</b>."])}
<p>Haikuform gives every form a link and a QR code, and forms embed inline, as a popup, slide-in, side tab or button. See <a href="/help/share-a-form">how to share a form</a>.</p>

<h2>Measuring your booking form</h2>
<p>Three numbers show whether your booking form is working: how many people who open it complete a booking, how many bookings turn into attended appointments, and how many slots stay empty each week. If people start but don't finish, look at where they stop; a long list of questions before the time slot, or a deposit that comes as a surprise, are common causes. If no-shows are high, try reminders and a small deposit before anything else.</p>

<h2>How to build a booking form in Haikuform</h2>
{ol(["Pick a booking template, or start a blank form.",
     "Add a <b>booking question</b> and set your available days, hours and slot length.",
     "Connect Google Calendar (Starter and above) so busy times are blocked and new bookings appear on your calendar.",
     "Add a <b>payment question</b> for a deposit or full price, if you charge.",
     "Use logic to ask service-specific questions, such as hair length for a colour or the vehicle for a car service.",
     "Write the confirmation email and the thank-you screen.",
     "Share the link, add it to your Google Business Profile and Instagram bio, and embed it on your website."])}
{figure(scene_phone("booking", "Picking a time inside a Haikuform form, then confirming."))}
<p>Read <a href="/help/take-bookings">how booking questions work</a> in our help centre.</p>

<h2>Booking form tips by business</h2>
<h3>Salons and spas</h3>
<p>Ask the treatment first, because it sets the slot length. Ask about product sensitivities for new clients, and take a deposit for long treatments.</p>
<h3>Clinics and therapists</h3>
<p>Keep health questions to what you need before the visit, explain why you ask, and say clearly that the form isn't for emergencies. Check the privacy rules that apply to health details where you work.</p>
<h3>Consultants and coaches</h3>
<p>Ask two or three questions about the topic before the slot, so you arrive prepared. Charge for paid sessions at booking.</p>
<h3>Home services</h3>
<p>Offer time windows rather than exact times, ask for the address and access notes, and allow a photo upload so you bring the right tools.</p>
<h3>Classes and studios</h3>
<p>Limit places per class, ask whether it's someone's first visit, and offer a free trial class as a booking form of its own.</p>


<p>For more on two of these, see our pages on <a href="/industries/home-services">forms for home service businesses</a> and <a href="/industries/coaches">forms for coaches</a>.</p>

<h2>Booking for a team of several people</h2>
<p>When more than one person takes appointments, the booking form needs to know whose time it's offering. The simplest setup is a choice question for the staff member, with logic showing that person's slots. If customers don't mind who they see, offer "No preference" and show the earliest free slots. Larger teams with shared rotas, holidays and round-robin assignment often use a dedicated scheduling tool for the times, with a form in front of it for the questions.</p>

<h2>Appointments, classes and events</h2>
<p>These three look similar but need slightly different forms. An appointment is one person, one slot, often with a choice of staff. A class is many people in the same slot, so the form needs a place limit and often a waitlist. An event is usually a single date with tickets or registrations, which is closer to an event registration form than a booking form. Pick the template that matches, because the questions and limits differ. Our <a href="/event-registration">event registration page</a> covers the third case.</p>

<h2>Make booking easy for everyone</h2>
<p>Some customers use screen readers, keyboards or zoomed-in screens. Make sure time slots are buttons or choices with clear labels, not just coloured boxes; dates are written out in words; and the confirmation repeats the booking in text. Offer another way to book, such as a phone number, for anyone who can't use the form.</p>

<h2>Time zones and online appointments</h2>
<p>If customers book online sessions from other countries, show slots in the customer's own time zone and put the time zone in every confirmation. Booking tools that read the visitor's device time zone avoid most mistakes.</p>
'''
    faq = [
     ("What is an online booking form?", "A form that lets customers book an appointment, class, room or service online, usually by choosing a free time slot, entering their details and sometimes paying a deposit."),
     ("How do I make a booking form for free?", "Start from a free booking template, add a booking question with your available times and share the link. Haikuform's booking question works on the Free plan; Google Calendar sync starts on Starter."),
     ("Can a booking form take a deposit?", "Yes. Add a payment question for the deposit. Haikuform supports Stripe, Razorpay (including UPI) and PayPal on every plan with no Haikuform fee."),
     ("How do I stop double bookings?", "Connect the form to your calendar so booked and busy times disappear from the form. Without a calendar link, confirm each booking by hand."),
     ("Booking form or Calendly?", "Use a booking form when you need several questions before the appointment or a deposit in the same flow. Use a scheduling tool like Calendly for team rotas with simple questions."),
     ("Can people reschedule or cancel?", "Yes. Link a reschedule or cancellation form in every confirmation email. Haikuform has free templates for both."),
    ]
    pillar("booking-form", "Booking form templates: appointments, deposits and no double bookings | Haikuform",
      "How to build an online booking form that fills your calendar: what to ask, avoiding double bookings, taking deposits, confirmations and free templates by business.",
      "Booking and appointment forms that fill your calendar", "What to ask, how to stop double bookings, when to take a deposit and free templates for salons, clinics, coaches, tutors and more.",
      "A good booking form asks what's being booked, shows only free time slots, collects contact details, takes a deposit where no-shows are costly and sends an instant confirmation with a way to reschedule. Connect it to your calendar to avoid double bookings. Haikuform's booking question works on every plan, with Google Calendar sync from Starter.",
      body, faq, kind="Guide", related=("client-intake-questionnaire", "quote-request-form", "contact-form-template", "lead-generation-form-examples"),
      lede_scene=figure(scene_build("Salon booking", "Which service would you like?", ("Haircut", "Colour", "Blow-dry"), cap="Building a booking form in Haikuform.")))
