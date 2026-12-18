from xcommon import *

def build():
    phone = figure(scene_phone_custom([
        q(1, "What's your first name?", field("Leah")),
        q(2, "Nice to meet you, Leah. Which plan are you on?", opts("Starter", "Pro", "Business", pick=1)),
        q(3, "What's the one thing Pro could do better for your team, Leah?", field("Faster exports for big forms")),
        done("Thanks, Leah. We've shared this with the Pro team.", "You'll hear back within two working days."),
    ], "A form on a phone that reuses the person's name and plan in later questions", "Answer piping: the name and plan from earlier answers appear in later questions and on the ending."))
    examples = table(["Where", "Without piping", "With piping"], [
        ("<b>Question</b>", "Why did you give that score?", "Why did you give us a 6 out of 10?"),
        ("<b>Question</b>", "How often do you use the product?", "How often do you use Haikuform Pro?"),
        ("<b>Question</b>", "What's your favourite feature?", "You chose Bookings and Payments. Which do you use more?"),
        ("<b>Ending</b>", "Thanks for your booking.", "Thanks, Sam. See you Saturday at 11:30 am."),
        ("<b>Email</b>", "We received your request.", "Hi Priya, we received your request for 40 desks in Mumbai."),
    ], hl=-1)
    body = f'''<h2>What is answer piping?</h2>
<p>Answer piping (also called response piping, answer recall or text piping) takes an answer someone gave earlier in a form and shows it later: in a question, a description, an ending page or an email. If someone types their name as Leah, the next question can say "Nice to meet you, Leah." If they rate you 6 out of 10, the follow-up can ask "Why did you give us a 6?"</p>
<p>The person filling in the form doesn't see anything technical. They just see questions that seem to listen to them.</p>
{phone}
<h2>Why piping helps</h2>
{ul(["<b>It feels personal.</b> Using someone's name or their own words makes a form feel more like a conversation.",
     "<b>It keeps context.</b> “Why did you give us a 6?” is clearer than “Why did you give that score?”, especially pages later.",
     "<b>It gets better answers.</b> Reminding people what they said helps them give specific follow-ups.",
     "<b>It shortens forms.</b> One follow-up question with a piped answer can replace several near-identical questions.",
     "<b>It confirms details.</b> Repeating a date, item or total on the ending lets people spot mistakes."])}
<h2>Examples of answer piping</h2>
{examples}
<h2>Piping vs logic vs prefill</h2>
{table(["Feature", "What it does", "Example"], [
    ("<b>Answer piping</b>", "Shows an earlier answer later in the form", "Thanks, Leah"),
    ("<b>Conditional logic</b>", "Changes which questions appear based on answers", "Show budget questions only to business buyers"),
    ("<b>Prefill and hidden fields</b>", "Fills in answers from the link or your system before the form starts", "Customer ID passed from your app"),
    ("<b>Default values</b>", "Starts a question with a suggested answer people can change", "Country set to India"),
], hl=-1)}
<p>They work well together. A hidden field can carry a customer's first name from your email link, and piping can then use it in the first question, so the form greets people by name without asking.</p>
<h2>How to use answer piping well</h2>
{ol(["<b>Plan for a skipped answer.</b> Make the source question required, or set a fallback so the sentence still reads well without it.",
     "<b>Pipe short answers.</b> A name, a number or a choice reads well. A long paragraph doesn't.",
     "<b>Read the sentence with odd answers.</b> Check it still makes sense with a long name, a lowercase name or an unexpected choice.",
     "<b>Don't overdo it.</b> Using someone's name in every question feels forced. Once or twice is enough.",
     "<b>Be careful with sensitive answers.</b> Don't repeat health or money details on shared screens or in emails others might see."])}
<h2>Answer piping in Haikuform</h2>
<p>In Haikuform, type @ in a question title, description, choice label, input placeholder, button label or ending, and pick from the earlier answers, hidden fields and UTM values in the list. The pipe appears as a chip. Only questions that come before the current one can be piped, so you can't accidentally reference an answer the person hasn't given yet. Piping is included on every plan.</p>
<p>Each pipe has its own fallback: text to show if the question was skipped, hidden or not reached. A choice that reads "New listings in Baner" can fall back to "New listings in your chosen area". If there's no fallback and no answer, the pipe disappears and the spacing around it closes up, and the builder warns you when a sentence might read oddly.</p>
<h2>Pipe into choices and buttons, not just titles</h2>
<p>Piping into answer options makes follow-up questions feel tailored. After someone picks an area and a budget, the next question can offer "New listings in Baner" and "Homes under ₹85,00,000". A button can read "Send me homes in Baner" instead of Submit. Haikuform stores the choice the person picked by its own id, so logic, reports and exports still work even though the label changed with each person's answers. Numbers keep their display format, so a slider budget shows as ₹85,00,000 rather than 8500000, and several picked options join naturally, as in "Baner, Wakad and Aundh".</p>
<p>Piped text is always shown as plain text, so whatever someone types can't change how your form looks or behaves.</p>
<h2>Common uses</h2>
{ul(["<b>Feedback and NPS surveys:</b> “What would make you score us higher than 6?”",
     "<b>Lead forms:</b> “Thanks, Sam. Here's what happens next for your kitchen renovation.”",
     "<b>Quizzes:</b> “Leah, your result is The Planner.”",
     "<b>Applications:</b> “Tell us about your experience with Python.” after someone picks Python as a skill.",
     "<b>Order and booking forms:</b> repeating items, dates and totals before payment."])}'''
    faq = [("What is answer piping in a form?", "Showing an answer someone gave earlier in the form later on, in a question, description, ending or email."),
           ("Is answer piping the same as conditional logic?", "No. Logic changes which questions appear. Piping changes the wording of questions by inserting earlier answers. They're often used together."),
           ("What happens if the piped question was skipped?", "In many tools the piped text is blank. In Haikuform, each pipe can have a fallback, such as your chosen area, and an empty pipe without a fallback disappears cleanly."),
           ("What can I pipe into?", "In Haikuform: question titles and descriptions, choice labels, Other labels, input placeholders, button labels and ending text and links. Sources are earlier answers, hidden fields and UTM values."),
           ("Is answer piping available on the free plan?", "Yes. Piping is included on every Haikuform plan.")]
    schema = [{"@type": "DefinedTerm", "name": "Answer piping", "description": "Showing an answer someone gave earlier in a form later on, in a question, answer option, button, ending or email.", "inDefinedTermSet": SITE + "/glossary"}]
    xpage("/glossary/answer-piping", ("Glossary", "/glossary"), "What is answer piping? Examples and best practices | Haikuform",
          "Answer piping reuses an earlier answer later in a form, such as a name or score. Examples, how it differs from logic and prefill, and how to use it well.",
          "Answer piping", "Reuse an earlier answer later in your form, so questions feel personal and follow-ups make sense.",
          "Answer piping shows an answer someone gave earlier in a form later on, such as in a question, an answer option, a button or the ending, such as “Why did you give us a 6?”. Use it for names, scores, choices and totals, make the source question required or set a fallback so the piped text is never blank, and don't overuse it.",
          body, faq, "Glossary", related=["/glossary/multi-step-form", "/glossary/likert-scale", ("/glossary/hidden-fields", "Hidden fields", "Pass data into a form without showing it."), ("/glossary/conditional-logic", "Conditional logic", "Show or skip questions based on answers.")], schema=schema)
