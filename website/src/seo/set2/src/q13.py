from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "Which service would you like?", opts("Haircut and blow-dry", "Colour", "Facial", "Massage, 60 minutes", pick=1)),
        q(2, "Who would you like to see?", opts("Any stylist", "Meera", "Anil", pick=1)),
        q(3, "Pick a time on Saturday", opts("10:00 am", "11:30 am", "2:00 pm", pick=1)),
        done("You're booked, Kavya.", "Saturday at 11:30 am with Meera. A ₹500 deposit holds your slot."),
    ], "A salon booking form on a phone: service, stylist, time, then a confirmation with a deposit", "A salon booking: service, stylist and time in three taps, with a small deposit to cut no-shows."))
    bars = figure(scene_checklist("After each visit", ["Client gets a thank-you and a 3-question feedback form", "Rating of 4 or 5: link to your review page", "Rating of 3 or lower: a short note goes to the manager", "Answers add to each team member's feedback report", "Client is invited to book their next visit"],
        "A checklist of what happens automatically after a salon visit"))
    route = figure(scene_route("New booking: Colour with Meera", [("Client", "Kavya Rao"), ("When", "Sat 11:30 am"), ("Deposit", "₹500 paid"), ("Patch test", "Done, 4 Dec")],
        [("calendar", "Google Calendar", "Meera's diary"), ("mail", "Email", "Confirmation and reminder"), ("grid", "Google Sheets", "Client list")],
        cap="A paid booking lands in the stylist's calendar and the client gets a confirmation and a reminder."))
    uses = table(["Job", "Form", "Template"], [
        ("<b>Take bookings</b>", "Appointment booking with services and staff", tl("bookings/salon-appointment-booking-form", "Salon appointment booking")),
        ("<b>Spa and massage</b>", "Treatment booking with health questions", tl("bookings/spa-massage-appointment-booking-form", "Spa and massage booking")),
        ("<b>Bridal and events</b>", "Enquiry and booking for big days", tl("bookings/bridal-makeup-artist-booking-form", "Bridal makeup booking")),
        ("<b>New clients</b>", "Client intake and consultation", tl("hospitality-retail/salon-spa-client-intake-form", "Salon and spa client intake")),
        ("<b>Consent</b>", "Treatment consent and patch tests", tl("health-wellness/treatment-consent-form", "Treatment consent form")),
        ("<b>Changes</b>", "Cancel or reschedule", tl("bookings/appointment-reschedule-request-form", "Reschedule request")),
        ("<b>Feedback</b>", "After-visit feedback and reviews", tl("customer-feedback/salon-spa-feedback-form", "Salon and spa feedback")),
        ("<b>Skincare advice</b>", "A quiz that recommends products or treatments", tl("personality-quizzes/skincare-routine-quiz", "Skincare routine quiz")),
    ], hl=-1)
    body = f'''<h2>Forms that run a salon or spa</h2>
<p>Salons, spas, barbers, nail studios and beauty clinics take bookings all day, often by phone and message, while their hands are busy with clients. Online forms take that load off. A client can book at midnight, fill in their consultation before they arrive and leave a review after, without anyone at the desk typing it in. Haikuform gives you booking, payments, intake and feedback in one place, on your own brand.</p>
{uses}
<h2>Online booking with deposits</h2>
<p>Haikuform's booking questions let clients choose a service, a team member and a time, using booking types and team hosts. From Starter, Google Calendar sync keeps each person's diary up to date and sends reminders. Add a payment question to take a deposit or full payment through Stripe, Razorpay with UPI, or PayPal, with a 0% Haikuform fee. Deposits are one of the simplest ways to reduce no-shows, especially for long treatments such as colour or a full spa package.</p>
{phone}
<p>Show each service's price and length on the form, use logic so a colour booking asks about patch tests and a massage asks about pressure and health, and limit each slot with per-option limits for classes or group treatments.</p>
{route}
<h2>Set up online booking in six steps</h2>
{ol(["<b>Start from the salon appointment template</b> and add your services with prices and lengths.",
     "<b>Add your team</b> as booking hosts, each with their own working hours.",
     "<b>Connect Google Calendar</b> (from Starter) so bookings appear in each person's diary.",
     "<b>Add a deposit</b> with a payment question, and write your cancellation policy above it.",
     "<b>Add the consultation questions</b> for new clients, shown only to people who say it's their first visit.",
     "<b>Share the link</b> on your website, Instagram bio, Google Business Profile and a QR code at reception."])}
<h2>Consultation and intake before the visit</h2>
<p>A new client consultation form tells your team what they need before the client sits down: hair or skin type, previous treatments, allergies and sensitivities, products they use, and what they'd like done. With photo upload using the phone camera, clients can share a reference picture or a photo of their current hair. Your stylist or therapist reads it beforehand, so the appointment starts with ideas, not questions.</p>
<p>For returning clients, a shorter "Anything changed since your last visit?" form keeps records current. Default values and prefill can fill in what you already know from a link in your booking confirmation.</p>
<h2>Questions for a new client consultation</h2>
{ul(["What would you like done today, and is there a look you love? (photo upload)",
     "Have you had any treatments in the last three months, such as colour, relaxing or peels?",
     "Do you have any allergies or sensitivities we should know about?",
     "Are you taking any medication that affects your skin or hair? (only if the treatment needs it)",
     "Which products do you use at home?",
     "How much time do you spend styling each day?",
     "How did you hear about us?"])}
<p>Keep the health questions to what the treatment needs, and use logic so a haircut client doesn't see questions meant for a chemical peel. Short, friendly wording matters: "Anything we should be careful about?" gets more honest answers than a long medical list.</p>
<h2>Consent forms and patch tests</h2>
<p>Treatments such as colour, lash and brow tints, chemical peels and waxing often need a consent form and a record of a patch test. Haikuform's consent templates include the questions most salons use, a checkbox to confirm the client has read your aftercare and policies, and a signature question. Keep a copy of each signed form with the client's record, and set a reminder to repeat patch tests on your own schedule. Your insurer or local rules decide exactly what you need, so check with them and adapt the template.</p>
<p>Health and allergy answers are sensitive. Ask only what the treatment needs, limit who can see responses with roles and permissions, and use encrypted forms for extra protection.</p>
<h2>Reschedules and cancellations</h2>
<p>A short reschedule or cancellation form lets clients change plans without a phone call, and gives you a record of when they did it, which helps with any late-cancellation policy. Put your policy at the top of the form in plain words, such as "Changes up to 24 hours before your appointment are free."</p>
<h2>Feedback and reviews</h2>
<p>Send a short feedback form after each visit, by email or a QR code at the till. Ask for a rating, what they loved and anything you could do better. Use logic to send happy clients to your review page, such as Google, and send others to a short "Tell us more" question that reaches the manager. Over time, the answers show which services and team members delight clients, and where training would help. Our <a href="/tools/nps-calculator">NPS calculator</a> and <a href="/tools/csat-calculator">CSAT calculator</a> help you track the results.</p>
{bars}
<h2>Sell more without being pushy</h2>
<p>A skincare or hair quiz on your website recommends the right treatment or product from a few questions, and collects the visitor's email for follow-up. Loyalty sign-up forms, gift voucher enquiries and bridal enquiries all work the same way: a few quick questions, then a clear next step. For weddings and events, ask for the date, number of people and services, then offer a trial booking.</p>
<h2>More than one location</h2>
<p>Salon groups and franchises can use one booking form for every branch, with the branch as the first question and logic that shows only that branch's team and times. Each booking can notify the right front desk by email or in Microsoft Teams or Slack. Saved views in the responses table let each branch manager see their own bookings and feedback, and cross-tabs on Pro compare satisfaction across branches and services. If one branch's scores drop, you'll see it in weeks rather than months.</p>
<h2>Staff and training forms</h2>
<p>Forms help behind the scenes too. Use a job application form with portfolio uploads when you hire, a training feedback form after product training, and a quick daily checklist for opening and closing. Many salons also run a short quiz after training on a new colour range, using quiz scoring and answer review to check what's been learned.</p>
<h2>Look like your salon</h2>
<p>Pick one of 66 themes or set your own colours, logo and fonts. From Starter, remove the Haikuform badge and use your own domain. Embed the booking form on your website, link it from your Instagram bio, or print a QR code for the reception desk and mirrors.</p>
<h2>Plans for salons and spas</h2>
<p>A small salon can start on Free with unlimited forms, bookings and payments. Starter adds Google Calendar sync, your own domain, no badge and three seats. Pro suits busier salons and small chains with up to ten seats, AI insights on feedback and Zoho CRM or Pipedrive. Business adds unlimited seats and data retention rules for groups with many locations.</p>
{HK_PLANS}'''
    faq = [("Can clients book and pay a deposit online?", "Yes. Add a booking question and a payment question to the same form. Haikuform takes payments through Stripe, Razorpay with UPI and PayPal on every plan, with a 0% Haikuform fee."),
           ("Can clients choose their stylist or therapist?", "Yes. Booking types and team hosts let clients pick a service and a team member, and Google Calendar sync (from Starter) keeps each diary up to date."),
           ("Do you have salon consent form templates?", "Yes. The treatment consent form and salon client intake templates include allergy, patch test, aftercare and signature questions you can adapt to your services and your insurer's rules."),
           ("How do I get more reviews?", "Send a short feedback form after each visit and use logic to send happy clients to your review page, while other answers go to the manager."),
           ("Does Haikuform send appointment reminders?", "Yes. Google Calendar sync and reminders are available from Starter, and every booking can send a confirmation email.")]
    xpage("/industries/salons-spas", ("Industries", "/industries"), "Forms for salons and spas: bookings, deposits, consultations and consent | Haikuform",
          "Haikuform for salons, spas and beauty studios: online booking with deposits, consultation and consent forms, reschedules, feedback and review requests.",
          "Forms for salons and spas", "Online booking with deposits, consultation and consent forms, and feedback that turns into reviews, all on your own brand.",
          "Salons and spas use forms for online bookings with deposits, new client consultations, treatment consent and patch tests, reschedules, and feedback that leads happy clients to leave reviews. Haikuform has booking, payments and file uploads on every plan, with Google Calendar sync from Starter.",
          body, faq, "Industries", related=["/industries/home-services", "/tools/csat-calculator", ("/guides/booking-form", "Booking forms", "How to take bookings and payments in one form."), ("/industries/hospitality", "Hospitality", "Forms for hotels, restaurants and venues.")])
