from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "What would you most like to change in the next 90 days?", opts("Grow my business", "Lead my team better", "Find a new direction", pick=1)),
        q(2, "How ready are you to invest in coaching now?", opts("Ready to start", "In the next few months", "Just exploring", pick=0)),
        q(3, "What have you already tried?", field("Two leadership courses and a mentor at work")),
        done("Thanks, Jordan. Let's talk.", "Pick a time for a free 30-minute call on the next screen."),
    ], "A coaching application on a phone: goal, readiness, what they've tried, then a booking offer", "A coaching application: three questions sort ready clients from browsers, and ready clients book a call straight away."))
    journey = figure(scene_checklist("A client's journey in Haikuform", ["Takes your free quiz and gets a result", "Applies and books a discovery call", "Pays for a package in the same form", "Fills in an intake before session one", "Sends a weekly check-in", "Leaves feedback and a testimonial"],
        "A checklist of a coaching client's journey from quiz to testimonial"))
    checkin = figure(scene_bars("Weekly check-in: energy this week (1 to 10)", [("Week 1", 4, "4", False), ("Week 2", 5, "5", False), ("Week 3", 7, "7", True), ("Week 4", 8, "8", True)],
        "Bar chart of a client's weekly energy score rising over four weeks", note="Recurring check-ins let you see progress between sessions."))
    uses = table(["Stage", "Form", "Template"], [
        ("<b>Attract</b>", "A free quiz or assessment", tl("personality-quizzes/leadership-style-quiz", "Leadership style quiz")),
        ("<b>Qualify</b>", "A client application", tl("lead-generation/coaching-client-application-form", "Coaching client application")),
        ("<b>Book</b>", "A discovery call booking", tl("bookings/coaching-discovery-call-booking-form", "Coaching discovery call")),
        ("<b>Get paid</b>", "A paid session or package booking", tl("bookings/paid-consultation-booking-form", "Paid consultation booking")),
        ("<b>Start well</b>", "An intake questionnaire", tl("health-wellness/nutrition-coaching-intake-form", "Nutrition coaching intake")),
        ("<b>Keep going</b>", "Weekly check-ins and progress surveys", tl("employee-engagement/weekly-pulse-check-survey", "Weekly pulse check")),
        ("<b>Grow</b>", "Feedback and testimonials", tl("customer-feedback/customer-testimonial-request-form", "Testimonial request")),
    ], hl=-1)
    body = f'''<h2>Forms for every stage of a coaching business</h2>
<p>A coaching business runs on conversations, but most of the admin around them is forms: someone takes your quiz, applies, books a call, pays, fills in an intake, checks in each week and, if it went well, writes a testimonial. Whether you coach executives, small business owners, athletes or people changing careers, Haikuform lets you build all of these in one place, on your own brand, with payments and bookings built in.</p>
{uses}
{journey}
<h2>Use a quiz to start the conversation</h2>
<p>A short quiz is one of the best ways for a coach to meet new people. "What's your leadership style?" or "Is your business ready to scale?" gives the visitor a useful result and gives you their answers, email and a reason to follow up. Haikuform's personality outcomes and quiz scoring let each result show different advice and a different next step, such as a free guide for early-stage readers or an application link for people who scored as ready.</p>
<h2>Applications that sort ready clients from browsers</h2>
<p>If you sell high-value packages, an application works better than a contact form. It shows you take clients seriously, and it saves you from discovery calls with people who aren't ready. Ask about their goal, what they've already tried, their timeline and how ready they are to invest. Give answers points, and use the score to decide what each person sees at the end.</p>
{phone}
<p>Qualified applicants can book a discovery call inside the form, with your availability from Google Calendar (from Starter). Others get a thank-you page with something helpful, such as a free workshop or a guide, so nobody leaves empty-handed. Our <a href="/guides/lead-qualification-questions">lead qualification questions</a> guide has more ideas.</p>
<h2>Questions for a coaching application</h2>
{ul(["What would you most like to change in the next 90 days?",
     "Why is now the right time to work on it?",
     "What have you already tried, and what happened?",
     "What would success look like for you in six months?",
     "How much time each week can you give to this work?",
     "Which investment range are you comfortable with? (offer ranges, not an exact figure)",
     "How did you hear about me?"])}
<p>Keep it to seven or eight questions. The aim is to learn enough for a good discovery call, not to make people prove themselves. Multiple choice works well for timing and investment; open questions work best for goals and what they've tried.</p>
<h2>Forms by coaching niche</h2>
{table(["Niche", "Forms that matter most"], [
    ("<b>Executive and leadership</b>", "Application, 360 feedback for the client's team, progress surveys"),
    ("<b>Business coaching</b>", "Readiness quiz, application, monthly goal check-ins"),
    ("<b>Career coaching</b>", "Career path quiz, intake with CV upload, interview prep check-ins"),
    ("<b>Health and fitness</b>", "Readiness questionnaire, consent, weekly check-ins with measurements"),
    ("<b>Life coaching</b>", "Values or habits quiz, intake, reflection check-ins"),
    ("<b>Group and cohort programmes</b>", "Registration with payment, pre-programme survey, feedback"),
], hl=-1)}
<p>Executive coaches can run a <a href="/360-feedback-form">360 feedback form</a> for a client's colleagues at the start and end of an engagement, which gives both of you a clear measure of change.</p>
<h2>Take payment when they say yes</h2>
<p>Haikuform takes payments through Stripe, Razorpay with UPI, and PayPal on every plan, with a 0% Haikuform fee. Sell a single paid session, a package of sessions or a deposit for a programme. Coupons let you offer a launch price or a discount for returning clients. Pay-later links help when a client wants to decide after the call. Recurring payments for monthly memberships are planned after launch.</p>
<h2>Intake questionnaires that make session one count</h2>
<p>A good intake questionnaire means you start the first session already knowing your client's goals, history and what success looks like. Ask about current situation, goals, obstacles, what they've tried, how they like to be supported and how they'll measure progress. Save and resume lets clients take their time with thoughtful answers. Answer piping puts the client's own words into later questions, such as "You said your biggest goal is leading your team better. What would that look like in six months?"</p>
<p>For health, fitness and nutrition coaching, add a health and readiness questionnaire and a consent form. Our <a href="/templates/health-wellness/exercise-readiness-questionnaire-form">exercise readiness questionnaire</a> and <a href="/templates/health-wellness/treatment-consent-form">consent form</a> templates are good starting points. Keep sensitive data to what you need and follow the rules where you work. Haikuform's encrypted forms add protection for sensitive answers; Haikuform is not set up for HIPAA, so US health professionals who need it should check before collecting health records.</p>
<h2>Check-ins between sessions</h2>
<p>Progress happens between sessions. A two-minute weekly check-in asks how the week went, what they did toward their goal, what got in the way and how they feel, on a 1 to 10 scale. Recurring surveys send it automatically on the day you choose. Over a few weeks, the scores show progress you can talk about in your next session, and they keep clients engaged when life gets busy.</p>
{checkin}
<h2>Testimonials and referrals</h2>
<p>At the end of a programme, ask for feedback first, then for a testimonial from clients who were happy. A short form with a rating, "What changed for you?" and permission to use their words gives you social proof you can put on your website. Ask "Who else do you know who'd benefit?" on the same form to start referrals. Video answers let clients record a short testimonial from their phone.</p>
<h2>Group programmes and workshops</h2>
<p>For group coaching, cohorts and workshops, use a registration form with payment and per-option limits on each date, so sessions close when they're full. Send a pre-workshop survey to tailor the content, and a feedback form after. Our <a href="/templates/events/paid-workshop-registration-form">paid workshop registration</a> template has the basics.</p>
<h2>Your brand, not ours</h2>
<p>Coaching is personal, and your forms should look like you. Choose from 66 themes or build your own with your colours and any of 1,959 fonts. From Starter, remove the Haikuform badge and publish forms on your own domain, such as apply.yourname.com. Embed forms on your site inline, as a popup or slide-in, or link to them from your social bio with a short link or QR code.</p>
<h2>Which plan suits a coach</h2>
<p>Most solo coaches start on Free, which includes unlimited forms, quizzes, payments and bookings, and move to Starter for their own domain, no badge and Google Calendar sync. Coaching businesses with a team or a sales process often choose Pro for HubSpot plus Salesforce or Pipedrive, A/B tests and AI lead scores. Coaches who build funnels for other coaches can use the Agency plan.</p>
{HK_PLANS}
<h2>Get started in an afternoon</h2>
{ol(["<b>Build your application</b> from the coaching client application template.",
     "<b>Add a booking question</b> for discovery calls and connect your calendar.",
     "<b>Create a paid session form</b> for clients who are ready to start.",
     "<b>Write your intake questionnaire</b> and send it automatically after payment.",
     "<b>Set up a weekly check-in</b> as a recurring survey.",
     "<b>Add a quiz</b> to your website when you're ready to grow."])}'''
    faq = [("What forms does a coaching business need?", "Usually a quiz or lead magnet, a client application, a discovery call booking, a paid session or package form, an intake questionnaire, weekly check-ins and a feedback and testimonial form."),
           ("Can clients book and pay in the same form?", "Yes. Haikuform has booking questions and payments through Stripe, Razorpay and PayPal on every plan, with a 0% Haikuform fee. Google Calendar sync starts on Starter."),
           ("Can I screen coaching clients before a call?", "Yes. Use an application with scored answers, and only show the booking step to people who meet your criteria."),
           ("Can I send weekly check-ins automatically?", "Yes. Recurring surveys send a check-in on a schedule you choose, and you can see each client's answers over time."),
           ("Is Haikuform suitable for health coaching data?", "You can collect intake and consent forms with encrypted forms for sensitive answers, but Haikuform is not set up for HIPAA. Check the rules where you work before collecting health records.")]
    xpage("/industries/coaches", ("Industries", "/industries"), "Forms for coaches: applications, bookings, payments and check-ins | Haikuform",
          "Haikuform for coaches: quizzes that attract clients, applications that qualify them, booking and payment in one form, intake questionnaires and weekly check-ins.",
          "Forms for coaches", "From the first quiz to the final testimonial, run every client form in one place, with booking and payments built in.",
          "Coaches use forms at every stage: a quiz to attract clients, an application to qualify them, a booking and payment to start, an intake questionnaire before session one, weekly check-ins and a testimonial at the end. Haikuform has all of these on every plan, with a 0% fee on payments.",
          body, faq, "Industries", related=["/industries/agencies", "/glossary/answer-piping", ("/guides/client-intake-questionnaire", "Client intake questionnaire", "Questions to ask before you start working with a client."), ("/guides/booking-form", "Booking forms", "How to take bookings and payments in one form.")])
