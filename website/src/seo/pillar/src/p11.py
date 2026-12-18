from common import *
L = "/templates/lead-generation/"

def ex(n, title, para, fields, why, tpl, tname):
    return f'''<div class="pp-ex"><h3 id="ex-{n}"><span class="pp-rank">{n}</span> {title}</h3><p>{para}</p>
<p><b>Ask for:</b> {fields}</p><p><b>Why it works:</b> {why}</p><p><a href="{tpl}">Use the {tname} template →</a></p></div>'''

def build():
    E = [
     ("Contact sales form", "The classic B2B lead form, usually linked from a \"Talk to sales\" button. It should feel quick and lead straight to a conversation.",
      "name, work email, company, team size (as ranges), what they want to talk about", "Team size as ranges lets you route big leads to a senior rep and smaller ones to self-serve, without asking for a budget.",
      "/templates/contact-website/contact-sales-form", "contact sales"),
     ("Free quote request", "For service businesses, the quote form is usually the best lead form on the site, because everyone who fills it in already wants to buy.",
      "service, the details that set the price, location, date, email, optional photos", "Every question earns its place by changing the price, and an optional photo upload often saves a site visit.",
      "/templates/sales-quotes/cleaning-service-quote-form", "cleaning quote"),
     ("Demo request", "For software and equipment, a demo form books the most valuable next step. Let qualified leads pick a time in the same form.",
      "name, work email, company, role, current tool, a booking slot", "Booking the demo inside the form removes the back-and-forth email that loses many leads.",
      "/templates/sales-quotes/equipment-demo-request-form", "equipment demo request"),
     ("Free trial sign-up", "A trial sign-up is a lead form with one job: get someone into the product fast. Keep it to two or three fields and ask the rest later.",
      "email, name, what they want to use it for", "One optional question about their goal lets you send a more useful welcome email without slowing sign-up.",
      L + "free-trial-signup-form", "free trial sign-up"),
     ("Ebook or guide download", "The lead magnet form trades something useful for an email address. The offer does most of the work, so the form should stay short.",
      "first name, email, one segmenting question such as role or industry", "A single segmenting question turns an anonymous download into a lead you can follow up with relevant content.",
      L + "ebook-download-form", "ebook download"),
     ("Webinar registration", "Webinar forms collect registrations before the event and replay requests after it, and both are warm leads.",
      "name, email, company, the question they'd like answered", "Asking what they want answered gives you the agenda and tells sales what each lead cares about.",
      L + "webinar-replay-request-form", "webinar replay request"),
     ("Free website audit request", "Agencies use audit offers to start conversations with businesses that know their site could be better.",
      "website address, main goal, monthly visitors (ranges), email", "The website address lets you do a quick check before replying, so your first email already shows value.",
      L + "free-website-audit-request-form", "website audit request"),
     ("Product finder quiz", "A short quiz that recommends the right product, then asks for an email to send the result. It feels like help, not a sales form.",
      "four to six questions about needs and preferences, then email for the result", "People enjoy answering questions about themselves, and the answers tell you exactly what they're looking for.",
      L + "mattress-finder-quiz", "mattress finder quiz"),
     ("Assessment or score quiz", "A readiness or maturity quiz gives each person a score and advice. It works well for consultants, coaches and B2B services.",
      "eight to twelve scored questions, then name and email for the full report", "The score creates a reason to talk, and the answers show where each lead needs help.",
      L + "marketing-readiness-assessment-quiz", "marketing readiness quiz"),
     ("Discovery call booking", "For coaches and consultants, a form that ends with a booking slot turns interest into a call in one go.",
      "name, email, what they want help with, a booking slot", "A couple of questions before the slot means you arrive at the call prepared.",
      "/templates/bookings/coaching-discovery-call-booking-form", "coaching discovery call"),
     ("Client application", "Some businesses want to choose clients as much as be chosen. An application form filters for fit and makes the offer feel exclusive.",
      "goals, timeline, budget range, why now, email", "Asking people to apply attracts serious leads and saves time on poor fits.",
      L + "coaching-client-application-form", "coaching client application"),
     ("Waitlist sign-up", "Before a launch, a waitlist builds a list of people who've already said they want the product.",
      "email, what they'd use it for, how they heard about it", "The use-case answer tells you who to invite first and what to build next.",
      L + "product-waitlist-signup-form", "product waitlist"),
     ("Discount code sign-up", "For shops, a discount in exchange for an email is the simplest lead form there is. Show it as a popup or slide-in.",
      "email, optionally a birthday or favourite category", "A single field with a clear reward gets high completion, and an optional preference improves later emails.",
      L + "discount-code-signup-form", "discount code sign-up"),
     ("Free sample request", "Brands with physical products use sample requests to put the product in people's hands.",
      "name, email, delivery address, which sample, what they'd use it for", "The address question filters out casual interest, so the leads you get are real.",
      L + "free-sample-request-form", "free sample request"),
     ("Test drive request", "Car dealers and e-bike shops book test drives as their main lead form.",
      "model, preferred date and time, name, phone, driving licence held (yes or no)", "Booking a specific slot commits the lead and gives the sales team a fixed time to prepare.",
      L + "test-drive-request-form", "test drive request"),
     ("Free home demo request", "For products that need showing in the home, such as water purifiers or furniture, a home demo form books the visit.",
      "product, area or postcode, preferred day, name, phone", "Asking for the area first lets you show only the days you visit that location.",
      L + "free-home-demo-request-form", "free home demo"),
     ("Trade show lead capture", "At events, a form on a tablet replaces business cards and gets details into your CRM the same day.",
      "name, company, email, interest level, notes from the conversation", "A notes field for your team means follow-ups mention what was actually discussed.",
      L + "trade-show-lead-capture-form", "trade show lead capture"),
     ("Refer a friend", "Referral forms turn happy customers into a lead source.",
      "your name and email, your friend's name and email, a short note", "Referred leads arrive with a personal recommendation, which makes them warmer than most.",
      L + "refer-a-friend-form", "refer a friend"),
     ("Property enquiry", "For estate agents, a property enquiry form on each listing captures buyers and renters with the listing already filled in.",
      "buying or renting, budget range, move date, finance arranged, contact details", "Hidden fields pass the listing into the form, and a couple of qualifying questions help agents call the best leads first.",
      "/templates/real-estate/property-inquiry-form", "property enquiry"),
     ("Tour request", "Coworking spaces, schools and venues book tours as their key lead.",
      "date and time, number of people, what they need, contact details", "A tour is a big step toward buying, and a booked slot is much more likely to happen than an open request.",
      L + "coworking-space-tour-request-form", "coworking tour request"),
     ("Free email course sign-up", "A short email course delivered over a week builds trust before you ask for a sale.",
      "first name, email, current level or goal", "Asking for a level lets you send the right course and later the right offer.",
      L + "free-email-course-signup-form", "free email course"),
     ("Trial meal or class sign-up", "Food and fitness businesses use a first meal or a free class to win regular customers. This tiffin trial form is a good Indian example.",
      "area, meal preference, start date, name, phone", "A low-risk trial plus a clear start date turns interest into a first order.",
      L + "tiffin-meal-trial-signup-form", "tiffin meal trial"),
     ("Admission enquiry", "Schools and colleges collect admission enquiries from parents and students, often well before applications open.",
      "student's grade or course, year of entry, parent name, phone, email, how they heard about you", "Asking for the year of entry lets you nurture early enquiries until applications open.",
      "/templates/education/school-admission-enquiry-form", "school admission enquiry"),
     ("Home valuation request", "Estate agents use valuation requests to find sellers before they list.",
      "property address, type, bedrooms, reason for selling, timeline, contact details", "A free valuation is a useful offer for owners and a direct route to new listings for the agent.",
      "/templates/real-estate/home-valuation-request-form", "home valuation request"),
     ("Course finder quiz", "Training providers help people pick the right course with a short quiz, then capture their email to send the match and a brochure.",
      "current level, goal, time available each week, budget range, email", "People get a clear recommendation, and you get a lead already matched to a course.",
      L + "training-course-finder-quiz", "training course finder quiz"),
     ("Style finder quiz", "Interior designers and furniture shops use a style quiz with picture choices to start a conversation about taste.",
      "picture choices for rooms, colours and materials, budget range, email", "Picture questions are fun to answer and show taste far better than words.",
      L + "home-decor-style-finder-quiz", "home decor style quiz"),
     ("Loan pre-qualification", "Mortgage brokers and lenders use a short pre-qualification form to see which leads are ready to apply.",
      "property price range, deposit range, employment type, timeline, contact details", "Ranges keep it comfortable to answer, while still telling the broker who to call first.",
      "/templates/real-estate/home-loan-prequalification-form", "home loan pre-qualification"),
     ("Solar installation quote", "Solar installers need a few facts about the roof and energy use before they can quote.",
      "property type, roof direction, average monthly bill, photo of the roof, postcode, contact details", "A roof photo and bill amount give a realistic estimate before anyone visits.",
      "/templates/sales-quotes/solar-installation-quote-form", "solar installation quote"),
     ("Partnership enquiry", "Businesses that work with resellers or partners use a separate form so partnership leads don't get lost among customer enquiries.",
      "company, website, type of partnership, audience size, contact details", "A dedicated form routes partners to the right person and keeps sales enquiries clean.",
      "/templates/contact-website/business-partnership-inquiry-form", "partnership enquiry"),
     ("Website project enquiry", "Web designers and studios use a project enquiry that asks enough to judge fit and give a ballpark price.",
      "type of site, number of pages, features, deadline, budget range, examples they like", "The budget range and examples tell you quickly whether the project fits your studio.",
      "/templates/sales-quotes/website-design-quote-form", "website design quote"),
    ]
    exs = "".join(ex(i + 1, *x) for i, x in enumerate(E))
    qual = scene_phone_custom([
        q(1, "How big is your team?", opts("Just me", "2 to 10", "11 to 50", "51+", pick=2)),
        q(2, "When do you want to start?", opts("This month", "This quarter", "Just looking", pick=0)),
        q(3, "Pick a time for a 20-minute call", opts("Tue 11:00", "Tue 15:30", "Wed 10:00", pick=1)),
        done("You're booked for Tuesday at 3:30", "We've sent a calendar invite to your email."),
    ], "A lead form on a phone that qualifies a lead by team size and timing, then books a call", "A qualified lead books a call before leaving the form.")
    body = f'''
<h2>What makes a lead generation form work?</h2>
<p>A lead generation form collects contact details from people interested in what you offer, so you can follow up. The best lead forms have four things in common:</p>
{ol(["<b>A clear offer.</b> People fill in forms to get something: a quote, a demo, a guide, a discount. The clearer the offer, the more people finish.",
     "<b>Only the fields you need now.</b> Every extra field loses some people. Ask the rest later, by email or on a call.",
     "<b>A question or two that qualifies.</b> Team size, budget range or timing help you follow up with the right message at the right speed.",
     "<b>A fast next step.</b> A booking slot, an instant result or a clear promise of when you'll reply keeps the lead warm."])}
<p>The 30 examples below show these ideas in practice for different businesses. Each one has a free Haikuform template you can copy and change.</p>

<p>If you would rather start from one ready-made form, see our <a href="/lead-generation-form-template">lead generation form templates</a>.</p>

<h2>30 lead generation form examples</h2>
{exs}

<p>For the fields, layouts and placement of a single lead form, see our <a href="/lead-capture-form">lead capture form</a> guide.</p>

<h2>Lead form best practices</h2>
<h3>Match the form to the offer</h3>
<p>A newsletter sign-up should be one field. A request for a custom quote can reasonably ask ten questions. The more valuable the offer, the more you can ask, but only up to the point where every question still helps you respond.</p>
<h3>Qualify with ranges, not open questions</h3>
<p>"Team size: 1, 2 to 10, 11 to 50, 51+" is quick to answer and easy to route. "Tell us about your company" is slow and hard to use. Keep open questions for one optional box at the end.</p>
<h3>Use logic to ask big leads more</h3>
<p>If someone picks "51+", show two extra questions about their timeline and current tool. Smaller leads skip them and finish faster. Our <a href="{BASE}/conditional-logic-forms">conditional logic guide</a> explains how.</p>
{figure(scene_logic(cap="Logic in Haikuform: bigger leads see extra questions and a booking slot; smaller leads get a quick path."))}
<h3>Track where leads came from</h3>
<p>Hidden fields capture UTM tags and the page a lead came from, without asking. That tells you which ads, posts and pages actually bring customers.</p>
<h3>Let good leads book straight away</h3>
<p>For high-value leads, the best next step is a call. Putting a booking question at the end of the form gets that call on the calendar before the lead's interest fades.</p>
{figure(qual)}
<h3>Show the form where people decide</h3>
<p>Embed lead forms on the pages where interest peaks: pricing, service pages and blog posts about the problem you solve. Popups and slide-ins work for offers like discounts and guides; inline forms suit quotes and demos.</p>
{figure(scene_site_embed("slide", "A slide-in lead form on a website: it appears after the visitor has read part of the page.", head="Get the free checklist", q1="What's your role?", o=("Founder", "Marketer", "Other")))}
<h3>Reply fast</h3>
<p>Leads cool quickly. Send an automatic confirmation straight away, and aim to follow up in person within a working day, sooner for demo and quote requests.</p>


<h2>Single-step or multi-step lead forms?</h2>
<p>A single-step form shows every field at once. A multi-step form spreads the same questions over several screens, often one at a time. Multi-step forms tend to work well for longer lead forms, because the first question is easy and each screen feels small; people who've answered two questions are more likely to answer the third. Single-step forms are better for very short forms, like a two-field download, where extra screens only add clicks.</p>
<p>A good rule: if the form has more than four or five questions, or includes qualifying questions, try one question at a time. If it's just name and email, keep it on one screen. Haikuform lets you switch any form between the two styles, so you can test both on your own traffic. Our <a href="{BASE}/conversational-forms">guide to conversational forms</a> goes deeper.</p>
{figure(scene_split("The same lead form as one page and as one question at a time."))}

<p>Our glossary entry on the <a href="/glossary/multi-step-form">multi-step form</a> explains when splitting a form into steps helps and when it does not.</p>

<p>If you show lead forms as pop-ups, our guide to <a href="/guides/digioh-alternatives">Digioh alternatives</a> covers the tools built for that, and when an embedded form does the job.</p>

<h2>The words around the form</h2>
<p>The copy around a lead form often matters as much as the fields. Three places make the biggest difference:</p>
{ul(["<b>The headline</b> should name the offer and the benefit, such as \"Get a fixed quote within one working day\", not \"Contact us\".",
     "<b>The line under it</b> should answer the worry people have, such as \"No spam. We'll only email you about your quote.\"",
     "<b>The button</b> should say what happens next, such as \"Send my quote request\" or \"Book my demo\"."])}
<p>On the thank-you screen, say exactly what happens next and when. If you can, offer something useful while they wait, such as a case study or a booking link.</p>

<p>To see which campaign brought each lead, add hidden fields for your UTM tags. Our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> shows how.</p>

<h2>Consent and privacy on lead forms</h2>
<p>Collecting someone's details comes with responsibilities. The rules depend on where you and your leads are, such as the GDPR in Europe and the UK, or India's Digital Personal Data Protection Act, so check what applies to you. In general:</p>
{ul(["Say what you'll use the details for, close to the form.",
     "Ask separately, with an unticked box, if you want to send marketing emails beyond the thing they asked for.",
     "Link to your privacy policy.",
     "Collect only what you need, and delete leads you no longer use.",
     "Make it easy for people to ask you to delete their details."])}

<p>Giveaways and contests are another way to collect leads. Our guide to <a href="/guides/woorise-alternatives">Woorise alternatives</a> compares the tools built for them.</p>

<h2>Lead forms by industry</h2>
{table(["Industry", "Best lead form", "Key qualifying question"], [
  ("Home services", "Quote request with photo upload", "Type of job and postcode"),
  ("B2B software", "Demo request with booking", "Team size and current tool"),
  ("Agencies", "Project enquiry or audit request", "Budget range and start date"),
  ("Coaching and consulting", "Application or discovery call booking", "Goal and timeline"),
  ("Real estate", "Property enquiry or valuation request", "Buying, selling or renting, and timeline"),
  ("Education", "Admission or course enquiry", "Course and year of entry"),
  ("Retail and e-commerce", "Discount code or product finder quiz", "Category or preference"),
  ("Events", "Registration or webinar sign-up", "Role or company"),
  ("Health and wellness", "Trial class or first visit booking", "Service and preferred times"),
], hl=-1)}
<p>Haikuform has <a href="/templates/lead-generation">lead generation templates</a> for each of these, and our <a href="/lead-generation">lead generation page</a> shows how the features fit together.</p>

<p>Four of these businesses have pages of their own: <a href="/industries/agencies">marketing agencies</a>, <a href="/industries/coaches">coaches</a>, <a href="/industries/salons-spas">salons and spas</a> and <a href="/industries/home-services">home service businesses</a>.</p>

<p>If your list lives in ActiveCampaign, our guide to <a href="/guides/activecampaign-forms-alternatives">ActiveCampaign forms alternatives</a> explains how outside forms can feed it.</p>

<h2>Where should lead form answers go?</h2>
<p>A lead in an inbox is easy to lose. Send every submission to the place your team works:</p>
{ul(["<b>Your CRM</b>, such as HubSpot (from Starter in Haikuform) or Salesforce, Zoho CRM and Pipedrive (from Pro), as a new contact or deal.",
     "<b>A shared sheet</b>, such as Google Sheets, if you don't use a CRM yet.",
     "<b>A team chat</b>, such as Slack, so someone picks up hot leads quickly.",
     "<b>Your email tool</b>, such as Mailchimp, for leads who asked for content rather than a call."])}
{figure(scene_route("Demo request", [("Name", "Daniel Ortiz"), ("Company", "Brightline"), ("Team", "11 to 50"), ("Call", "Tue 15:30")], [("users", "HubSpot", "Contact and deal created"), ("chat", "Slack", "#leads ping"), ("mail", "Email", "Confirmation sent")], cap="One lead, three destinations, in seconds."))}

<h2>How to measure a lead form</h2>
<p>Look at more than the number of leads. Three numbers tell you whether a form is working:</p>
{ul(["<b>Completion rate:</b> of the people who start the form, how many finish. Benchmarks vary a lot by form type; see our <a href=\"/guides/form-conversion-rate-benchmarks\">form conversion benchmarks</a>.",
     "<b>Drop-off by question:</b> where people stop. A big drop at one question usually means it's too personal, too hard or in the wrong place. Haikuform shows drop-off per question.",
     "<b>Lead quality:</b> how many leads become customers. A form that brings fewer but better leads may be worth more."])}

<h2>Common lead form mistakes</h2>
{ul(["Asking for a phone number when you only plan to email.",
     "Using \"Submit\" as the button instead of saying what happens, such as \"Get my quote\".",
     "Hiding the form at the bottom of a long page.",
     "Sending every lead to one person's inbox.",
     "Never testing the form on a phone.",
     "Asking for the same details twice, in the form and again on the call."])}
'''
    faq = [
     ("What is a lead generation form?", "A form that collects contact details and a few qualifying answers from people interested in what you offer, so you can follow up with them."),
     ("What fields should a lead form have?", "Usually name and email, plus one to three qualifying questions such as team size, budget range or timing. Ask for a phone number only if you'll call."),
     ("How long should a lead generation form be?", "As short as the offer allows. A guide download can be one or two fields; a quote or demo request can be six to ten if each question helps you respond."),
     ("Do quizzes work as lead forms?", "Yes. Product finder and assessment quizzes often feel more helpful than a plain form, and the answers tell you what each lead needs."),
     ("Where should I put a lead form on my website?", "On the pages where interest peaks: pricing, service pages and relevant blog posts. Use popups or slide-ins for offers like discounts or guides, and inline forms for quotes and demos."),
     ("Can a lead form book a call?", "Yes. In Haikuform you can add a booking question at the end, so qualified leads pick a time before they leave."),
     ("Are these lead form templates free?", "Yes. Every template linked on this page works on Haikuform's Free plan."),
    ]
    pillar("lead-generation-form-examples", "30 lead generation form examples (with free templates) | Haikuform",
      "30 lead generation form examples for quotes, demos, downloads, quizzes, trials and bookings: what each asks, why it works and a free template to copy.",
      "30 lead generation form examples that work", "Real lead form examples for service businesses, B2B teams, shops, agencies and schools, with what to ask and why each one works.",
      "The best lead generation forms make a clear offer, ask only what you need now, qualify with one to three quick questions and lead straight to a next step like a booking or an instant result. The 30 examples below cover quotes, demos, downloads, quizzes, trials and enquiries, each with a free template.",
      body, faq, kind="Examples", items=[x[0] for x in E],
      related=("quote-request-form", "contact-form-template", "form-conversion-rate-benchmarks", "conversational-forms"),
      lede_scene=figure(scene_responses("Lead form", cap="New leads arriving in Haikuform, with an AI summary on paid plans.")))
