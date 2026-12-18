from ycommon import *

def build():
    phone = scene_phone_custom([
        q(1, "What would you like help with?", opts("Choosing a stream after Class 10", "College and course choice", "Study abroad", "Exam stress or wellbeing", pick=1)),
        q(2, "Which class or year are you in?", opts("Class 10", "Class 11", "Class 12", "Graduated", pick=2)),
        q(3, "Pick a time for your session", opts("Sat 10:30", "Sat 12:00", "Mon 17:00", pick=0)),
        done("You're booked for Saturday at 10:30", "Your counsellor will see your answers before you meet."),
    ], "A student counselling request on a phone: topic, class, time slot and confirmation",
       "Four taps from topic to booked session. Logic shows different questions for career, admissions and wellbeing requests.")

    route = scene_route("Counselling request", [("Student", "Aarav S., Class 12"), ("Topic", "College and course choice"), ("Session", "Sat 10:30"), ("Parent consent", "Given")],
        [("grid", "Counsellor's sheet", "New row, assigned to Ms Rao"), ("mail", "Confirmation email", "Sent to student and parent"), ("chat", "Team alert", "New career counselling request")],
        cap="Every request lands with the right counsellor, with a time already booked.")

    body = f'''
<h2>What a student counselling form is</h2>
<p>A student counselling form is how a student, or a parent, asks a counsellor for help and shares the background the counsellor needs before they meet. Schools use one for career guidance and for wellbeing check-ins. Colleges use one for their student support cell. Career counsellors, coaching institutes and study-abroad consultants use one as their enquiry form, because a counselling request is often the first step to a paid service.</p>
<p>A good form does three things. It makes asking for help easy, especially for a student who is nervous about it. It gives the counsellor enough context to make the first session useful. And it treats what the student shares with care, because some of it is personal.</p>
{figure(phone)}

<h2>Three kinds of counselling form</h2>
{table(["Form", "Who fills it in", "What it's for"], [
  ("Career and admissions counselling request", "Students and parents", "Stream choice, entrance exams, college and course choice, study abroad"),
  ("School counselling referral", "Students, teachers or parents", "Asking for a conversation about stress, studies, friendships or anything worrying a student"),
  ("Counsellor intake form", "Students after a first booking", "Fuller background before a set of sessions"),
], caption="Many schools combine the first two into one form with logic, so each student sees only the questions for their topic.")}

<h2>What to include</h2>
<p>Keep the first form short. You can ask for more at the first session or in a follow-up form. These are the sections most counselling forms use, based on school and counsellor templates we reviewed:</p>
{table(["Section", "Questions", "Notes"], [
  ("About the student", "Name, class or year, school or college, contact number and email", "Ask for a parent's contact for under-18s"),
  ("Topic", "What would you like help with? (choices, plus Other)", "Use logic to show follow-up questions for each topic"),
  ("Academic details", "Current subjects or stream, recent marks or grades, exams planned", "Optional; useful for career and admissions requests"),
  ("Goals or concerns", "In a few words, what's on your mind?", "Long text, optional, never required for wellbeing"),
  ("Previous counselling", "Have you spoken to a counsellor before?", "Yes or no, with an optional note"),
  ("Availability", "Pick a session time, or preferred days and times", "A booking question saves the back and forth"),
  ("Mode", "In person, phone or video", "Useful for consultants and colleges"),
  ("Consent", "Consent to store and use the answers; parent consent for under-18s", "Plain wording, with a link to your privacy notice"),
], caption="Mark only name, contact, topic and consent as required.")}

<h2>Questions by topic</h2>
<p>Logic lets one form serve different requests. When a student picks a topic, show only the questions that topic needs.</p>
<h3>Career and stream choice</h3>
{ul(["Which subjects do you enjoy most, and which least?",
     "Have you taken an aptitude or interest test? If yes, attach the report.",
     "Which careers are you thinking about, if any?",
     "What do your parents or guardians hope for, if you'd like to share?"])}
<h3>College admissions and study abroad</h3>
{ul(["Which entrance exams are you taking, and when?",
     "Which countries, cities or colleges are you considering?",
     "What's your budget range for fees and living costs?",
     "Upload your latest marksheet (optional)."])}
<h3>Wellbeing and school support</h3>
{ul(["Who are you filling this in for: yourself, a student you teach, or your child?",
     "How would you like to be contacted, and when is a good time?",
     "Is there anything you'd like the counsellor to know first? (optional)",
     "Would you prefer to meet a particular counsellor?"])}
<p>For wellbeing requests, don't ask for details of feelings, symptoms or events on the form. The counsellor can ask in person, where they can listen and respond. A form only needs to get the student and the counsellor in the same room.</p>

<h2>Sample wording you can copy</h2>
<p>The words at the top and bottom of the form do a lot of work. Here is wording you can adapt.</p>
<h3>Welcome text</h3>
<p><i>"Want to talk something through with a counsellor? Fill in this short form and we'll get back to you within two school days. Only the counselling team will read your answers. This form is not for emergencies: if you or someone else is in danger now, call 112."</i></p>
<h3>Consent question for students under 18</h3>
<p><i>"I am the parent or guardian of this student. I agree that the school counselling team may store these answers and use them to arrange and provide counselling. I can ask for them to be deleted at any time."</i> Add the parent's name, phone and email as required questions above it, and send the parent a confirmation email so the consent can be checked.</p>
<h3>Consent question for adult students</h3>
<p><i>"I agree that the counselling team may store my answers and use them to arrange my sessions. I've read the privacy notice."</i> Link the words "privacy notice" to your school's or practice's own notice.</p>
<h3>Thank-you message</h3>
<p><i>"Thanks for reaching out. That takes courage. A counsellor will contact you by the date shown in your email. If things get worse before then, call Tele MANAS on 14416, any time."</i></p>

<h2>A note on safety</h2>
{callout("Important", "A counselling request form is not an emergency service. Answers may not be read for hours or days. Say so on the form, near the top, in plain words, and give the numbers to call instead. In India that's 112 for emergencies and Tele MANAS, the national mental health helpline, on 14416 or 1-800-891-4416, open around the clock. Elsewhere, use your country's emergency and helpline numbers.")}
<p>Also decide who checks new requests and how often, and write it down. If a request suggests a student is at risk, your school's safeguarding policy should say what happens next and who is told. Set up an instant alert to the counselling lead, not just a daily digest, so urgent requests are seen quickly.</p>

<h2>Privacy and consent</h2>
<p>Counselling forms collect personal information about young people, so they need more care than most forms.</p>
{ul(["<b>Parent consent for under-18s.</b> India's Digital Personal Data Protection Act, 2023 requires verifiable consent from a parent or lawful guardian before you process a child's personal data, and treats anyone under 18 as a child. Ask for the parent's name and contact, and record their consent. Other countries have their own rules, so check the ones that apply to you.",
     "<b>Collect less.</b> Only ask what the first conversation needs.",
     "<b>Limit who can see answers.</b> Give access to counsellors, not the whole staff. Use separate forms or workspaces for wellbeing and for admissions.",
     "<b>Say how long you keep answers</b>, and delete them when that time is up.",
     "<b>Explain it on the form.</b> One or two plain sentences on who will read the answers and why, with a link to your privacy notice.",
     "<b>Check with your school or legal adviser</b> before collecting health-related information on any form."])}
<p>Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform does not yet have its own SOC 2 report, and it is not set up for health records under laws such as HIPAA. Business plans add single sign-on, an audit log and data retention settings.</p>

<h2>How counsellors handle requests</h2>
<p>A form is only as good as what happens after someone presses Submit. Set up a simple flow before you share the link:</p>
{figure(route)}
{ol(["<b>Confirm straight away.</b> Send a confirmation email to the student, and to the parent for under-18s, saying when they'll hear back.",
     "<b>Route by topic.</b> Send career requests to the career counsellor and wellbeing requests to the school counsellor.",
     "<b>Track status.</b> Mark each request new, booked, seen or closed, and assign it to a counsellor.",
     "<b>Keep notes out of the form.</b> Session notes belong in your counselling records, not in the request form's responses.",
     "<b>Follow up.</b> After a set of sessions, send a short feedback survey to learn what helped."])}

<h2>Building it in Haikuform</h2>
<p>You can build a student counselling form in Haikuform on the Free plan: describe it to the <a href="/ai-form-builder">AI form builder</a>, or start from blank and add the sections above. The Free plan includes logic for topic-based questions, a booking question with time slots, file upload for marksheets, a consent question and confirmation emails. Each response gets a status, an assignee and comments, so a counselling team can share the work.</p>
{table(["What you need", "In Haikuform", "Plan"], [
  ("Topic-based questions", "Logic and multiple endings", "Free"),
  ("Booked session times", "Booking question", "Free"),
  ("Marksheets and reports", "File upload, with camera on phones", "Free"),
  ("Paid counselling sessions", "Payments through Razorpay, Stripe or PayPal, 0% Haikuform fee", "Free"),
  ("Parent consent", "Consent question and confirmation email to parent", "Free"),
  ("Forms in Hindi and other languages", "Many languages, with AI auto-translation" + NEW, "Check plan"),
  ("Your school's own domain and no badge", "Custom domain, badge removal", "Starter"),
  ("Separate workspaces per school or branch", "Client workspaces", "Agency"),
], caption="See all plans on the pricing page.")}
<p>Related templates: <a href="/templates/education/school-admission-enquiry-form">school admission enquiry</a>, <a href="/templates/personality-quizzes/career-path-quiz">career path quiz</a>, <a href="/templates/personality-quizzes/learning-style-quiz">learning style quiz</a> and <a href="/templates/education/course-evaluation-survey">course evaluation survey</a>. Our <a href="/industries/education">education</a> page covers more forms for schools.</p>

<p>If counselling requests are part of how you find students, our guide to <a href="/education-lead-generation">education lead generation</a> shows how to track them from first click to admission.</p>

<h2>For career counsellors and consultants</h2>
<p>If counselling is your business, your counselling form is also your lead form. A few changes help it bring in paying clients:</p>
{ul(["<b>Ask budget and timing early</b> for study-abroad and admissions requests, so you can prioritise.",
     "<b>Offer a free first call</b> with a booking question, and a paid package after it.",
     "<b>Track where requests come from</b> with UTM hidden fields, so you know which webinar, post or ad works. Our <a href='/guides/utm-tracking-forms'>UTM tracking guide</a> explains how.",
     "<b>Score requests</b> by class, exam dates and budget, so you call the most urgent first.",
     "<b>Put a career quiz first.</b> A short quiz that ends with an offer to book a session about the result often brings in more requests than a plain form, because students get something useful first."])}

<h2>Mistakes to avoid</h2>
{ul(["<b>Too many required questions.</b> A student who wants to talk shouldn't have to write an essay first.",
     "<b>Asking for sensitive details on the form.</b> Leave them for the conversation.",
     "<b>No word on who reads it.</b> Students hold back if they don't know who will see their answers.",
     "<b>No crisis numbers.</b> Always say the form is not for emergencies and what to do instead.",
     "<b>One shared inbox for everything.</b> Route by topic and limit access.",
     "<b>No reply time.</b> Say when they'll hear back, and keep to it."])}
'''
    faq = [
     ("What is a student counselling form?", "A form a student or parent fills in to ask for counselling, sharing the basics a counsellor needs before the first session: who the student is, what they'd like help with and when they can meet."),
     ("What should a student counselling form include?", "Student details, the topic, optional academic background, previous counselling, availability, preferred mode, and consent, including a parent's consent for under-18s."),
     ("Should a counselling form ask about mental health?", "Keep it to what's needed to arrange a conversation. Let the counsellor ask about feelings and events in person, and give crisis numbers on the form."),
     ("Do I need parent consent?", "In India, the DPDP Act, 2023 requires verifiable parental consent to process the personal data of anyone under 18. Check the rules where you work."),
     ("Can students book a session from the form?", "Yes. Add a booking question with your counsellors' time slots so the student picks a time as they submit."),
     ("Can I take payment for counselling sessions?", "Yes. Haikuform takes payments through Razorpay, including UPI, Stripe or PayPal on the Free plan, with 0% Haikuform fee. Payment provider fees apply."),
     ("Is a student counselling form free to make?", "Yes. You can build one on Haikuform's Free plan, with fair use of 5,000 responses a month."),
    ]
    ypage("/student-counselling-form", ("Templates", "/templates"), "Student Counselling Form: What to Include, Free Template | Haikuform",
      "How to make a student counselling form for career, admissions and school wellbeing requests: questions to ask, parent consent, privacy, safety and follow-up.",
      "Student counselling form: what to ask and how to set it up",
      "A short, kind form that gets students to the right counsellor, with the context they need and the care their answers deserve.",
      "A student counselling form should ask for the student's name, class and contact, what they'd like help with, optional academic background, previous counselling, a session time and consent, with a parent's consent for under-18s. Keep it short, leave sensitive details for the conversation, say who reads the answers, and state that the form is not for emergencies.",
      body, faq, "Guide", related=("admission-enquiry-form", ("/industries/education", "Forms for education", "Admissions, enquiries, quizzes and feedback for schools."), "/lead-capture-form", "booking-form"),
      lede_scene=figure(phone))
