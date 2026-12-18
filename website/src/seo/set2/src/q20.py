from xcommon import *
import math

TOOL = '''<div class="card tool-card" style="margin:28px 0">
<div class="tool-row">
<label class="tool-label">Sample size (responses)<input class="tool-input" id="moe-n" type="number" min="1" inputmode="numeric" value="400"></label>
<label class="tool-label">Confidence level<select class="tool-input" id="moe-c"><option value="1.28">80%</option><option value="1.44">85%</option><option value="1.65">90%</option><option value="1.96" selected>95%</option><option value="2.58">99%</option></select></label>
<label class="tool-label">Population size (optional)<input class="tool-input" id="moe-pop" type="number" min="1" inputmode="numeric" placeholder="Leave blank if large or unknown"></label>
</div>
<label class="tool-label" style="margin-top:16px">Result you're checking, in % (use 50 if unsure)<input class="tool-input" id="moe-p" type="number" min="0" max="100" inputmode="decimal" value="50"></label>
<div class="tool-result" aria-live="polite"><div><span class="small muted">Margin of error</span><b id="moe-v">…</b></div><div><span class="small muted">Likely range</span><b id="moe-r">…</b></div></div>
<p class="small muted" id="moe-note" style="margin-bottom:0"></p></div>'''

SCRIPT = '''<script>(function(){var $=function(i){return document.getElementById(i)};function c(){var n=parseFloat($('moe-n').value),z=parseFloat($('moe-c').value),N=parseFloat($('moe-pop').value),p=parseFloat($('moe-p').value);if(!(n>0)||isNaN(p)||p<0||p>100){$('moe-v').textContent='…';$('moe-r').textContent='…';$('moe-note').textContent='Enter a sample size and a result between 0 and 100.';return}p=p/100;var m=z*Math.sqrt(p*(1-p)/n),note='Assumes a random sample from a large population.';if(N>0){if(n>N){$('moe-v').textContent='…';$('moe-r').textContent='…';$('moe-note').textContent='The sample can\\'t be larger than the population.';return}if(N>1){m=m*Math.sqrt((N-n)/(N-1))}note='Includes the finite population correction for a population of '+Math.round(N).toLocaleString()+'.'}var pct=Math.round(m*1000)/10,lo=Math.max(0,Math.round((p-m)*1000)/10),hi=Math.min(100,Math.round((p+m)*1000)/10);$('moe-v').textContent='\\u00b1'+pct+'%';$('moe-r').textContent=lo+'% to '+hi+'%';$('moe-note').textContent=note}['moe-n','moe-c','moe-pop','moe-p'].forEach(function(i){$(i).addEventListener('input',c);$(i).addEventListener('change',c)});c()})();</script>'''

def moe(n, z=1.96, p=0.5): return round(z * math.sqrt(p * (1 - p) / n) * 100, 1)

def build():
    bars = figure(scene_bars("Margin of error at 95% confidence", [("100 responses", moe(100), f"±{moe(100)}%", False), ("200 responses", moe(200), f"±{moe(200)}%", False), ("400 responses", moe(400), f"±{moe(400)}%", True), ("1,000 responses", moe(1000), f"±{moe(1000)}%", False), ("2,000 responses", moe(2000), f"±{moe(2000)}%", False)],
        "Bar chart showing the margin of error shrinking as sample size grows", note="For a 50% result. Quadrupling the sample halves the margin of error."))
    rows = [(f"{n:,}", f"±{moe(n,1.65)}%", f"±{moe(n)}%", f"±{moe(n,2.58)}%") for n in [50, 100, 200, 300, 400, 500, 1000, 2000, 5000]]
    ref = table(["Sample size", "90% confidence", "95% confidence", "99% confidence"], rows, hl=2, caption="Margin of error for a 50% result in a large population, the widest case.")
    body = f'''<h2>How to use the calculator</h2>
<p>Type in how many people answered your survey and choose a confidence level. 95% is the usual choice. If your whole group is small and known, such as 800 employees, enter it as the population size. Leave the result at 50% for the widest, most cautious margin, or type the actual result you're checking, such as 72% satisfied. The calculator shows the margin of error and the range the true figure is likely to fall in.</p>
<h2>What is the margin of error?</h2>
<p>When you survey some people instead of everyone, your result is an estimate. The margin of error tells you how far that estimate could be from the true figure for the whole group, because of chance alone. If 60% of 400 customers say they'd buy again, with a margin of error of ±4.8% at 95% confidence, the true figure for all your customers is likely between about 55% and 65%.</p>
<p>The confidence level says how sure you can be. At 95%, if you ran the same survey many times with different random samples, about 95 out of 100 of those ranges would contain the true figure.</p>
<h2>The margin of error formula</h2>
<div class="pp-quote"><p><b>Margin of error = z × √( p × (1 − p) ÷ n )</b></p><p>n is the sample size, p is the result as a proportion (0.5 for 50%), and z is the z-score for your confidence level.</p></div>
{table(["Confidence level", "z-score"], [("80%", "1.28"), ("85%", "1.44"), ("90%", "1.65"), ("95%", "1.96"), ("99%", "2.58")], hl=-1)}
<p>For example, with 400 responses, a 50% result and 95% confidence: 1.96 × √(0.5 × 0.5 ÷ 400) = 1.96 × 0.025 = 0.049, or ±4.9%.</p>
<h3>Small populations</h3>
<p>When you survey a large share of a small group, such as 300 of 800 employees, the result is more precise than the basic formula suggests. The finite population correction adjusts for this by multiplying the margin of error by √((N − n) ÷ (N − 1)), where N is the population size. For 300 of 800, that's √(500 ÷ 799) ≈ 0.79, so ±5.7% becomes about ±4.5%. The calculator applies this when you enter a population size. Many online calculators, including some well-known ones, leave it out, which is why results can differ slightly.</p>
<h2>A worked example: an employee survey</h2>
<p>A company with 800 employees runs an engagement survey and gets 300 responses. 64% agree with “I'd recommend this company as a place to work.”</p>
{ol(["<b>Basic margin:</b> 1.96 × √(0.64 × 0.36 ÷ 300) = 1.96 × 0.0277 = ±5.4%.",
     "<b>Finite population correction:</b> √((800 − 300) ÷ 799) = 0.79, so the margin becomes about ±4.3%.",
     "<b>Likely range:</b> about 60% to 68%.",
     "<b>By team:</b> the sales team has 40 responses out of 90 people, with 50% agreeing. Its margin is about ±11.6% after correction, so its true figure could be anywhere from about 38% to 62%."])}
<p>The company-wide number is reliable enough to track. The sales team's number isn't precise enough on its own to conclude it's lower than the company average, although it's worth a closer look and a conversation.</p>
<h2>Margin of error and confidence intervals</h2>
<p>A confidence interval is the range the margin of error creates: your result minus the margin to your result plus the margin. “64% ± 4.3%” and “59.7% to 68.3%” say the same thing. Researchers often report the interval; news reports and business dashboards more often give the margin. The formula here is the standard one for a proportion, such as the share of people who agree or are satisfied. For averages, such as a mean rating, the margin uses the standard deviation of the answers instead.</p>
<h2>Margin of error by sample size</h2>
{bars}
{ref}
<p>Two things stand out. First, the margin shrinks quickly at first, then slowly: going from 100 to 400 responses halves it, but going from 1,000 to 4,000 only halves it again. Second, for large populations, the population size barely matters. A survey of 1,000 people has about the same margin of error whether it represents a city or a whole country.</p>
<h2>Why use 50%?</h2>
<p>The margin of error is largest when the result is 50%, because p × (1 − p) is biggest there. Results closer to 0% or 100% have smaller margins. Using 50% when planning a survey gives the most cautious answer, so your sample will be big enough whatever the results turn out to be. Once you have results, enter the real figure for a more precise margin.</p>
<h2>How to read survey results with the margin in mind</h2>
{ul(["<b>Small differences may be noise.</b> If last month's score was 62% and this month's is 65%, with a margin of ±5%, you can't be sure anything changed.",
     "<b>Subgroups have bigger margins.</b> If 400 people answered but only 80 were new customers, the margin for new customers alone is about ±11%.",
     "<b>Compare ranges, not points.</b> Two results whose ranges overlap a lot may not be truly different. For a proper test of a difference, use a significance test.",
     "<b>Report the margin.</b> “58% agree (±4%, 95% confidence, 600 responses)” tells readers how much to trust the number."])}
<h2>What the margin of error doesn't cover</h2>
<p>The margin of error only measures random sampling error. It assumes everyone in your population had a fair chance of being asked and that the people who answered are like those who didn't. It doesn't cover:</p>
{ul(["<b>Non-response bias:</b> if unhappy customers are less likely to answer, your result is too rosy, however many answer.",
     "<b>Coverage problems:</b> a survey sent only by email misses customers without an email on file.",
     "<b>Question wording:</b> leading or confusing questions skew answers.",
     "<b>Self-selected samples:</b> polls anyone can join, such as a link on social media, aren't random samples, so the formula doesn't strictly apply."])}
<p>A large sample with a biased method can be less accurate than a smaller, well-chosen one.</p>
<h2>How to get more responses</h2>
{ul(["<b>Keep the survey short.</b> Every extra minute lowers the share of people who finish.",
     "<b>Ask at the right moment,</b> such as straight after a purchase or a support chat.",
     "<b>Make it easy on phones,</b> with one question at a time and tap-to-answer choices.",
     "<b>Send one reminder</b> a few days later to people who haven't answered.",
     "<b>Say why it matters</b> and what you'll do with the answers.",
     "<b>Share results afterwards,</b> so people see that answering is worth it next time."])}
<p>More responses only help if they come from the people you want to learn about. Chasing answers from easy-to-reach groups can make a bigger sample less representative, not more.</p>
<h2>Margin of error vs sample size calculator</h2>
<p>This calculator starts from the responses you have and tells you how precise they are. If you're planning a survey and want to know how many responses you need for a target margin, such as ±5%, use our <a href="/tools/sample-size-calculator">sample size calculator</a>. As a rule of thumb, about 385 responses give ±5% at 95% confidence for a large population, and about 1,068 give ±3%.</p>
<h2>Run surveys with Haikuform</h2>
<p>Haikuform's free plan has unlimited surveys and all 30 question types, with summary charts for every question. On Pro, cross-tabs and significance tests compare groups, such as new and returning customers, and tell you whether a difference is likely to be real. Start from a <a href="/templates/market-research">market research template</a> or our <a href="/tools/csat-calculator">CSAT calculator</a> for satisfaction scores.</p>'''
    faq = [("How do you calculate margin of error?", "Margin of error = z × √(p(1 − p) ÷ n), where n is the sample size, p is the result as a proportion and z is 1.96 for 95% confidence. For 400 responses and a 50% result, that's ±4.9%."),
           ("What is a good margin of error?", "Many surveys aim for ±5% or less at 95% confidence. For decisions that depend on small differences, aim for ±3%, which needs about 1,068 responses from a large population."),
           ("Does population size affect margin of error?", "Only when your sample is a large share of the population. For large populations, the margin depends almost entirely on sample size. Enter a population size to apply the finite population correction."),
           ("Why does the calculator use 50% by default?", "Because the margin of error is widest at 50%, so it gives the most cautious answer. Enter your real result for a more precise figure."),
           ("Does margin of error cover all survey errors?", "No. It only covers random sampling error, not bias from who answers, how questions are worded or who was left out.")]
    schema = [{"@type": "WebApplication", "name": "Margin of error calculator", "applicationCategory": "BusinessApplication", "operatingSystem": "Any", "url": SITE + "/tools/margin-of-error-calculator", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}]
    xpage("/tools/margin-of-error-calculator", ("Free tools", "/tools"), "Margin of error calculator for surveys, with formula | Haikuform",
          "Free margin of error calculator. Enter your sample size and confidence level to see how precise your survey result is, with the formula, a reference table and when to use the finite population correction.",
          "Margin of error calculator", "See how precise your survey result is from your sample size, with the formula and what the number doesn't tell you.",
          "Margin of error = z × √(p(1 − p) ÷ n). With 400 responses, a 50% result and 95% confidence (z = 1.96), the margin of error is ±4.9%, so the true figure is likely between about 45% and 55%. Quadrupling the sample halves the margin.",
          body, faq, "Free tool", related=["/tools/csat-calculator", "/glossary/likert-scale", ("/tools/sample-size-calculator", "Sample size calculator", "How many responses you need for a target margin."), ("/tools/nps-calculator", "NPS calculator", "Work out your Net Promoter Score.")], lede_scene=TOOL, schema=schema, tail=SCRIPT)
