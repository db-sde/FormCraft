from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "Which course are you interested in?", opts("Data analytics", "Digital marketing", "UI and UX design", "Help me choose", pick=0)),
        q(2, "How would you like to study?", opts("Weekday evenings", "Weekends", "Online, self-paced", pick=1)),
        q(3, "When would you like to start?", opts("Next batch, February", "April", "Just exploring", pick=0)),
        done("Thanks, Rahul. Your brochure is on its way.", "A counsellor will call you tomorrow between 10 and 12."),
    ], "A course enquiry form on a phone: course, study mode, start date, then a confirmation", "A course enquiry form: three taps tell the counsellor which course, which batch and how soon."))
    route = figure(scene_route("Course enquiry: Data analytics", [("Student", "Rahul Verma"), ("Mode", "Weekends"), ("Start", "February batch"), ("Source", "Google Ads")],
        [("chat", "Slack", "#admissions-analytics"), ("grid", "Google Sheets", "Enquiries by course"), ("users", "HubSpot", "New lead, counsellor assigned")],
        cap="Each enquiry goes to the counsellor for that course, with the batch and ad campaign already filled in."))
    flds = fields([
        ("Which course are you interested in?", "Multiple choice, with Help me choose", "Routes the enquiry to the right counsellor"),
        ("How would you like to study?", "Multiple choice", "Matches people to a batch that fits their week"),
        ("When would you like to start?", "Multiple choice", "Tells counsellors who to call first"),
        ("Your current level or background", "Multiple choice", "Shows whether a beginner or advanced course fits"),
        ("What do you want from the course?", "Multiple choice or short text", "Career change, promotion, a skill for work, or interest"),
        ("Name", "Short text", "For a personal reply"),
        ("Email", "Email, validated", "Where the brochure goes"),
        ("Phone or WhatsApp number", "Phone, validated", "Most course enquiries are followed up by a call; say when you'll call"),
        ("City (optional)", "Short text or dropdown", "For campus courses, or for batches in a time zone"),
        ("Questions for us (optional)", "Long text", "Fees, placements, certificates, scholarships"),
    ])
    help_me = figure(scene_checklist("Help me choose", ["What's your goal? Change careers", "How much time a week? 6 to 8 hours", "Any experience with data? A little Excel", "Suggested: Data analytics, weekend batch", "Brochure and fee details sent"],
        "A short quiz that recommends a course and sends its brochure"))
    gallery = table(["Template", "Good for"], [
        (tl("education/school-admission-enquiry-form", "School admission enquiry"), "Schools and junior colleges"),
        (tl("education/course-registration-payment-form", "Course registration and payment"), "Taking a seat and a fee once someone decides"),
        (tl("lead-generation/training-course-finder-quiz", "Training course finder quiz"), "Recommending a course from a few answers"),
        (tl("bookings/free-trial-class-booking-form", "Free trial class booking"), "Coaching classes, dance and music schools"),
        (tl("bookings/tutoring-session-booking-form", "Tutoring session booking"), "Tutors and tuition centres"),
        (tl("education/tutoring-sign-up-form", "Tutoring sign-up"), "Signing up students for regular tutoring"),
        (tl("events/free-webinar-registration-form", "Free webinar registration"), "Course preview webinars and demo classes"),
        (tl("customer-feedback/course-feedback-form", "Course feedback form"), "Feedback at the end of a course"),
    ], hl=-1, caption="Free Haikuform templates for schools, institutes and course creators.")
    body = f'''<h2>What a course enquiry form is for</h2>
<p>A course enquiry form is where a would-be student says, "Tell me more." It's used by universities, coaching institutes, training academies, online course creators and anyone else who sells learning. The goal isn't to enrol someone on the spot. It's to learn enough about them that your first reply, usually a brochure and a call, fits what they need.</p>
<p>That's why a course enquiry form should ask more than a contact form does, but less than an application. Three or four quick questions about the course, timing and goal give a counsellor everything they need for a useful first call. Save documents, marks and payment for later, when the student has decided.</p>
{phone}
<h2>Questions to include</h2>
<p>Put the course questions first and contact details last. People who have already answered three easy questions are far more likely to give a phone number than people who are asked for one straight away.</p>
{flds}
<p>If you sell to parents as well as students, add "Who is this enquiry for?" with Myself and My child as options, and change the wording that follows with logic, for example "your child's current class" instead of "your current level". Answer piping lets you put the student's name into later questions, which makes a long form feel personal.</p>
<h2>Offer "Help me choose"</h2>
<p>Many people who enquire don't know which course they want yet. A "Help me choose" option can open a short quiz that recommends one. Haikuform's scoring and multiple endings let each ending show a different course, with its brochure link and next batch dates. The enquiry still reaches your team, now with a suggested course attached.</p>
{help_me}
<h2>Free course enquiry form templates</h2>
{gallery}
<h2>How to build a course enquiry form in Haikuform</h2>
{ol(["<b>Start from a template</b> above, or describe your form to the <a href='/ai-form-builder'>AI form builder</a>, for example a course enquiry form for a design institute with three courses and weekend batches.",
     "<b>List your courses</b> as the first question. Keep the options short and use the names on your website.",
     "<b>Add logic</b> so each course shows only its own batches, fees question and entry requirements.",
     "<b>Set up the ending</b> to thank the person by name, link the brochure and say when a counsellor will call.",
     "<b>Route each course</b> to its counsellor with notification rules, and send every enquiry to a Google Sheet or your CRM.",
     "<b>Add hidden fields</b> for UTM source and campaign so you know which ads and pages bring students who enrol.",
     "<b>Embed the form</b> on each course page, with the course already chosen using a default value, and as a popup on blog posts."])}
{route}
<p>If you offer career or admissions counselling, see our <a href="/student-counselling-form">student counselling form</a> guide for the questions to ask before the first session.</p>

<h2>Send the brochure automatically</h2>
<p>People who enquire expect something back straight away. Send a confirmation email with the brochure link, fee summary and next batch dates for the course they chose, and say when you'll call. Haikuform lets you write a different email for each course, so the data analytics brochure never reaches someone who asked about design.</p>
<div class="pp-quote"><p><b>Confirmation email example</b></p><p>Hi Rahul,</p><p>Thanks for asking about our Data Analytics course. Here's the brochure with the full syllabus and fees for the February weekend batch.</p><p>Meera, one of our counsellors, will call you tomorrow between 10 and 12 to answer your questions. If another time suits you better, just reply to this email.</p></div>
<p>Our guide to <a href="/education-lead-generation">education lead generation</a> covers where course enquiries come from and how to follow them up.</p>

<h2>Follow up while interest is high</h2>
<p>Course enquiries cool quickly. Someone comparing three institutes often joins the one that calls first with useful answers. A few habits help:</p>
{ul(["<b>Call within a working day</b>, and sooner for people who chose the next batch.",
     "<b>Sort by start date.</b> People starting next month need a call today; people who are just exploring can get a webinar invite.",
     "<b>Track status</b> in the responses table (new, called, visited, enrolled, not interested) with an assignee and comments.",
     "<b>Invite people to a demo class or webinar</b> as a second step, with a booking form in the same tool.",
     "<b>Ask why people didn't join.</b> A short survey to enquiries who didn't enrol shows whether fees, timing or the course itself put them off."])}
<h2>Wording that gets more complete enquiries</h2>
<p>Write questions the way a counsellor would ask them. "When would you like to start?" works better than "Preferred commencement date". For the phone number, say why and when you'll call: "Phone number. We'll call once to answer your questions, usually within a day." Give fee questions honest options, such as "Under ₹50,000", "₹50,000 to ₹1 lakh" and "Above ₹1 lakh", so you can suggest courses that fit.</p>
<p>If you get enquiries from more than one country, write fee ranges in each audience's own currency and ask for the phone number with its country code. Haikuform forms can be shown in many languages, including right-to-left scripts, which helps institutes that recruit across regions.</p>
<h2>Where to put the form</h2>
<p>Where the form appears changes who fills it in. Use each place for a different job.</p>
{table(["Place", "How to show the form", "What to expect"], [
    ("<b>Course pages</b>", "Inline, below fees and syllabus, with the course chosen by default", "Fewer enquiries, but people who know what they want"),
    ("<b>Paid ads</b>", "A full-page form, three questions, no menu", "Many enquiries; sort by start date before calling"),
    ("<b>Blog posts and guides</b>", "A popup after scrolling, offering a brochure or course finder", "Early-stage readers; invite them to a webinar"),
    ("<b>WhatsApp or Instagram bio</b>", "A short link to the full-page form", "Mostly phones; keep every question tap-to-answer"),
    ("<b>Education fairs and campus visits</b>", "Kiosk mode on a tablet, resetting after each person", "Quick enquiries you can call the same week"),
], hl=-1)}
<h2>See which courses and campaigns bring students</h2>
<p>Because every enquiry records its course and source, you can count enrolments by course and by campaign, not just enquiries. Mark each enquiry as enrolled in the responses table, then use cross-tabs on Pro to compare sources. You might find that search ads bring fewer enquiries than social ads, but far more students who join. That's where your budget should go.</p>
<h2>Mistakes to avoid</h2>
{ul(["<b>Asking for marks and documents in the enquiry.</b> Save them for the application.",
     "<b>One form for every course with no logic.</b> People see questions that don't apply and leave.",
     "<b>No reply time.</b> Tell people when you'll call, then keep to it.",
     "<b>A required phone field with no reason given.</b> Explain why you need it.",
     "<b>No source tracking.</b> Without UTM fields, you can't tell which ads bring students who enrol."])}'''
    faq = [("What should a course enquiry form include?", "The course, study mode, preferred start date, the student's level or goal, then name, email and phone. Add an optional box for questions about fees, placements or certificates."),
           ("How is an enquiry form different from an admission form?", "An enquiry form starts a conversation and asks only what a counsellor needs for the first call. An admission or application form comes later and collects documents, marks and fees."),
           ("Can I send a different brochure for each course?", "Yes. Use logic in the confirmation email or on the ending so each course sends its own brochure link and batch dates."),
           ("Can parents fill in the form for a child?", "Yes. Ask who the enquiry is for, then use logic to change the wording of later questions."),
           ("Can I take course fees in the same tool?", "Yes. Haikuform accepts payments through Stripe, Razorpay with UPI and PayPal on every plan, so you can link a registration and payment form once a student decides.")]
    schema = [{"@type": "ItemList", "name": "Course enquiry form templates", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n} for i, n in enumerate(["School admission enquiry", "Course registration and payment", "Training course finder quiz", "Free trial class booking", "Tutoring session booking", "Tutoring sign-up", "Free webinar registration", "Course feedback form"])]}]
    xpage("/course-enquiry-form", ("Templates", "/templates"), "Course enquiry form template: free, with routing by course | Haikuform",
          "A free course enquiry form template for institutes, academies and course creators. What to ask, how to recommend a course and how to follow up before interest cools.",
          "Course enquiry form template", "A free course enquiry form that tells your counsellors which course, which batch and how soon, and sends the right brochure straight away.",
          "A course enquiry form should ask which course, how the person wants to study, when they want to start and what they want from the course, then name, email and phone. Send the right brochure automatically, route each course to its counsellor and call within a day.",
          body, faq, "Templates", related=["/enquiry-form-template", "/lead-generation-form-template", ("/guides/admission-enquiry-form", "Admission enquiry forms", "Questions and follow-up for school and college admissions."), ("/industries/education", "Haikuform for education", "Forms for schools, colleges and training providers.")], schema=schema)
