from xcommon import *

SM = src("SurveyMonkey's CSAT guide", "https://www.surveymonkey.com/learn/customer-feedback/csat-score/")

TOOL = '''<div class="card tool-card" style="margin:28px 0"><p class="small muted" style="margin-top:0">Enter how many people chose each rating on a 1 to 5 scale.</p>
<div class="nps-grid" style="grid-template-columns:repeat(5,1fr)">''' + "".join(
    f'<label><span>{n}<br><small class="muted" style="font-weight:400">{l}</small></span><input type="number" min="0" inputmode="numeric" value="{v}" data-c="{n}" aria-label="Number of {n} ratings, {l}"></label>'
    for n, l, v in [(1, "Very unhappy", 4), (2, "Unhappy", 6), (3, "Neutral", 15), (4, "Happy", 40), (5, "Very happy", 35)]) + '''</div>
<label class="tool-label" style="margin-top:16px">Count as satisfied
<select class="tool-input" id="csat-t"><option value="4" selected>4 and 5 (top-two box, most common)</option><option value="5">5 only (top box, stricter)</option></select></label>
<div class="tool-result" aria-live="polite"><div><span class="small muted">CSAT score</span><b id="csat-v">…</b></div><div><span class="small muted">Satisfied</span><b id="csat-s">0</b></div><div><span class="small muted">Average rating</span><b id="csat-a">…</b></div></div>
<p class="small muted" id="csat-n" style="margin-bottom:0">0 responses</p></div>'''

SCRIPT = '''<script>(function(){var ins=document.querySelectorAll('[data-c]'),t=document.getElementById('csat-t');function c(){var n=0,s=0,sum=0,th=+t.value;ins.forEach(function(i){var k=Math.max(0,parseInt(i.value,10)||0),r=+i.dataset.c;n+=k;sum+=k*r;if(r>=th)s+=k});document.getElementById('csat-v').textContent=n?(Math.round(s/n*1000)/10)+'%':'…';document.getElementById('csat-s').textContent=s;document.getElementById('csat-a').textContent=n?(Math.round(sum/n*100)/100).toFixed(2):'…';document.getElementById('csat-n').textContent=n+(n==1?' response':' responses')}ins.forEach(function(i){i.addEventListener('input',c)});t.addEventListener('change',c);c()})();</script>'''

def build():
    phone = figure(scene_phone_custom([
        q(1, "How satisfied were you with your delivery today?", opts("1 Very unhappy", "2", "3", "4", "5 Very happy", pick=3)),
        q(2, "What made it a 4 rather than a 5?", field("Driver was great, but it came late")),
        q(3, "Can we contact you about your answer?", opts("Yes", "No thanks", pick=0)),
        done("Thanks for telling us.", "We read every answer."),
    ], "A CSAT survey on a phone: a 1 to 5 satisfaction question, a follow-up, and permission to contact", "A CSAT survey: one rating, one follow-up that uses the score, and permission to follow up."))
    body = f'''<h2>How to use the CSAT calculator</h2>
<p>Count how many people chose each rating from 1 to 5, type the counts into the boxes above, and the calculator works out your CSAT score, how many customers were satisfied and your average rating. The example numbers already filled in give a CSAT of 75%. Change the setting to "5 only" if your team counts only the top rating as satisfied.</p>
<h2>What is CSAT?</h2>
<p>CSAT, short for customer satisfaction score, measures how satisfied customers are with a specific experience: a purchase, a delivery, a support chat, a visit. It's usually asked straight after the experience with one question, such as "How satisfied were you with your delivery today?", on a 1 to 5 scale. Because it's tied to one moment, CSAT tells you how well a particular part of your business is working, while measures like NPS describe the overall relationship.</p>
<h2>The CSAT formula</h2>
<div class="pp-quote"><p><b>CSAT = (number of satisfied responses ÷ total responses) × 100</b></p><p>On a 1 to 5 scale, satisfied usually means a 4 or 5. This is called the top-two box method.</p></div>
<p>For example, if 100 customers answer and 75 choose 4 or 5, your CSAT is 75 ÷ 100 × 100 = 75%. This is the method described in {SM} and used by most survey tools. Some teams use a stricter top-box method, counting only 5s, which gives a lower number. Whichever you use, keep it the same over time and say which you use when you share results.</p>
{table(["Rating", "Label", "Counted as satisfied?"], [
    ("5", "Very satisfied", "Yes"), ("4", "Satisfied", "Yes"), ("3", "Neither satisfied nor dissatisfied", "No"), ("2", "Dissatisfied", "No"), ("1", "Very dissatisfied", "No"),
], hl=-1, caption="Top-two box CSAT on a 5-point scale.")}
<h2>CSAT score vs average rating</h2>
<p>CSAT and average rating answer different questions. CSAT says what share of customers were happy. The average rating, such as 3.9 out of 5, mixes everyone's scores together. Two products can have the same average but very different CSAT scores: one with lots of 4s, one split between 5s and 2s. That's why the calculator shows both. Most teams report CSAT as the headline and watch the average for changes.</p>
{phone}
<h2>What is a good CSAT score?</h2>
<p>There's no single number that counts as good for every business. Scores depend on your industry, what you're measuring (a support chat usually scores differently from a whole purchase), who you ask and when. Published benchmarks exist for some industries, such as the American Customer Satisfaction Index in the US, but they use their own methods and scales, so they don't compare directly with a top-two box CSAT from your own survey. The most useful comparison is your own score over time, and between your teams, stores or products measured the same way.</p>
<h2>A worked example</h2>
<p>A furniture shop sends a one-question CSAT survey after each delivery. In March, 240 customers answer:</p>
{table(["Rating", "Responses"], [("5 Very satisfied", "84"), ("4 Satisfied", "91"), ("3 Neutral", "34"), ("2 Dissatisfied", "19"), ("1 Very dissatisfied", "12"), ("<b>Total</b>", "<b>240</b>")], hl=-1)}
<p>Satisfied customers are 84 + 91 = 175. CSAT = 175 ÷ 240 × 100 = 72.9%. The average rating is (5×84 + 4×91 + 3×34 + 2×19 + 1×12) ÷ 240 = 936 ÷ 240 = 3.9. The 31 customers who chose 1 or 2 are where to look first: their comments mostly mention late deliveries, so the shop adds delivery-time updates and sees CSAT rise the following month.</p>
<h2>How many responses do you need?</h2>
<p>A CSAT from 20 answers can swing a lot by chance. With 100 answers and a CSAT near 75%, the margin of error at 95% confidence is about ±8.5 percentage points, so a change from 75% to 79% could easily be noise. With 400 answers it narrows to about ±4.2 points. Use our <a href="/tools/margin-of-error-calculator">margin of error calculator</a> to check how precise your score is before you celebrate or worry about a change, and compare months with enough answers behind them.</p>
<h2>When and where to ask</h2>
{table(["Moment", "Where to ask", "Example question"], [
    ("<b>After a support chat or ticket</b>", "Link in the closing message or email", "How satisfied were you with the help you got?"),
    ("<b>After delivery</b>", "Email or text with a link", "How satisfied were you with your delivery?"),
    ("<b>After a visit</b>", "QR code at the till, or an email the same day", "How satisfied were you with your visit today?"),
    ("<b>After onboarding</b>", "In-app or email at the end of setup", "How satisfied are you with getting started?"),
    ("<b>After an event or class</b>", "Link at the end of the session", "How satisfied were you with today's session?"),
], hl=-1)}
<p>You can put the first question straight into the email as clickable ratings, using a link that passes the chosen rating into the form through a hidden field or prefill. People tap a number in the email, the form opens with their rating already set, and they can add a comment if they want.</p>
<h2>How to write a CSAT question</h2>
{ul(["<b>Ask about one moment,</b> such as “How satisfied were you with your support chat today?”",
     "<b>Use a labelled 1 to 5 scale</b> from Very dissatisfied to Very satisfied, or a scale of faces or stars.",
     "<b>Ask straight after the experience,</b> while it's fresh.",
     "<b>Add one follow-up</b> with logic: “What could we have done better?” for low scores, “What did we get right?” for high ones.",
     "<b>Keep the survey short.</b> One rating and one comment is often enough."])}
<h2>When to measure CSAT, NPS or CES</h2>
{table(["Metric", "Question", "Best for"], [
    ("<b>CSAT</b>", "How satisfied were you with ...?", "One interaction or touchpoint"),
    ("<b>NPS</b>", "How likely are you to recommend us?", "The overall relationship and loyalty"),
    ("<b>CES</b>", "How easy was it to ...?", "Effort in tasks such as returns or support"),
], hl=-1)}
<p>Many teams use all three: CSAT after support and delivery, CES after self-service tasks, and NPS once or twice a year. Our <a href="/tools/nps-calculator">NPS calculator</a> works out NPS the same way.</p>
<h2>How to improve your CSAT score</h2>
{ol(["<b>Read the comments from low scores first.</b> They tell you what to fix.",
     "<b>Group comments by theme,</b> such as delivery time, staff or product quality, and fix the biggest theme first.",
     "<b>Close the loop.</b> Contact unhappy customers who agreed to be contacted, and fix their problem.",
     "<b>Compare by team, location or channel</b> to find where things go well, and copy it.",
     "<b>Track the trend weekly or monthly,</b> not individual answers."])}
<h2>CSAT mistakes to avoid</h2>
{ul(["<b>Changing the scale.</b> Moving from 1 to 5 to 1 to 10 breaks comparisons with past scores.",
     "<b>Asking only happy customers.</b> Survey everyone who had the experience, not just those who left a good review.",
     "<b>Mixing top-two box and top box</b> between teams or months.",
     "<b>Rewarding staff on tiny samples.</b> A few answers can swing a person's score by chance.",
     "<b>Collecting scores and doing nothing.</b> Customers notice when feedback leads nowhere, and stop answering.",
     "<b>Asking too often.</b> A customer who gets a survey after every small interaction will start ignoring them."])}
<h2>Run CSAT surveys with Haikuform</h2>
<p>Start from the free <a href="/templates/customer-feedback/csat-customer-satisfaction-survey">CSAT survey template</a> or the <a href="/templates/customer-feedback/support-ticket-satisfaction-survey">support ticket satisfaction survey</a>. Add a rating or opinion scale question, use logic to ask a different follow-up for low and high scores, and pipe the score into the follow-up question. Haikuform's summary charts show the share of each rating, AI summaries and sentiment group the comments by theme, and cross-tabs on Pro compare scores by team or channel. Send results to Slack or Microsoft Teams for low scores, so someone can follow up the same day.</p>'''
    faq = [("How do you calculate CSAT?", "Divide the number of satisfied responses (usually ratings of 4 or 5 on a 1 to 5 scale) by the total number of responses, then multiply by 100."),
           ("What is a good CSAT score?", "It depends on your industry, what you measure and how you ask. Compare your own score over time and between your teams rather than against a single benchmark."),
           ("Is CSAT the same as average rating?", "No. CSAT is the share of satisfied customers. The average rating mixes all scores. Two surveys can have the same average and different CSAT scores."),
           ("Should 3 count as satisfied?", "Usually not. On a 1 to 5 scale, 3 is the neutral middle. Most teams count only 4 and 5."),
           ("Is this CSAT calculator free?", "Yes. It runs in your browser and nothing you type is sent anywhere.")]
    schema = [{"@type": "WebApplication", "name": "CSAT calculator", "applicationCategory": "BusinessApplication", "operatingSystem": "Any", "url": SITE + "/tools/csat-calculator", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}]
    xpage("/tools/csat-calculator", ("Free tools", "/tools"), "CSAT calculator: work out your customer satisfaction score | Haikuform",
          "Free CSAT calculator. Enter how many customers chose each rating from 1 to 5 to get your customer satisfaction score and average rating, with the formula explained.",
          "CSAT calculator", "Enter your ratings and get your customer satisfaction score, with the formula and how to read it.",
          "CSAT is the share of customers who say they're satisfied: satisfied responses divided by total responses, times 100. On a 1 to 5 scale, satisfied usually means a 4 or 5. If 75 of 100 customers choose 4 or 5, your CSAT is 75%.",
          body, faq, "Free tool", related=["/tools/margin-of-error-calculator", "/glossary/likert-scale", ("/tools/nps-calculator", "NPS calculator", "Work out your Net Promoter Score."), ("/guides/nps-survey", "NPS survey guide", "How to ask and act on NPS.")], lede_scene=TOOL, schema=schema, tail=SCRIPT)
