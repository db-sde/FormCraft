from ycommon import *

def build():
    phone = scene_phone_custom([
        q(1, "What do you need help with?", opts("A new website", "SEO", "Paid ads", pick=0)),
        q(2, "What's your monthly budget?", opts("Under $1,000", "$1,000 to $5,000", "Over $5,000", pick=2)),
        q(3, "Where should we send your plan?", field("sara@brightco.com")),
        done("Thanks, Sara", "Pick a time for a 20-minute call on the next screen."),
    ], "A three-step lead capture form on a phone that asks the need, budget and email", "A multi-step lead capture form in Haikuform: two easy questions, then the email.")

    funnel = scene_funnel([("Saw the form", "100", 100), ("Started it", "52", 52), ("Reached question 2", "40", 40), ("Left an email", "31", 31)],
        "Funnel of a lead capture form: 100 saw it, 52 started, 40 reached question 2 and 31 left an email",
        note="Illustrative figures. Watch where your own form loses people.")

    embed = scene_site_embed("slide", "A slide-in lead form that opens after someone scrolls halfway down a blog post" + NEW + ".", "Get the full checklist by email", "What's your role?", ("Founder", "Marketer", "Developer"))

    body = f'''
<h2>What is a lead capture form?</h2>
<p>A lead capture form collects contact details from someone interested in what you sell, so you can follow up. It might be a newsletter sign-up, a demo request, a quote request, a free download or a quiz that ends with an email field. The aim is the same: turn an anonymous visitor into a person you can talk to, with enough context to help them.</p>
<p>The best lead capture forms do two jobs at once. They make it easy for the right people to say yes, and they tell you who's worth calling first.</p>
{figure(funnel)}

<h2>How well do lead forms convert?</h2>
<p>Zuko, a form analytics company, studied 739 forms between January 2022 and April 2025. Across lead generation forms, about 18% of people who viewed a form completed it, and about 43% of people who started one finished it. Contact forms completed at about 14.5% of views and 47% of starts. Your numbers will differ, but they're a useful check: if far fewer starters finish, the form itself is losing people.</p>
<p>See our <a href="/guides/form-conversion-rate-benchmarks">form conversion rate benchmarks</a> for more figures and our <a href="/guides/completion-rate">completion rate guide</a> for fixes.</p>


<h2>Lead capture form or contact form?</h2>
{table(["", "Contact form", "Lead capture form"], [
  ("Who fills it in", "Anyone with a question", "Someone interested in an offer"),
  ("What it offers", "A reply", "Something of value: a demo, quote, download or result"),
  ("Questions", "Name, email, message", "Contact details plus qualifying questions"),
  ("Where answers go", "An inbox", "A CRM, with a score and a source"),
  ("Follow-up", "Answer the question", "A planned sales or email sequence"),
], hl=-1)}
<p>Most sites need both. Keep the contact form short and general, and give each lead capture form one offer and a follow-up plan. Our <a href="/guides/contact-form-template">contact form template guide</a> covers the first.</p>

<h2>Which fields to include</h2>
{table(["Field", "Ask it when", "Tip"], [
  ("Email", "Always", "Check the format as people type"),
  ("First name", "You'll personalise follow-up", "Skip the last name unless sales needs it"),
  ("Company", "You sell to businesses", "Or infer it from a work email"),
  ("Phone", "Sales will call", "Make it optional and say why you ask"),
  ("Need or interest", "You route leads", "Use choices, not open text"),
  ("Budget or size", "You qualify leads", "Use ranges, never an exact figure"),
  ("Timeline", "You prioritise follow-up", "This month, this quarter, just looking"),
  ("Consent to marketing", "You'll send marketing emails", "An unticked box, worded plainly"),
], hl=-1)}
<p>Every extra field costs some people, so ask only what changes what you'll do next. Our guide to <a href="/guides/lead-qualification-questions">lead qualification questions</a> lists the questions sales teams find most useful.</p>

<h2>Lead capture form layouts</h2>
{table(["Layout", "Best for", "Watch out for"], [
  ("Inline form on a page", "Landing pages and contact pages", "Keep it above the fold on phones"),
  ("Multi-step form", "Qualifying leads with several questions", "Put the email near the end"),
  ("Popup", "Offers on high-traffic pages", "Time it well; don't block reading"),
  ("Slide-in or side tab", "Blog posts and long pages", "Show it after real interest, such as a scroll"),
  ("Quiz or calculator", "Lead magnets with a personal result", "Make the result worth the email"),
  ("Button that opens a form", "Pricing and product pages", "Say what happens after the click"),
], hl=-1)}
{figure(embed)}
<p>Multi-step forms often feel shorter than one long page because people answer easy questions first. Our glossary explains <a href="/glossary/multi-step-form">multi-step forms</a> in more detail.</p>

<h2>Lead capture form examples</h2>
<h3>Newsletter sign-up</h3>
<p>One field, email, with a line that says what people get and how often. Add a single choice such as “What are you most interested in?” if you segment emails.</p>
<h3>Free download or checklist</h3>
<p>Email plus one qualifying question, such as role or company size. Send the file by email so the address is real.</p>
<h3>Demo request</h3>
<p>Work email, company size, what they want to see and a booking question so they pick a time straight away. See our <a href="/guides/demo-request-form">demo request form guide</a>.</p>
<h3>Quote request</h3>
<p>The service, a few details that affect price and contact details last. A calculator that shows an estimate first can lift completions. See the <a href="/guides/quote-request-form">quote request form guide</a>.</p>
<h3>Trade show or event lead form</h3>
<p>Name, company, interest and a notes field your team fills in on a tablet. The <a href="/templates/lead-generation/trade-show-lead-capture-form">trade show lead capture form</a> template is ready to use.</p>
<h3>Quiz lead magnet</h3>
<p>Six to ten questions, the email just before the result, and a result page with a next step. See <a href="/guides/online-quiz-makers">online quiz makers</a>.</p>
<p>For more, our <a href="/guides/lead-generation-form-examples">lead generation form examples</a> covers 20 forms across industries.</p>


<h2>Lead capture forms by industry</h2>
{table(["Industry", "Offer", "Questions that help sales"], [
  ("Real estate", "Free home valuation or viewing", "Buying or selling, area, budget range, timeline"),
  ("Software", "Free trial or demo", "Team size, current tool, main problem"),
  ("Coaching and consulting", "Discovery call or scorecard", "Goal, biggest obstacle, budget range"),
  ("Education", "Course enquiry or prospectus", "Course of interest, start date, how they heard of you"),
  ("Home services", "Free quote", "Service, property size, postcode, preferred visit time"),
  ("Agencies", "Free audit", "Website address, main goal, monthly budget"),
  ("Events", "Early-bird list", "Ticket type of interest, group size"),
], hl=-1)}
<p>Ready-made versions include the <a href="/templates/lead-generation/free-website-audit-request-form">website audit request</a>, <a href="/templates/lead-generation/coaching-client-application-form">coaching client application</a> and <a href="/templates/education/school-admission-enquiry-form">school admission enquiry</a> templates.</p>

<h2>Where to place lead capture forms</h2>
{ul(["<b>Home page:</b> one clear call to action above the fold, such as a demo request or quote.",
     "<b>Pricing page:</b> a form for people with questions, or for larger plans.",
     "<b>Blog posts:</b> a slide-in or inline offer that matches the topic of the post.",
     "<b>Landing pages for ads:</b> one offer, one form, no menu to wander off through.",
     "<b>Exit intent:</b> a last offer as someone leaves" + NEW + ", used sparingly.",
     "<b>Email signatures and social profiles:</b> a link to a short form.",
     "<b>Offline:</b> a QR code on flyers, packaging or an event stand."])}

<h2>What to do after someone fills in the form</h2>
{table(["When", "What to send", "Why"], [
  ("Straight away", "A confirmation email and the promised download or booking link", "Shows the form worked and delivers the offer"),
  ("Within an hour", "A personal reply or call for high-scoring leads", "Interest is highest right after the form"),
  ("Day 2 or 3", "A useful follow-up tied to their answers", "Keeps the conversation going"),
  ("Week 1 to 2", "A case study or example from a similar customer", "Builds trust"),
  ("If no reply", "One short check-in, then a longer nurture sequence", "Respects their time"),
], hl=-1)}
<p>Use the answers from the form in every message. Someone who chose “SEO” and a budget over $5,000 shouldn't get the same email as someone who's just looking.</p>

<p>Many teams start with the forms built into their CRM. Our guide to <a href="/guides/hubspot-forms-alternatives">HubSpot Forms alternatives</a> looks at when those forms are enough and when they are not.</p>

<p>Pop-up tools are another way to capture leads on a site you already have. Our guides to <a href="/guides/digioh-alternatives">Digioh alternatives</a> and <a href="/guides/convertflow-alternatives">ConvertFlow alternatives</a> compare them with form builders.</p>

<h2>Tools for building lead capture forms</h2>
{table(["Tool", "Free plan", "Lead features", "Best for"], [
  ("<b>Haikuform</b>", "Fair use 5,000 a month", "Scoring, AI lead scores on Pro, UTM capture, every embed type", "Most lead forms in one tool"),
  ("Typeform", "10 a month", "Conversational forms, hidden fields", "Polished, low-volume forms"),
  ("Jotform", "5 forms, 100 a month", "Huge template library", "A template for any offer"),
  ("Heyflow", "No, 14-day trial", "Ad tracking and funnels", "Paid-ad funnels"),
  ("Interact", "100 leads, 5 quizzes", "Personality quizzes", "Quiz lead magnets"),
  ("Google Forms", "Free", "Basic", "Internal or simple sign-ups"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<h2>Best practices for lead capture forms</h2>
{ol(["<b>Make one clear offer</b> per form, and say it in the headline.",
     "<b>Start with an easy question,</b> not the email field, on multi-step forms.",
     "<b>Use choices instead of open text</b> wherever you can.",
     "<b>Say what happens next:</b> “We'll reply within a day” or “Pick a time on the next screen.”",
     "<b>Show a different ending</b> for strong and weak leads.",
     "<b>Save the source</b> of every lead with hidden fields and UTM parameters.",
     "<b>Block spam</b> without making real people solve puzzles.",
     "<b>Test on a phone</b> and fix anything that needs zooming.",
     "<b>Follow up fast.</b> A lead called within minutes is far warmer than one called tomorrow."])}

<h2>Score and route leads automatically</h2>
<p>A lead capture form is more useful when it tells you who to call first. Give points for answers that signal a good fit, such as budget, company size or timeline, and route high scores to sales and the rest to an email sequence. In Haikuform, scoring and logic work on every plan, AI lead scores are on Pro, and leads can go to HubSpot from Starter or Salesforce, Zoho CRM and Pipedrive from Pro.</p>
{figure(phone)}

<h2>Track where every lead came from</h2>
<p>Add UTM parameters to the links in your ads and emails, and capture them with hidden fields on the form. Each lead then arrives with its source, medium and campaign, so you can see which channels bring leads that buy, not only leads that click. Our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> shows how.</p>

<h2>Lead capture form template</h2>
{table(["Step", "Question", "Type"], [
  ("1", "What are you looking for?", "Multiple choice"),
  ("2", "How big is your team?", "Multiple choice with ranges"),
  ("3", "When do you want to start?", "Multiple choice"),
  ("4", "Your name and work email", "Contact info"),
  ("5", "Can we send you occasional updates?", "Consent, unticked"),
  ("Hidden", "utm_source, utm_medium, utm_campaign", "Hidden fields"),
], hl=-1, caption="A five-step lead capture form you can copy.")}
<p>Start from the <a href="/templates/lead-generation/lead-capture-form">lead capture form template</a> in Haikuform and change the choices to fit your business.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Asking for a phone number you won't use.</b>",
     "<b>A vague button</b> such as “Submit” instead of “Send me the checklist”.",
     "<b>No privacy line</b> near the email field.",
     "<b>Ticked marketing boxes.</b> Consent should be an active choice.",
     "<b>Leads sitting in an inbox.</b> Send them to your CRM or a shared sheet with an alert.",
     "<b>Never testing.</b> A/B test the headline or the first question; Haikuform runs A/B tests on Pro."])}

{privacy("Under laws such as GDPR and India's DPDP Act, say why you collect each detail and get clear consent for marketing.")}

<h2>Build a lead capture form in Haikuform</h2>
<p>Haikuform's free plan includes all 30 question types, logic, scoring and embeds (inline, popup, slide-in, side tab and button), with fair use of 5,000 responses a month. Starter, at $15 a month billed yearly, adds unfinished responses so you can see who started but didn't finish, plus HubSpot and Mailchimp. See <a href="/lead-generation">Haikuform for lead generation</a>.</p>
'''
    faq = [
     ("What is a lead capture form?", "A form that collects contact details from people interested in what you offer, such as a sign-up, demo request, quote request or download form, so you can follow up."),
     ("How many fields should a lead capture form have?", "As few as you'll use. Email alone works for newsletters; three to six questions suit demo and quote requests, ideally spread over short steps."),
     ("What is a good conversion rate for a lead form?", "Zuko's study of 739 forms found lead generation forms completed by about 18% of viewers and 43% of starters. Use it as a rough check, not a target."),
     ("Are multi-step lead forms better?", "Often, for forms with several questions. Easy first steps build momentum, and the email comes once people are invested. Test it on your own traffic."),
     ("Should I ask for a phone number?", "Only if sales will call. Make it optional and say why you ask."),
     ("How do I know which campaign a lead came from?", "Add UTM parameters to your links and capture them in hidden fields on the form, so each lead carries its source."),
     ("Where should I put a lead capture form?", "On the pages with buying intent first: home, pricing and landing pages. Add topic-matched slide-ins on blog posts and a QR code for offline events."),
     ("Can I build a lead capture form for free?", "Yes. Haikuform's free plan includes logic, scoring, embeds and fair use of 5,000 responses a month."),
    ]
    ypage("/lead-capture-form", ("Lead generation", "/lead-generation"), "Lead Capture Form: Fields, Layouts, Examples and Template | Haikuform",
      "How to build a lead capture form that converts: which fields to ask, layouts, examples, benchmarks, scoring and a free template.",
      "Lead capture form: fields, layouts and examples that work", "What to ask, where to put the form and how to follow up, with benchmarks, examples and a template you can copy.",
      "A good lead capture form makes one clear offer, asks only what you'll use, puts the email near the end of a short multi-step form and saves the source of every lead with hidden fields. Score answers so sales calls the best leads first. Haikuform's free plan includes logic, scoring and every embed type, with fair use of 5,000 responses a month.",
      body, faq, "Guide", related=("lead-generation-form-examples", "lead-qualification-questions", f"{BASE}/utm-tracking-forms", "form-conversion-rate-benchmarks"),
      lede_scene=figure(phone))
