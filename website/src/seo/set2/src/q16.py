from xcommon import *

def build():
    funnel = figure(scene_funnel([("Saw the form", "100%", 100), ("Started it", "55%", 76), ("Reached question 4", "41%", 62), ("Reached phone number", "33%", 54), ("Submitted", "24%", 44)],
        "Funnel showing where people abandon a form, illustrative", note="Illustrative numbers. Haikuform shows drop-off for every question on your own forms."))
    bars = figure(scene_bars("Drop-off by question (example)", [("Q1 What do you need?", 4, "4%", False), ("Q2 Property size", 6, "6%", False), ("Q3 Budget (exact $)", 19, "19%", True), ("Q4 Timeline", 5, "5%", False), ("Q5 Phone (required)", 14, "14%", True)],
        "Bar chart of drop-off by question, with an exact budget question and a required phone field losing the most people", note="Example only. Two questions cause most of the loss: an exact budget and a required phone number."))
    checklist = figure(scene_checklist("Form abandonment fixes to try first", ["Cut questions you don't use", "Replace exact numbers with ranges", "Make phone optional and say why you ask", "Put easy questions first", "Split long forms into short steps", "Save answers so people can come back"],
        "A checklist of quick fixes for form abandonment"))
    body = f'''<h2>What is form abandonment?</h2>
<p>Form abandonment happens when someone starts filling in a form and leaves before submitting it. The <b>form abandonment rate</b> is the share of people who started a form but didn't finish. If 1,000 people start your quote form and 600 submit it, 400 abandoned it, so your abandonment rate is 40%.</p>
<p>It's the opposite of the <a href="/glossary/completion-rate">completion rate</a>, which counts the people who started and finished. Both start from people who began the form, not everyone who saw it. People who never started are better measured by your form's views-to-starts rate.</p>
{table(["Measure", "Formula", "Example"], [
    ("<b>Abandonment rate</b>", "(Starts minus submissions) divided by starts, times 100", "(1,000 minus 600) / 1,000 = 40%"),
    ("<b>Completion rate</b>", "Submissions divided by starts, times 100", "600 / 1,000 = 60%"),
    ("<b>Start rate</b>", "Starts divided by views, times 100", "1,000 / 2,500 = 40%"),
    ("<b>Conversion rate</b>", "Submissions divided by views, times 100", "600 / 2,500 = 24%"),
], hl=-1)}
{funnel}
<h2>Why people abandon forms</h2>
<p>People rarely leave a form for one dramatic reason. Usually it's a small moment of friction at the wrong time. The most common causes are:</p>
{ul(["<b>Too many questions,</b> or a form that looks long before people start.",
     "<b>A question that feels too personal too early,</b> such as a phone number or exact income.",
     "<b>Questions people can't answer quickly,</b> like an exact budget or a reference number they need to look up.",
     "<b>Errors that aren't clear,</b> or validation that rejects good answers, such as phone numbers with spaces.",
     "<b>Poor phone experience:</b> tiny buttons, zooming, keyboards that cover the field.",
     "<b>Unexpected steps</b> such as creating an account or a surprise payment.",
     "<b>Worries about privacy or spam,</b> especially with no explanation of how data will be used.",
     "<b>Interruptions.</b> People get distracted and never come back."])}
<h2>How to find where people abandon your form</h2>
<p>An overall abandonment rate tells you there's a problem; drop-off by question tells you where. Look for questions where a much bigger share of people leave than at the questions around them. That's usually where the friction is.</p>
{bars}
<p>In Haikuform, every form shows drop-off per question in its analytics, on every plan. From Starter, unfinished responses keep the answers people gave before they left, so you can see how far they got and what they said.</p>
<h2>How to reduce form abandonment</h2>
{checklist}
{ol(["<b>Cut questions.</b> Remove anything you don't use to reply, price or decide. Every question costs some people.",
     "<b>Put easy, relevant questions first.</b> Start with what the person wants, answered with one tap.",
     "<b>Use ranges instead of exact numbers.</b> Budget, team size and income are easier to answer as ranges.",
     "<b>Make sensitive fields optional,</b> and say why you ask, such as Phone (optional): we'll only call if it's quicker.",
     "<b>Split long forms into steps.</b> A <a href='/glossary/multi-step-form'>multi-step form</a> feels shorter and fits phones better.",
     "<b>Skip what doesn't apply</b> with <a href='/glossary/conditional-logic'>conditional logic</a>.",
     "<b>Prefill what you already know</b> from links or hidden fields, and use default values for common answers.",
     "<b>Show helpful errors</b> next to the field, in plain words, and accept common formats.",
     "<b>Let people save and resume</b> long forms such as applications.",
     "<b>Explain privacy</b> next to the submit button and avoid surprise steps."])}
<h2>Diagnose a problem question</h2>
<p>When one question loses far more people than the rest, work through these checks before you rewrite it.</p>
{table(["Check", "If yes, try"], [
    ("<b>Do people need to look something up?</b>", "Make it optional, or move it after the form with a follow-up email"),
    ("<b>Does it feel personal for this point in the form?</b>", "Move it later, make it optional, and say why you ask"),
    ("<b>Is the wording unclear?</b>", "Rewrite it the way you'd ask out loud, and add an example"),
    ("<b>Are the options missing the person's answer?</b>", "Add a Not sure or Other option"),
    ("<b>Does it reject good answers?</b>", "Loosen validation, such as allowing spaces in phone numbers"),
    ("<b>Is it hard on a phone?</b>", "Use choices instead of typing, and check it on a small screen"),
], hl=-1)}
<h2>Phones and desktops abandon differently</h2>
<p>Most forms now get more visits from phones than from computers, and phone visitors usually abandon more often. Typing is slower, screens are smaller and people are more likely to be interrupted. Test every form on a phone before you publish it. Replace typing with taps where you can, keep each screen short, and make sure the keyboard doesn't hide the field or the Next button. If your analytics show a big gap between phone and desktop completion, the phone version is where to start.</p>
<h2>Should you follow up with people who abandoned a form?</h2>
<p>Partial answers can be useful. If someone gave an email and then left a quote form, a short, polite follow-up can help them finish. But be careful: people haven't pressed submit, so they may not expect to hear from you. Say in your privacy notice that answers may be saved as people type, follow the rules where you operate, and keep follow-ups to one helpful message. Never add people who abandoned a form to a marketing list without consent.</p>
<h2>What's a normal abandonment rate?</h2>
<p>It depends heavily on the type of form, the audience and where the form sits. A two-field newsletter form behaves very differently from a ten-page application. Published benchmarks vary widely and often come from vendors measuring their own customers, so treat any single number with care. The most useful benchmark is your own form over time. See our <a href="/guides/form-conversion-rate-benchmarks">form conversion rate benchmarks</a> for the published figures and their limits.</p>
<h2>Form abandonment vs cart abandonment</h2>
<p>Cart abandonment is a type of form abandonment that happens at checkout. The causes overlap: unexpected costs, forced account creation, long forms and payment worries. If your form takes payment, show the total early, offer the payment methods your customers use, and don't ask people to sign up before they pay. Haikuform takes payments through Stripe, Razorpay with UPI and PayPal inside the form, on every plan.</p>
<p>For the full set of numbers worth tracking, from views to drop-off by question, see our guide to <a href="/guides/form-analytics">form analytics</a>.</p>

<h2>Measure, change, measure again</h2>
<p>Change one thing at a time and compare the completion rate before and after, over enough responses to be sure the difference isn't chance. On Haikuform's Pro plan, A/B tests split visitors between two versions of a form at the same time, which is a fairer test than before and after.</p>'''
    faq = [("What is form abandonment?", "When someone starts filling in a form and leaves before submitting it."),
           ("How do you calculate form abandonment rate?", "Subtract submissions from starts, divide by starts and multiply by 100. If 1,000 people start and 600 submit, the abandonment rate is 40%."),
           ("What causes form abandonment?", "Usually too many questions, personal questions asked too early, questions that are hard to answer, unclear errors, poor phone design, surprise steps and privacy worries."),
           ("How do I see where people abandon my form?", "Look at drop-off by question. Haikuform shows it for every form, and unfinished responses (from Starter) keep the answers people gave before leaving."),
           ("Can I contact people who abandoned a form?", "Only carefully and where the law and your privacy notice allow. Keep it to one helpful message and never add them to marketing without consent.")]
    schema = [{"@type": "DefinedTerm", "name": "Form abandonment", "description": "When someone starts filling in a form and leaves before submitting it. The abandonment rate is the share of starters who don't submit.", "inDefinedTermSet": SITE + "/glossary"}]
    xpage("/glossary/form-abandonment", ("Glossary", "/glossary"), "What is form abandonment? Rate formula, causes and fixes | Haikuform",
          "Form abandonment is when people start a form and leave before submitting. How to calculate the abandonment rate, find where people drop off and fix it.",
          "Form abandonment", "Why people start your form and leave, how to measure it and the fixes that usually help most.",
          "Form abandonment is when someone starts a form and leaves before submitting it. The abandonment rate is starts minus submissions, divided by starts, times 100. Find the questions with the biggest drop-off, then cut questions, use ranges, make sensitive fields optional and split long forms into steps.",
          body, faq, "Glossary", related=["/glossary/multi-step-form", "/lead-generation-form-template", ("/glossary/completion-rate", "Completion rate", "The share of people who finish your form."), ("/guides/completion-rate", "Improve completion rate", "A practical guide to getting more forms finished.")], schema=schema)
