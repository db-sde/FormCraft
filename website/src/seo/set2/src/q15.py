from xcommon import *

def build():
    split = figure(scene_split("The same eight questions as one long page, and split into short steps."))
    phone = figure(scene_phone_custom([
        q(1, "Step 1 of 3: What are you looking for?", opts("A new home", "A rental", "To sell my property", pick=0)),
        q(2, "Step 2 of 3: Where, and what's your budget?", opts("Under $400k", "$400k to $700k", "Over $700k", pick=1)),
        q(3, "Step 3 of 3: Where should we send listings?", field("maya@example.com")),
        done("Thanks, Maya. Listings are on their way.", "An agent for your area will be in touch this week."),
    ], "A three-step form on a phone with a step counter on each screen", "A multi-step form: three short steps, each with one clear job."))
    funnel = figure(scene_funnel([("Step 1: easy choice", "100%", 100), ("Step 2: details", "78%", 82), ("Step 3: contact", "64%", 68), ("Submitted", "58%", 62)],
        "Funnel of people completing each step of a multi-step form, illustrative", note="Illustrative. Haikuform shows real drop-off for each question and step."))
    body = f'''<h2>What is a multi-step form?</h2>
<p>A multi-step form is a form split into several short screens, or steps, instead of one long page. People answer a few questions, tap Next, and move on until they reach the end. Most multi-step forms show progress, such as "Step 2 of 3", so people know how much is left. Conversational forms take the idea furthest, showing one question per step.</p>
<p>The questions are often the same as on a single-page form. What changes is how they're shown: fewer at a time, in a sensible order, with each step building on the last.</p>
{split}
<h2>Why multi-step forms often convert better</h2>
<p>A long form looks like work before anyone starts. A short first step with one easy question feels quick, and once people have answered it, they're more likely to carry on. This is sometimes called the "foot in the door" effect. Multi-step forms also let you put the easy, interesting questions first and the personal ones, such as phone number, last, when people are already invested.</p>
<p>They're also easier on phones. A screen with two or three questions fits without scrolling, and big tap targets make choices quick. And with logic, each step can depend on the answers before it, so people never see questions that don't apply to them.</p>
<p>Multi-step forms aren't always better. For a two-field newsletter sign-up, extra steps just add taps. The benefit grows with the number of questions and how much they depend on each other. Our <a href="/guides/form-conversion-rate-benchmarks">form conversion benchmarks</a> cover what the published research says and where it's thin.</p>
{phone}
<h2>Single page, multi-step or one question at a time?</h2>
{table(["", "Single page", "Multi-step", "One question at a time"], [
    ("<b>Feels like</b>", "A paper form", "A short wizard", "A conversation"),
    ("<b>Best for</b>", "Very short forms", "Medium and long forms with sections", "Lead forms, quizzes, surveys on phones"),
    ("<b>On phones</b>", "Lots of scrolling", "Fits each step on screen", "Big, easy taps"),
    ("<b>Logic</b>", "Show and hide on one page", "Skip whole steps", "Every question can depend on the last"),
    ("<b>Watch out for</b>", "Looks long before people start", "Too many steps for few questions", "Slower for people who want to see everything"),
], hl=-1)}
<p>There's no single right answer. Pick the style that fits how people will fill in the form, then test. A booking form used by regulars might work best as one page they can fill in quickly, while the same business's quote form for new customers might do better as three short steps.</p>
<h2>When to use a multi-step form</h2>
{table(["Use a multi-step form for", "Keep it on one page for"], [
    ("Quote requests and lead funnels", "Newsletter sign-ups"),
    ("Applications and onboarding", "Simple contact forms with three or four fields"),
    ("Bookings with service, person and time", "Login and password forms"),
    ("Surveys with sections", "Forms people fill in regularly, such as daily checklists"),
    ("Orders with options and delivery details", "Forms where people need to see every question before starting"),
], hl=-1)}
<h2>How to design a good multi-step form</h2>
{ol(["<b>Start with the easiest, most relevant question.</b> Something about what the person wants, answered with one tap.",
     "<b>Group related questions.</b> Each step should have one job, such as the job itself or your contact details.",
     "<b>Keep steps short.</b> One to three questions per step works well on phones.",
     "<b>Show progress.</b> A step counter or progress bar tells people how much is left.",
     "<b>Ask for contact details last.</b> People who've invested a few answers are more willing to share them.",
     "<b>Use logic to skip what doesn't apply.</b> A shorter path for each person feels faster.",
     "<b>Let people go back.</b> A Back button and saved answers stop people from giving up after a mistake.",
     "<b>Save partial answers.</b> If someone leaves at step 3, their earlier answers can still be useful, where your privacy notice allows."])}
<p>Our guide to <a href="/guides/form-analytics">form analytics</a> covers step-by-step drop-off and the other numbers to watch.</p>

<h2>Measure each step</h2>
<p>Multi-step forms make it easy to see where people leave. If a big share stops at one step, that step needs work: a confusing question, a required field that feels too personal, or simply too many questions at once. Change one thing at a time and compare.</p>
{funnel}
<p>Growform is a tool built only for multi-step lead forms. Our guide to <a href="/guides/growform-alternatives">Growform alternatives</a> compares it with general builders.</p>

<h2>Multi-step forms in Haikuform</h2>
<p>Every Haikuform form can show one question at a time or classic pages with several questions each. Add page breaks wherever you want a new step, use jump rules and page logic to send people down different paths, and see drop-off for every question in your analytics. Unfinished responses (from Starter) keep answers from people who didn't finish, and save and resume lets people come back later to long forms. On Pro, A/B tests let you compare a one-page version with a multi-step version and keep the one that gets more completed forms.</p>
<p>Start from one of 900+ templates, such as a quote request, lead form or application, or describe your form to the <a href="/ai-form-builder">AI form builder</a>.</p>
<h2>Multi-step form examples</h2>
{ul(["<b>Quote request:</b> type of job, then size and location, then photos, then contact details.",
     "<b>Job application:</b> role, then experience, then CV upload, then contact details.",
     "<b>Event registration:</b> ticket type, then attendee details, then payment.",
     "<b>Customer survey:</b> overall rating, then follow-up questions based on the rating, then optional comments.",
     "<b>Client onboarding:</b> business details, then goals, then brand files, then access details."])}
<h2>Common mistakes</h2>
{ul(["<b>Splitting a short form for no reason.</b> Extra steps on a three-field form add friction.",
     "<b>A hard question on step one.</b> Asking for a phone number first loses people before they start.",
     "<b>No progress shown.</b> People leave when they can't tell how long the form is.",
     "<b>Losing answers on Back.</b> Make sure going back keeps what people typed.",
     "<b>Different design on each step.</b> Keep layout and buttons consistent so the form feels like one thing."])}'''
    faq = [("What is a multi-step form?", "A form split into several short screens, or steps, that people move through one at a time, usually with a progress indicator."),
           ("Are multi-step forms better than single-page forms?", "Often for longer forms, such as quotes, applications and lead funnels, because each step feels quick and logic can skip questions that don't apply. For very short forms, a single page is usually better."),
           ("How many questions should each step have?", "One to three works well on phones. Group questions that belong together, and keep the first step to one easy question."),
           ("What's the difference between a multi-step form and a conversational form?", "A conversational form is a multi-step form with one question per step, often written in a friendlier, chat-like tone."),
           ("Can I make a multi-step form for free?", "Yes. Haikuform's Free plan includes page breaks, one-question-at-a-time forms, logic and drop-off analytics.")]
    schema = [{"@type": "DefinedTerm", "name": "Multi-step form", "description": "A form split into several short screens, or steps, that people complete one at a time, usually with a progress indicator.", "inDefinedTermSet": SITE + "/glossary"}]
    xpage("/glossary/multi-step-form", ("Glossary", "/glossary"), "What is a multi-step form? Definition, examples and best practices | Haikuform",
          "A multi-step form splits questions into short steps. Learn when multi-step forms convert better, how to design each step and how to measure drop-off.",
          "Multi-step form", "A form split into short steps, so long forms feel quick and every question has its moment.",
          "A multi-step form is a form split into several short screens that people complete one at a time, usually with a progress indicator. It suits longer forms such as quotes, applications and lead funnels: start with one easy question, group related questions, ask for contact details last and measure drop-off at each step.",
          body, faq, "Glossary", related=["/glossary/form-abandonment", "/glossary/answer-piping", ("/glossary/conversational-form", "Conversational form", "One question at a time, in a friendly tone."), ("/guides/conversational-forms", "Conversational forms guide", "When one question at a time works best.")], schema=schema)
