from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "How do you work with Daniel?", opts("I'm their manager", "I'm a peer", "They manage me", "Client or partner", pick=1)),
        q(2, "Daniel explains decisions clearly.", opts("Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree", pick=3)),
        q(3, "What's one thing Daniel should keep doing?", field("Running calm, well-planned project kickoffs")),
        done("Thanks. Your feedback is anonymous.", "Daniel will see answers grouped with at least three others."),
    ], "A 360 feedback form on a phone: relationship, a rating statement, a written comment, then a thank-you", "A 360 feedback form: reviewers say how they work with the person, rate clear statements and add one or two comments."))
    report = figure(scene_bars("Clear communication: average by group", [("Self", 4.5, "4.5", False), ("Manager", 3.8, "3.8", False), ("Peers", 3.4, "3.4", True), ("Direct reports", 3.1, "3.1", True)],
        "Bar chart comparing self rating with manager, peer and direct report ratings for one skill", note="Example report. The gap between self and others is often the most useful finding."))
    flds = fields([
        ("How do you work with this person?", "Multiple choice", "Groups answers by manager, peers, reports and others"),
        ("How long have you worked together?", "Multiple choice", "Shows how much weight to give the answers"),
        ("Rating statements by competency", "Matrix or opinion scale, 1 to 5", "Comparable scores for each skill"),
        ("Not enough to say", "An extra option on each rating", "Stops guesses from skewing scores"),
        ("What should they keep doing?", "Long text", "Specific strengths to build on"),
        ("What should they start or do differently?", "Long text", "The most useful part for development"),
        ("Anything else?", "Long text, optional", "Room for what the form didn't ask"),
    ])
    gallery = table(["Template", "Good for"], [
        (tl("employee-engagement/360-degree-feedback-form", "360-degree feedback form"), "Feedback from manager, peers and reports"),
        (tl("employee-engagement/self-assessment-performance-review-form", "Self-assessment performance review"), "The self-rating half of a 360"),
        (tl("employee-engagement/upward-manager-feedback-survey", "Upward manager feedback survey"), "Feedback from a team to its manager only"),
        (tl("employee-engagement/learning-and-development-needs-survey", "Learning and development needs survey"), "Planning training after a 360"),
        (tl("employee-engagement/employee-training-feedback-form", "Employee training feedback"), "Checking training worked"),
        (tl("employee-engagement/weekly-pulse-check-survey", "Weekly pulse check"), "Short, regular check-ins between reviews"),
    ], hl=-1, caption="Free Haikuform templates for feedback and performance reviews.")
    body = f'''<h2>What 360 feedback is</h2>
<p>360-degree feedback gathers views on one person from the people around them: their manager, peers, direct reports, and sometimes clients, plus their own self-assessment. Putting those views side by side shows things a manager's review alone can miss, such as how someone leads a team or works across departments. It's mostly used for development, to help people see their strengths and blind spots, rather than to set pay or ratings.</p>
<p>The form itself is simple. Each reviewer says how they work with the person, rates a set of clear statements, and writes a few comments. The value comes from how you run it: who you ask, how you keep answers anonymous, and how the results are shared.</p>
{phone}
<h2>Questions to include</h2>
{flds}
<p>Ask about behaviour people can see, not personality. "Explains decisions clearly" can be rated by anyone who works with the person. "Is a good leader" means something different to everyone and produces vague scores.</p>
<h2>Example rating statements by competency</h2>
<p>Pick four to six competencies that matter for the role, with two or three statements each. That's 10 to 18 ratings, which most reviewers can finish in about ten minutes.</p>
{table(["Competency", "Example statements"], [
    ("<b>Communication</b>", "Explains decisions clearly. Listens before responding. Keeps people informed."),
    ("<b>Collaboration</b>", "Shares information with other teams. Asks for help when needed. Gives credit to others."),
    ("<b>Delivery</b>", "Meets commitments. Sets realistic deadlines. Raises problems early."),
    ("<b>Leadership</b>", "Gives useful feedback. Helps the team prioritise. Makes time for people's development."),
    ("<b>Problem solving</b>", "Looks at a problem from more than one side. Makes decisions with incomplete information when needed."),
    ("<b>Customer focus</b>", "Understands what customers need. Follows through on customer issues."),
], hl=-1)}
<p>Use the same 1 to 5 scale everywhere, from Strongly disagree to Strongly agree, and add a "Not enough to say" option. Our guide to the <a href="/glossary/likert-scale">Likert scale</a> explains how to label and score it.</p>
<h2>Free 360 feedback templates</h2>
{gallery}
<h2>How to run a 360 review in Haikuform</h2>
{ol(["<b>Start from the 360-degree feedback template</b> and edit the competencies and statements for the role.",
     "<b>Add the person's name with a hidden field or default value</b> so one form works for everyone being reviewed, and use answer piping to put their name into each question.",
     "<b>Choose 6 to 10 reviewers</b> with the person: their manager, three or more peers, three or more direct reports if they have them, and a client if useful.",
     "<b>Send each reviewer a link</b> that records who the feedback is about and which group the reviewer is in, but not who the reviewer is.",
     "<b>Send the self-assessment</b> with the same statements, so the person can compare their view with others'.",
     "<b>Set the form to close</b> on a set date, usually one or two weeks later, and send one reminder halfway.",
     "<b>Build the report</b> with Haikuform's 360 feedback reports, which group scores by reviewer type, then share it in a one-to-one conversation."])}
{report}
<h2>Open questions that get useful answers</h2>
<p>Written comments are often the most useful part of a 360, but only if the questions invite specific answers. Ask for examples, and keep it to two or three questions so reviewers have energy for each one.</p>
{ul(["What's one thing this person does that you'd like them to keep doing?",
     "What's one thing they could do differently that would help you most?",
     "Think of a recent project you worked on together. What went well, and what would you change?",
     "What skill would make the biggest difference to their work over the next year?",
     "Is there anything else you'd like them to know?"])}
<p>Add a short note above the comments, such as "Please describe what you've seen rather than how you feel about the person. Specific examples are most helpful." It improves the tone of comments a great deal.</p>
<h2>Compare self-ratings with others</h2>
<p>The self-assessment uses the same statements, written in the first person: "I explain decisions clearly." When the report puts the person's own score next to their manager's, peers' and reports' scores, the gaps show where to focus. A skill rated higher by others than by the person is a hidden strength. A skill rated much lower by others is a blind spot worth talking about. Both are easier to discuss when the numbers come from several people, not one.</p>
<h2>A typical 360 timeline</h2>
{table(["Week", "What happens"], [
    ("<b>Week 1</b>", "Choose competencies, agree reviewers with each person, explain how anonymity works"),
    ("<b>Week 2</b>", "Send review links and self-assessments; reviewers fill them in"),
    ("<b>Week 3</b>", "Send one reminder; close the form at the end of the week"),
    ("<b>Week 4</b>", "Build reports, hold one-to-one conversations, agree two or three goals"),
    ("<b>Months 6 to 12</b>", "Check progress on goals and run the next 360"),
], hl=-1)}
<p>If you're reviewing many people at once, stagger the cycles so the same reviewers don't get ten forms in the same week. Reviewer fatigue is one of the most common reasons 360 feedback gets thin and vague.</p>
<h2>Keep feedback anonymous, and say how</h2>
<p>People give honest feedback when they trust it can't be traced back to them. Don't ask for the reviewer's name. Show results by group, and only when a group has at least three answers; merge smaller groups or leave them out. The manager's answers usually can't be anonymous, so say so. Tell reviewers all of this at the start of the form, in plain words, and keep comments in the report exactly as written but without names.</p>
<p>Limit who can see raw responses. In Haikuform, roles and per-member permissions let HR see everything while managers see only the finished report. For extra protection, encrypted forms keep answers readable only by the people who hold the key.</p>
<h2>Share results well</h2>
<p>The report matters less than the conversation about it. A manager or coach should go through it with the person, starting with strengths, then the biggest gaps between self-ratings and others' ratings. End with two or three development goals, not ten. Repeat the 360 after six to twelve months to see what changed; Haikuform's recurring surveys can send it again on a schedule.</p>
<h2>Common mistakes</h2>
{ul(["<b>Using 360 results for pay decisions.</b> People stop being honest when feedback affects someone's salary.",
     "<b>Too many questions.</b> Reviewers often have several forms to fill in. Keep each one to about ten minutes.",
     "<b>Vague statements.</b> Rate things people can see, not traits.",
     "<b>Showing small groups.</b> With one or two direct reports, the person can tell who wrote what.",
     "<b>No follow-up.</b> Feedback without a plan feels like a waste of everyone's time."])}
<h2>360 feedback for small teams</h2>
<p>In a team of ten, anonymity is harder. Ask peers and direct reports together as one "colleagues" group, add people from other teams who work with the person, and rely more on written comments than on scores. Some small companies use an outside facilitator to read and summarise comments, so the person sees themes rather than exact words. Haikuform's AI summaries can also group comments into themes, which helps when there are many reviewers. Read the original comments yourself before sharing any summary.</p>'''
    faq = [("What questions should a 360 feedback form include?", "A question on how the reviewer works with the person, 10 to 18 rating statements grouped by competency on a 1 to 5 scale with a Not enough to say option, and two or three open questions on what to keep doing and what to change."),
           ("How many reviewers should a 360 review have?", "Usually 6 to 10: the manager, at least three peers and, for managers, at least three direct reports. Groups of three or more help keep answers anonymous."),
           ("Is 360 feedback anonymous?", "It should be for peers and direct reports. Don't collect reviewer names, show results by group, and hide groups with fewer than three answers. A manager's feedback usually isn't anonymous."),
           ("Should 360 feedback affect pay?", "Most experts advise against it. 360 feedback works best for development; tying it to pay makes reviewers less honest."),
           ("Is the 360 feedback template free?", "Yes. It works on Haikuform's Free plan. 360 feedback reports, permissions and recurring surveys are listed on our features page, with plan details on the pricing page.")]
    schema = [{"@type": "ItemList", "name": "360 feedback form templates", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n} for i, n in enumerate(["360-degree feedback form", "Self-assessment performance review", "Upward manager feedback survey", "Learning and development needs survey", "Employee training feedback", "Weekly pulse check"])]}]
    xpage("/360-feedback-form", ("Templates", "/templates"), "360 feedback form template: free, anonymous by group | Haikuform",
          "A free 360 feedback form template with example competencies, rating statements and open questions. How to choose reviewers, keep answers anonymous and share results.",
          "360 feedback form template", "A free 360-degree feedback form with ready-made competencies and statements, built to keep reviewers anonymous and produce a report you can talk through.",
          "A 360 feedback form asks reviewers how they work with the person, then has them rate 10 to 18 clear statements on a 1 to 5 scale and answer two or three open questions. Collect it from 6 to 10 reviewers, show results by group only when a group has three or more answers, and use it for development, not pay.",
          body, faq, "Templates", related=["/glossary/likert-scale", "/volunteer-sign-up-form", ("/industries/hr", "Haikuform for HR", "Hiring, onboarding and employee feedback forms."), ("/templates/employee-engagement", "Employee engagement templates", "Surveys, polls and reviews for teams.")], schema=schema)
