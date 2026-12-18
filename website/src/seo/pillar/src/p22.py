from alt import *

def build():
    phone = scene_phone_custom([
        q(1, "Which class is your child applying for?", opts("Nursery to UKG", "Class 1 to 5", "Class 6 to 10", "Class 11", pick=3)),
        q(2, "Which stream would they like in Class 11?", opts("Science (PCM)", "Science (PCB)", "Commerce", "Humanities", pick=2)),
        q(3, "When should our admissions team call you?", field("Weekday evenings, after 6")),
        done("Thank you, Mrs Rao", "Our admissions team will call you within one working day."),
    ], "A phone showing an admission enquiry form: class applied for, stream, callback time, then a thank-you screen",
       cap="Logic asks about streams only when the class is 11, so parents of younger children never see it.")

    route = scene_route("Admission enquiry", [("Student", "Aarav Rao"), ("Class", "11, Commerce"), ("Parent", "Meena Rao"), ("Call", "Weekday evening")],
        [("grid", "Google Sheets", "Row added to enquiry sheet"), ("users", "Counsellor", "Assigned by class"), ("mail", "Email", "Brochure sent to parent")],
        cap="Each enquiry lands in your sheet, reaches the right counsellor and sends the parent your brochure.")

    funnel = scene_funnel([("Enquiries", "100%", 100), ("Called back", "Example: 85%", 85), ("Campus visit", "Example: 45%", 45), ("Application", "Example: 25%", 25), ("Admission", "Example: 15%", 15)],
        "Funnel showing illustrative admission stages from enquiry to admission", note="Illustrative numbers only. Track your own stages in a sheet to find where families drop off.")

    body = f'''
<h2>What an admission enquiry form is for</h2>
<p>An admission enquiry form is usually the first contact a family has with your school, college or coaching institute. A parent sees your hoarding, a friend's recommendation or an online search, and fills in a short form to ask about seats, fees or a campus visit. The form has one job: to give your admissions team enough to call back with useful answers, quickly.</p>
<p>It's not the admission application itself. The application comes later, with documents, birth certificates, previous report cards and fees. Mixing the two is the most common mistake: a long form full of document uploads scares away parents who were only curious, and you lose the enquiry altogether.</p>
<p>In India the season is short and busy. Most enquiries for the next academic year arrive between October and March, many of them on phones in the evening, and families usually enquire at several schools at once. The school that calls back first, with clear answers, often wins the visit.</p>

<h2>Enquiry form or admission application?</h2>
{table(["", "Enquiry form", "Admission application"], [
  ("Purpose", "Start a conversation", "Apply for a seat"),
  ("Who fills it in", "Any curious parent or student", "A family that has decided to apply"),
  ("Length", "8 to 12 short questions", "Several sections"),
  ("Documents", "None", "Certificates, report cards, photos"),
  ("Fee", "None", "Often a registration or test fee"),
  ("Time to fill in", "About two minutes", "Twenty minutes or more"),
  ("What happens next", "A callback and a visit", "A test, interview or merit list"),
], hl=-1, caption="Keep the two forms separate so curious families aren't put off.")}

<p>Coaching classes, training institutes and online course providers can start from our <a href="/course-enquiry-form">course enquiry form template</a>, which asks about the course, batch timing and mode of study.</p>

<h2>Who uses admission enquiry forms</h2>
{ul(["<b>Schools</b> from pre-primary to Class 12, across CBSE, ICSE, IB, Cambridge and state boards.",
     "<b>Preschools and play schools,</b> where parents often enquire about several centres in one weekend.",
     "<b>Junior colleges and Class 11 admissions,</b> where the stream decides everything.",
     "<b>Colleges and universities</b> for undergraduate, postgraduate and diploma programmes.",
     "<b>Coaching institutes</b> for JEE, NEET, CA, CLAT, banking and other exams, which also enrol all year round.",
     "<b>Skill and language centres</b> and online course providers that run batches."])}

<h2>The questions to ask, and why</h2>
<p>Keep the enquiry form to what your team needs for the first call. Everything else belongs in the application. A good school enquiry form asks:</p>
{table(["Question", "Why it helps", "Tip"], [
  ("Student's name", "Lets your team address the family personally", "First and last name in one field is fine at this stage"),
  ("Class or programme applying for", "Decides which counsellor calls and what to say", "Use a list, not a text box"),
  ("Academic year", "Families often enquire a year ahead", "Show the next two years"),
  ("Current school and board", "Helps you prepare for questions about transfers", "Make it optional"),
  ("Stream (Class 11) or course (college)", "Seats and fees differ by stream", "Show only when relevant, using logic"),
  ("Parent's name and relationship", "Tells you who to ask for", "Offer mother, father, guardian"),
  ("Mobile number", "Most families expect a call", "Check the format is a valid 10-digit number"),
  ("Email", "For your brochure and fee structure", "Optional for some audiences"),
  ("Area or locality", "Helps answer transport questions", "A list of your bus routes' areas works well"),
  ("Need for school transport", "A frequent first question", "Yes, no or not sure"),
  ("Best time to call", "Parents work, so timing matters", "Mornings, afternoons or evenings"),
  ("How did you hear about us?", "Shows which outreach works", "A short list plus Other"),
  ("Consent to be contacted", "Records permission for calls and messages", "Plain wording, not legal text"),
], hl=-1, caption="Questions for a school admission enquiry form.")}
<p>For colleges and coaching institutes, replace class with programme or batch, and add the student's last exam and expected score only if it changes which counsellor calls. Ask the student's own contact number as well as a parent's for college applicants.</p>
{figure(phone)}

<p>Schools and career counsellors who also take counselling requests can use our <a href="/student-counselling-form">student counselling form</a> guide, which covers parent consent and safety wording.</p>

<h2>Questions to leave out of an enquiry</h2>
<p>Some questions belong later, and some don't belong at all:</p>
{ul(["<b>Documents:</b> birth certificates, transfer certificates, report cards and photos belong in the application, after the family decides to apply.",
     "<b>Aadhaar numbers</b> and other ID numbers. You don't need them to call a parent back, and collecting them early adds risk.",
     "<b>Income or occupation details,</b> unless they genuinely decide a scholarship or fee concession, and then only in the application.",
     "<b>Religion or caste,</b> unless a law or a reserved-seat process requires it, and then only at the application stage with a clear reason.",
     "<b>Long essays</b> about why the family chose your school. Ask that in person on the visit."])}
{callout("Children's data in India", "India's Digital Personal Data Protection Act, 2023 treats anyone under 18 as a child, and processing a child's personal data needs a parent's verifiable consent. Ask a parent or guardian to fill in the enquiry, say clearly why you collect each detail, and keep only what you need. Check with your adviser how the Act and its rules apply to your institution.")}

<h2>Using logic so each family sees the right questions</h2>
<p>One enquiry form can serve your whole school if it changes with each answer:</p>
{ul(["<b>Class 11 enquiries</b> see a stream question; others don't.",
     "<b>Pre-primary enquiries</b> see a date of birth question to check the age cut-off for the class.",
     "<b>Transport</b> asks for the area only if the family needs the bus.",
     "<b>Boarding schools</b> ask about day or residential places.",
     "<b>Coaching institutes</b> show the batches for the exam chosen, with start dates."])}
<p>Logic keeps a form short for every family, even when it covers 15 classes and four streams. Our guide to <a href="{BASE}/conditional-logic-forms">conditional logic</a> shows how to set it up.</p>

<h2>Taking a registration fee</h2>
<p>Many schools charge a registration fee when a family moves from enquiry to application, or a fee to book an entrance test. Keep the enquiry itself free, and put the fee in the application or test booking form. Haikuform takes payments through Razorpay, Stripe or PayPal on every plan with no Haikuform fee, and Razorpay lets parents pay by UPI, cards or net banking. Your payment gateway's own charges still apply. Our <a href="/guides/razorpay-upi-payments">Razorpay and UPI guide</a> covers the set-up, and the <a href="/templates/education/course-registration-payment-form">course registration and payment template</a> is a good starting point.</p>

<h2>What happens after a parent submits</h2>
<p>The form is only the start. Plan the next 48 hours:</p>
{ol(["<b>Send an instant confirmation</b> with your brochure, fee structure link and the visiting hours, so the parent has something useful straight away.",
     "<b>Put every enquiry in one place,</b> such as a Google Sheet, with columns for status, counsellor and next step.",
     "<b>Assign a counsellor by class or programme,</b> so the person who calls knows the answers.",
     "<b>Call back within one working day,</b> at the time the parent chose.",
     "<b>Offer a campus visit or online session</b> on the call, and book it in the same call.",
     "<b>Follow up before the application deadline</b> for families who haven't applied yet."])}
{figure(route)}

<p>For the whole picture, from ads and open days to follow-up calls, see our guide to <a href="/education-lead-generation">education lead generation</a>.</p>

<h2>Tracking enquiries to admissions</h2>
<p>Most schools know how many admissions they made, but not where families dropped off. If you record each enquiry's stage in your sheet, you can see whether you lose families before the call, after the visit or at the fee.</p>
{figure(funnel)}
<p>Ask "How did you hear about us?" on every enquiry and you'll also know which hoardings, school fairs, websites and referrals bring families who actually join, which helps you spend next year's outreach budget well.</p>

<h2>Examples by institution</h2>
<h3>A CBSE day school</h3>
<p>Class, academic year, current school, parent's name and mobile, area, transport, best time to call and how they heard about the school. Logic adds a stream question for Class 11 and a date of birth question for nursery.</p>
<h3>A preschool</h3>
<p>Child's name and date of birth, preferred centre, programme (playgroup, nursery, daycare), preferred start month, parent's name and mobile, and a question about visiting this week or next.</p>
<h3>A coaching institute</h3>
<p>Exam (JEE, NEET, CA Foundation and so on), current class, preferred batch (weekday, weekend, online), centre, student's and parent's mobile numbers, and whether they'd like a free demo class.</p>
<h3>A college</h3>
<p>Programme, intake year, last qualifying exam and board, the student's email and mobile, city, a parent's mobile and whether they need hostel accommodation.</p>

<h2>Make the form easy on a phone</h2>
{ul(["<b>One question at a time</b> is easier for parents typing with one hand.",
     "<b>Use lists</b> instead of typing wherever you can: class, board, area, time.",
     "<b>Offer Hindi or your regional language</b> if many families prefer it. Haikuform can translate forms with AI, and you should check the translation with a colleague.",
     "<b>Show the school's logo and colours</b> so parents know it's really your form.",
     "<b>Put the link where parents are:</b> your website, Google Business Profile, social pages, banners via a QR code and messages from your team."])}

<h2>A confirmation message parents will read</h2>
<p>The thank-you screen and the confirmation email are the first reply a family gets, so make them useful. A good confirmation:</p>
{ul(["Thanks the parent by name and repeats the class they asked about.",
     "Says when your team will call, in plain words, such as \"by tomorrow evening\".",
     "Links to the fee structure, the prospectus and the school calendar.",
     "Gives visiting hours and a booking link for a campus tour.",
     "Names the person or desk to contact, with a phone number parents can save."])}
<p>Avoid long legal text or a wall of links. Parents read this on a phone, often while doing something else.</p>

<h2>Mistakes schools make with enquiry forms</h2>
{ul(["<b>Asking for everything at once.</b> A form with 30 fields and document uploads turns enquiries into abandoned forms.",
     "<b>No reply for days.</b> By the time you call, the family has visited two other schools.",
     "<b>One shared inbox.</b> Enquiries sit unread when nobody owns them. Assign them by class or programme.",
     "<b>No record of source.</b> Without \"How did you hear about us?\", you can't tell which outreach works.",
     "<b>A form that isn't clearly yours.</b> Parents are wary of sharing a child's details on an unbranded form. Add your logo, colours and a contact number.",
     "<b>Keeping old enquiries forever.</b> Delete or archive enquiries you no longer need after the admission season."])}

<h2>Build it in Haikuform</h2>
<p>Start from the <a href="/templates/education/school-admission-enquiry-form">school admission enquiry form template</a>, change the classes and areas to yours, and add your logo. Answers can go to Google Sheets and Slack on every plan, so your admissions team sees each enquiry within seconds. Other useful templates include the <a href="/templates/education/school-scholarship-application-form">school scholarship application</a>, the <a href="/templates/education/parent-teacher-meeting-booking-form">parent-teacher meeting booking form</a> and the <a href="/templates/education/summer-camp-registration-form">summer camp registration form</a>. You'll find more ideas on our <a href="/industries/education">education page</a>.</p>
'''
    faq = [
     ("What should an admission enquiry form include?", "The student's name, the class or programme, the academic year, a parent's name and mobile number, the area, a transport question, the best time to call, how they heard about you and consent to be contacted. Keep documents for the application."),
     ("Is an admission enquiry form the same as an admission form?", "No. The enquiry form is a short first contact so your team can call back. The admission application comes later and collects documents, details and fees."),
     ("Should schools ask for Aadhaar numbers in an enquiry form?", "No. You don't need an ID number to call a family back, and collecting it early adds risk. Ask for identity documents only when the application genuinely needs them."),
     ("Can parents pay a registration fee through the form?", "Yes. In Haikuform you can add a payment through Razorpay, Stripe or PayPal, so parents can pay by UPI or card. Keep the fee in the application or test booking, not the first enquiry."),
     ("How fast should a school call back after an enquiry?", "Within one working day, at the time the parent chose. Families usually enquire at several schools at once."),
     ("Do I need parental consent for a child's enquiry?", "India's Digital Personal Data Protection Act, 2023 requires a parent's verifiable consent to process a child's personal data. Ask a parent or guardian to fill in the form and check with your adviser how the rules apply to you."),
    ]
    pillar("admission-enquiry-form", "Admission enquiry form: questions, examples and free template (India) | Haikuform",
      "How to build an admission enquiry form for schools, colleges and coaching institutes in India: the questions to ask, what to leave out, logic, fees and follow-up.",
      "Admission enquiry form: what to ask and how to follow up", "A short, phone-friendly enquiry form for schools, preschools, colleges and coaching institutes, with the questions to ask, the ones to leave out and what to do after a parent submits.",
      "An admission enquiry form should ask only what your team needs for the first call: the student's name and class, the academic year, a parent's name and mobile, the area, transport, a callback time and how they heard about you. Keep documents and fees for the application, use logic so each family sees only relevant questions, and call back within one working day.",
      body, faq, kind="Guide", related=("client-intake-questionnaire", "contact-form-template", "conditional-logic-forms", "job-application-form-template"),
      lede_scene=figure(scene_phone("booking", cap="Parents can book a campus visit straight after their enquiry.")))
