from xcommon import *

SM = src("SurveyMonkey's pricing page", "https://www.surveymonkey.com/pricing/individual/")

def build():
    bars = figure(scene_bars("Responses included in a year, same $468 yearly price", [("SurveyMonkey Advantage Annual", 15000, "15,000 a year", False), ("Haikuform Pro", 300000, "Fair use 25,000 a month", True)],
        "Bar chart: for $468 a year SurveyMonkey Advantage includes 15,000 responses a year; Haikuform Pro has fair use of 25,000 a month", note=f"From each pricing page, {C}. SurveyMonkey charges $0.15 for each extra response."))
    resp = figure(scene_responses("Customer survey, Q4", cap="Every Haikuform plan shows summary charts, drop-off per question and a filterable responses table. Pro adds cross-tabs with significance tests."))
    glance = table(["", "Haikuform", "SurveyMonkey"], [
        ("<b>Free plan</b>", "All 30 question types, unlimited questions, fair use 5,000 responses a month", "Basic: 10 questions per survey, limited responses"),
        ("<b>Entry paid plan</b>", "$15 a month (Starter), billed yearly", "$39 a month (Advantage Annual), billed yearly"),
        ("<b>Responses</b>", "Not counted; fair use 10,000 a month on Starter, 25,000 on Pro", "15,000 a year on Advantage, 40,000 on Premier"),
        ("<b>Extra responses</b>", "No charge", "$0.15 each"),
        ("<b>Monthly billing</b>", "$19 a month (Starter)", "$149 a month (Standard Monthly), 1,000 responses a month"),
        ("<b>Payments in a survey</b>", "Every plan, 0% Haikuform fee", "Advantage and up"),
        ("<b>One question at a time</b>", "Yes, or a classic page", "Classic pages, with a one-question option"),
        ("<b>Cross-tabs and significance tests</b>", "Pro", "Check its plan table"),
        ("<b>Audience panel to buy respondents</b>", "No", "Yes"),
    ], caption=f"SurveyMonkey figures from {SM} (individual plans, US dollars), checked {C}.")
    body = f'''<h2>Haikuform and SurveyMonkey at a glance</h2>
<p>SurveyMonkey is the best-known name in online surveys, with decades of templates, an audience panel you can buy responses from and features for research teams. Its pricing is built around response allowances and annual plans. Haikuform is a form builder with strong survey tools, priced without response counts, so it costs less for most teams that run their own surveys.</p>
{glance}
{wins("SurveyMonkey", "A trusted brand that respondents recognise, a large question bank, an audience panel when you need people to survey, and long experience with research teams and enterprise contracts.", "A free plan with no question limit, entry pricing from $15 a month, no per-response charges, payments and bookings in any form, a conversational one-question-at-a-time style, and cross-tabs with significance tests on Pro.")}
<h2>Pricing: allowances vs fair use</h2>
<p>SurveyMonkey's individual plans on {C}: Standard Monthly at $149 a month with 1,000 responses a month; Advantage Annual at $39 a month ($468 billed yearly) with 15,000 responses a year; and Premier Annual at $139 a month ($1,668 billed yearly) with 40,000 responses a year. Paid plans charge $0.15 for each additional response.</p>
{bars}
<p>Haikuform's Pro plan costs exactly the same as SurveyMonkey's Advantage Annual: $468 a year. Pro includes 10 seats and fair use of 25,000 responses a month, and responses above fair use are still saved and delivered. If your surveys reach thousands of customers, the difference between a yearly allowance and a monthly fair-use level is large.</p>
<p>The free plans differ too. SurveyMonkey's Basic plan allows 10 questions per survey, which is enough for a quick poll but not for most customer or employee surveys. Haikuform's Free plan has no question limit and includes logic, every question type and payments.</p>
<h3>A worked example</h3>
<p>Say you run a customer satisfaction survey after every order and get 2,500 responses a month, or 30,000 a year. On SurveyMonkey's Advantage Annual plan, 15,000 responses are included and the other 15,000 at $0.15 each add $2,250, for a total of about $2,718 a year, unless you move up to Premier ($1,668 a year for 40,000). On Haikuform's Starter plan, 2,500 responses a month sits well within fair use of 10,000, so the cost is $180 a year.</p>
<h2>Survey features that matter</h2>
<p>Both tools cover the basics well: rating scales, matrix questions, ranking, multiple choice, open text, skip logic and exports. Here's what Haikuform includes for survey work:</p>
{ul(["<b>Question types:</b> opinion scales, NPS, rating, matrix, ranking, picture choice, slider, video and audio answers, and 30 types in all on every plan.",
     "<b>Logic:</b> jump rules, show/hide, required-if, piping earlier answers, random question groups and multiple endings.",
     "<b>Analysis:</b> summary charts, drop-off per question and saved views on every plan; AI summaries, tags and sentiment; cross-tabs with significance tests and A/B tests on Pro.",
     "<b>Distribution:</b> links, QR codes, embeds, kiosk mode, recurring surveys and many languages with right-to-left support and AI translation.",
     "<b>Sharing results:</b> shareable results reports and exports to CSV, Excel and PDF."])}
{resp}
<p>Where SurveyMonkey goes further is research at scale: its audience panel lets you buy responses from people you don't know, and it has benchmarks to compare your scores with other companies. If you need either, SurveyMonkey (or another research platform) is the right tool for that study.</p>
<h2>The respondent's experience</h2>
<p>Response rates depend on how a survey feels. Haikuform shows one question at a time by default, with large tap targets and a progress bar, which suits phone respondents and short pulse surveys. For long research surveys where people like to see a whole page, switch to the classic layout. Either way the survey carries your colours, fonts and logo, and from Starter you can remove the Haikuform badge and use your own domain.</p>
<h2>Surveys that do more than ask</h2>
<p>A survey often leads to an action: a customer who rates you 9 or 10 can be invited to leave a review, an unhappy customer can book a call, an event survey can sell a ticket for next year. Because Haikuform is a full form builder, the same survey can include a booking step, a payment or a different ending for each group, and send the right responses to Slack, Google Sheets or your CRM.</p>
<h2>Templates and tools</h2>
<p>Haikuform has 900+ templates, including <a href="/templates/customer-feedback">customer feedback surveys</a>, <a href="/templates/employee-engagement">employee engagement surveys</a> and <a href="/templates/market-research">market research</a>. Free tools help you plan: a <a href="/tools/sample-size-calculator">sample size calculator</a>, a <a href="/tools/margin-of-error-calculator">margin of error calculator</a>, a <a href="/tools/csat-calculator">CSAT calculator</a> and an <a href="/tools/nps-calculator">NPS calculator</a>.</p>
{HK_PLANS}
<h2>Privacy and security</h2>
<p>Surveys collect opinions people may not want shared, so check who can see results and how long you keep them. Haikuform has roles and per-member permissions, data retention rules that delete old responses automatically, privacy and GDPR request tools, and encrypted forms for sensitive answers. Business adds SAML single sign-on, SCIM and an audit log. Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; it doesn't yet have its own SOC 2 report. SurveyMonkey has a long security track record with large organisations, so if your security team requires a vendor's own audit report, that weighs in its favour today.</p>
<h2>Advice for different teams</h2>
<h3>Customer experience teams</h3>
<p>You probably run CSAT or NPS surveys after every order or support ticket, which means high, steady volume. That's where per-response pricing hurts most. Compare your yearly response count with each plan's allowance before anything else, and see our <a href="/tools/csat-calculator">CSAT calculator</a> for the standard formula.</p>
<h3>HR and people teams</h3>
<p>Engagement surveys need anonymity and comparisons by team. Haikuform's cross-tabs on Pro show results by department with significance tests, so you can tell a real difference from noise. For reviews, see our <a href="/360-feedback-form">360 feedback form</a>.</p>
<h3>Researchers and students</h3>
<p>If you need a representative sample of the public, you need a panel, and SurveyMonkey or a specialist panel provider is the way to get one. If you're surveying a group you can already reach, such as members, students or customers, plan your sample with the <a href="/tools/sample-size-calculator">sample size calculator</a> and report precision with the <a href="/tools/margin-of-error-calculator">margin of error calculator</a>.</p>
<h3>Small businesses</h3>
<p>Ten questions per survey on a free plan is tight. If you want a proper free survey tool with logic and unlimited questions, start with Haikuform's Free plan and upgrade only when you need your own branding or more seats.</p>
<h2>Which one should you pick?</h2>
{ul(["<b>Pick SurveyMonkey</b> if you need its audience panel or benchmarks, or your organisation already has an enterprise contract.",
     "<b>Pick Haikuform</b> if you survey your own customers, staff or members, want predictable pricing without per-response charges, or need surveys that can also book, sell or route people.",
     "<b>Run a side-by-side test</b> with one real survey: send half your list each version and compare completion rates."])}
<h2>Moving surveys from SurveyMonkey</h2>
{ol(["<b>Export your results</b> before your plan ends, including any open-text answers you'll want later.",
     "<b>Rebuild your main survey</b> from a Haikuform template or by pasting the questions into the <a href='/ai-form-builder'>AI form builder</a>.",
     "<b>Recreate logic</b> and check every path with the preview's logic trace.",
     "<b>Keep your question wording</b> for anything you track over time, such as CSAT or NPS, so the new results stay comparable with the old ones.",
     "<b>Send a pilot</b> to a small group, then switch the links in your emails and website."])}'''
    faq = [("Is SurveyMonkey free?", f"It has a free Basic plan with 10 questions per survey and limited responses. On {C} paid individual plans started at $39 a month billed yearly."),
           ("Does SurveyMonkey charge for extra responses?", f"Yes. Its pricing page said on {C} that paid plans charge $0.15 per additional response. Haikuform doesn't charge per response."),
           ("Can Haikuform replace SurveyMonkey for customer surveys?", "For surveys you send to your own customers, staff or members, yes: rating, NPS, matrix and ranking questions, logic, piping, AI summaries, and cross-tabs with significance tests on Pro."),
           ("Does Haikuform have a respondent panel?", "No. If you need to buy responses from people outside your own audience, use a research panel such as SurveyMonkey's."),
           ("Will my NPS and CSAT scores still compare with past results?", "Keep the same question wording and scale, and the scores stay comparable. Our free NPS and CSAT calculators use the standard formulas.")]
    xpage("/compare/surveymonkey", ("Compare", "/compare"), "Haikuform vs SurveyMonkey: surveys without per-response charges",
          "Compare Haikuform and SurveyMonkey on price, response allowances, free plans and survey features. SurveyMonkey prices checked 12 December 2026.",
          "Haikuform vs SurveyMonkey", "SurveyMonkey is the famous name in surveys. Haikuform gives you the survey tools most teams use, without response allowances or $0.15 extra-response charges.",
          "Choose SurveyMonkey if you need its audience panel or benchmarks. Choose Haikuform if you survey your own customers or staff: the Free plan has no 10-question limit, paid plans start at $15 a month, and Pro costs the same $468 a year as SurveyMonkey's Advantage Annual but has fair use of 25,000 responses a month instead of 15,000 a year.",
          body, faq, "Comparison", related=["/glossary/likert-scale", "/tools/csat-calculator", ("/guides/surveymonkey-alternatives", "SurveyMonkey alternatives", "Survey tools with fewer caps and friendlier pricing.")])
