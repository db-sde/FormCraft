from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "What would you like help with?", opts("More leads from our website", "Better quality leads", "Faster follow-up", pick=1)),
        q(2, "How big is your sales team?", opts("Just me", "2 to 10", "11 or more", pick=1)),
        q(3, "When are you hoping to start?", opts("This month", "This quarter", "Just researching", pick=0)),
        done("You're a great fit. Pick a time to talk.", "Calls are 20 minutes, with a specialist for your team size."),
    ], "A lead generation form on a phone: need, team size, timing, then a booking offer for a qualified lead", "A lead form that qualifies as it goes: people who are ready get a booking slot straight away."))
    funnel = figure(scene_funnel([("Visitors who see the form", "100%", 100), ("Answer the first question", "42%", 72), ("Reach contact details", "31%", 56), ("Submit", "26%", 46), ("Qualified and book a call", "9%", 24)],
        "A funnel showing illustrative drop-off from form views to booked calls", note="Illustrative numbers. Your own drop-off per question appears in Haikuform's analytics."))
    score = figure(scene_bars("Lead score from answers", [("Starting this month", 30, "+30", True), ("Team of 2 to 10", 20, "+20", True), ("Budget confirmed", 25, "+25", True), ("Work email", 10, "+10", True), ("Just researching", 5, "+5", False)],
        "Bar chart of points added to a lead score by different answers", note="Example scoring. Leads with 60 points or more see the booking page."))
    flds = fields([
        ("What do you need help with?", "Multiple choice", "Shows intent and routes the lead"),
        ("Company size or team size", "Multiple choice", "Tells you which plan or service fits"),
        ("Budget range", "Multiple choice", "Qualifies without asking for an exact number"),
        ("Timeline", "Multiple choice", "Separates hot leads from researchers"),
        ("Your role", "Multiple choice", "Shows whether you're talking to the decision maker"),
        ("Name", "Short text", "For a personal reply"),
        ("Work email", "Email, validated", "Business email domains tell you the company"),
        ("Phone (optional)", "Phone, validated", "For fast follow-up when people want a call"),
        ("Company website (optional)", "Website", "Lets sales research before the call"),
        ("Hidden: source, campaign, page", "Hidden fields", "Shows which channels bring leads that buy"),
    ])
    gallery = table(["Template", "Type of lead form"], [
        (tl("lead-generation/lead-capture-form", "Lead capture form"), "A short general lead form for any site"),
        (tl("contact-website/contact-sales-form", "Contact sales form"), "Sales enquiries with team size and budget"),
        (tl("sales-quotes/sales-discovery-call-form", "Sales discovery call form"), "Qualify, then book a call"),
        (tl("lead-generation/free-website-audit-request-form", "Free website audit request"), "An offer that gives value first"),
        (tl("lead-generation/ebook-download-form", "Ebook download form"), "Gated content"),
        (tl("lead-generation/marketing-readiness-assessment-quiz", "Marketing readiness assessment quiz"), "A scored quiz that qualifies"),
        (tl("lead-generation/free-home-demo-request-form", "Free home demo request"), "Product demos at home"),
        (tl("lead-generation/coaching-client-application-form", "Coaching client application"), "Application-style lead form for high-ticket services"),
        (tl("sales-quotes/home-renovation-quote-form", "Home renovation quote form"), "Quote request that captures the job"),
        (tl("sales-quotes/solar-installation-quote-form", "Solar installation quote form"), "Multi-step funnel for paid ads"),
        (tl("agencies-freelancers/agency-discovery-call-booking-form", "Agency discovery call booking"), "Lead form with a booking at the end"),
        (tl("lead-generation/training-course-finder-quiz", "Training course finder quiz"), "Recommend a product from a few answers"),
    ], hl=-1, caption="Free Haikuform lead generation templates. Every one is editable and works on every plan.")
    body = f'''<h2>What a lead generation form does</h2>
<p>A lead generation form turns an interested visitor into a contact your team can follow up with. Good lead forms do two jobs at once. They make it easy for the right people to say yes, and they collect enough about each person to know who to call first. A form that only asks for name and email gets many leads but tells you nothing about them. A form that asks for everything gets very few. The best templates sit in between.</p>
{phone}
<h2>Six kinds of lead forms, and when to use each</h2>
{table(["Kind of form", "Best for", "What it asks"], [
    ("<b>Contact sales</b>", "B2B products and services", "Need, team size, timeline, contact details"),
    ("<b>Quote request</b>", "Trades, agencies, manufacturers", "The job, size, location, date, contact details"),
    ("<b>Gated content</b>", "Ebooks, reports, webinars", "Name, email and one or two qualifying questions"),
    ("<b>Quiz or assessment</b>", "Coaches, consultants, software", "Scored questions, then a result and contact details"),
    ("<b>Consultation booking</b>", "High-value services", "A few qualifying questions, then a time slot"),
    ("<b>Multi-step ad funnel</b>", "Paid social and search ads", "Three to five tap-to-answer questions, then contact details"),
], hl=-1)}
<p>Most businesses need two: one for people who are ready to talk, and one for people who are still learning. The first should lead straight to a call or quote. The second should offer something useful, such as a guide, an assessment or a webinar, and ask less.</p>
<h2>Fields to include</h2>
<p>Start with questions about the person's need, then qualifying questions, then contact details. People who've already answered a few easy questions are more likely to finish. Use multiple choice for anything you'll sort by, such as budget, timeline and team size, so the answers are clean enough to score.</p>
{flds}
<p>For more ideas, see our list of <a href="/guides/lead-qualification-questions">lead qualification questions</a> by industry.</p>
<h2>Free lead generation form templates</h2>
{gallery}
<p>Our <a href="/lead-capture-form">lead capture form</a> guide covers where to place the form, and our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> shows how to record the campaign behind each lead.</p>

<h2>Score leads from their answers</h2>
<p>Haikuform can add points to a score for each answer, then use the score to decide what happens next. A lead starting this month with a confirmed budget might score 75 and see your calendar. Someone just researching might score 20 and get a helpful guide instead. The score is saved with the response, so your sales team can sort by it. On Pro, AI lead scores add a second opinion based on what people write in free-text answers.</p>
{score}
<h2>How to build a lead form in Haikuform</h2>
{ol(["<b>Pick a template</b> above, or describe your form to the <a href='/ai-form-builder'>AI form builder</a>, for example a lead form for an IT services company that qualifies by team size and budget.",
     "<b>Write the first question about the visitor's need</b>, not about you. It should be easy to answer with one tap.",
     "<b>Add qualifying questions</b> with ranges as options, and give each answer points.",
     "<b>Add endings by score.</b> Send qualified leads to a booking question with your calendar, and others to a thank-you page with a useful resource.",
     "<b>Add hidden fields</b> for UTM source, campaign and the page the form was on.",
     "<b>Connect your tools.</b> Send leads to Google Sheets, Slack or a webhook on any plan, to HubSpot, Mailchimp, Airtable or Notion from Starter, and to Salesforce, Zoho CRM or Pipedrive from Pro.",
     "<b>Publish and test</b> on a phone, then embed it inline, as a popup or slide-in, or as a full-page form for ads."])}
<h2>Find and fix where leads drop off</h2>
<p>Every question costs some visitors. Haikuform shows drop-off for each question, so you can see which one loses the most people and change or remove it. Unfinished responses (from Starter) also save the answers of people who left partway, which is useful for leads who gave an email before dropping off, if your privacy notice allows you to follow up.</p>
{funnel}
<p>Changes that often help: make the first question a quick multiple choice, move the phone number later and make it optional, replace open questions with ranges, and split long forms into short steps. Test one change at a time. From Pro, A/B tests let you split traffic between two versions and keep the winner. Our <a href="/guides/form-conversion-rate-benchmarks">form conversion benchmarks</a> show what typical completion rates look like.</p>
<h2>Respond fast</h2>
<p>A lead is most interested in the minutes after they submit. Send an instant confirmation email, alert your team in Slack or Microsoft Teams, and let qualified leads book a call inside the form so nobody waits for a reply. Assign each lead to an owner in the responses table and add comments as the conversation moves on.</p>
<h2>Keep leads clean and compliant</h2>
<p>Spam and fake leads waste sales time. Use email and phone validation, CAPTCHA and duplicate blocking, and ask for a work email when you sell to businesses. If you'll add people to a mailing list, ask for consent with a separate checkbox that isn't ticked in advance, and link your privacy notice next to the submit button. Only ask for what you'll use.</p>
<h2>Lead forms by industry</h2>
<p>The same structure works almost everywhere, but the qualifying questions change. These are the questions that most often decide who gets called first.</p>
{table(["Industry", "Key qualifying questions", "Best next step"], [
    ("<b>Home services</b>", "Type of job, property type, postcode, when it's needed", "Instant quote range or a site visit booking"),
    ("<b>Real estate</b>", "Buying or renting, area, budget range, move-in date", "Viewing booking with the right agent"),
    ("<b>B2B software</b>", "Team size, current tool, main problem, timeline", "Demo booking for qualified leads"),
    ("<b>Agencies</b>", "Service, budget range, timeline, website", "Discovery call booking"),
    ("<b>Education</b>", "Course, study mode, start date, goal", "Brochure and a counsellor call"),
    ("<b>Coaching and consulting</b>", "Goal, biggest challenge, readiness to invest", "Application review, then a call"),
    ("<b>Financial and insurance advice</b>", "What they need cover or advice for, life stage, timeline", "Call back from an adviser"),
], hl=-1)}
<h2>Gated content forms: ask less, learn more</h2>
<p>When you offer a guide, report or webinar in exchange for an email, keep the form short: name, email and one or two questions that help you follow up, such as role and company size. Deliver the content on the ending page and by email, so people get it even if the email is mistyped. Then use the answers to decide who gets a sales follow-up and who gets your newsletter. A long form in front of a free guide feels like a bad trade and lowers sign-ups.</p>
<h2>Turn questions into the offer</h2>
<p>Some of the best lead forms don't look like lead forms. A quiz such as "How ready is your marketing for growth?" or a calculator that estimates savings gives the visitor something useful, and the answers qualify them at the same time. Haikuform supports scoring, calculations and multiple endings on every plan, so each result can show different advice and a different next step. People who finish a quiz have told you a lot more than people who download a PDF.</p>
<h2>Lead form mistakes to avoid</h2>
{ul(["<b>Asking for contact details first.</b> Ask about the visitor's need first.",
     "<b>Exact budgets.</b> Ranges are easier to answer and easier to score.",
     "<b>Every lead to one inbox.</b> Route by product, region or score.",
     "<b>No next step.</b> Tell people what happens and when, or let them book a time.",
     "<b>Not tracking source.</b> Without hidden fields you can't tell which campaigns bring buyers.",
     "<b>Copying a long form onto ads.</b> Ad traffic needs a shorter, tap-to-answer version."])}
<h2>Examples of good first questions</h2>
{ul(["A web agency: What would you like to improve on your website?",
     "A solar installer: Is this for a home or a business?",
     "A software company: What's the biggest problem you're trying to solve?",
     "A coach: Where do you feel most stuck right now?",
     "A recruiter: Are you hiring, or looking for a job?"])}
<p>Each one is easy to answer, about the visitor rather than the business, and splits people into groups you'll treat differently. For full examples, see our <a href="/guides/lead-generation-form-examples">lead generation form examples</a>.</p>'''
    faq = [("What fields should a lead generation form have?", "A question about the visitor's need, two or three qualifying questions such as team size, budget range and timeline, then name and email. Add phone and website only if you'll use them, and hidden fields for the source."),
           ("How many fields should a lead form have?", "As few as you need to decide what to do with the lead. Many good lead forms have four to seven questions, shown one or a few at a time, with the easy questions first."),
           ("How do I qualify leads with a form?", "Give each answer points, add them into a lead score, and use the score to show qualified leads a booking slot and others a helpful resource."),
           ("Can I send leads to my CRM?", "Yes. Haikuform sends leads to Google Sheets, Slack and webhooks on every plan, to HubSpot from Starter, and to Salesforce, Zoho CRM and Pipedrive from Pro."),
           ("Are these lead form templates free?", "Yes. Every template works on Haikuform's Free plan, which has unlimited forms, logic and scoring.")]
    schema = [{"@type": "ItemList", "name": "Lead generation form templates", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n} for i, n in enumerate(["Lead capture form", "Contact sales form", "Sales discovery call form", "Free website audit request", "Ebook download form", "Marketing readiness assessment quiz", "Free home demo request", "Coaching client application", "Home renovation quote form", "Solar installation quote form", "Agency discovery call booking", "Training course finder quiz"])]}]
    xpage("/lead-generation-form-template", ("Templates", "/templates"), "Lead generation form template: 12 free lead forms that qualify | Haikuform",
          "Free lead generation form templates for sales, quotes, gated content, quizzes and ad funnels. Which fields to ask, how to score leads and how to cut drop-off.",
          "Lead generation form templates", "Free lead form templates that ask the right questions, score every lead and send the best ones straight to a call.",
          "A lead generation form should ask about the visitor's need first, then two or three qualifying questions such as team size, budget range and timeline, then name and work email. Score the answers, show qualified leads a booking slot, and send every lead to your CRM with its source.",
          body, faq, "Templates", related=["/enquiry-form-template", "/industries/agencies", ("/guides/lead-qualification-questions", "Lead qualification questions", "Questions that sort hot leads from researchers."), ("/lead-generation", "Lead generation forms", "How Haikuform helps you capture and qualify leads.")], schema=schema)
