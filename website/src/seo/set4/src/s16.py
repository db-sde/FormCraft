from zcommon import *

def build():
    steps_scene = scene_checklist("Google Forms branching in 5 steps", [
        "Split the form into sections",
        "Add a multiple choice or dropdown question",
        "Turn on Go to section based on answer",
        "Pick a section for each option",
        "Set where each section goes next",
    ], "Checklist of the five steps to add branching in Google Forms", cap="The whole process. Every branch in Google Forms is a jump to a section.")

    branch = scene_phone_custom([
        q(1, "Are you a current student?", opts("Yes", "No, I'm applying", pick=1)),
        q(2, "Which course are you interested in?", opts("Nursing", "Business", "Design", pick=2)),
        q(3, "Do you have a portfolio?", opts("Yes", "Not yet", pick=0)),
        done("Thanks for your interest", "An adviser will email you this week."),
    ], "A college enquiry form that sends applicants to course questions and asks design applicants about a portfolio",
       cap="Applicants and current students see different questions. In Google Forms, each path is a section; the portfolio question needs its own section too.")

    limits = table(["What you might want", "Google Forms", "Workaround"], [
        ("Branch on multiple choice or dropdown", "Yes", "None needed"),
        ("Branch on checkboxes, short answer, scale or date", "No", "Ask a multiple choice question first"),
        ("Show or hide one question inside a section", "No", "Put that question in its own section"),
        ("Combine conditions (A and B)", "No", "Chain sections, one condition per jump"),
        ("Branch on a score or calculation", "No", "Not possible without add-ons"),
        ("Pipe an earlier answer into a later question", "No", "Not possible"),
        ("Skip to the end", "Yes, Submit form", "None needed"),
    ], hl=-1, caption=f"From Google's help page for sections and branching, checked {C}.")

    cmp = table(["", "Google Forms", "Haikuform"], [
        ("Price", "Free", "Free plan, fair use 5,000 a month"),
        ("Logic on", "Multiple choice and dropdown", "Any question type"),
        ("Show or hide single questions", "No, sections only", "Yes"),
        ("Multiple conditions", "No", "Yes"),
        ("Logic on scores and calculations", "No", "Yes"),
        ("Answer piping", "No", "Yes" + NEW),
        ("Required only if", "No", "Yes" + NEW),
        ("Logic map", "No", "Visual flow map"),
    ], hl=-1, caption=f"From Google's help pages and Haikuform's features page, checked {C}.")

    body = f'''
<h2>How conditional logic works in Google Forms</h2>
<p>Google Forms doesn't have conditional logic in the way most form builders do. It has one tool: <b>Go to section based on answer</b>. You split your form into sections, then tell a multiple choice or dropdown question which section to jump to for each answer. Everything else, such as skipping questions or ending the form early, is built from those jumps.</p>
<p>That's enough for many forms. A college enquiry can send current students one way and applicants another, and an event form can skip the dietary questions for people who aren't coming to dinner. The limits show up when you want to hide a single question, combine two conditions, or branch on a checkbox.</p>
{figure(steps_scene)}

<h2>Step by step: add branching to a Google Form</h2>
{ol(["<b>Plan your paths on paper.</b> Write each question and draw an arrow for each answer that should go somewhere different. Group questions that always appear together; each group becomes a section.",
     "<b>Add sections.</b> In the editor, click the <b>Add section</b> icon in the floating toolbar on the right. Give each section a clear title, because you'll pick sections by name later.",
     "<b>Add the deciding question.</b> Use a <b>Multiple choice</b> or <b>Dropdown</b> question. These are the only two types that can branch.",
     "<b>Turn on branching.</b> Click the three-dot menu at the bottom right of the question and choose <b>Go to section based on answer</b>.",
     "<b>Pick a destination for each option.</b> A dropdown appears next to every answer. Choose a section, <b>Continue to next section</b>, or <b>Submit form</b>.",
     "<b>Set where each section goes next.</b> At the bottom of every section there's an <b>After section</b> setting. Use it to rejoin paths or send people to the end; otherwise they fall into the next section in order.",
     "<b>Preview every path.</b> Click the eye icon and fill in the form once for each answer. It's easy to send people into a section meant for someone else."])}

<h2>An example: a college enquiry form</h2>
<p>Here's a common setup. The first question asks whether the person is a current student. Current students jump to a support section and then to the end. Applicants go to a course question, and only design applicants see the portfolio question.</p>
{figure(branch)}
{table(["Section", "Contains", "After this section, go to"], [
  ("1. Start", "Are you a current student? (branches)", "Branching decides"),
  ("2. Student support", "Student ID, what do you need help with", "Submit form"),
  ("3. Courses", "Which course? (branches)", "Branching decides"),
  ("4. Portfolio", "Do you have a portfolio?", "Section 5"),
  ("5. Contact", "Name, email, phone", "Submit form"),
], hl=-1, caption="Five sections for one small branch. Each extra condition usually adds a section.")}
<p>Notice the portfolio question needs its own section, just to show it to one group. That's the main cost of Google Forms' approach: forms with several branches turn into many small sections, which are hard to keep track of.</p>

<h2>What Google Forms logic can't do</h2>
{limits}
<p>The rule that catches most people is that only multiple choice and dropdown questions can branch. If you want to branch on "Which of these apply?" with checkboxes, Google Forms can't do it. The usual fix is to ask a single-choice question first, which changes the question you wanted to ask.</p>

<h2>Common problems and fixes</h2>
{ul(["<b>The branching option is missing.</b> Check the question type; change it to multiple choice or dropdown.",
     "<b>People see a section they shouldn't.</b> Check the <b>After section</b> setting of the section before it; without one, Google sends people to the next section in order.",
     "<b>Respondents skip back and see other paths.</b> The Back button returns them along the path they took, but test it anyway, especially after edits.",
     "<b>Quiz mode and branching.</b> Branching still works in quizzes, but you can't branch on the score.",
     "<b>Responses look gappy.</b> Questions on paths someone didn't take stay blank in the sheet. That's expected; filter by the branching question to compare groups."])}


<h2>Five branching recipes you can build in Google Forms</h2>
<p>Most real forms use one of a handful of patterns. Here's how each works with sections.</p>
{table(["Recipe", "Deciding question", "How to set it up"], [
  ("Skip a block", "Are you attending the dinner? Yes or No", "Yes goes to the Dinner section; No goes to the section after it"),
  ("End early for people who don't qualify", "Are you 18 or over?", "No goes to Submit form, after a short closing section that explains why"),
  ("Different questions per group", "Which best describes you?", "Each option jumps to its own section; every group section ends at a shared Contact section"),
  ("Follow-up on a bad rating", "How was your visit? 1 to 5 as multiple choice", "Options 1 and 2 jump to a What went wrong section; 3 to 5 skip it"),
  ("Pick a path, then rejoin", "Which product do you use?", "Each product section uses After section to go to the same final section"),
], hl=-1, caption="Each recipe uses only multiple choice or dropdown questions to decide.")}
<p>The rating recipe is worth a note. A linear scale question can't branch, so you ask the rating as multiple choice with the numbers as options. It looks slightly different from a scale, but it works.</p>

<h2>Designing a branching form people finish</h2>
{ul(["<b>Ask the deciding question early.</b> The sooner you know which path someone is on, the fewer irrelevant questions they see.",
     "<b>Keep every path short.</b> Count the questions on your longest path. If it's twice the shortest, look for questions you can drop.",
     "<b>Name sections for yourself, not respondents.</b> Section titles show to respondents, so keep them friendly, but add a description you'll recognise in the editor.",
     "<b>Avoid dead ends.</b> Every section needs a clear After section setting. A missing one is the most common bug.",
     "<b>Say why you're asking.</b> If a path asks for sensitive details, add a line explaining why."])}

<h2>Reading responses from a branching form</h2>
<p>All answers land in one response sheet, with a column for every question across every path. People who didn't take a path leave those columns blank. To compare groups, filter the sheet by the deciding question. If you have several branches, a pivot table on that column gives a quick count per path, which also tells you how many people each branch really serves.</p>
<p>Google Forms doesn't show how many people abandon a path halfway, because it only records submitted forms. If one path seems to get fewer responses than you'd expect, that's often where people give up, but you can't see it directly. Builders that record unfinished responses and drop-off per question show this.</p>

<h2>When to use a form builder with full conditional logic</h2>
<p>If your form needs any of the following, a builder with question-level logic will save you time: hiding single questions, combining conditions such as "if budget is over $5,000 and timeline is this month", branching on a checkbox or a number, routing by a calculated score, or using earlier answers in later questions. Haikuform has these on its free plan, with a visual flow map that shows every path at once.</p>
{cmp}

<h2>How to move a branching Google Form to Haikuform</h2>
{ol(["<b>List your sections and jumps</b> from the Google Form, as in the table above.",
     "<b>Rebuild the questions</b> in Haikuform, without sections; each question can have its own rule.",
     "<b>Add show, skip or jump rules</b> on the questions that depended on a section.",
     "<b>Open the visual flow map</b> and check every path.",
     "<b>Share the new link</b> and close the Google Form to new responses."])}

{callout("Keep Google Forms for simple branches", "If your form has one or two branches on multiple choice questions, Google Forms is free and works well. Switch only when sections start to multiply.")}
'''
    faq = [
     ("Does Google Forms have conditional logic?", "Yes, in one form: Go to section based on answer. A multiple choice or dropdown question can send people to different sections."),
     ("How do I add conditional logic in Google Forms?", "Split the form into sections, add a multiple choice or dropdown question, open its three-dot menu, choose Go to section based on answer, and pick a section for each option."),
     ("Can Google Forms branch on checkboxes?", "No. Only multiple choice and dropdown questions can branch."),
     ("Can I hide a single question in Google Forms?", "Not directly. Put the question in its own section and jump to that section only when needed."),
     ("Can Google Forms use two conditions at once?", "No. Each jump depends on one answer. You can chain sections, one condition per jump."),
     ("Why is Go to section based on answer missing?", "The question isn't multiple choice or dropdown, or the form has no other sections to jump to."),
     ("What's the best free alternative with full conditional logic?", "Haikuform's free plan has logic on any question type, multiple conditions and a visual flow map, with fair use of 5,000 responses a month."),
    ]
    ypage(f"{BASE}/google-forms-conditional-logic", G, "Google Forms Conditional Logic: Step-by-Step Guide and Limits (2026) | Haikuform",
      "How to add conditional logic in Google Forms with Go to section based on answer, an example form, its limits and workarounds, and when to use a builder with full logic.",
      "Google Forms conditional logic: how to set it up, and its limits", "Branching in Google Forms works through sections. Here's how to build it, a worked example, and what it can't do.",
      "Google Forms handles conditional logic with sections: split your form into sections, add a multiple choice or dropdown question, choose Go to section based on answer from its menu, and pick a section for each option. Only those two question types can branch, and you can't hide single questions or combine conditions. For that, use a builder with question-level logic, such as Haikuform's free plan.",
      body, faq, "Guide", related=("conditional-logic-forms", ("/help/conditional-logic", "Conditional logic in Haikuform", "How to add show, skip and jump rules."), ("/glossary/conditional-logic", "What is conditional logic?", "A plain definition with examples."), "google-forms-alternatives"),
      lede_scene=figure(branch), items=None)
