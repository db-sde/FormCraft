from alt import *

def build():
    phone = scene_phone_custom([
        q(1, "What's the main thing you want to fix?", opts("Too few leads", "Leads go cold", "No time to follow up", pick=1)),
        q(2, "When do you want this solved?", opts("This month", "This quarter", "Just exploring", pick=0)),
        q(3, "Who else is involved in the decision?", opts("Just me", "My manager", "A buying committee", pick=1)),
        done("You're a great fit", "Pick a time with our team: Tue 11:00 · Wed 15:00"),
    ], "A phone showing three lead qualification questions, then a booking screen for qualified leads",
       cap="Scored answers decide what each lead sees next: a calendar, a guide or a polite thank-you.")

    funnel = scene_funnel([("All form leads", "100%", 100), ("Fit the profile", "Example: 60%", 60), ("Real need and timing", "Example: 35%", 35), ("Sales-qualified", "Example: 20%", 20), ("Won", "Example: 6%", 6)],
        "Illustrative funnel from all leads to won deals", note="Illustrative numbers only. Your own CRM will show your real stages.")

    bars = scene_bars("Example lead score from form answers", [
        ("Team size 51 to 200", 20, "+20", False), ("Timeline this month", 25, "+25", False), ("Manager involved", 15, "+15", False),
        ("Pain: leads go cold", 20, "+20", False), ("Total score", 80, "80 of 100", True)],
        "Bar chart showing points added for each answer, totalling 80 out of 100", note="An example scoring model. Set your own points from deals you've won.")

    frame = table(["Framework", "Stands for", "Best for", "Watch out for"], [
        ("BANT", "Budget, Authority, Need, Timeline", "Simple sales with clear budgets", "Budget questions too early put buyers off"),
        ("CHAMP", "Challenges, Authority, Money, Prioritisation", "Consultative sales that start from the problem", "Needs a good conversation, not just a form"),
        ("MEDDIC", "Metrics, Economic buyer, Decision criteria, Decision process, Identify pain, Champion", "Complex B2B deals with several decision makers", "Too heavy for small, fast sales"),
        ("MEDDICC", "MEDDIC plus Competition", "Enterprise deals with active rivals", "Mostly for the sales call, not a form"),
        ("ANUM", "Authority, Need, Urgency, Money", "Sales where the decision maker matters most", "Can miss the user's view"),
    ], hl=-1, caption="Common lead qualification frameworks.")

    body = f'''
<h2>What lead qualification means</h2>
<p>Lead qualification is deciding which leads are worth your sales team's time, and in what order. Not every person who downloads a guide or fills in a contact form is ready to buy, or a good fit for what you sell. Qualifying them early means your team spends its hours on the conversations most likely to become customers, and everyone else gets something useful instead of an unwanted sales call.</p>
<p>Most teams talk about two stages. A marketing-qualified lead, or MQL, fits your target customer and has shown interest, such as downloading a guide or attending a webinar. A sales-qualified lead, or SQL, has a real need, the authority or influence to act, and a reason to act soon, so sales should talk to them now. The questions in this guide help you move people from the first stage to the second, or decide they don't belong in either. See <a href="/glossary/lead-qualification">lead qualification</a> in our glossary for a short definition.</p>

<h2>The main qualification frameworks</h2>
<p>Frameworks are checklists that remind your team what to find out. None is perfect, and most teams borrow from several:</p>
{frame}
<p>BANT came out of IBM's sales practice and is the best known. CHAMP reorders it to start with the buyer's challenges, which suits modern buyers who have already researched you online. MEDDIC and MEDDICC are designed for long enterprise sales, where you need to understand how the decision gets made and who will champion you inside the company.</p>

<h3>BANT in practice</h3>
<p>BANT works best when your product has a clear price and a short sales cycle. The risk is asking about budget too early: many buyers haven't set one, and a hard budget question in the first minute can feel like a filter rather than a conversation. Most teams now ask about need first and leave budget to the end of the first call.</p>
<h3>CHAMP in practice</h3>
<p>CHAMP starts with challenges because that's what buyers want to talk about. A rep who opens with \"What's getting in the way?\" learns about need, urgency and often authority in the same answer. Money comes later, and prioritisation asks whether this problem matters more than everything else on the buyer's list this quarter.</p>
<h3>MEDDIC in practice</h3>
<p>MEDDIC is less a set of questions than a map of the deal. Over several calls, the team fills in the metrics the buyer cares about, the economic buyer who controls the money, the criteria and process they'll use to decide, the pain behind it and the champion who wants you to win. It's thorough, and too heavy for a form or a quick sale.</p>

<h2>Lead qualification questions by framework</h2>
<h3>Need and challenges</h3>
{ul(["What's the main problem you're trying to solve?",
     "What happens if you don't solve it this year?",
     "How are you handling it today?",
     "What have you already tried, and why didn't it work?",
     "How would you measure success six months from now?"])}
<h3>Authority and decision process</h3>
{ul(["Who else will be involved in choosing a solution?",
     "Who signs off on a purchase like this?",
     "How have you bought similar tools or services before?",
     "Is there anyone who'd need to approve security or legal terms?",
     "Who will use this day to day?"])}
<h3>Budget and money</h3>
{ul(["Have you set aside a budget for this?",
     "What range are you planning to spend?",
     "How do you usually pay for tools like this: monthly, yearly or per project?",
     "Is the budget approved, or does it need a business case?"])}
<h3>Timeline and urgency</h3>
{ul(["When would you like to have this in place?",
     "Is there an event or deadline driving the timing?",
     "What else is competing for your team's attention right now?",
     "If we found the right fit, how soon could you start?"])}
<h3>Metrics, criteria and competition (MEDDICC)</h3>
{ul(["Which numbers would this change, and by how much?",
     "Which criteria will you use to compare options?",
     "Which other options are you considering?",
     "Who inside your company is most keen to fix this?",
     "What would make you decide to do nothing?"])}

<h2>Which questions belong in a form, and which on a call</h2>
<p>Forms are good at facts that are easy to answer with a tap. Calls are better for anything that needs trust, nuance or a follow-up question. As a rule:</p>
{table(["Question", "In the form", "On the call"], [
  ("Company or team size", "Yes, as a list", ""),
  ("Industry", "Yes, as a list", ""),
  ("Main problem", "Yes, as a short list plus Other", "Dig into the details"),
  ("Timeline", "Yes, as a choice", "Confirm what's driving it"),
  ("Role", "Yes, optional", "Map the other people involved"),
  ("Budget", "Only as a broad range, optional", "Discuss properly"),
  ("Decision process", "No", "Yes"),
  ("Competitors considered", "No", "Yes"),
  ("Success metrics", "No", "Yes"),
], hl=-1, caption="Split qualification between the form and the conversation.")}
<p>Three to five qualifying questions in a form is plenty. More than that and good buyers leave before you ever get to qualify them. Use the rest for the call, where a rep can ask follow-ups.</p>
{figure(phone)}

<h2>An example qualification form, question by question</h2>
<p>Here's a short form a B2B software company might use on its \"Talk to sales\" page, with the reason for each question:</p>
{ol(["<b>What's your work email?</b> Identifies the company and lets you reply. Free email addresses get a lower score rather than a block.",
     "<b>How big is your team?</b> A list from 1 to 10 up to 201 and over. This is your strongest fit signal.",
     "<b>What's the main thing you want to fix?</b> Three to five options that match the problems you solve, plus Other.",
     "<b>When would you like this in place?</b> This month, this quarter, later this year or just exploring.",
     "<b>Who else is involved in the decision?</b> Just me, my manager, a team or a buying committee.",
     "<b>Anything we should know before we talk?</b> An optional text box. The best leads often write the most here."])}
<p>That's five taps and one optional box, which most buyers finish in under a minute. It gives sales the fit, the pain, the timing and the decision shape before the first call.</p>

<h2>Inbound and outbound leads</h2>
<p>Qualification works differently depending on who started the conversation. Inbound leads came to you, so a form can do much of the early qualification and the call can go deeper. Outbound leads didn't ask to hear from you, so there's no form, and the first call has to qualify gently while giving the prospect a reason to keep talking. In both cases the same questions apply; only the order and the channel change.</p>

<h2>Agree definitions between marketing and sales</h2>
<p>Qualification breaks down when marketing and sales mean different things by a good lead. Write down, together, what makes a lead marketing-qualified and what makes it sales-qualified, in plain words and with the form answers that count. Agree how fast sales will contact a sales-qualified lead, and what happens to leads sales turns down. Review the definitions each quarter against won deals. It's a short document that saves many arguments.</p>

<h2>Scoring leads from form answers</h2>
<p>Lead scoring turns answers into a number, so you can route leads automatically. Give points for answers that look like your best customers, and take points away for answers that don't fit:</p>
{table(["Answer", "Points", "Why"], [
  ("Team of 51 to 200", "+20", "Your best customers are mid-sized"),
  ("Timeline this month", "+25", "Active buying"),
  ("Just exploring", "+0", "Early research; nurture instead"),
  ("Manager or committee involved", "+15", "A real decision is being made"),
  ("Pain matches what you solve", "+20", "Good fit"),
  ("Student or personal email", "-10", "Rarely a buyer, unless you sell to individuals"),
], hl=-1, caption="An example scoring model. Base your points on deals you've actually won.")}
{figure(bars)}
<p>Haikuform supports scoring and calculations on every plan. You can add points per answer, then use logic to show a calendar to leads above your threshold, a helpful guide to leads in the middle and a polite thank-you to the rest.</p>

<p>If your leads already go to HubSpot, our guide to <a href="/guides/hubspot-forms-alternatives">HubSpot Forms alternatives</a> covers builders that score and route leads before they reach the CRM.</p>

<h2>Routing leads by score</h2>
{ol(["<b>High score:</b> show a booking calendar for a rep straight away, and send the lead to your CRM with the score.",
     "<b>Middle score:</b> offer a recorded demo, a case study or a webinar, and add them to a nurture email sequence.",
     "<b>Low score:</b> thank them and point them to self-serve resources or a free plan.",
     "<b>Not a fit:</b> say so kindly and, where you can, suggest where they might find help."])}
<p>Haikuform sends leads to HubSpot from Starter and to Salesforce, Zoho CRM and Pipedrive from Pro, with Google Sheets, Slack and webhooks on every plan. Our guide to the <a href="{BASE}/demo-request-form">demo request form</a> covers booking and routing in more detail.</p>

<h2>Examples by business type</h2>
<h3>B2B software</h3>
<p>Team size, the problem they're solving, their current tool, timeline and role. High scores book a demo; small teams get a trial invitation.</p>
<h3>Agencies and consultants</h3>
<p>Project type, budget range, start date, decision maker and how they found you. Projects below your minimum get a kind note and a list of resources.</p>
<h3>Real estate</h3>
<p>Buying or renting, area, budget range, timeline, whether they need a mortgage or loan and whether they're already working with an agent. See our <a href="/industries/real-estate">real estate page</a>.</p>
<h3>Coaching and courses</h3>
<p>The goal, the current situation, the time they can commit, preferred format and budget range. A short quiz can do this well; see the <a href="/templates/lead-generation/coaching-client-application-form">coaching client application template</a>.</p>
<h3>Home services</h3>
<p>The job, the property type, the area or postcode, preferred dates and photos of the problem. Use logic to skip areas you don't serve. See our guide to <a href="{BASE}/quote-request-form">quote request forms</a>.</p>

<h2>Disqualifying leads politely</h2>
<p>Turning a lead away is part of qualification, and how you do it shapes your reputation. If a lead is too small, in the wrong region or wants something you don't do, show a thank-you screen that says so plainly and offers something useful: a free resource, a cheaper plan, or the name of a type of provider who could help. People remember the companies that were honest about not being the right fit.</p>
{figure(funnel)}

<h2>Lead qualification in a quiz or assessment</h2>
<p>Some audiences won't fill in a sales form but will happily take a short quiz about their business, such as \"How ready is your marketing for growth?\". The quiz asks qualification questions in a way that gives the lead something back: a score and personalised advice. Your team gets the same answers, plus a clear reason to follow up. The <a href="/templates/lead-generation/marketing-readiness-assessment-quiz">marketing readiness assessment</a> is an example. See our <a href="/quiz-maker">quiz maker</a> page for scoring and outcomes.</p>

<h2>Qualification for consumer businesses</h2>
<p>Lead qualification isn't only for B2B. A wedding photographer, a tutor, a solar installer or a gym also has limited time and needs to know which enquiries are likely to book. The questions are simpler: what they want, when, where, roughly how much they expect to spend, and how they prefer to be contacted. A short quiz-style form, such as \"Find the right package for your wedding\", often gets more answers than a plain enquiry form, because it gives the person a recommendation at the end.</p>

<h2>Signs a lead isn't ready yet</h2>
{ul(["They can't name a problem, only that they're \"looking around\".",
     "No timeline, or one more than a year away.",
     "They're a student or job seeker researching your company.",
     "They want something you don't sell, such as a custom build of a product you only offer off the shelf.",
     "They've filled in the same form many times without booking a call."])}
<p>None of these means the lead is worthless. Most just need time and useful content before they're ready to talk.</p>

<h2>Measuring whether your qualification works</h2>
{table(["Measure", "What it tells you"], [
  ("Lead to SQL rate", "How many leads your team agrees are worth a call"),
  ("SQL to won rate", "Whether your qualification predicts real deals"),
  ("Won deals by score band", "Whether high scores really close more often"),
  ("Form completion rate", "Whether your questions are costing you leads"),
  ("Time to first contact", "Whether hot leads are being called fast enough"),
], hl=-1, caption="Review these every quarter and adjust your points.")}
<p>If high-scoring leads don't close more often than low-scoring ones, your points are wrong. Look at the deals you won last quarter and give more weight to the answers they had in common.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Asking every framework question in the form.</b> Ten qualification questions will qualify mostly people with time to spare.",
     "<b>A required budget field.</b> Many buyers don't know yet, and some will guess low or leave.",
     "<b>Scoring on guesses.</b> Base your points on the deals you won, and review them.",
     "<b>Ignoring low scores entirely.</b> Some will become good customers later; nurture them.",
     "<b>Not telling sales what the lead said.</b> Every answer should be visible in the CRM before the first call.",
     "<b>Treating qualification as a gate.</b> It's a way to give each lead the right next step."])}

<h2>Build a qualifying form in Haikuform</h2>
<p>Start from the <a href="/templates/lead-generation/lead-capture-form">lead capture form</a>, add three to five qualifying questions, set points with scoring, and use logic to send each lead to the right next step. One question at a time keeps it feeling short. Our <a href="/lead-generation">lead generation</a> page and our <a href="{BASE}/lead-generation-form-examples">lead form examples</a> show more.</p>
'''
    faq = [
     ("What are lead qualification questions?", "Questions that help you decide whether a lead fits what you sell and is ready to talk to sales. They usually cover the problem, who decides, budget and timing."),
     ("What is the BANT framework?", "BANT stands for Budget, Authority, Need and Timeline. It's a checklist sales teams use to decide whether a lead is ready for a sales conversation."),
     ("What's the difference between BANT and MEDDIC?", "BANT is a short checklist for simpler sales. MEDDIC covers Metrics, Economic buyer, Decision criteria, Decision process, Identify pain and Champion, and suits long, complex B2B deals."),
     ("How many qualification questions should a form have?", "Three to five. Ask the easy, factual questions in the form, such as team size and timeline, and leave budget detail and decision process for the call."),
     ("How do you score leads from a form?", "Give points for answers that match your best customers and take points away for poor fits, then route leads by total score. Haikuform's scoring and logic do this on every plan."),
     ("What's the difference between an MQL and an SQL?", "A marketing-qualified lead fits your audience and has shown interest. A sales-qualified lead has a real need, influence over the decision and a reason to act soon, so sales should talk to them now."),
    ]
    pillar("lead-qualification-questions", "Lead qualification questions: 35+ examples (BANT, CHAMP, MEDDIC) | Haikuform",
      "Lead qualification questions by framework, which to ask in a form and which on a call, how to score answers and route leads, with examples by business type.",
      "Lead qualification questions: what to ask, and where", "Over 35 qualification questions organised by BANT, CHAMP and MEDDIC, with advice on which belong in a form, how to score answers and how to route each lead.",
      "Good lead qualification questions find out the problem, who decides, the budget and the timing. Ask three to five easy, factual ones in your form (team size, main problem, timeline, role), score the answers, and route high scores to a booking calendar. Leave budget detail, decision process and competitors for the sales call.",
      body, faq, kind="Guide", related=("demo-request-form", "lead-generation-form-examples", "quote-request-form", "client-intake-questionnaire"),
      lede_scene=figure(scene_logic(cap="Logic sends each lead to the right next step based on their answers.")))
