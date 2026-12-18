from zcommon import *

def build():
    funnel = scene_funnel([("Enquiries", "100%", 100), ("Reached by phone or email", "70%", 70), ("Qualified", "40%", 40), ("Applied", "15%", 15), ("Enrolled", "6%", 6)],
        "Funnel of an example student enquiry pipeline: 100 enquiries, 70 reached, 40 qualified, 15 applied, 6 enrolled",
        note="An illustrative example to show the stages, not a benchmark. Your rates depend on course, price and region.")

    enquiry = scene_phone_custom([
        q(1, "Which programme interests you?", opts("BBA", "B.Des", "BSc Nursing", pick=0)),
        q(2, "When do you want to start?", opts("This intake", "Next year", "Just exploring", pick=0)),
        q(3, "Your mobile number", field("+91 98xxx xxx21")),
        q(4, "Pick a time for a counselling call", opts("Today 5 pm", "Tomorrow 11 am", pick=1)),
        done("Call booked for tomorrow, 11 am", "An adviser will call you on this number."),
    ], "An admissions enquiry form on a phone asking for programme, start date, mobile number and a counselling call slot",
       cap="An enquiry form that qualifies on programme and start date, then books a counselling call. Phone verification by one-time code is new in Haikuform.")

    route = scene_route("Admissions enquiry", [("Programme", "BBA"), ("Start", "This intake")],
        [("🎯", "CRM", "Lead created with source"), ("📅", "Booking", "Counselling call set"), ("💬", "Slack or email", "Counsellor alerted")],
        cap="What happens in the first hour decides most outcomes: the lead reaches your CRM, a call is booked and a counsellor is told.")

    channels = table(["Channel", "Good for", "Watch out for"], [
        ("Search ads on course and location terms", "High intent: people comparing programmes now", "Cost per click on popular courses"),
        ("Social ads (Meta, YouTube)", "Reaching students and parents early", "Lower intent; qualify carefully"),
        ("Your own website and SEO", "Lasting, low-cost enquiries", "Takes months to build"),
        ("Education marketplaces and directories", "Students comparing many institutions", "Shared leads; respond fast"),
        ("School and college fairs, open days", "Face-to-face trust", "Paper forms; capture digitally"),
        ("Referrals from students and alumni", "Highest trust", "Needs a simple referral form"),
        ("Webinars and counselling sessions", "Parents and serious applicants", "Follow up within a day"),
    ], hl=-1, caption="Common education lead sources and what to watch for.")

    body = f'''
<h2>What education lead generation means</h2>
<p>Education lead generation is how schools, colleges, universities, coaching institutes and online course providers find prospective students and turn their interest into applications. A lead is usually an enquiry: a student or parent who shares contact details and asks about a programme. The job doesn't end at the enquiry. In education, the decision takes weeks or months, involves family, and often turns on one good conversation with a counsellor. So the best programmes measure what happens after the form, not just how many forms come in.</p>

<h2>What counts as a qualified enquiry</h2>
<p>Most admissions teams talk about qualified leads, but define them loosely. A useful definition has three parts:</p>
{ul(["<b>Fit:</b> the person meets the basic requirements, such as level of study, subject background or location, for the programme they asked about.",
     "<b>Intent:</b> they want to start within a timeframe you can serve, such as this intake or next.",
     "<b>Reachability:</b> the phone number or email works, and they agreed to be contacted."])}
<p>Your enquiry form can check all three. Ask which programme and which intake, verify the phone number, and record consent. Everything else, such as budget or exam scores, can wait for the counselling call.</p>
{figure(enquiry)}

<h2>The enquiry pipeline, stage by stage</h2>
{figure(funnel)}
<p>Each stage has a different owner and a different fix. Low enquiry volume is a marketing problem. Low reach rates are usually about speed and contact data. Low application rates point to the counselling conversation, fees or fit. Measure each stage separately, or you'll fix the wrong one.</p>

<h2>Where education leads come from</h2>
{channels}

<h2>Build an enquiry form that converts</h2>
{ol(["<b>Ask the programme first.</b> It's easy to answer and tells you which questions follow.",
     "<b>Ask the start date second.</b> It separates this intake from next year and \"just exploring\".",
     "<b>Ask for the phone number when they're committed.</b> After two easy questions, people are more willing to share it.",
     "<b>Verify the number.</b> A one-time code by SMS removes typos and fake numbers. In Haikuform, phone verification is new" + NEW + ".",
     "<b>Offer a counselling slot on the form.</b> A booking step turns an enquiry into an appointment.",
     "<b>Capture the source.</b> Hidden fields record the campaign, ad and page, so you can see which channel brings applications, not just enquiries.",
     "<b>Record consent clearly.</b> Say how you'll contact them, and keep that record."])}
<p>Haikuform includes logic, bookings and hidden fields with UTM capture on its free plan, and sends enquiries to HubSpot from Starter and to Salesforce and Zoho CRM from Pro.</p>

<h2>Speed: the first hour matters most</h2>
<p>Students and parents often enquire with several institutions on the same evening. The first one to call back, with a useful answer, has a head start. Plan for a first response within an hour during working hours, and within the next morning outside them. A booking step on the form helps, because the student chooses a time while they're still interested.</p>
{figure(route)}

<h2>Measure cost per application, not cost per lead</h2>
<p>A channel that brings cheap enquiries can be the most expensive per application. Track spend and outcomes by source, then compare:</p>
{table(["Source", "Spend", "Enquiries", "Applications", "Cost per enquiry", "Cost per application"], [
  ("Search ads", "$2,000", "200", "20", "$10", "$100"),
  ("Social ads", "$2,000", "500", "10", "$4", "$200"),
  ("Website SEO", "$500 (content)", "80", "12", "$6", "$42"),
], hl=-1, caption="Illustrative numbers to show the method, not benchmarks.")}
<p>In this example, social ads look cheapest per enquiry but cost twice as much per application. Without the source captured on every enquiry and the outcome recorded in your CRM, you can't see that.</p>

<h2>Feed outcomes back to your ad platforms</h2>
<p>Ad platforms optimise for whatever you tell them is a conversion. If the only signal they get is a form submission, they find more people who submit forms, qualified or not. Sending later outcomes back, such as qualified, applied or enrolled, lets them find people more like your real applicants. How you do this depends on your ad platform and CRM; it usually means uploading outcomes from your CRM, matched by the click ID or contact details captured at enquiry.</p>


<h2>Get more enquiries from your own website</h2>
<p>Your course pages are often where the most serious students land, from search or from an ad. A few changes usually lift enquiries without more spend:</p>
{ul(["<b>Put a short enquiry form on every course page,</b> with the course already filled in, rather than one generic contact page.",
     "<b>Add a side tab or button</b> that opens the form from anywhere on the page, so it's there when someone finishes reading.",
     "<b>Show fees, dates and entry requirements clearly.</b> Students who can't find them either leave or send unqualified enquiries asking for them.",
     "<b>Offer something useful for early-stage visitors,</b> such as a course guide or a fee sheet, in exchange for an email.",
     "<b>Test one change at a time</b> and compare enquiry rates for two weeks. Haikuform's A/B tests are on Pro."])}

<h2>What to cover on the counselling call</h2>
<p>The form qualifies; the call converts. A short structure helps every counsellor give the same quality of conversation: confirm the programme and intake, ask what matters most to the student and family, explain fees and any scholarships, answer the questions behind the questions (placements, hostel, safety), and agree a clear next step with a date, such as an application, a campus visit or a follow-up call. Record that next step in your CRM against the lead so you can see where people stall.</p>

<h2>Lead scoring for admissions teams</h2>
<p>When enquiries outnumber counsellors, a simple score helps decide who to call first. Give points for fit and intent answers, such as a programme with open seats, this intake and a verified number. Haikuform can calculate a score from answers on the free plan, and Pro adds AI lead scores. Keep the score simple enough that counsellors trust it.</p>


<h2>Lead generation by type of institution</h2>
<p>The basics are the same everywhere, but the details change with who decides and how long they take.</p>
{table(["Institution", "Who decides", "Typical decision time", "What the form should do"], [
  ("Schools (K-12)", "Parents", "Months, around the admission season", "Ask the child's grade and preferred start, book a campus visit"),
  ("Colleges and universities", "Student and family", "Months to a year", "Ask programme and intake, offer a counselling call"),
  ("Coaching and test prep", "Student, often with parents", "Days to weeks", "Ask the exam and target date, offer a demo class"),
  ("Online courses", "The learner", "Minutes to days", "Short form, instant access to a sample or webinar"),
  ("Vocational and skills training", "Learner or employer", "Weeks", "Ask about funding or employer sponsorship"),
], hl=-1, caption="General patterns; your market may differ.")}
<p>Schools and colleges should plan for parents. A parent often fills in the enquiry for their child, so ask who's filling in the form and adjust the wording. A question like "Are you the student or a parent?" at the start lets you show the right questions to each.</p>

<h2>Nurture the people who aren't ready yet</h2>
<p>Many enquiries are early: a student two years away from applying, or a parent comparing options. Calling them three times this week wastes counsellor time and annoys them. Put "just exploring" and "next year" enquiries into a short email sequence instead:</p>
{ol(["<b>Day 0:</b> thank them, send the brochure or fee sheet they asked about, and say how to book a call when they're ready.",
     "<b>Day 3:</b> a student story or outcome from the programme they chose.",
     "<b>Day 10:</b> an invitation to the next open day or webinar.",
     "<b>Day 30:</b> key dates for the next intake and an easy way to apply.",
     "<b>Ongoing:</b> one useful email a month until they apply or opt out."])}
<p>Send the programme and intake they chose with each lead, so the emails match. Haikuform sends enquiries to Mailchimp and HubSpot from Starter.</p>

<h2>Capture enquiries at open days and fairs</h2>
<p>Paper sign-up sheets at fairs lose half their value: handwriting is hard to read, and the sheet reaches the office days later. Put a QR code on your stand that opens the same enquiry form, with a hidden field that records the event name. Staff can fill it in on a tablet for people who prefer to talk, using kiosk mode. Every enquiry then lands in your CRM the same day, tagged with the event.</p>

<h2>Consent and privacy, especially for minors</h2>
<p>Education leads often involve people under 18. Check your local rules on contacting minors and on parental consent before you build the form. In general: ask only what you need, say clearly how you'll contact them, record consent with a timestamp, and make it easy to opt out. If you buy leads from a marketplace, ask how consent was collected, because you're the one who will be calling.</p>

<h2>A 30-day plan to improve your enquiries</h2>
{table(["Week", "Do this"], [
  ("Week 1", "Add hidden fields for UTMs to every enquiry form, and agree a definition of a qualified enquiry with your counsellors"),
  ("Week 2", "Shorten the form to programme, intake, contact and consent; add a counselling booking step"),
  ("Week 3", "Set a one-hour first-response target and an alert to the counsellor on every new enquiry"),
  ("Week 4", "Report applications by source and move budget toward the channels with the lowest cost per application"),
], hl=-1, caption="A simple starting plan.")}

<h2>Common mistakes</h2>
{ul(["<b>Asking too much up front.</b> Long forms with marks, budgets and documents lose people. Ask the rest on the call.",
     "<b>Treating every enquiry the same.</b> \"Just exploring\" needs a nurture email, not three calls this week.",
     "<b>Losing the source.</b> Without UTMs on the enquiry, you can't judge channels.",
     "<b>Slow follow-up.</b> A call two days later competes with institutions that called the same evening.",
     "<b>No consent record.</b> Keep proof of how each person agreed to be contacted."])}

<h2>Templates to start with</h2>
<p>Start from an admissions enquiry form, a course enquiry form or a student counselling form, then add your programmes, intakes and a booking step. Haikuform has 900+ templates, including education forms.</p>
'''
    faq = [
     ("What is education lead generation?", "It's how schools, colleges and course providers attract prospective students and turn their interest into enquiries, applications and enrolments."),
     ("What is a qualified lead in education?", "An enquiry that fits the programme's requirements, wants to start in a timeframe you can serve, and can be reached with consent."),
     ("What's the best way to generate student enquiries?", "A mix: search ads for high intent, your website and SEO for lasting volume, open days and fairs for trust, and referrals. Measure each by applications, not enquiries."),
     ("How fast should we respond to a student enquiry?", "Aim for within an hour during working hours. A booking step on the form lets the student pick a call time straight away."),
     ("What should an admissions enquiry form ask?", "Programme, intended start, contact details with consent, and a counselling slot. Leave detailed questions for the call."),
     ("How do I track which channel brings applications?", "Capture UTMs in hidden fields on every enquiry, send them to your CRM, and record outcomes against each lead."),
     ("Can Haikuform verify phone numbers?", "Phone verification by one-time code is new in Haikuform" + NEW + "."),
    ]
    ypage("/education-lead-generation", ("Lead generation", "/lead-generation"), "Education Lead Generation: Get More Qualified Student Enquiries (2026) | Haikuform",
      "Education lead generation explained: what a qualified enquiry is, where student leads come from, how to build an enquiry form, follow up fast and measure cost per application.",
      "Education lead generation: how to get more qualified student enquiries", "More enquiries only help if they turn into applications. Here's how to qualify, respond and measure.",
      "Education lead generation is how schools, colleges and course providers turn interest into applications. Define a qualified enquiry by fit, intent and reachability; build a short form that asks programme and start date, verifies the number and books a counselling call; respond within an hour; capture the source on every enquiry; and judge channels by cost per application, not cost per lead.",
      body, faq, "Guide", related=("admission-enquiry-form", ("/course-enquiry-form", "Course enquiry form", "Fields and a free template for course enquiries."), "/student-counselling-form", ("/industries/education", "Haikuform for education", "Forms for schools, colleges and training providers.")),
      lede_scene=figure(enquiry), items=None)
