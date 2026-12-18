from common import *

def build():
    C = PRICES_CHECKED
    styles = table(["", "One question at a time", "Chat style"], [
        ("What people see", "One full-screen question, then the next", "Message bubbles, like a chat app"),
        ("Best for", "Lead forms, surveys, quizzes, applications", "Website greetings, quick qualification, support triage"),
        ("Typing answers", "Large fields and buttons", "A message box or quick-reply buttons"),
        ("Going back", "Usually easy, with an up arrow or back button", "Often awkward"),
        ("Examples", "Typeform, Haikuform, Youform, WordPress add-ons", "Chat widgets and survey tools with chat layouts"),
    ], hl=-1, caption="The two kinds of conversational form.")
    tools = table(["Tool", "Conversational style", "Where it's included", "Free option"], [
        ("<b>Haikuform</b>", "One question at a time, or switch to a classic page", "Every plan, including Free", "Yes, fair use 5,000 responses a month"),
        ("Typeform", "One question at a time", "Every plan", "10 responses a month"),
        ("Youform", "One question at a time", "Every plan", "Unlimited forms and responses"),
        ("Fillout", "One question at a time or page", "Every plan", "1,000 responses a month"),
        ("Jotform", "Card forms, one question at a time", "Every plan", "5 forms, 100 submissions a month"),
        ("Paperform", "Page, or one question at a time", "Every plan", "30 submissions a month"),
        ("Tally", "Page by default", "Not its main style", "Unlimited within fair use"),
        ("Gravity Forms", "Conversational Forms add-on", "Elite ($259 a year) or Nonprofit licence", "No free version"),
        ("Formidable Forms", "Conversational forms", "Business plan ($399 a year) and above", "Free plugin without it"),
        ("WPForms", "Conversational Forms add-on", "Paid plans; check WPForms' pricing page for which", "Free Lite plugin without it"),
    ], hl=-1, caption=f"From each company's own pricing and feature pages, checked {C}.")
    tools = tools.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)

    qual = scene_phone_custom([
        q(1, "Hi! What brings you here today?", opts("Planning a wedding", "A corporate event", "Just browsing", pick=0)),
        q(2, "Lovely. Roughly how many guests?", opts("Under 50", "50 to 150", "150+", pick=1)),
        q(3, "When's the big day?", field("14 June 2027")),
        done("Thanks! Here are our June dates", "Pick a time to visit the venue."),
    ], "A conversational enquiry form for an events venue: reason, guest count and date, one question at a time", "A conversational enquiry form: each answer shapes the next question.")
    logic = scene_logic(cap="Answers decide which question comes next, which is what makes a form feel like a conversation.")
    slide = scene_site_embed("slide", cap="A conversational form can slide in from the corner of your site, like a chat.", head="Planning an event? Let's check dates.", q1="What are you planning?", o=("A wedding", "A corporate event", "Something else"))

    body = f'''
<h2>What is a conversational form?</h2>
<p>A conversational form asks questions one at a time, the way a person would, instead of showing every field on one page. Each answer can shape the next question, and the wording reads like someone talking to you rather than a list of boxes. Typeform made the style popular, and most modern form builders now offer it.</p>
{styles}
<p>This guide is mostly about the first kind, one question at a time, because it's what people usually mean by a conversational form and it works for almost any form. Chat-style forms suit a few specific jobs, which we cover below.</p>

<h2>Why conversational forms work</h2>
<p>A conversational form doesn't ask fewer questions; it changes how they feel. People respond to a few things:</p>
{ul(["<b>Focus.</b> One question on the screen means nothing else competes for attention, and the form never looks long.",
     "<b>Phones.</b> Most forms are opened on phones, where a long page means endless scrolling and tiny fields. One question with large buttons fits a phone screen. Zuko's benchmarking data shows forms converting about 7 points lower on phones than on desktop, so phone-friendly design matters.",
     "<b>Only relevant questions.</b> Because each question appears on its own, logic can skip anything that doesn't apply without the page jumping around.",
     "<b>A sense of progress.</b> Each answer is a small step forward, and a progress bar shows how close the end is.",
     "<b>Tone.</b> Questions written like conversation feel friendlier, which helps with personal or sensitive topics."])}
<p>Vendors often claim large completion gains from conversational forms, usually without published data. The honest position is that results depend on the form and the audience. Test the two layouts against each other on your own traffic before you decide; see <a href="/guides/form-conversion-rate-benchmarks">form conversion rate benchmarks</a> for how to measure it.</p>

<h2>When a classic form is better</h2>
<p>Conversational forms aren't right for every job. A classic page is usually better when:</p>
{ul(["<b>People need to see everything at once,</b> such as a checkout where they want to review the order and total together.",
     "<b>The form is mostly data entry,</b> such as an address change, an expense claim or a long table of items.",
     "<b>People fill the same form often,</b> such as staff using an internal request form every day. Speed beats friendliness.",
     "<b>Answers depend on each other visually,</b> such as comparing several options side by side.",
     "<b>People need to print it</b> or fill it in alongside a paper document."])}
<p>In Haikuform you can switch any form between one question at a time and a classic page, so you can try both without rebuilding.</p>
{figure(logic)}

<p>One question at a time is one way to split a form. Our glossary entry on the <a href="/glossary/multi-step-form">multi-step form</a> covers the other, a few questions per step, and when each works best.</p>

<h2>Examples of conversational forms</h2>
<h3>Lead qualification</h3>
<p>Instead of a wall of fields, ask what the visitor needs, their timeline and budget as quick choices, then ask for contact details last. Each answer can route the lead to the right person. See our <a href="/guides/lead-generation-form-examples">lead generation form examples</a>.</p>
{figure(qual)}
<h3>Customer feedback and NPS</h3>
<p>Ask for a score, then ask a follow-up that depends on it: what went wrong for a low score, what they loved for a high one. Conversational surveys feel short because each step is short.</p>
<h3>Quizzes</h3>
<p>Product recommenders, personality quizzes and knowledge tests are naturally conversational: one question, an answer, the next question. Haikuform's <a href="/quiz-maker">quiz maker</a> adds scoring and results that depend on the score.</p>
<h3>Applications and intake</h3>
<p>Longer forms such as job applications or client intake questionnaires can feel less daunting one step at a time, especially with a progress bar and the option to save and come back. Our <a href="/guides/client-intake-questionnaire">client intake questionnaire</a> guide has an example.</p>
<h3>Bookings and quotes</h3>
<p>Ask what the person needs, then show available times or an estimate based on their answers. See the guides to <a href="/guides/booking-form">booking forms</a> and <a href="/guides/quote-request-form">quote request forms</a>.</p>

<p>SurveySparrow is built around chat-style surveys. If you use it today, our guide to <a href="/guides/surveysparrow-alternatives">SurveySparrow alternatives</a> compares it with tools that have bigger free plans.</p>

<h2>How to write a conversational form</h2>
<h3>Write like you speak</h3>
<p>“What's your email?” rather than “Email address”. “When would you like to start?” rather than “Start date”. Read the questions aloud; if they sound like a government form, rewrite them.</p>
<h3>Start with something easy and interesting</h3>
<p>Open with a choice that's quick to answer and relevant to what the person wants, not their name or email. Once people have answered two or three questions, they're more likely to finish.</p>
<h3>Ask for contact details later</h3>
<p>Ask for email and phone near the end, and say why you need them: “Where should we send your quote?”</p>
<h3>Use their earlier answers</h3>
<p>Referring back to an earlier answer, such as using the person's first name or the event type they chose, makes the form feel attentive. Use it lightly; every question doesn't need their name.</p>
<h3>Keep each question to one idea</h3>
<p>“What's your budget and timeline?” is two questions. Split it. Conversational forms make an extra question cheap.</p>
<h3>Add short help text, not paragraphs</h3>
<p>A line under the question can explain why you ask or give an example answer. If a question needs a paragraph of explanation, it may need rethinking.</p>
<h3>Write a warm ending</h3>
<p>The last screen should say what happens next and when: “Thanks, Sam. We'll email your quote by tomorrow afternoon.” Better still, offer the next step, such as booking a call.</p>

<h2>Design tips</h2>
{ul(["<b>Large tap targets.</b> Choice buttons should be easy to hit with a thumb.",
     "<b>Keyboard shortcuts on desktop.</b> Enter to continue and letter keys for choices make forms fast to fill.",
     "<b>A visible way back.</b> People should be able to change an earlier answer without starting again.",
     "<b>A progress bar,</b> especially on forms longer than five or six questions.",
     "<b>Your brand.</b> Your logo, colours and fonts make a conversational form feel like part of your site. Haikuform includes 66 themes, 1,959 fonts and custom CSS.",
     "<b>Fast loading.</b> A conversational form that stutters between questions loses the feeling of a conversation."])}

<h2>Accessibility</h2>
<p>A conversational form must still work for everyone. Check that each question is announced properly by screen readers when it appears, that focus moves to the new question, that everything works with a keyboard alone, and that people can review their answers before submitting. Error messages should say what's wrong and how to fix it. Our <a href="/accessibility">accessibility page</a> describes Haikuform's approach.</p>

<h2>Chat-style forms: when they make sense</h2>
<p>Chat-style forms, with message bubbles and a typing indicator, can work well as a greeting on a website: a small widget that asks a visitor what they're looking for and routes them. They're less suited to long forms, because chat layouts make it hard to go back, review answers or see progress. If you want the friendliness of chat with the structure of a form, a one-question-at-a-time form opened from a slide-in or popup on your site is a good middle ground.</p>
{figure(slide)}

<h2>Common mistakes with conversational forms</h2>
{ul(["<b>Making the form longer because each question feels small.</b> Ten easy screens still take time. Keep cutting.",
     "<b>Too much personality.</b> A joke on every screen gets tiring, and jokes don't suit every audience or topic. Friendly and clear beats clever.",
     "<b>Hiding how long it is.</b> Without a progress bar or a time estimate, people can't tell whether they're near the end.",
     "<b>Asking for email first.</b> It's the question people are least willing to answer before they trust you.",
     "<b>Forcing answers.</b> Make questions required only when you truly can't proceed without them.",
     "<b>Slow transitions.</b> Long animations between questions feel sluggish after the third question.",
     "<b>Forgetting the end screen.</b> “Thank you” alone wastes the moment people are most engaged."])}

<h2>Measuring whether it's working</h2>
<p>Judge a conversational form on the same numbers as any form: how many people start it, how many finish, and where people stop. Because each question has its own screen, drop-off by question is especially clear. If many people leave at one question, try rewording it, making it optional, moving it later or removing it. Haikuform shows drop-off by question for every form and can send view, start and submit events to Google Analytics and Tag Manager. Compare phone and desktop separately, since the conversational layout usually helps phones most.</p>
<p>Look at answer quality too. With one question on screen, people may give fuller answers to open questions, so check whether that holds for your form. If you score or route leads, check whether the leads from the new form are as good as the old ones, not just more numerous.</p>

<h2>Conversational form builders compared</h2>
{tools}
<p>On WordPress, conversational forms usually come as an add-on to a form plugin and need a higher-tier licence: Gravity Forms includes its add-on with the Elite or Nonprofit licence, and Formidable with Business and above. Hosted builders such as Haikuform, Typeform and Youform include the style on every plan, and you can <a href="/help/embed-a-form">embed the form on any website</a>, including WordPress. Our guide to <a href="/guides/wordpress-form-builders">WordPress form builders</a> compares the plugin options in detail.</p>

<h2>How to build a conversational form in Haikuform</h2>
{ol(["<b>Start from a template or describe the form</b> and let AI draft the questions (AI drafting is on paid plans).",
     "<b>Choose one question at a time</b> as the layout. It's the default.",
     "<b>Rewrite each question in a conversational voice</b> and put the easiest one first.",
     "<b>Add logic</b> so each answer leads to the right next question, and calculations or scoring if you need them.",
     "<b>Add payments or a booking</b> at the end if the form leads to a purchase or appointment.",
     "<b>Brand it</b> with a theme, your logo and fonts.",
     "<b>Test it on a phone,</b> then share the link, embed it or open it as a popup or slide-in on your site.",
     "<b>Watch drop-off by question</b> in the results and fix the question where most people stop."])}

<h2>Turning an existing form into a conversational one</h2>
<p>You don't need to start from scratch. Take your current form and:</p>
{ol(["Remove every field you don't act on.",
     "Reorder so an easy, relevant question comes first and contact details come last.",
     "Rewrite labels as questions.",
     "Group related fields that genuinely belong together, such as first and last name, on one screen.",
     "Add logic to skip questions that don't apply.",
     "Run the old and new versions side by side and compare completion rates."])}
<p>Haikuform Pro includes A/B tests, so you can send half your visitors to each layout and see which completes better on your own traffic.</p>
'''
    faq = [
     ("What is a conversational form?", "A form that asks one question at a time, in a natural voice, with each answer able to shape the next question. Some conversational forms use a chat layout with message bubbles instead."),
     ("Are conversational forms better than regular forms?", "Often for lead forms, surveys and quizzes, especially on phones, but not always. Classic forms are better for checkouts and heavy data entry. Test both on your own traffic."),
     ("Is there a free conversational form builder?", "Yes. Haikuform, Youform, Fillout and Typeform all offer one-question-at-a-time forms on free plans, with different response limits."),
     ("Can I add a conversational form to WordPress?", "Yes. Either embed a hosted form from a builder such as Haikuform or Typeform, or use a plugin add-on. Gravity Forms includes its add-on with the Elite or Nonprofit licence, and Formidable with Business and above."),
     ("What's the difference between a conversational form and a chatbot?", "A conversational form asks a set series of questions, with logic deciding the order. A chatbot responds to free-form messages. Many chat-style forms look like chatbots but follow fixed questions."),
     ("Are conversational forms accessible?", "They can be, if focus moves to each new question, everything works with a keyboard, screen readers announce questions and people can review answers before submitting."),
    ]
    pillar("conversational-forms", "Conversational forms: what they are, examples and how to build one | Haikuform",
      "What conversational forms are, when they work better than classic forms, examples, writing and design tips, and the builders that offer them.",
      "Conversational forms: a practical guide", "Forms that ask one question at a time, like a person would. When they help, when they don't, and how to build a good one.",
      "A conversational form asks one question at a time in a natural voice, and each answer can change the next question. It suits lead forms, surveys, quizzes and applications, especially on phones. Classic forms are better for checkouts and heavy data entry. Haikuform, Typeform and Youform include the style on every plan.",
      body, faq, kind="Guide", related=("typeform-alternatives", "lead-generation-form-examples", "form-conversion-rate-benchmarks", "wordpress-form-builders"),
      lede_scene=figure(scene_split(cap="The same form as a classic page and as a conversation.")))
