from common import *

def build():
    ph = scene_phone_custom([
        q(1, "What's the main thing you'd like help with?", opts("Grow my business", "Fix my website", "Plan a launch", pick=1)),
        q(2, "What's your budget for this project?", opts("Under $2,000", "$2,000 to $5,000", "Over $5,000", pick=1)),
        q(3, "When would you like to start?", field("Early March")),
        done("Thanks, we've got everything we need", "We'll read this before our first call."),
    ], "A client intake questionnaire on a phone, asking about the goal, budget and start date, one question at a time",
       "A short intake questionnaire, one question at a time on a phone.")
    route = scene_route("New client intake", [("Name", "Priya Shah"), ("Service", "Website redesign"), ("Budget", "$2,000 to $5,000"), ("Start", "Early March")],
        [("grid", "Google Sheets", "New row added"), ("chat", "Slack", "#new-clients ping"), ("cal", "Booking", "Discovery call picked")],
        cap="One submission adds a row to your client sheet, pings your team and books the first call.")

    gen = ol([
        "<b>Full name</b> and <b>preferred name</b>, so you address people the way they like.",
        "<b>Email and phone</b>, with a question about which they prefer for updates.",
        "<b>Business or organisation name</b> and website, if the client has one.",
        "<b>What they need help with</b>, as a multiple-choice question with an \"Other\" option.",
        "<b>What a good result looks like</b>, in their own words.",
        "<b>Timeline</b>: when they want to start and any fixed deadline.",
        "<b>Budget range</b>, as ranges rather than an open number.",
        "<b>What they've tried before</b>, and what did or didn't work.",
        "<b>Who else is involved</b> in decisions or sign-off.",
        "<b>How they found you</b>, so you know which marketing works.",
        "<b>Files</b>: a brief, brand guidelines or past reports, as an optional upload.",
        "<b>Anything else</b> they'd like you to know before you start.",
    ])

    ind = table(["Business", "Questions to add", "Template"], [
        ("Agency or freelancer", "Brand assets, examples they like and dislike, decision-maker, launch date", '<a href="/templates/agencies-freelancers/agency-client-onboarding-form">Agency client onboarding</a>'),
        ("Web design", "Number of pages, current site, content ready or not, hosting and domain access", '<a href="/templates/agencies-freelancers/website-design-project-brief-form">Website project brief</a>'),
        ("Coach or consultant", "Goals for the next 3 to 6 months, what success means, preferred session times", '<a href="/templates/bookings/paid-consultation-booking-form">Paid consultation booking</a>'),
        ("Personal trainer", "Training history, goals, available days, any injuries they want you to know about", '<a href="/templates/health-wellness/personal-training-intake-form">Personal training intake</a>'),
        ("Salon or spa", "Treatments wanted, sensitivities to products, how they found you", '<a href="/templates/hospitality-retail/salon-spa-client-intake-form">Salon and spa intake</a>'),
        ("Real estate", "Buying or selling, area, budget, timeline, finance arranged", '<a href="/templates/real-estate/seller-listing-intake-form">Seller listing intake</a>'),
        ("Vet clinic", "Pet's name, species, age, past treatment, reason for visit", '<a href="/templates/health-wellness/vet-pet-patient-intake-form">Vet patient intake</a>'),
        ("Accountant or bookkeeper", "Business structure, software used, year end, what's overdue", tbd("template to add")),
        ("Law firm", "Matter type, other parties (for a conflict check), key dates, documents", tbd("template to add")),
    ], hl=-1, caption="Starting questions by business type. Adjust them to your service and local rules.")

    body = f'''
<h2>What is a client intake questionnaire?</h2>
<p>A client intake questionnaire is the set of questions you send a new client before you start working together. It collects who they are, what they need, their timeline and budget, and anything you must know to do the job well. Some businesses call it an intake form, a new client form or a discovery questionnaire. The idea is the same: gather the facts once, in writing, so the first meeting is spent on the work rather than on admin.</p>
<p>A good intake questionnaire does three jobs. It saves you from asking the same questions on every first call. It helps you decide whether a client is a good fit before you commit time. And it gives the client a clear, professional first experience, which sets the tone for the rest of the project.</p>

<h2>When to send it</h2>
<p>Most businesses send the intake questionnaire at one of three points:</p>
{ul(["<b>Before a discovery call</b>, so you can prepare and decide whether the call is worth having. Keep this version short: five to eight questions.",
     "<b>Right after a client says yes</b>, to collect everything you need to start. This version can be longer, with uploads and detailed questions.",
     "<b>Before each new project</b> with an existing client, as a shorter brief that skips what you already know."])}
<p>If you only use one, put it on your website as the first step of working with you, and link it from your booking page and welcome email. See our <a href="/client-intake">client intake forms</a> page for how Haikuform handles each stage.</p>
{figure(ph)}

<h2>The questions every intake questionnaire needs</h2>
<p>These twelve questions work for almost any service business. Use them as a base, then add the questions for your field from the next section.</p>
{gen}
{callout("Ask only what you'll use", "Every extra question costs you some completions. Before you add a question, ask yourself what you'll do with the answer. If the answer is nothing, leave it out.")}

<h2>Questions by type of business</h2>
<p>The general questions cover the basics. Each kind of business then needs a few questions of its own. Here are the ones we see most often, with a Haikuform template you can start from.</p>
{ind}
<p>Some fields have legal rules about what you collect and how you store it, such as client confidentiality for lawyers or privacy laws for health details. Check what applies to you, ask only for the details you need, and tell clients how you'll use them.</p>

<p>Coaches, agencies and salons each have a page of their own with more forms to start from: <a href="/industries/coaches">forms for coaches</a>, <a href="/industries/agencies">forms for marketing agencies</a> and <a href="/industries/salons-spas">forms for salons and spas</a>.</p>

<h2>How to write intake questions people actually answer</h2>
<h3>Use choices where you can</h3>
<p>Multiple-choice questions are faster to answer and easier to sort later. "What do you need help with?" with five options and an "Other" box gets better data than an open text box. Keep open questions for the answers you really want in the client's own words, such as their goals.</p>
<h3>Ask about budget with ranges</h3>
<p>Many people won't type a number into an open budget box. Ranges like "Under $2,000, $2,000 to $5,000, over $5,000" feel safer, and they still tell you whether the project fits.</p>
<h3>Use logic so people skip what doesn't apply</h3>
<p>If someone picks "Website redesign", ask about their current site. If they pick "Brand identity", skip it. Conditional logic keeps each client's questionnaire as short as it can be. Our <a href="{BASE}/conditional-logic-forms">guide to conditional logic</a> shows how to set this up.</p>
<h3>Explain why you ask sensitive questions</h3>
<p>A short line under a question, like "We ask this so we can plan your sessions safely", makes people more willing to answer. It also reminds you to only ask what you need.</p>
<h3>Group questions into short sections</h3>
<p>Start with easy questions like name and email, move to the project, then finish with optional extras like uploads. A progress bar helps people see they're nearly done.</p>
<h3>Make it easy on a phone</h3>
<p>Many clients will open your questionnaire from an email on their phone. One question at a time, large tap targets and no tiny text boxes make a big difference. Haikuform shows forms one question at a time by default, or as a classic page if you prefer.</p>

<h2>How to build a client intake questionnaire in Haikuform</h2>
{ol(["Pick a template from our <a href=\"/templates\">template library</a>, such as Agency client onboarding, or describe your questionnaire to the AI form builder on a paid plan.",
     "Edit the questions to match your service, and delete any you won't use.",
     "Add logic so each service type sees its own questions.",
     "Add a file upload question for briefs, brand files or documents.",
     "Add a booking question at the end, so clients pick their first call time as they finish. Bookings are on every plan; Google Calendar sync starts on Starter.",
     "Connect Google Sheets, Slack or a webhook so each new client lands where your team works.",
     "Share the link, embed it on your website or add it to your welcome email."])}
{figure(route)}


<h2>A sample client intake questionnaire</h2>
<p>Here is a complete example for a small marketing or design studio, as it might look in Haikuform. The question type is in brackets. Questions marked "if" only appear when an earlier answer calls for them.</p>
{table(["#", "Question", "Type"], [
  ("1", "What's your name, and what should we call you?", "Short text"),
  ("2", "What's the best email for project updates?", "Email"),
  ("3", "What's your business called, and do you have a website?", "Short text and website"),
  ("4", "What would you like help with?", "Multiple choice: brand, website, ads, content, other"),
  ("5", "If website: how many pages do you think you'll need?", "Multiple choice: 1 to 5, 6 to 15, 16+"),
  ("6", "If website: is your content written, or do you need help with it?", "Multiple choice"),
  ("7", "If ads: which channels are you using now?", "Checkboxes"),
  ("8", "In a sentence or two, what would make this project a success for you?", "Long text"),
  ("9", "When would you like to start, and is there a fixed deadline?", "Date"),
  ("10", "What's your budget range?", "Multiple choice: four ranges"),
  ("11", "Who else will review or approve the work?", "Short text"),
  ("12", "Share two or three brands or websites you like, and why.", "Long text"),
  ("13", "Upload a brief or brand guide, if you have one.", "File upload, optional"),
  ("14", "How did you hear about us?", "Dropdown"),
  ("15", "Pick a time for a 30-minute call.", "Booking"),
], hl=-1, caption="An example intake questionnaire. Logic shows questions 5 to 7 only to people who choose those services.")}
<p>Most clients see 11 or 12 of these 15 questions, because logic hides the rest. That keeps the questionnaire around three to four minutes on a phone, which is about as long as most people will happily spend before a first call.</p>

<h2>Common mistakes with intake questionnaires</h2>
{ul(["<b>Asking everything up front.</b> A 40-question form before the first call tells the client you value your process more than their time. Move detailed questions to onboarding.",
     "<b>Only open text boxes.</b> They're slow to answer on a phone and hard to compare later. Use choices for anything you'll sort or filter.",
     "<b>Asking for passwords or card numbers.</b> These don't belong in a form's text field. Use a password manager's sharing or a proper payment question instead.",
     "<b>No confirmation.</b> Clients should see a clear thank-you screen and get an email saying what happens next and when.",
     "<b>Answers stuck in an inbox.</b> If submissions only arrive by email, they get lost. Send them to a sheet or CRM too.",
     "<b>Never updating the form.</b> Your services change. Check the questionnaire against your current offer every few months."])}

<h2>Online form, PDF or document?</h2>
<p>Some businesses still send intake questionnaires as a Word document or a fillable PDF. That works, but it puts the effort on the client: download, fill in, save, attach, reply. Answers come back in different formats, and you copy them into your own systems by hand.</p>
<p>An online form fixes most of that. The client answers on any device, required questions can't be skipped, logic hides what doesn't apply, and every answer lands in the same place in the same format. You can still give clients a PDF copy of their answers afterwards if they want one. The one case for a document is a questionnaire a client needs to work on over several days with colleagues; even then, a form that saves progress usually works better.</p>

<h2>What to do with the answers</h2>
<p>The questionnaire is only useful if the answers reach the right place quickly. A simple routine works for most small teams:</p>
{ul(["Send every submission to one client sheet or your CRM, so nothing lives only in an inbox.",
     "Notify the person who'll run the first meeting, with a link to the answers.",
     "Read the answers before the call and note two or three questions to ask.",
     "Tag clients who aren't a good fit, and reply kindly with a referral if you can.",
     "Review your questions every few months. If nobody uses a question's answers, remove it."])}
<p>Haikuform saves unfinished answers on paid plans, so you can follow up with a client who started the questionnaire but didn't finish. See <a href="/help/unfinished-responses">how unfinished responses work</a>.</p>

<h2>Intake questionnaire vs onboarding questionnaire</h2>
<p>The two are often confused. An intake questionnaire comes first and helps you decide whether and how to work with someone. An onboarding questionnaire comes after the client has signed and collects the access, files and preferences you need to start. Many small businesses combine them into one form. If yours is long, splitting them keeps each one short. Our <a href="{BASE}/client-onboarding-questionnaire">client onboarding questionnaire guide</a> covers the second step.</p>

<h2>Keeping client information safe</h2>
<p>Intake answers often include contact details, business information and sometimes personal details. A few habits protect your clients and your business:</p>
{ul(["Only ask for what you need, and don't ask for passwords. Ask clients to share access through a password manager or the service's own sharing feature instead.",
     "Limit who on your team can see responses.",
     "Delete old submissions you no longer need.",
     "Tell clients how you'll use and store their answers, in a line on the form or a link to your privacy policy."])}
<p>Haikuform stores data in Sydney, Australia, on Supabase and Vercel infrastructure. Our <a href="/security">security page</a> explains what we do and what we haven't certified yet.</p>
'''
    faq = [
     ("What should a client intake questionnaire include?", "Contact details, what the client needs, their goals, timeline, budget range, who makes decisions, how they found you and an optional file upload. Then add questions specific to your type of business."),
     ("How long should a client intake form be?", "Before a first call, five to eight questions is usually enough. After a client signs, a longer form is fine if logic skips the questions that don't apply."),
     ("What's the difference between an intake form and an onboarding form?", "An intake form helps you decide whether and how to work with a client. An onboarding form collects what you need to start once they've signed."),
     ("Should I ask about budget on an intake form?", "Yes, as ranges rather than an open number. Ranges get more answers and still tell you whether the project fits."),
     ("Can clients book a call at the end of the intake form?", "Yes. In Haikuform you can add a booking question at the end, so the client picks a time as they finish. Google Calendar sync is on Starter and above."),
     ("Is there a free client intake form template?", "Yes. Haikuform has free intake templates for agencies, salons, trainers, vets, real estate and more, and they work on the Free plan."),
    ]
    pillar("client-intake-questionnaire", "Client intake questionnaire: questions, examples and a free template | Haikuform",
      "What to ask new clients before you start: 12 core questions, extra questions by type of business, tips for writing them and how to build your questionnaire.",
      "Client intake questionnaire: what to ask and how to build one", "The questions to ask a new client before you start, with examples for different types of business and a free template.",
      "A client intake questionnaire collects a new client's details, needs, goals, timeline and budget before you start work. Keep it short before a first call, use multiple choice and logic to save time, ask budget as ranges, and send every answer straight to your client sheet or CRM.",
      body, faq, kind="Guide", related=("client-onboarding-questionnaire", "conditional-logic-forms", "booking-form", "quote-request-form"),
      lede_scene=figure(scene_logic(cap="Logic in Haikuform shows each client only the questions for their service.")))
