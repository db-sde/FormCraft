from xcommon import *

def build():
    phone = figure(scene_phone_custom([
        q(1, "The checkout process was easy.", opts("Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree", pick=3)),
        q(2, "Delivery arrived when promised.", opts("Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree", pick=4)),
        q(3, "What could we have done better?", field("Show delivery dates before payment")),
        done("Thanks for your feedback.", "We read every answer."),
    ], "Likert scale questions on a phone with five labelled options from Strongly disagree to Strongly agree", "Likert items: a clear statement and five labelled options, one statement per screen on phones."))
    dist = figure(scene_bars("The checkout process was easy (240 answers)", [("Strongly agree", 84, "35%", True), ("Agree", 91, "38%", True), ("Neither", 34, "14%", False), ("Disagree", 19, "8%", False), ("Strongly disagree", 12, "5%", False)],
        "Bar chart of answers to a Likert item: 35% strongly agree, 38% agree, 14% neither, 8% disagree, 5% strongly disagree", note="Example data. Top-two box: 73% agree or strongly agree. Median: Agree."))
    scales = table(["Measures", "5-point labels"], [
        ("<b>Agreement</b>", "Strongly disagree, Disagree, Neither agree nor disagree, Agree, Strongly agree"),
        ("<b>Satisfaction</b>", "Very dissatisfied, Dissatisfied, Neither, Satisfied, Very satisfied"),
        ("<b>Frequency</b>", "Never, Rarely, Sometimes, Often, Always"),
        ("<b>Importance</b>", "Not at all important, Slightly important, Moderately important, Very important, Extremely important"),
        ("<b>Likelihood</b>", "Very unlikely, Unlikely, Neither, Likely, Very likely"),
        ("<b>Quality</b>", "Very poor, Poor, Fair, Good, Excellent"),
        ("<b>Ease</b>", "Very difficult, Difficult, Neither, Easy, Very easy"),
    ], hl=-1, caption="Common Likert-type scales. Keep the labels balanced: as many negative options as positive, with a clear middle.")
    body = f'''<h2>What is a Likert scale?</h2>
<p>A Likert scale is a way of measuring attitudes by asking people how much they agree or disagree with a series of statements. Each statement, such as "The checkout process was easy", is called a <b>Likert item</b>, and people answer on a balanced, labelled scale, most often five points from Strongly disagree to Strongly agree. Strictly, the Likert scale is the set of items added together to measure one thing, such as satisfaction with checkout; in everyday use, people call any agree-to-disagree question a Likert scale.</p>
<p>It's named after Rensis Likert, the American social psychologist who described the method in 1932. It's now one of the most common question types in customer surveys, employee surveys, course evaluations and academic research.</p>
{phone}
<h2>Likert scale examples</h2>
<p>Agreement is the classic format, but the same idea works for satisfaction, frequency, importance and more. These are often called Likert-type scales.</p>
{scales}
<h2>5-point or 7-point?</h2>
{table(["", "5-point", "7-point"], [
    ("<b>Easy to answer</b>", "Yes, especially on phones", "Slightly slower"),
    ("<b>Detail</b>", "Good for most surveys", "More room to show small differences"),
    ("<b>Best for</b>", "Customer and employee surveys, quick feedback", "Research, detailed attitude measures, experienced respondents"),
    ("<b>Labels</b>", "Easy to label every point", "Harder to label every point clearly"),
], hl=-1)}
<p>For most business surveys, a 5-point scale is enough and is easier on phones. Use 7 points when you need to detect small changes, such as tracking the same attitude over time in research. Whatever you choose, use the same scale throughout a survey, so answers can be compared.</p>
<h2>Should you include a neutral middle option?</h2>
<p>An odd number of points gives people a middle option, such as "Neither agree nor disagree". Some survey designers remove it, using a 4- or 6-point scale, to push people to take a side. The risk is that people who genuinely feel neutral are forced to pick a side, which adds noise. A middle option is usually the better choice. Separately, add "Not applicable" or "Don't know" outside the scale when some people won't have an opinion, so they don't pick the middle by default.</p>
<h2>How to write good Likert items</h2>
{ol(["<b>One idea per statement.</b> “The staff were friendly and fast” mixes two things. Split it.",
     "<b>Use plain, specific words.</b> “I could find what I needed” is clearer than “Information architecture met my needs”.",
     "<b>Avoid leading statements.</b> “Our excellent support solved your problem” pushes people toward agreeing.",
     "<b>Avoid double negatives.</b> Disagreeing with “I don't dislike the new design” is confusing.",
     "<b>Label every point,</b> not just the ends. Labels make answers more consistent.",
     "<b>Keep the order the same</b> on every item, usually negative on the left and positive on the right.",
     "<b>Keep it short.</b> A long grid of 20 statements tires people. Group items and ask fewer of them."])}
<h2>Likert scale questions for common surveys</h2>
<p>These statements are ready to use on a 5-point agreement scale. Pick the ones that matter for your decision, rather than asking all of them.</p>
{table(["Survey", "Example statements"], [
    ("<b>Customer experience</b>", "It was easy to find what I needed. The price was fair for what I got. My problem was solved on first contact. I'd buy from you again."),
    ("<b>Employee engagement</b>", "I understand how my work contributes to the company's goals. My manager gives me useful feedback. I have the tools I need to do my job well. I'd recommend this company as a place to work."),
    ("<b>Course evaluation</b>", "The course objectives were clear. The pace was right for me. The materials helped me learn. I can use what I learned in my work."),
    ("<b>Product feedback</b>", "The product is easy to use. It does what I need it to do. It's reliable. Setting it up was straightforward."),
    ("<b>Event feedback</b>", "The sessions were relevant to me. The venue was comfortable. I made useful contacts. The event was worth the time."),
    ("<b>Website usability</b>", "The site loads quickly. The navigation makes sense. I trust the information on this site."),
], hl=-1)}
<h2>Unipolar and bipolar scales</h2>
<p>A <b>bipolar</b> scale runs between two opposites with a neutral middle, such as Strongly disagree to Strongly agree, or Very dissatisfied to Very satisfied. A <b>unipolar</b> scale measures how much of one thing there is, from none to a lot, such as Not at all important to Extremely important. Match the scale to the question. Asking "How important is price?" on an agree-disagree scale makes people translate in their heads, which adds noise. Ask the direct question with an importance scale instead.</p>
<h2>Watch for bias in the answers</h2>
<p>Likert answers can be pushed around by how the survey is built, not just by what people think. Three effects are worth knowing:</p>
{ul(["<b>Acquiescence bias:</b> some people tend to agree with statements, whatever they say. Mixing in a few statements worded the other way round, such as “The checkout process was confusing”, helps you spot it, though reversed items can also confuse people, so use them sparingly and reverse their scores before adding them up.",
     "<b>Central tendency:</b> some people avoid the ends of a scale. Clear labels on every point help.",
     "<b>Social desirability:</b> people give the answer they think looks good, especially in employee surveys. Keeping answers anonymous, and saying so, helps."])}
<p>Randomising the order of statements can also stop the first few items from shaping answers to the rest. Haikuform's random question groups shuffle questions within a group for each person.</p>
<h2>Matrix or one at a time?</h2>
<p>When you have several statements on the same scale, you can show them as a matrix, or grid, with statements as rows and the scale as columns. Matrices are compact on a computer, but on phones they often need side-scrolling, and long grids encourage people to click the same column all the way down, which is called straight-lining. On phones, one statement per screen usually works better. Haikuform offers both a matrix question and opinion scale questions, and shows one question at a time or classic pages, so you can choose per form.</p>
<h2>How to score and analyse Likert data</h2>
<p>Give each option a number, usually 1 for Strongly disagree up to 5 for Strongly agree. Then there are a few common ways to summarise the answers:</p>
{table(["Method", "How", "Good for"], [
    ("<b>Distribution</b>", "The percentage choosing each option", "Seeing the full picture, including strong views"),
    ("<b>Top-two box</b>", "The percentage choosing the top two options", "A simple headline, such as 73% agree"),
    ("<b>Median and mode</b>", "The middle answer and the most common answer", "Ordinal data, where gaps between points may not be equal"),
    ("<b>Mean</b>", "The average of the numbers", "Comparing groups or tracking over time, used with care"),
    ("<b>Summed scale score</b>", "Add or average several items measuring the same thing", "Research and multi-item measures"),
], hl=-1)}
{dist}
<p>There's a long-running debate about whether to average Likert answers. Strictly, they're ordinal: you know Agree is higher than Neither, but not that the gap is the same as between Agree and Strongly agree. That's why medians and distributions are the safest summaries for single items. In practice, means are widely used to compare groups and track changes, especially for scales built from several items. If you report a mean, show the distribution alongside it, so readers can see whether a 3.5 comes from mostly neutral answers or a split between strong views.</p>
<p>To compare groups, such as new and returning customers, cross-tab the item by the group. Haikuform's cross-tabs and significance tests on Pro do this for you and flag differences that are unlikely to be chance.</p>
<h2>Likert scale vs rating scale vs NPS</h2>
{table(["Question type", "What people answer", "Example"], [
    ("<b>Likert item</b>", "How much they agree with a statement", "“The app is easy to use”: Strongly disagree to Strongly agree"),
    ("<b>Rating scale</b>", "A score on a numbered scale", "Rate the app from 1 to 5 stars"),
    ("<b>Opinion scale</b>", "A point on a numbered scale with labels at the ends", "0 Not at all likely to 10 Extremely likely"),
    ("<b>Net Promoter Score</b>", "Likelihood to recommend, 0 to 10", "Scored as promoters minus detractors"),
    ("<b>Semantic differential</b>", "A point between two opposite words", "Difficult to Easy"),
], hl=-1)}
<p>See also our glossary entries for <a href="/glossary/opinion-scale">opinion scale</a> and <a href="/glossary/net-promoter-score">Net Promoter Score</a>, and the <a href="/tools/csat-calculator">CSAT calculator</a> for satisfaction scores.</p>
<h2>Common mistakes</h2>
{ul(["<b>Unbalanced scales,</b> such as Poor, Good, Very good, Excellent, which pushes answers up.",
     "<b>Changing the scale direction</b> partway through a survey.",
     "<b>Too many items,</b> which leads to straight-lining and drop-off.",
     "<b>Reporting only the mean</b> and hiding a split between strong views.",
     "<b>Forcing an opinion</b> with no Not applicable option.",
     "<b>Comparing surveys with different scales</b> as if the numbers meant the same thing."])}
<h2>Create a Likert scale survey in Haikuform</h2>
{ol(["<b>Start from a survey template</b>, such as the <a href='/templates/employee-engagement/employee-engagement-survey'>employee engagement survey</a> or <a href='/templates/customer-feedback/csat-customer-satisfaction-survey'>CSAT survey</a>, or describe your survey to the <a href='/ai-form-builder'>AI form builder</a>.",
     "<b>Add a matrix or opinion scale question</b> and choose 5 or 7 points with labels.",
     "<b>Use logic</b> to ask “What could we do better?” only when someone disagrees.",
     "<b>Pipe the answer</b> into the follow-up, such as “You disagreed that checkout was easy. What got in the way?”",
     "<b>Read the results</b> as summary charts, cross-tab them by group on Pro, and let AI summaries group the open comments by theme."])}'''
    faq = [("What is a Likert scale?", "A way of measuring attitudes by asking people how much they agree with a set of statements, usually on a balanced 5- or 7-point scale from Strongly disagree to Strongly agree."),
           ("What is a 5-point Likert scale?", "Strongly disagree, Disagree, Neither agree nor disagree, Agree, Strongly agree, often scored 1 to 5."),
           ("Should a Likert scale have a neutral option?", "Usually yes. Removing the middle forces neutral people to pick a side. Add Not applicable outside the scale for people with no opinion."),
           ("Can you average Likert scale data?", "Likert answers are ordinal, so medians and distributions are the safest summaries for single items. Means are widely used to compare groups or track change, ideally shown with the distribution."),
           ("What's the difference between a Likert scale and a rating scale?", "A Likert item asks how much you agree with a statement. A rating scale asks you to score something on a numbered scale, such as 1 to 5 stars.")]
    schema = [{"@type": "DefinedTerm", "name": "Likert scale", "description": "A method of measuring attitudes by asking people how much they agree with a set of statements on a balanced, labelled scale, usually 5 or 7 points.", "inDefinedTermSet": SITE + "/glossary"}]
    xpage("/glossary/likert-scale", ("Glossary", "/glossary"), "What is a Likert scale? Examples, 5 vs 7 points and how to analyse | Haikuform",
          "A Likert scale measures attitudes with agree-to-disagree statements. Examples, 5-point vs 7-point scales, neutral options, how to write items and how to analyse the results.",
          "Likert scale", "Agree-to-disagree questions explained: how to write them, which scale to use and how to read the results honestly.",
          "A Likert scale measures attitudes by asking how much people agree with a set of statements, usually on a 5-point scale from Strongly disagree to Strongly agree. Write one idea per statement, label every point, keep a neutral middle, and summarise with distributions and top-two box, using means with care.",
          body, faq, "Glossary", related=["/tools/csat-calculator", "/360-feedback-form", ("/glossary/opinion-scale", "Opinion scale", "Numbered scales with labelled ends."), ("/glossary/net-promoter-score", "Net Promoter Score", "How NPS is asked and scored.")], schema=schema)
