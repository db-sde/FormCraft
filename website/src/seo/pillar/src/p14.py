from common import *
CW = "/templates/contact-website/"

def build():
    ph = scene_phone_custom([
        q(1, "What can we help with?", opts("A new project", "Support", "Press", "Something else", pick=0)),
        q(2, "Tell us a little about it", field("A new website for our clinic")),
        q(3, "What's the best email to reach you?", field("ana@clinic.com")),
        done("Thanks, Ana. We'll reply within one working day", "A copy of your message is on its way to your inbox."),
    ], "A contact form on a phone asking the topic, a short message and an email address, then confirming a reply time", "A three-question contact form that routes by topic.")
    tpl = table(["Form", "Use it for", "Template"], [
        ("Website contact form", "General questions from your site", f'<a href="{CW}website-contact-form">Website contact form</a>'),
        ("Contact sales form", "Buyers who want to talk to sales", f'<a href="{CW}contact-sales-form">Contact sales</a>'),
        ("Press enquiry", "Journalists and media requests", f'<a href="{CW}press-media-inquiry-form">Press and media enquiry</a>'),
        ("Partnership enquiry", "Resellers, affiliates and partners", f'<a href="{CW}business-partnership-inquiry-form">Partnership enquiry</a>'),
        ("Advertising enquiry", "Sponsors and advertisers", f'<a href="{CW}advertise-with-us-inquiry-form">Advertise with us</a>'),
        ("Catalogue request", "People who want your brochure or price list", f'<a href="{CW}product-catalogue-request-form">Catalogue request</a>'),
        ("Problem report", "Visitors reporting a broken page or link", f'<a href="{CW}website-problem-report-form">Website problem report</a>'),
        ("Careers interest", "People who want to work with you", f'<a href="{CW}careers-talent-pool-interest-form">Talent pool interest</a>'),
        ("Property enquiry", "Buyers and renters asking about a listing", '<a href="/templates/real-estate/property-inquiry-form">Property enquiry</a>'),
        ("Admission enquiry", "Parents and students asking about a school or course", '<a href="/templates/education/school-admission-enquiry-form">School admission enquiry</a>'),
    ], hl=-1, caption="Free Haikuform templates for common contact forms.")

    body = f'''
<h2>What is a contact form?</h2>
<p>A contact form is a form on your website that lets visitors send you a message without opening their email. It usually asks for a name, an email address and a message, and sends the details to you. Compared with publishing an email address, a contact form keeps your inbox safer from spam, collects the details you need in a consistent way, and lets you route messages to the right person automatically.</p>
<p>An enquiry form is the same idea with more structure. It asks what the enquiry is about and a few specific questions, so you can reply with a useful answer first time. Many businesses use the two words interchangeably, especially in India and the UK, where "enquiry form" is the common term.</p>

<h2>The fields a contact form needs</h2>
<p>Most contact forms need only four or five fields:</p>
{ol(["<b>Name</b>, as one field. Splitting first and last name adds a field without adding much.",
     "<b>Email address</b>, with a check that it's a valid address.",
     "<b>Topic</b>, as a short multiple-choice list, so messages reach the right person.",
     "<b>Message</b>, as a long text box with a helpful prompt.",
     "<b>Phone number</b>, optional, and only if you'll call. In India, many businesses ask whether the number is on WhatsApp."])}
<p>Everything else is optional. Add a question only if it helps you reply better, such as an order number for support or a budget range for sales.</p>
{figure(ph)}

<h2>Free contact form templates</h2>
<p>Different visitors need different forms. These templates cover the most common ones, and all of them work on Haikuform's Free plan.</p>
{tpl}


<p>When people write to ask about a product, a course or a service, a fuller enquiry form helps you reply with a useful answer first time. See our <a href="/enquiry-form-template">enquiry form templates</a> for the questions to add.</p>

<h2>Contact form examples by business</h2>
<h3>A design agency</h3>
<p>The topic question offers "New project", "Existing client", "Jobs" and "Other". "New project" shows a budget range and a start date, and ends with an optional booking slot for a call. Existing clients are asked which project, so their message goes straight to the account manager.</p>
<h3>A dental or physio clinic</h3>
<p>The form asks whether the person is a new or existing patient and what they'd like to do: book, reschedule, ask about fees or something else. Booking requests go to the front desk with a preferred day and time. The form says clearly not to use it for urgent medical problems and gives a phone number instead.</p>
<h3>A restaurant or café</h3>
<p>Most messages are about bookings, events or feedback. A short form with those three options routes event enquiries to the manager with a date and guest count, and sends feedback to the owner.</p>
<h3>A software company</h3>
<p>Separate "Contact sales" and "Get support" forms work better than one shared form. The support form asks for the account email and a description of the problem, with an optional screenshot upload, so the support team can reply with an answer rather than more questions.</p>
<h3>A school or coaching institute</h3>
<p>Enquiry forms ask the course or grade, the year of entry and whether the parent or student would like a call back. A WhatsApp question helps, since many families prefer to continue there.</p>
<h3>A freelancer</h3>
<p>Freelancers often get more enquiries than they can take. A few qualifying questions, such as type of work, budget range and deadline, help you reply quickly to good fits and politely decline the rest.</p>

<p>On WordPress, Contact Form 7 is where many sites start. If yours does, our guide to <a href="/guides/contact-form-7-alternatives">Contact Form 7 alternatives</a> covers saving entries and stopping spam.</p>

<h2>Writing a contact form people fill in</h2>
<h3>Use a helpful heading</h3>
<p>"Contact us" is fine, but a heading that says what happens next is better: "Ask us anything. We reply within one working day."</p>
<h3>Prompt the message</h3>
<p>An empty message box makes people stop and think. A prompt like "Tell us what you're working on and when you'd like to start" gets better messages with less effort.</p>
<h3>Ask the topic first</h3>
<p>Starting with a choice, like "What can we help with?", is easy to answer and lets logic show the right follow-up questions. A sales enquiry can ask about budget; a support message can ask for an order number.</p>
<h3>Say why you need a phone number</h3>
<p>If you ask for a number, say how you'll use it: "Only if you'd like a call back." Many people leave forms that ask for a number without a reason.</p>
<h3>Make the button specific</h3>
<p>"Send message" or "Get in touch" tells people what happens. "Submit" doesn't.</p>
<h3>Confirm and set expectations</h3>
<p>After sending, show a thank-you screen that says when you'll reply, and send a copy of the message to the visitor's email. That one email stops many "did you get my message?" follow-ups.</p>

<h2>Where to put your contact form</h2>
{ul(["<b>A contact page</b> linked from your main menu and footer.",
     "<b>On service and product pages</b>, so people can ask without leaving.",
     "<b>As a side tab or button</b> that opens the form on any page.",
     "<b>On your Google Business Profile and social profiles</b>, as a link."])}
{figure(scene_site_embed("slide", "A contact form sliding in from the corner of a website.", head="Questions? We're here to help.", q1="What's it about?", o=("Pricing", "Support", "Something else")))}
<p>Haikuform forms embed inline, as a popup, slide-in, side tab or button. See <a href="/help/embed-a-form">how to embed a form</a>.</p>


<h2>Wording you can copy</h2>
<p>Here's a complete set of contact form wording you can adapt. Change the reply time to one you can keep.</p>
{table(["Part", "Wording"], [
  ("Heading", "Talk to us. We reply within one working day."),
  ("Topic question", "What can we help with?"),
  ("Message prompt", "Tell us what you need and any dates we should know about."),
  ("Phone question", "Phone number (only if you'd like a call back)"),
  ("Privacy line", "We'll only use your details to reply to this message. See our privacy policy."),
  ("Button", "Send message"),
  ("Thank-you screen", "Thanks, we've got your message. We'll reply by email within one working day."),
  ("Confirmation email subject", "We've got your message"),
  ("Confirmation email body", "Hi [name], thanks for getting in touch. Here's a copy of what you sent. We'll reply within one working day. If it's urgent, call us on [number]."),
], hl=-1)}

<h2>Contact forms on a phone</h2>
<p>A large share of contact form visits come from phones, often from a search result or a map listing. On a small screen, a long page of fields feels like work. Use large tap targets, the right keyboard for each field (email, number, phone), and as few typed answers as possible. Showing one question at a time can make a contact form feel quicker on a phone; Haikuform lets you switch between that and a classic page with one setting.</p>

<h2>Contact forms in more than one language</h2>
<p>If your customers speak different languages, offer the form in each. Haikuform forms can be shown in many languages, including right-to-left scripts, and AI auto-translation (part of our launch build) drafts the translations for you to check. Route each language to someone who can reply in it.</p>

<h2>Stopping spam</h2>
<p>Any public form gets some spam. The goal is to block bots without making real visitors solve puzzles. A layered approach works best:</p>
{ul(["<b>Invisible checks</b>, such as hidden fields that bots fill in and people don't, catch many simple bots.",
     "<b>CAPTCHA</b> stops more determined bots. Use it only if spam is a real problem, because some visitors find it frustrating.",
     "<b>Duplicate blocking</b> stops the same message being sent many times.",
     "<b>A topic question</b> at the start trips up bots that fill in every text box.",
     "<b>Email filters</b> catch human sales pitches that get through."])}
<p>Haikuform forms include CAPTCHA and duplicate blocking, and because forms are hosted by Haikuform, your email address never appears in your page's code.</p>

<h2>Routing messages to the right person</h2>
<p>In a small business, one inbox may be enough. As you grow, send each topic to the person who handles it. With logic, a sales enquiry can go to sales and a support message to support, each with its own confirmation email. Every message can also go to a shared sheet or your help desk, so nothing depends on one person's inbox.</p>
{figure(scene_route("Contact form", [("Name", "Ana Costa"), ("Topic", "A new project"), ("Budget", "$5k to $10k"), ("Email", "ana@clinic.com")], [("users", "Sales", "Notified by email"), ("grid", "Google Sheets", "Row added"), ("chat", "Slack", "#enquiries ping")], cap="Each message goes to the right person and a shared record."))}


<h2>Contact form, email, chat or phone?</h2>
<p>A contact form isn't the only way for people to reach you, and it isn't always the best one. Each channel suits different messages:</p>
{table(["Channel", "Best for", "Watch out for"], [
  ("Contact form", "Structured enquiries you want to route and track", "Feels slow if replies take days"),
  ("Email address", "People who prefer their own email app", "Spam, and messages missing key details"),
  ("Live chat", "Quick questions while someone is on your site", "Needs someone available to answer"),
  ("Phone", "Urgent or complex conversations", "Hard to offer outside working hours"),
  ("WhatsApp", "Customers who prefer messaging, common in India", "Messages are spread across phones"),
], hl=-1)}
<p>Most small businesses do well with a contact form plus one other channel. Say on the form which channel to use for urgent matters.</p>

<h2>Replying to contact form messages</h2>
<p>A contact form is a promise to reply. A few habits keep that promise:</p>
{ul(["Reply within the time you stated on the form, even if it's only to say you're looking into it.",
     "Use the topic to route messages, so the right person answers first time.",
     "Keep a shared record of messages, such as a sheet or help desk, so cover is easy when someone is away.",
     "Save replies to common questions, then add them to your FAQ page."])}

<h2>Common contact form mistakes</h2>
{ul(["<b>Too many required fields.</b> A contact form isn't an application. Keep required fields to the minimum.",
     "<b>A form that sends nowhere.</b> Test your form after every website change; broken notification emails are common.",
     "<b>No confirmation.</b> Without a thank-you screen and email, people assume the message failed and send it again or give up.",
     "<b>A CAPTCHA on every visit</b> when spam isn't a problem.",
     "<b>Placeholder text instead of labels</b>, which disappears as people type and is hard for screen readers.",
     "<b>Hiding the form.</b> If people can't find your contact page in a couple of seconds, they leave."])}

<h2>Measuring your contact form</h2>
<p>Track how many people view the form, how many start it and how many finish. If many start but few finish, look at the question where people stop; Haikuform shows drop-off for each question. Also track what share of messages are spam and how quickly you reply, since both affect whether people bother to contact you again. Our <a href="{BASE}/form-conversion-rate-benchmarks">form benchmarks</a> give context for contact form completion rates.</p>

<h2>Contact forms in India: what to include</h2>
<p>Enquiry forms for Indian businesses often need a few extra touches. Ask whether the phone number is on WhatsApp, since many customers prefer to continue there. Ask for the city or area if you serve some regions and not others. And if you take bookings or advance payments, a form that accepts UPI through Razorpay can turn an enquiry into a confirmed order in one step. Haikuform supports Razorpay, Stripe and PayPal on every plan, with no Haikuform fee.</p>

<h2>Contact forms and privacy</h2>
<p>Contact forms collect personal details, so a few basics apply wherever you are. Say how you'll use the details, link to your privacy policy near the form, and ask separately, with an unticked box, if you'd like to send marketing emails. Only keep messages as long as you need them. Laws such as the GDPR in Europe and India's Digital Personal Data Protection Act set specific rules, so check which apply to you.</p>

<h2>Accessibility</h2>
<p>Everyone should be able to contact you. Give every field a visible label, not just placeholder text inside the box. Make sure the form works with a keyboard and a screen reader, show errors in words next to the field, and keep enough contrast between text and background. Test your form by using it with only the Tab and Enter keys.</p>
'''
    faq = [
     ("What should a contact form include?", "Name, email, a topic question, a message box and, optionally, a phone number if you'll call. Add other questions only if they help you reply."),
     ("What's the difference between a contact form and an enquiry form?", "A contact form is usually open-ended. An enquiry form asks a few specific questions about what the person wants. Many businesses use the terms interchangeably."),
     ("How do I stop spam on my contact form?", "Use invisible checks first, add CAPTCHA only if spam continues, block duplicate submissions and start the form with a topic question. Haikuform includes CAPTCHA and duplicate blocking."),
     ("Should I put my email address on my website as well?", "You can, but a contact form keeps your address away from spam bots and collects messages in a consistent format."),
     ("How do I add a contact form to my website?", "Build it in a form builder, then embed it with the code the builder gives you. Haikuform forms embed inline, as a popup, a slide-in, a side tab or a button."),
     ("Is there a free contact form template?", "Yes. Haikuform's website contact form and other contact templates are free to use on the Free plan."),
    ]
    pillar("contact-form-template", "Contact form templates: fields, examples and spam tips | Haikuform",
      "Free contact form templates, the fields to include, how to write a contact form people fill in, where to put it and how to stop spam.",
      "Contact form templates", "What to ask, how to word it, where to put it and how to keep spam out, with free templates for every kind of visitor.",
      "A good contact form asks for a name, email, topic and message, with an optional phone number if you'll call. Start with a topic question so messages reach the right person, prompt the message box, confirm when you'll reply and use invisible spam checks before CAPTCHA.",
      body, faq, kind="Templates", related=("quote-request-form", "lead-generation-form-examples", "wordpress-form-builders", "booking-form"),
      lede_scene=figure(scene_build("Website contact form", "What can we help with?", ("A new project", "Support", "Something else"), cap="Building a contact form in Haikuform.")))
