from common import *

def build():
    kinds = table(["Kind of logic", "What it does", "Example"], [
        ("Skip or jump logic", "Sends people to a different question or page based on an answer", "If \"No, I'm not a customer\", skip the order number question"),
        ("Show and hide", "Shows a single question only when a condition is true", "Show \"Which country?\" only when \"Outside India\" is picked"),
        ("Required-if", "Makes a question required only in some cases", "Require a company name only for business buyers"),
        ("Page logic", "Shows or skips a whole page or section", "Show the travel page only to people attending in person"),
        ("Calculations", "Works out totals, prices or scores from answers", "Base price + ₹500 per extra room"),
        ("Piping", "Puts an earlier answer into a later question", "\"Thanks, Priya. What does your team need?\""),
        ("Endings and outcomes", "Shows a different final screen or result", "A quiz result, or a booking slot only for qualified leads"),
        ("Routing after submit", "Sends answers or emails to different people", "Sales leads to sales, support issues to support"),
    ], hl=-1)
    sh = scene_phone_custom([
        q(1, "Are you booking for yourself or a business?", opts("Myself", "A business", pick=1)),
        q(2, "What's the company name?", field("Brightline Ltd")),
        q(3, "Do you need a GST invoice?", opts("Yes", "No", pick=0)),
        done("Thanks, we'll send the invoice to your email", "Personal bookings skip questions 2 and 3."),
    ], "A phone form where choosing 'A business' shows two extra questions about the company and invoice", "Show and hide logic: business buyers see two extra questions, everyone else skips them.")
    gf = table(["What you might want", "Google Forms", "Haikuform"], [
        ("Branch from a multiple-choice or dropdown answer", "Yes, to a section", "Yes"),
        ("Branch from a checkbox, text, number or date answer", "No", "Yes"),
        ("Show or hide one question on the same page", "No, sections only", "Yes"),
        ("Combine conditions with AND and OR", "No", "Yes"),
        ("Make a question required only sometimes", "No", "Yes, required-if"),
        ("Calculate a price or score", "Quiz points only", "Calculator fields and variables"),
        ("Insert an earlier answer into a question", "No", "Yes, piping"),
        ("Show different endings", "Different final sections", "Multiple endings and outcomes"),
        ("See the whole logic as a map", "No", "Visual flow map"),
    ], hl=2, caption="Google Forms behaviour as described in Google's help pages; Haikuform's from our feature pages, December 2026.")

    body = f'''
<h2>What is conditional logic in a form?</h2>
<p>Conditional logic changes a form based on how people answer. Instead of everyone seeing every question, each person sees only the questions that apply to them. It's also called branching, skip logic or smart logic. A form with good logic is shorter for everyone, gets cleaner answers and feels more like a conversation than paperwork.</p>
<p>Here's a simple example. A support form asks "Are you an existing customer?" If someone answers yes, it asks for their order number. If they answer no, it skips that question and asks what they'd like to buy instead. Two people, two different forms, built once. Our glossary has a short <a href="/glossary/conditional-logic">definition of conditional logic</a>.</p>


<h2>Why conditional logic matters</h2>
<p>Logic is one of the simplest ways to make a form better for the people filling it in and for you:</p>
{ul(["<b>Shorter forms.</b> People only see the questions that apply to them, so more of them finish.",
     "<b>Cleaner answers.</b> Nobody types \"N/A\" into a question that didn't apply, so your data is easier to use.",
     "<b>A more personal feel.</b> Follow-up questions that respond to earlier answers make a form feel like a conversation.",
     "<b>Fewer forms to manage.</b> One form with branches can replace several near-identical forms.",
     "<b>Faster follow-up.</b> Routing and scoring mean the right person sees the right response straight away."])}

<h2>The kinds of conditional logic</h2>
<p>"Logic" covers several different tools. Most good form builders offer some or all of these:</p>
{kinds}

<h2>Examples of conditional logic that help</h2>
<h3>A quote form that only asks relevant questions</h3>
<p>A renovation company's quote form asks which room. Picking "Kitchen" shows questions about cabinets and worktops; picking "Bathroom" shows questions about tiles and fittings. A calculator adds up a rough estimate from the answers. See our <a href="{BASE}/quote-request-form">quote form guide</a>.</p>
<h3>A lead form that qualifies</h3>
<p>A software company asks team size. Teams of 50 or more see two more questions and a booking slot for a demo; smaller teams go straight to a free trial link. Sales spends time on the leads most likely to buy.</p>
<h3>An event registration with options</h3>
<p>Attendees pick in-person or online. In-person attendees see questions about dietary needs and travel; online attendees skip them and get the joining link on the final screen.</p>
<h3>A feedback survey that follows up</h3>
<p>An NPS survey asks how likely someone is to recommend you. A low score shows "What could we do better?"; a high score shows "Would you leave us a review?" with a link. Each group gets the follow-up that makes sense.</p>
<h3>An application that adapts</h3>
<p>A job application asks for the role. Each role shows its own screening questions, and a required-if rule asks for a portfolio only for design roles.</p>
{figure(sh)}

<h2>Conditional logic in Google Forms</h2>
<p>Google Forms has a basic form of branching called "Go to section based on answer". Here's how to set it up:</p>
{ol(["Split your form into sections with the <b>Add section</b> button.",
     "Add a multiple-choice or dropdown question at the end of a section.",
     "Open the question's menu (the three dots) and choose <b>Go to section based on answer</b>.",
     "For each option, pick the section it should go to.",
     "At the bottom of each section, choose where to go next, so paths join up again or end where you want.",
     "Preview the form and try every path."])}
<h3>The limits of Google Forms logic</h3>
<p>Google Forms branching works well for simple forms, but it has firm limits:</p>
{gf}
<p>The biggest practical limit is that you can only jump between sections. To show one extra question, you need a whole extra section, and forms with many branches quickly become a maze of sections that's hard to follow and harder to change. If you hit these limits, our <a href="{BASE}/google-forms-alternatives">Google Forms alternatives</a> page compares builders with fuller logic.</p>

<p>For a step-by-step setup of sections and branching in Google Forms, see our guide to <a href="/guides/google-forms-conditional-logic">Google Forms conditional logic</a>.</p>

<h2>Conditional logic in Haikuform</h2>
<p>Haikuform includes every kind of logic on the table above, on every plan including Free. You can set it up two ways:</p>
{ul(["<b>On each question</b>, add a rule like \"Show this question if Company size is 51+\" or \"Jump to the booking question if Budget is over $5,000\".",
     "<b>On the visual flow map</b>, see every question as a box and every rule as a line, and drag to connect paths. It's the easiest way to check a long form."])}
{figure(scene_logic(cap="Haikuform's visual flow map shows every path through a form at a glance."))}
<p>Rules can combine conditions with AND and OR, use answers from any question type, set variables and scores, and pick between multiple endings. Calculator fields turn answers into prices or totals, and piping puts earlier answers into later questions. See <a href="/help/conditional-logic">how to add logic</a> in our help centre.</p>


<p>Our glossary entry on <a href="/glossary/answer-piping">answer piping</a> shows where piped answers can go and how fallbacks work when a question was skipped.</p>

<h2>Calculations, variables and scores</h2>
<p>Calculations are logic that works with numbers. A variable is a value the form keeps track of as people answer, such as a price, a score or a count, and rules change it based on answers.</p>
<h3>A price calculator</h3>
<p>A cleaning quote might start with a base price of $80, add $30 for each bedroom and $20 for each extra like windows or the oven, and double it for a deep clean. The form shows the total on the last screen, and the same total appears in the confirmation email and in your responses table.</p>
<h3>A quiz score</h3>
<p>A knowledge quiz gives a point for each right answer. At the end, logic shows one ending for 8 or more points and another for fewer, with the right answers explained. Personality quizzes work the same way, with a score for each outcome and the highest score deciding the result.</p>
<h3>A lead score</h3>
<p>A B2B lead form adds points for larger team sizes, bigger budgets and sooner start dates. Leads above a set score see a booking slot; others see a link to a free guide. The score is saved with each response, so sales can sort by it.</p>
<p>In Haikuform, calculator fields, variables and scores are on every plan, and you can show any value on screen, use it in a logic rule or send it to your other tools.</p>

<h2>Conditional logic in other form builders</h2>
<p>Most form builders now offer logic, but how much varies:</p>
{ul(["<b>Microsoft Forms</b> has branching similar to Google Forms: each choice can send people to a different question or section.",
     "<b>Typeform</b> has logic jumps, branching, scoring and calculations, set up in a separate logic view.",
     "<b>Jotform</b> has conditions that can show or hide fields, calculate values, change emails and skip pages.",
     "<b>Tally</b> uses conditional blocks that show content or jump based on answers.",
     "<b>WordPress plugins</b> like WPForms and Gravity Forms include conditional logic, sometimes only on paid licences."])}
<p>Check two things when you compare: which question types can trigger logic, and whether you can see and test all the paths in one place.</p>

<h2>How to plan your form's logic</h2>
{ol(["<b>Write down who fills in the form.</b> List the two to four kinds of people, such as new and existing customers.",
     "<b>List the questions each group needs.</b> Mark the questions everyone sees and the ones only some see.",
     "<b>Pick the deciding questions.</b> Put them early, so the rest of the form can adapt.",
     "<b>Draw the paths.</b> A quick sketch on paper or a flow map shows dead ends and loops before you build.",
     "<b>Build the shared questions first,</b> then add the branches.",
     "<b>Test every path</b> with practice answers, including the unusual ones."])}


<h2>How to test a form with logic</h2>
<p>Logic is easy to get slightly wrong, and the mistakes only show up for some people. A short testing routine catches most problems before you publish:</p>
{ol(["List every path through the form, using your flow map or sketch.",
     "For each path, fill in the form as that kind of person, using preview or test mode so the answers don't count.",
     "Check that every question you expected appeared, and nothing else did.",
     "Check calculated totals by hand for at least two paths.",
     "Check the ending, the confirmation email and where the response landed for each path.",
     "Ask a colleague to try it without instructions, on a phone."])}
<p>Haikuform's test mode lets you submit practice answers that are kept separate from real responses, so you can test freely on a live form.</p>

<h2>When not to use logic</h2>
<p>Logic is powerful, but it isn't always the answer. If two groups of people need almost entirely different questions, two separate forms are easier to build, test and report on. If a form is short, say five questions, adding branches may save no one any time. And if many people need to edit the form, very complex logic can make it fragile; keep rules few and clear, and write a note on the form explaining what each rule does.</p>

<h2>Common logic mistakes</h2>
{ul(["<b>Deciding questions too late.</b> If the question that decides the path comes at the end, the logic can't save anyone time.",
     "<b>Paths that never end.</b> Every branch needs a clear way to reach the end of the form.",
     "<b>Hidden required questions.</b> If a required question is hidden on some paths, make sure the form doesn't block people who never saw it. Required-if rules avoid this.",
     "<b>Too many branches.</b> If a form has ten paths, consider splitting it into separate forms.",
     "<b>Not testing after changes.</b> Changing an option's wording can break a rule that depends on it. Test again after edits.",
     "<b>Forgetting about reports.</b> Answers from different paths land in different columns. Plan how you'll read the results."])}

<h2>Logic after the form is submitted</h2>
<p>Logic doesn't have to stop at the last question. You can also use answers to decide what happens next:</p>
{ul(["Send the notification to a different person or team depending on the topic.",
     "Send a different confirmation email to each group.",
     "Add qualified leads to your CRM and others to a newsletter list.",
     "Show a booking slot only to people who meet your criteria."])}
{figure(scene_route("Support request", [("Topic", "Billing"), ("Plan", "Pro"), ("Urgency", "High"), ("Email", "sam@studio.com")], [("users", "Billing team", "Gets this request"), ("mail", "Email", "Billing reply sent"), ("chat", "Slack", "#urgent ping")], cap="Routing logic sends each response to the right team."))}
'''
    faq = [
     ("What is conditional logic in forms?", "Rules that change a form based on answers, such as skipping questions, showing extra ones, making some required or calculating totals, so each person only sees what applies to them."),
     ("Does Google Forms have conditional logic?", "Yes, in a basic form. 'Go to section based on answer' sends people to different sections based on a multiple-choice or dropdown answer. It can't show or hide single questions or combine conditions."),
     ("Can Google Forms branch on checkboxes?", "No. Branching in Google Forms only works on multiple-choice and dropdown questions."),
     ("What is the difference between skip logic and branching?", "The terms are often used to mean the same thing: sending people past questions or to a different part of the form based on their answers."),
     ("Is conditional logic free in Haikuform?", "Yes. Every kind of logic, including calculations and the visual flow map, is on every plan, including Free."),
     ("Can a form calculate a price with logic?", "Yes. Calculator fields and variables add up prices from answers and can show the total on screen and in the confirmation email."),
     ("Does Microsoft Forms have branching?", "Yes. Microsoft Forms can send people to different questions or sections based on a choice answer, similar to Google Forms."),
     ("How many conditions can one rule have?", "In Haikuform, a rule can combine several conditions with AND and OR. Keep rules simple where you can, so the form stays easy to change."),
    ]
    pillar("conditional-logic-forms", "Conditional logic in forms: examples, Google Forms how-to and limits | Haikuform",
      "What conditional logic is, the eight kinds, real examples, how to set up branching in Google Forms and its limits, and how to plan logic that works.",
      "Conditional logic in forms: a practical guide", "Skip logic, branching, show and hide, calculations and more, with examples and a step-by-step for Google Forms.",
      "Conditional logic changes a form based on answers, so each person only sees what applies to them. Google Forms can jump between sections based on a multiple-choice or dropdown answer, but can't show or hide single questions, branch on checkboxes or combine conditions. Builders like Haikuform add show and hide, required-if, calculations, piping and a visual flow map on every plan.",
      body, faq, kind="Guide", related=("google-forms-alternatives", "quote-request-form", "lead-generation-form-examples", "conversational-forms"),
      lede_scene=figure(scene_build("Event registration", "Will you attend in person or online?", ("In person", "Online", "Not sure yet"), cap="Adding a logic rule in Haikuform's builder.")))
