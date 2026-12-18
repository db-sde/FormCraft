from alt import *

def build():
    phone = scene_phone_custom([
        q(1, "Which role are you applying for?", opts("Sales executive", "Store associate", "Delivery driver", pick=0)),
        q(2, "Are you legally allowed to work in this country?", opts("Yes", "No, I'd need sponsorship", pick=0)),
        q(3, "Upload your CV", '<div class="field" style="display:flex;gap:8px;align-items:center"><span>📄</span><span class="typing" style="--w:16ch">cv-sam-lee.pdf</span></div>'),
        done("Application received", "We'll reply within 5 working days."),
    ], "A phone showing a job application: role, right to work, CV upload, then a confirmation",
       cap="Applicants upload a CV without signing in to anything, and get a clear reply time.")

    route = scene_route("Job application", [("Name", "Sam Lee"), ("Role", "Sales executive"), ("Notice", "30 days"), ("CV", "Uploaded")],
        [("grid", "Google Sheets", "Added to the hiring tracker"), ("users", "Hiring manager", "Review status: New"), ("mail", "Email", "Confirmation to applicant")],
        cap="Each application lands in your tracker with a review status and a PDF copy.")

    check = scene_checklist("Before you publish the form", ["Every question is job-related", "No date of birth or marital status", "Salary history removed where banned", "Right-to-work asked as a yes or no", "Privacy notice linked", "Another way to apply offered"], "A checklist of six legal and fairness checks for a job application form", cap="A quick check keeps the form fair and lawful.")

    body = f'''
<h2>What a job application form is for</h2>
<p>A job application form collects the same information from every candidate, in the same order. That's its real value. CVs vary wildly in length, layout and what they include; a form lets you compare applicants fairly on the things the job actually needs, and it gives you a record of how you decided.</p>
<p>A good form is short enough that strong candidates finish it, specific enough to screen out people who clearly don't meet the basic requirements, and careful about what it asks, because some questions are unlawful in many places.</p>
<p>This guide covers the sections to include, sample questions by role, the questions to avoid, and how to handle applications once they arrive. It's general guidance, not legal advice: employment law differs by country, state and city, so check your form with an adviser before you publish it.</p>

<h2>The sections of a job application form</h2>
{table(["Section", "What to ask", "Notes"], [
  ("Position", "The role, location and how they heard about it", "Use a list if you're hiring for several roles"),
  ("Contact details", "Name, email, phone, city", "A full address is rarely needed at this stage"),
  ("Right to work", "Are you legally allowed to work here? Will you need sponsorship?", "Ask as yes or no, not citizenship"),
  ("Availability", "Start date, notice period, shifts or hours", "Essential for shift work"),
  ("Work history", "Recent roles, employers, dates and main duties", "Or a CV upload instead"),
  ("Education and certificates", "Qualifications and licences the job requires", "Skip graduation years"),
  ("Skills", "The specific skills the role needs", "Ratings or short examples"),
  ("Role questions", "Two or three questions about the work", "Short answers beat essays"),
  ("Uploads", "CV, cover letter, portfolio", "Say which file types you accept"),
  ("References", "Names and contacts, or \"available on request\"", "Often better collected later"),
  ("Consent and declaration", "Privacy notice and confirmation the answers are true", "Link to your privacy policy"),
], hl=-1, caption="Sections for a general job application form.")}
<p>You won't need all of them for every role. A retail weekend job might need contact details, availability and two questions. A senior engineering role might rely on a CV and a portfolio link, with three role questions.</p>

<h2>Sample questions by role</h2>
<h3>Software developer</h3>
{ul(["Which languages and frameworks have you used in production in the last two years?",
     "Link to your GitHub, portfolio or a project you're proud of (optional).",
     "Tell us about a bug that took you a long time to find. What was it?",
     "Do you prefer remote, hybrid or office work?"])}
<p>Template: <a href="/templates/hr-recruiting/software-developer-job-application-form">software developer job application form</a>.</p>
<h3>Sales executive</h3>
{ul(["What's the largest deal you've closed, and how long did it take?",
     "Which CRM tools have you used?",
     "Describe how you'd research a new account before the first call.",
     "Do you hold a valid driving licence? (Only if the role involves driving.)"])}
<p>Template: <a href="/templates/hr-recruiting/sales-executive-job-application-form">sales executive job application form</a>.</p>
<h3>Retail and store staff</h3>
{ul(["Which days and shifts can you work?",
     "Have you worked with a till or point-of-sale system?",
     "How would you handle a customer who wants to return an item without a receipt?",
     "When could you start?"])}
<p>Template: <a href="/templates/hr-recruiting/retail-store-staff-job-application-form">retail store staff application</a>.</p>
<h3>Delivery driver</h3>
{ul(["Which licence do you hold, and for how long?",
     "Do you have your own vehicle? Which type?",
     "Which areas do you know well?",
     "Are you comfortable lifting parcels of up to the weight the job requires?"])}
<p>Template: <a href="/templates/hr-recruiting/delivery-driver-job-application-form">delivery driver application</a>.</p>
<h3>Internships</h3>
{ul(["Which course are you studying, and when does it finish?",
     "Which dates are you available for the internship?",
     "What would you most like to learn with us?",
     "Upload a CV or a short sample of your work."])}
<p>Template: <a href="/templates/hr-recruiting/internship-application-form">internship application form</a>.</p>

<h2>Questions to avoid on a job application</h2>
<p>Many questions that seem harmless can expose you to discrimination claims, because they reveal protected characteristics or let bias in. In the United States, federal laws such as Title VII of the Civil Rights Act, the Age Discrimination in Employment Act, the Americans with Disabilities Act, the Genetic Information Nondiscrimination Act, USERRA and the Immigration and Nationality Act all bear on what you ask, and many states and cities add their own rules. In the United Kingdom, the Equality Act 2010 protects nine characteristics, including age, disability, pregnancy and maternity, race, religion or belief, sex and sexual orientation. Other countries have similar laws. As a rule, leave these out:</p>
{table(["Avoid asking", "Why", "Ask this instead, if you need to"], [
  ("Date of birth or age", "Can reveal age", "Are you over the minimum legal age for this job?"),
  ("Graduation years", "Can reveal age", "Do you hold the required qualification?"),
  ("Marital status, children, pregnancy", "Protected characteristics", "Can you work the hours this role requires?"),
  ("Health, disability or medical history", "Protected; medical questions are restricted before an offer", "Can you perform the essential duties, with or without reasonable adjustments?"),
  ("Genetic information or family medical history", "Protected", "Nothing"),
  ("Citizenship or nationality", "Can lead to national-origin discrimination", "Are you legally allowed to work here? Will you need sponsorship?"),
  ("Religion", "Protected", "Can you work the scheduled days?"),
  ("Social Security or national ID number", "Not needed to assess a candidate, and a privacy risk", "Collect at hiring, not application"),
  ("Salary history", "Banned in a number of US states and cities", "What salary range are you looking for?"),
  ("Criminal record, at the first stage", "Restricted by fair-chance laws in many places", "Ask later, only if the role legally requires it"),
  ("Photo", "Can introduce bias", "Nothing; meet them in the interview"),
], hl=-1, caption="Common questions to leave out. Check local laws, which differ by country, state and city.")}
{figure(check)}

<h2>How to write good role questions</h2>
<p>Role questions do the most work on an application form, and they're the part most often copied from a generic template. A good role question:</p>
{ul(["<b>Comes from the job description.</b> Pick the two or three things that separate a strong hire from an average one, and ask about those.",
     "<b>Asks for an example, not an opinion.</b> \"Tell us about a time you calmed down an upset customer\" tells you more than \"How good are you with customers?\"",
     "<b>Has a short limit.</b> Ask for a few sentences. Long essays favour people with time to spare, not people who do the job well.",
     "<b>Is scored the same way for everyone.</b> Write down what a good answer looks like before you read any.",
     "<b>Avoids trick questions.</b> Puzzles and brain teasers rarely predict how someone will do the work."])}
<p>If you're unsure, ask the person who'll manage the new hire: \"What would you want to know before inviting someone to interview?\" Their answer is usually the best role question.</p>

<h2>Screening questions that save time</h2>
<p>A few yes-or-no questions at the start can save hours of reviewing applications that don't meet the job's legal or practical requirements. These are sometimes called knock-out questions:</p>
{ul(["<b>Right to work:</b> Are you legally allowed to work in this country?",
     "<b>Licences:</b> Do you hold a valid licence for this role, such as a driving or nursing licence?",
     "<b>Location:</b> Can you work at our site in the city named in the advert?",
     "<b>Hours:</b> Can you work the shifts listed?"])}
<p>Use them only for genuine requirements, and word them so a candidate can explain an exception. With logic, a candidate who answers no can see a polite message explaining the requirement, rather than wasting time on the rest of the form. Be careful not to screen out people unfairly: a requirement that excludes more people from one group needs a clear job-related reason.</p>
<p>Our guide to <a href="{BASE}/conditional-logic-forms">conditional logic in forms</a> shows how to set this up.</p>

<h2>CVs, portfolios and file uploads</h2>
<p>Most roles need a CV, and creative or technical roles often need a portfolio. A few things make uploads painless:</p>
{ul(["<b>Don't make candidates sign in</b> to upload. Some form tools need an account; in Haikuform, anyone can upload without signing in.",
     "<b>Say which file types and sizes you accept,</b> such as PDF or Word up to 10 MB. Haikuform allows files up to 10 MB on Free, 50 MB on Starter and 100 MB on higher plans.",
     "<b>Offer a link field</b> for portfolios, GitHub or video, instead of large uploads.",
     "<b>Don't ask for the same information twice.</b> If you require a CV, keep work history short or optional."])}

<h2>Handling applications once they arrive</h2>
<p>The form is only the first step. Decide how you'll review applications before you publish it:</p>
{ol(["<b>Send an automatic confirmation</b> with the role, what happens next and when they'll hear from you.",
     "<b>Collect every application in one place,</b> such as a Google Sheet or your applicant tracking system.",
     "<b>Use a review status</b> such as New, Shortlisted, Interview, Offer and Not progressing.",
     "<b>Score against the same criteria</b> for every candidate. A short scorecard keeps reviews consistent.",
     "<b>Book interviews with a booking form</b> so candidates choose a slot that suits them.",
     "<b>Reply to everyone,</b> including people you don't progress. It costs a template email and protects your reputation."])}
{figure(route)}
<p>In Haikuform you can add review status, comments and approval steps to each application, keep a PDF of each one, and send answers to Google Sheets, Slack or a webhook. The <a href="/templates/hr-recruiting/interview-slot-booking-form">interview slot booking form</a> and the <a href="/templates/hr-recruiting/interview-feedback-scorecard">interview feedback scorecard</a> cover the next steps. For larger hiring teams, our <a href="/applications">applications</a> page explains approval steps and review workflows.</p>

<h2>Making the form fair and accessible</h2>
{ul(["<b>Keep it short.</b> Long forms put off people with caring responsibilities, people applying from phones and people with some disabilities.",
     "<b>Write plain questions.</b> Avoid jargon that only insiders would know.",
     "<b>Offer another way to apply,</b> such as email or phone, for people who can't use an online form.",
     "<b>Make it work with screen readers and keyboards,</b> with clear labels and error messages.",
     "<b>Ask about adjustments for the interview,</b> not about disabilities.",
     "<b>Show the closing date and the salary range</b> where you can. Many places now require salary ranges in job adverts."])}

<h2>Privacy and how long to keep applications</h2>
<p>Applications contain personal data, so treat them carefully. Tell candidates in a short privacy notice what you collect, why, who sees it and how long you'll keep it. Keep applications only as long as you need them for the hiring decision and any legal retention period where you operate, then delete them. If you'd like to keep a candidate on file for future roles, ask their permission on the form. Restrict access to the hiring team, and don't forward applications by personal email.</p>
<p>Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform does not yet have its own SOC 2 report. Business plans add SAML single sign-on, SCIM and an audit log, which help larger hiring teams control who can see applications.</p>

<h2>Application forms for different hiring situations</h2>
<h3>High-volume hourly hiring</h3>
<p>Shops, restaurants, warehouses and delivery firms may get hundreds of applications a week. Keep the form to availability, location, right to work and two short questions, make it work well on a phone, and let candidates book an interview slot straight after applying. A QR code on a poster in the store can bring in local applicants.</p>
<h3>Campus and graduate hiring</h3>
<p>Ask for the course, expected completion date, preferred locations and interests, and use logic to show different questions for different programmes. Don't ask for graduation years beyond what the programme needs, and judge on skills rather than the name of the college.</p>
<h3>Freelancers and contractors</h3>
<p>Ask for rates, availability, a portfolio and the type of work they want. A contractor isn't an employee, so many employee-style questions don't apply, but the same care about personal data does.</p>
<h3>Internal applications</h3>
<p>For internal moves, ask about the current role, the manager's awareness of the application and why the new role appeals. Keep it confidential to the hiring team.</p>

<h3>Volunteers</h3>
<p>Volunteer roles usually need a shorter form that asks about availability, interests and any checks the role needs. Our <a href="/volunteer-sign-up-form">volunteer sign-up form template</a> is a good starting point.</p>

<h2>Measuring your application process</h2>
<p>A few numbers tell you whether your form is helping or hurting:</p>
{table(["Measure", "What it tells you", "What to do if it's poor"], [
  ("Completion rate", "How many people who start the form finish it", "Cut questions and test on a phone"),
  ("Time to first reply", "How long candidates wait to hear from you", "Set a reply target and assign an owner"),
  ("Applicants by source", "Which job boards and channels bring good candidates", "Spend more on the channels that lead to hires"),
  ("Shortlist rate", "How many applicants meet the basic requirements", "Make the advert's requirements clearer"),
  ("Offer acceptance", "Whether candidates still want the job at the end", "Check pay, process length and how you communicate"),
], hl=-1, caption="Simple measures for an application process.")}
<p>Our guide to <a href="{BASE}/form-conversion-rate-benchmarks">form completion rates</a> has more on what a good completion rate looks like.</p>

<h2>A job application form template you can copy</h2>
<p>Here's a simple structure that works for most roles:</p>
{ol(["Which role are you applying for? (list)",
     "Full name, email, phone and city",
     "Are you legally allowed to work here? Will you need sponsorship? (yes or no)",
     "When could you start, and what's your notice period?",
     "Upload your CV (PDF or Word) or paste a LinkedIn link",
     "Two role-specific questions (short answers)",
     "What salary range are you looking for? (optional where allowed)",
     "How did you hear about this role?",
     "Consent to our privacy notice, and permission to keep your details for future roles (optional)"])}
<p>Start from the <a href="/templates/hr-recruiting/job-application-form">job application form template</a>, add your logo, and connect it to your hiring sheet. It's free on every Haikuform plan.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Copying an old paper form</b> full of questions nobody reads, or that are now unlawful.",
     "<b>Requiring a CV and a full work history.</b> Candidates won't type out what they've just uploaded.",
     "<b>No reply date.</b> Silence is the most common complaint candidates have.",
     "<b>Forgetting phones.</b> Many applicants, especially for hourly roles, apply on a phone.",
     "<b>Keeping applications forever.</b> Set a retention period and stick to it."])}
'''
    faq = [
     ("What should a job application form include?", "The role, contact details, a right-to-work question, availability, work history or a CV upload, qualifications the role needs, two or three role questions, and a privacy consent. Leave out questions about age, family, health, religion and citizenship."),
     ("What questions are illegal on a job application?", "It depends on where you hire. In the United States, questions that reveal protected characteristics, such as age, religion, disability, genetic information or national origin, can expose you to discrimination claims, and many states and cities ban questions about salary history or early criminal-record questions. Check local law."),
     ("Can I ask if someone is a citizen on an application?", "Usually not. Ask instead whether they're legally allowed to work in the country and whether they'll need sponsorship."),
     ("Should applicants need an account to apply?", "No. Requiring a sign-in loses candidates. In Haikuform, applicants can fill in the form and upload a CV without signing in."),
     ("How long should a job application form be?", "As short as the role allows. For most hourly roles, 8 to 12 questions are enough. For senior roles, rely on a CV and a few role questions."),
     ("Is there a free job application form template?", "Yes. Haikuform's job application form template, and versions for developers, sales, retail, delivery and internships, are free on every plan."),
    ]
    pillar("job-application-form-template", "Job application form template: questions, examples and what not to ask | Haikuform",
      "A free job application form template, with the sections to include, sample questions by role, questions to avoid by law, screening questions and how to review applications.",
      "Job application form template: what to ask and what to avoid", "The sections every job application needs, sample questions for five common roles, the questions to leave out, and a simple process for reviewing applications fairly.",
      "A job application form should ask only what the job needs: the role, contact details, right to work, availability, work history or a CV, required qualifications and two or three role questions, plus a privacy consent. Avoid questions about age, family, health, religion, citizenship and, in many places, salary history and criminal records at the first stage.",
      body, faq, kind="Guide", related=("admission-enquiry-form", "client-intake-questionnaire", "conditional-logic-forms", "form-conversion-rate-benchmarks"),
      lede_scene=figure(phone))
