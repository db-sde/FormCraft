from xcommon import *

FA = src("forms.app's pricing page", "https://forms.app/en/pricing")

def build():
    bars = figure(scene_bars("Forms you can publish on the free plan", [("Haikuform Free", 100, "Unlimited", True), ("forms.app Free", 5, "5 forms", False)],
        "Bar chart: Haikuform's free plan allows unlimited forms, forms.app's free plan allows 5", note=f"From each tool's pricing page, {C}."))
    glance = table(["", "Haikuform", "forms.app"], [
        ("<b>Free plan forms</b>", "Unlimited", "5"),
        ("<b>Free plan responses</b>", "Unlimited, fair use 5,000 a month", "Unlimited"),
        ("<b>Free plan storage</b>", "1 GB", "10 MB"),
        ("<b>Free plan branding</b>", "Haikuform badge (removed from Starter)", "forms.app branding (removed from Grow)"),
        ("<b>Team members</b>", "1 on Free, 3 on Starter, 10 on Pro, unlimited on Business", "Unlimited on every plan"),
        ("<b>Cheapest paid plan, billed yearly</b>", "$15 a month (Starter), unlimited forms", "$12.50 a month (Grow), 25 forms"),
        ("<b>Next plan, billed yearly</b>", "$39 a month (Pro)", "$19 a month (Scale), unlimited forms and storage"),
        ("<b>Payment providers</b>", "Stripe, Razorpay (UPI), PayPal", "Stripe and PayPal among others"),
        ("<b>Payment fee from the form tool</b>", "0%", "None, it says"),
        ("<b>Bookings in the form</b>", "Built in, every plan", "Not listed on its pricing page"),
    ], caption=f"forms.app figures from {FA}, checked {C}. Its page showed yearly prices with regular prices struck through, so check the current offer before you decide.")
    body = f'''<h2>Haikuform and forms.app at a glance</h2>
<p>forms.app and Haikuform are both online form builders with free plans, templates and payments. forms.app is cheaper once you pay, and it includes unlimited team members on every plan. Haikuform gives you more on the free plan, a conversational one-question-at-a-time style, built-in bookings and Razorpay with UPI for India.</p>
{glance}
{wins("forms.app", "Lower paid prices on its pricing page, unlimited team members on every plan, unlimited submissions on the free plan, and no platform fee on payments. If you need lots of people in one account on a small budget, it's hard to beat.", "Unlimited forms and 1 GB of storage on the free plan, one question at a time or a classic page on every plan, bookings built in, Razorpay with UPI, CRM integrations such as HubSpot, Salesforce, Zoho CRM and Pipedrive, and research tools like cross-tabs and A/B tests on Pro.")}
<h2>The free plans, side by side</h2>
<p>Free plans decide a lot, because many small teams never upgrade. forms.app's free plan allows unlimited submissions, which is generous, but only 5 forms and 10 MB of file storage. Ten megabytes is roughly a handful of phone photos, so a free form that collects documents or images fills up fast.</p>
{bars}
<p>Haikuform's Free plan has unlimited forms, all 30 question types, logic, calculations, payments and bookings, with fair use of 5,000 responses a month and 1 GB of storage. If you run several small forms (a contact form, a feedback survey, an event sign-up and a booking form, say), you'll hit forms.app's 5-form limit before you hit any Haikuform limit.</p>
<h3>Where forms.app's free plan is better</h3>
<p>If you run one or two very busy forms, forms.app's unlimited submissions may suit you better than Haikuform's fair-use level of 5,000 a month. In practice, Haikuform doesn't cut off responses above fair use: they're still saved and delivered, and it may get in touch about a plan that fits your volume.</p>
<h2>Paid plans and seats</h2>
<p>On {C}, forms.app listed Grow at $12.50 a month and Scale at $19 a month, both billed yearly, with higher regular prices shown struck through. Grow allows 25 forms and 100 GB of storage; Scale allows unlimited forms and storage. Every forms.app plan includes unlimited team members.</p>
{HK_PLANS}
<p>So the honest summary on price: forms.app costs less, especially if many people need logins. Haikuform's paid plans cost more and count seats, but each plan adds things forms.app's pricing page doesn't list, such as bookings, CRM integrations, A/B tests and cross-tabs, single sign-on, and client workspaces for agencies.</p>
<h2>What filling in the form feels like</h2>
<p>Haikuform's signature is the one-question-at-a-time form: each question gets the whole screen, which makes long forms feel shorter on a phone and lets you write questions like a conversation. If you'd rather show everything at once, switch the same form to a classic page. Both styles use your colours, fonts and logo, with 66 themes and 1,959 fonts to start from, plus custom CSS.</p>
<p>forms.app builds classic page forms and offers themes and customisation too. If a classic layout is what you want, both tools will do it; if you want the conversational style, that's where Haikuform stands apart.</p>
<h2>Payments, bookings and money in India</h2>
<p>Both tools let you take payments without a platform fee; forms.app says you can collect unlimited payments without any additional fees from forms.app. Haikuform connects Stripe, Razorpay and PayPal, with coupons, totals, deposits and pay-later links. Razorpay matters if you sell in India, because it handles UPI, cards and net banking in rupees.</p>
<p>Haikuform also has bookings built in: people pick a time slot inside the form, and from Starter the slot syncs with your Google Calendar so you're never double-booked. That turns a consultation request into a booked call, or a class sign-up into a reserved place, without a separate scheduling tool.</p>
<h2>Responses, reports and integrations</h2>
<p>Every Haikuform plan includes a responses table with filters and saved views, summary charts, drop-off per question, CSV and Excel exports, and integrations with Google Sheets, Slack and webhooks. Starter adds HubSpot, Mailchimp, Airtable and Notion; Pro adds Salesforce, Zoho CRM and Pipedrive, plus AI insights and lead scores, cross-tabs with significance tests and A/B tests.</p>
<p>If your forms feed a sales pipeline or a research project, those extras save real time. If your forms only feed a spreadsheet, either tool is fine.</p>
<h2>Templates and AI drafting</h2>
<p>Both tools have template libraries, which matter more than they look: a good template saves you from forgetting a question, and it shows you a sensible order. Haikuform has 900+ templates across 22 categories, from <a href="/templates/bookings">booking forms</a> to <a href="/templates/hr-recruiting">job applications</a> and <a href="/templates/trivia-quizzes">quizzes</a>, and each one is fully editable. You can also save any of your own forms as a template for your team.</p>
<p>Haikuform's AI form builder drafts a form from a sentence, such as "a registration form for a two-day workshop with dietary needs and a payment of 2,000 rupees". It can also review a form you've built and suggest clearer wording. AI actions use credits, which start at 100 a month on Starter. Treat any AI draft as a first draft: read every question before you publish.</p>
<h2>Privacy and where data lives</h2>
<p>Before you move a form that collects personal details, check where responses are stored and who on your team can see them. Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform doesn't yet have its own SOC 2 report. Roles and per-member permissions control who sees what, data retention rules can delete old responses automatically, and Business adds SAML single sign-on, SCIM and an audit log. Check forms.app's own security and privacy pages for the same details before you decide.</p>
<h2>Advice for different teams</h2>
<h3>Freelancers and solo founders</h3>
<p>If you run a handful of forms and want to pay nothing, compare the free plans first. Five forms on forms.app may be enough; if you need a contact form, a feedback form, a booking form and a few lead forms, Haikuform's unlimited forms will fit better.</p>
<h3>Small teams with many people</h3>
<p>If ten or more people need their own logins and your budget is tight, forms.app's unlimited team members are a real advantage. Haikuform's Pro plan includes 10 seats, with extra seats at $5 each.</p>
<h3>Businesses in India</h3>
<p>If your customers pay by UPI, look for Razorpay support. Haikuform connects Razorpay on every plan, with no Haikuform fee, so a customer can pay for a class, a deposit or an order by UPI inside the form.</p>
<h3>Sales and marketing teams</h3>
<p>If forms feed a CRM, check the integrations list before price. Haikuform connects HubSpot from Starter and Salesforce, Zoho CRM and Pipedrive from Pro, and can score leads with AI on Pro.</p>
<h2>Which one should you pick?</h2>
{ul(["<b>Pick forms.app</b> if price is the deciding factor, many people need logins, and a classic form style is what you want.",
     "<b>Pick Haikuform</b> if you need more than 5 forms on a free plan, more than 10 MB of free storage, conversational forms, bookings, Razorpay and UPI, or CRM and research tools.",
     "<b>Try both</b> with the same form: build your busiest form in each, fill it in on your phone, and see which your customers would rather use."])}
<h2>Moving from forms.app to Haikuform</h2>
{ol(["<b>Export your responses</b> from forms.app so you keep your history.",
     "<b>Rebuild your forms</b> by pasting the questions into the <a href='/ai-form-builder'>AI form builder</a>, or pick a close match from the <a href='/templates'>template library</a>.",
     "<b>Set up where answers go:</b> Google Sheets, Slack and webhooks work on every plan.",
     "<b>Reconnect payments</b> with your own Stripe, Razorpay or PayPal account and send a test payment.",
     "<b>Replace the old links</b> on your website, emails and QR codes."])}'''
    faq = [("Is forms.app cheaper than Haikuform?", f"On paid plans, yes. On {C} forms.app listed Grow at $12.50 a month and Scale at $19 a month, billed yearly. Haikuform's Starter is $15 and Pro is $39, billed yearly."),
           ("Which has the better free plan?", "It depends on how you use it. forms.app's free plan has unlimited submissions but 5 forms and 10 MB of storage. Haikuform's has unlimited forms, 1 GB of storage and fair use of 5,000 responses a month."),
           ("Do both let me take payments without a fee?", "Yes. Both say they don't add a platform fee. Your payment provider's normal fees still apply."),
           ("Does forms.app limit team members?", "No. Its pricing page lists unlimited team members on every plan. Haikuform includes 1 seat on Free, 3 on Starter, 10 on Pro and unlimited on Business."),
           ("Can I take UPI payments?", "With Haikuform, yes, through Razorpay. Check forms.app's payment integrations for current options in India.")]
    xpage("/compare/forms-app", ("Compare", "/compare"), "Haikuform vs forms.app: free plans, prices and features compared",
          "Compare Haikuform and forms.app on free plan limits, paid prices, seats, payments and bookings. Prices from each tool's own site, checked 12 December 2026.",
          "Haikuform vs forms.app", "Two affordable form builders with free plans and payments. forms.app is cheaper and includes unlimited team members; Haikuform gives you more on the free plan and a conversational style.",
          "Choose forms.app if price and unlimited team members matter most. Choose Haikuform if you need more than 5 forms or 10 MB of storage on a free plan, one-question-at-a-time forms, built-in bookings, Razorpay and UPI, or CRM and research tools.",
          body, faq, "Comparison", related=["/compare/wpforms", "/compare/heyflow", ("/guides/best-free-form-builders", "Best free form builders", "What each free plan really includes, and where the limits bite.")])
