from zcommon import *

def build():
    funnel = scene_funnel([("Viewed the form", "100%", 100), ("Started (answered Q1)", "62%", 62), ("Reached Q4 (phone)", "44%", 44), ("Submitted", "31%", 31)],
        "Funnel of an example form: 100% view, 62% start, 44% reach the phone number question and 31% submit",
        note="An illustrative example, not a benchmark. The biggest drop here is at the phone question.")

    bars = scene_bars("Drop-off by question, example lead form", [
        ("Q1 Service", 4, "4%", False), ("Q2 Budget", 9, "9%", False), ("Q3 Timeline", 5, "5%", False),
        ("Q4 Phone number", 18, "18%", True), ("Q5 Message", 6, "6%", False)],
        "Bar chart of drop-off per question in an example lead form: service 4%, budget 9%, timeline 5%, phone number 18%, message 6%",
        note="An illustrative example. The share of people who reached each question and left there.")

    metrics = table(["Metric", "What it measures", "How to calculate it", "What it tells you"], [
        ("Views", "How many people loaded the form", "Count of form loads", "Your traffic, before the form does anything"),
        ("Starter rate", "Share of viewers who begin", "Starts ÷ views", "Whether the first screen and the offer work"),
        ("Completion rate", "Share of starters who submit", "Submissions ÷ starts", "Whether the questions are too many or too hard"),
        ("Conversion rate", "Share of viewers who submit", "Submissions ÷ views", "The overall result; starter rate × completion rate"),
        ("Drop-off per question", "Where people leave", "People who left at a question ÷ people who reached it", "Which question to fix first"),
        ("Time to complete", "How long a full response takes", "Median time from start to submit", "Whether the form is longer than it looks"),
        ("Field time and hesitation", "Time spent on each question", "Median seconds per field", "Confusing or sensitive questions"),
        ("Corrections and refocus", "Answers changed or revisited", "Count per field", "Unclear questions or formats"),
        ("Errors", "Validation messages shown", "Count per field", "Strict formats, such as phone numbers"),
        ("Abandonment", "Started but not submitted", "Starts minus submissions", "How many partial leads you could recover"),
    ], hl=-1, caption="Common form analytics metrics. Names vary between tools; Matomo and WPForms describe similar sets.")

    body = f'''
<h2>What form analytics is</h2>
<p>Form analytics measures how people use a form, not just how many submit it. Page analytics tells you someone visited the page with your form. Form analytics tells you whether they started it, which question they stopped at, how long each question took, and which answers they corrected. That's the difference between knowing your form converts at 3% and knowing that the phone number question is losing a third of your leads.</p>

<h2>The metrics that matter</h2>
{metrics}
<p>You don't need all ten. Start with four: views, starter rate, completion rate and drop-off per question. Together they tell you whether the problem is getting people to start or getting them to finish, and where exactly they leave.</p>
{figure(funnel)}

<h2>Starter rate: is your first screen working?</h2>
<p>If many people see the form but few begin, the problem is before the first question. Common causes are a form that looks long, a vague heading, a first question that asks for personal details, or a form that loads slowly on phones. Fixes: lead with an easy, relevant question; say how long it takes; show one question at a time so the form doesn't look like a wall; and make sure the page loads fast.</p>

<h2>Completion rate: are your questions the problem?</h2>
<p>If people start but don't finish, look at the questions. Too many questions, sensitive questions too early, strict formats and required fields that don't need to be required are the usual causes. Completion rate alone tells you there's a problem; drop-off per question tells you where.</p>

<h2>Drop-off per question: where to fix first</h2>
{figure(bars)}
<p>In this example, the phone number question loses almost one in five people who reach it. That's a clear signal. Options include making the phone number optional, explaining why you need it, moving it after a booking step so the value is obvious, or accepting email instead. Change one thing, then compare.</p>
<p>Drop-off isn't always bad. A qualifying question that turns away people you can't serve is doing its job. Read drop-off alongside what the question is for.</p>

<h2>Time and hesitation: the hidden friction</h2>
<p>Some analytics tools time each field. A question that takes far longer than others is usually unclear, asks for something people need to look up, or asks something they're unsure about sharing. Corrections, where people change an answer, and refocus, where they come back to a field, point to the same issues. Rewording or adding a one-line hint often fixes them.</p>

<h2>Abandoned responses: recover partial leads</h2>
<p>When someone types their email and then leaves, you have a partial lead. Tools that save unfinished responses let you see those answers and, with consent, follow up. Haikuform records unfinished responses from Starter. Treat partial data carefully: only contact people if your form told them how their details would be used.</p>

<h2>Connect form analytics to where traffic came from</h2>
<p>A form's conversion rate is an average across every source. Paid social, search, email and direct traffic often convert very differently. Capture UTM parameters in hidden fields on every response, so you can compare conversion and lead quality by source. Then you can see that, for example, search traffic converts at twice the rate of social, and adjust spend.</p>


<h2>What to watch for each type of form</h2>
<p>The same metrics mean different things on different forms. A long application should have a lower completion rate than a newsletter box; that's not a problem in itself.</p>
{table(["Form type", "Watch most closely", "Typical problem"], [
  ("Lead and quote forms", "Drop-off at contact questions", "Phone number asked too early"),
  ("Surveys", "Completion rate and time to complete", "Too many matrix questions"),
  ("Job and course applications", "Drop-off at uploads and long text", "Upload size limits or unclear requirements"),
  ("Payment and order forms", "Drop-off at the payment step", "Surprise totals or limited payment options"),
  ("Quizzes", "Drop-off before the result", "Email asked too early"),
  ("Event registrations", "Starter rate", "Unclear date, price or location above the form"),
], hl=-1, caption="Our suggestions for where to look first.")}

<h2>Ten fixes that often lower drop-off</h2>
{ol(["<b>Cut questions</b> you won't act on in the next month.",
     "<b>Make optional</b> anything that isn't essential, and say which fields are optional.",
     "<b>Move personal details later,</b> after easy questions that show the form is relevant.",
     "<b>Explain sensitive questions</b> in one line: why you ask and who will see it.",
     "<b>Loosen formats.</b> Accept phone numbers with spaces and dashes, and dates in more than one style.",
     "<b>Show one question at a time</b> on phones, so long forms feel shorter.",
     "<b>Use logic</b> to skip questions that don't apply.",
     "<b>Save progress</b> on long forms so people can come back.",
     "<b>Show the total early</b> on payment forms.",
     "<b>Say what happens next</b> on the button and the thank-you screen."])}

<h2>How to run a fair A/B test on a form</h2>
<p>An A/B test shows two versions of a form to similar visitors at the same time and compares results. It's the cleanest way to know whether a change helped. Keep it fair: change one thing, split traffic evenly and at random, run the test for at least one full week so weekday and weekend visitors are both counted, and decide your success measure before you start. If one version converts better but brings worse leads, the CRM outcome should decide, not the form's conversion rate. Small forms with low traffic may never reach a clear result; for those, before-and-after comparisons over a few weeks are the practical option.</p>

<h2>Form analytics and survey analysis are different jobs</h2>
<p>Form analytics is about the experience: who started, who finished, where they left. Survey analysis is about the answers: what people said, and how groups differ. You need both on a survey. A survey with a 30% completion rate may give answers that only reflect your most patient respondents, so check completion before drawing conclusions from the results. Cross-tabs, which compare answers between groups such as new and existing customers, belong to the second job.</p>

<h2>How to set up form analytics</h2>
{table(["Approach", "What you get", "Effort"], [
  ("Your form builder's built-in reports", "Views, starts, completion and drop-off per question, with no setup", "Low"),
  ("A web analytics tool with form tracking", "Field timings, hesitation and corrections on forms you host", "Medium; needs a tag and setup"),
  ("Events sent to your analytics", "Custom start and submit events alongside page data", "Medium to high"),
  ("CRM reporting on outcomes", "Which form fills became customers", "Needs sources captured at the form"),
], hl=-1, caption="Most teams start with the builder's reports and add outcome tracking in the CRM.")}
<p>Haikuform shows summary charts and drop-off per question for each form, and Pro adds A/B tests, cross-tabs{NEW} and AI insights. Hidden fields, UTM capture and prefill work on the free plan.</p>


<h2>Two tricky cases</h2>
<h3>Embedded forms</h3>
<p>When a form is embedded from another service, it often sits in a frame that your page analytics can't see inside. Your analytics will record the page view but not the start, the drop-off or the submit. Use the form builder's own reports for those, and send a conversion event to your analytics on submit where the builder supports it, or send people to a thank-you page you can track.</p>
<h3>Forms with logic</h3>
<p>On a branching form, not everyone sees every question, so raw drop-off counts can mislead. A question shown to only a quarter of respondents will have few drop-offs even if it's a problem. Read drop-off as a share of the people who reached that question, which is how drop-off per question is usually calculated, and check each path separately when paths differ a lot in length.</p>

<h2>A simple monthly review</h2>
{ol(["<b>Check conversion by form.</b> Which forms convert worst against their traffic?",
     "<b>On the worst form, find the biggest drop-off.</b> One question usually stands out.",
     "<b>Write one change</b> to that question, and a reason.",
     "<b>Test it.</b> Run the change as an A/B test, or before and after for two weeks with similar traffic.",
     "<b>Check lead quality too.</b> A shorter form can convert more and qualify worse. Compare outcomes in your CRM.",
     "<b>Keep a log</b> of changes and results, so you don't repeat old tests."])}

<h2>Common mistakes</h2>
{ul(["<b>Judging on too little data.</b> A form with 40 views a week needs weeks before a change shows clearly.",
     "<b>Chasing conversion alone.</b> Removing every qualifying question raises conversion and fills your CRM with leads you can't serve.",
     "<b>Ignoring phones.</b> Check analytics by device; most drop-off problems are worse on phones.",
     "<b>Changing several things at once.</b> You won't know what worked.",
     "<b>Forgetting consent.</b> Tracking how people fill in a form is still data about them. Cover it in your privacy notice."])}

<h2>What good looks like</h2>
<p>There's no single target, because conversion depends on traffic, offer and form length. A short newsletter form and a long application form shouldn't be judged by the same number. Compare each form with its own history, and with forms of the same type. Our form conversion rate benchmarks page collects published figures by form type and explains where each comes from.</p>
'''
    faq = [
     ("What is form analytics?", "It measures how people use a form: how many see it, start it and finish it, where they drop off, and how long each question takes."),
     ("What are the most important form metrics?", "Views, starter rate, completion rate and drop-off per question. Together they show whether the problem is starting or finishing, and where people leave."),
     ("How do I calculate form conversion rate?", "Submissions divided by views. It's the starter rate multiplied by the completion rate."),
     ("What is form abandonment?", "When someone starts a form but doesn't submit it. Tools that save unfinished responses let you see what they entered."),
     ("How do I find which question loses people?", "Use drop-off per question: the share of people who reached each question and left there."),
     ("Does Haikuform have form analytics?", "Yes. It shows summary charts and drop-off per question. Unfinished responses are on Starter, and A/B tests, cross-tabs and AI insights are on Pro."),
     ("How do I track form conversions by traffic source?", "Capture UTM parameters in hidden fields on each response and compare conversion and lead quality by source."),
    ]
    ypage(f"{BASE}/form-analytics", G, "Form Analytics: The Metrics That Matter and How to Use Them (2026) | Haikuform",
      "Form analytics explained: views, starter rate, completion rate, drop-off per question, field timing and abandonment, with how to calculate each and a monthly review routine.",
      "Form analytics: the metrics that matter, and how to use them", "Know where people leave your form, and why. Here's what to measure and what to do with it.",
      "Form analytics measures how people use a form, not just how many submit it. Start with four metrics: views, starter rate (starts divided by views), completion rate (submissions divided by starts) and drop-off per question. They show whether people fail to start or fail to finish, and which question to fix first. Add field timings, abandonment and traffic source as you go.",
      body, faq, "Guide", related=("form-conversion-rate-benchmarks", f"{BASE}/utm-tracking-forms", ("/help/unfinished-responses", "Unfinished responses", "See answers from people who started but didn't submit."), ("/glossary/form-abandonment", "What is form abandonment?", "A plain definition with examples.")),
      lede_scene=figure(funnel), items=None)
