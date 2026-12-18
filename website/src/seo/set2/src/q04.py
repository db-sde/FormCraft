from xcommon import *

MS = src("Microsoft's Forms limits page", "https://support.microsoft.com/office/ec15323d-92a4-4c33-bf88-3fdb9e5b5fea")

def build():
    split = figure(scene_split(cap="An internal-style form with every field on one page, next to a customer-facing form that asks one question at a time."))
    glance = table(["", "Haikuform", "Microsoft Forms"], [
        ("<b>Cost</b>", "Free plan; paid from $15 a month, billed yearly", "Included with Microsoft 365; free with a personal Microsoft account"),
        ("<b>Responses per form</b>", "Unlimited, fair use from 5,000 a month on Free", "200 (free personal), 1,000 (paid personal), 5,000,000 (work or school)"),
        ("<b>Forms per account</b>", "Unlimited", "Up to 400"),
        ("<b>One question at a time</b>", "Yes, or a classic page", "No, classic sections"),
        ("<b>Branding</b>", "Your logo, colours, 1,959 fonts, custom CSS, custom domain from Starter", "Themes and a background image"),
        ("<b>Payments</b>", "Stripe, Razorpay, PayPal, 0% Haikuform fee", "No"),
        ("<b>Bookings</b>", "Built in", "No (Microsoft Bookings is a separate app)"),
        ("<b>File uploads from outsiders</b>", "Yes, no sign-in needed", "Only on forms limited to your organisation"),
        ("<b>Where answers go</b>", "Responses table, Google Sheets, Slack, webhooks, CRMs", "Excel, and Power Automate flows"),
    ], caption=f"Microsoft Forms limits from {MS}, checked {C}.")
    body = f'''<h2>Haikuform and Microsoft Forms at a glance</h2>
<p>Microsoft Forms comes with Microsoft 365, so many teams already have it. It's a good, safe choice for internal surveys, quizzes in class and quick polls among colleagues. Where it struggles is with forms your customers see: branding is basic, there are no payments, file uploads only work for people inside your organisation, and free personal accounts are capped at 200 responses per form.</p>
{glance}
{wins("Microsoft Forms", "It's already paid for in most Microsoft 365 workplaces, staff sign in with their work accounts, answers open in Excel, and IT teams trust it. For internal surveys, staff quizzes and class polls it's often all you need.", "Forms that look like your brand, one question at a time on a phone, payments and bookings, file uploads from customers with no sign-in, and integrations with the tools sales and marketing teams use, such as HubSpot, Salesforce and Slack.")}
<h2>Internal forms vs customer-facing forms</h2>
<p>The simplest way to decide is to ask who fills in the form. Microsoft Forms is designed around people inside your organisation. Staff can sign in, you can limit a form to your organisation, and responses link neatly to Excel and Teams. That makes it excellent for things like an all-staff pulse survey, a training quiz or a lunch order.</p>
{split}
<p>Customer-facing forms have different needs. People arrive from your website, an email or an ad, often on a phone, and they decide in seconds whether the form looks trustworthy and quick. They expect your brand, not a generic form page. They may need to pay, book a time or upload a photo without creating an account. That's where a dedicated form builder like Haikuform earns its place.</p>
<h2>Response limits</h2>
<p>Microsoft's support pages list response limits that depend on the account: up to 200 responses per form on a free personal account, 1,000 on a paid personal account, and up to 5,000,000 on work or school accounts. If you use a personal account for a public form, a popular survey can stop accepting answers at 200.</p>
<p>Haikuform doesn't cap responses on any plan. The Free plan has fair use of 5,000 responses a month, Starter 10,000 and Pro 25,000, and responses above those levels are still saved and delivered.</p>
<h2>File uploads</h2>
<p>This is the limit that catches most people out. Microsoft Forms' file upload question only works on forms limited to people in your organisation, and the files go to OneDrive for Business. Microsoft's support pages allow up to 10 files per question, with a per-file size limit you choose of 10 MB, 100 MB or 1 GB. If you need a customer, applicant or supplier outside your organisation to send you a file, Microsoft Forms can't do it.</p>
<p>Haikuform lets anyone upload files without signing in, with a camera option on phones, and stores them with the response. Storage starts at 1 GB on Free and rises to 10 GB on Starter and 50 GB on Pro. Our guide to <a href="/guides/google-forms-file-upload-without-sign-in">file uploads without sign-in</a> covers the same problem in Google Forms.</p>
<h2>Branding and design</h2>
<p>Microsoft Forms offers a set of themes and lets you upload a background image. It's tidy, but every Microsoft form looks broadly like every other. Haikuform has 66 themes and brand themes, 1,959 fonts plus uploaded fonts, custom CSS, your logo, and video or GIFs on any question. From Starter you can remove the Haikuform badge and put forms on your own domain, so customers see your brand from start to finish.</p>
<h2>Logic, scoring and calculations</h2>
<p>Microsoft Forms has branching, which sends people to different sections based on their answers, and quiz scoring. Haikuform has jump rules and show/hide logic, required-if rules, variables, formulas and calculator fields, quiz scoring with answer review, personality quiz outcomes and multiple endings. That covers things like a quote form that prices itself, an eligibility check that routes people to the right ending or an order form with a running total.</p>
<h2>Payments and bookings</h2>
<p>Microsoft Forms has no payment question. Haikuform connects Stripe, Razorpay or PayPal on every plan and takes no fee of its own, with coupons, totals, deposits and pay-later links. Bookings are built in too: people pick a time slot inside the form, and Google Calendar sync starts on Starter. Microsoft offers Bookings as a separate app, which works well inside Microsoft 365 but isn't part of a form.</p>
<h2>Where responses go</h2>
<p>Microsoft Forms opens responses in Excel and connects to Power Automate for workflows, which is ideal if your company runs on Microsoft. Haikuform has its own responses table with filters, saved views, status, assignees and comments, summary charts and drop-off per question, and sends responses to Google Sheets, Slack and webhooks on every plan, to HubSpot, Mailchimp, Airtable and Notion from Starter, and to Salesforce, Zoho CRM and Pipedrive from Pro. It also posts alerts to Microsoft Teams, so a Microsoft workplace can still see new responses where it works.</p>
<h2>Security and admin</h2>
<p>Microsoft Forms inherits your Microsoft 365 security: sign-in with work accounts, admin controls and Microsoft's compliance certifications. For many IT teams that settles the question for internal forms.</p>
<p>Haikuform is hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2; Haikuform doesn't yet have its own SOC 2 report. Business adds SAML single sign-on, so staff can sign in with Microsoft Entra ID or another identity provider, plus SCIM, an audit log and data retention rules. If your security team requires a vendor SOC 2 report today, keep regulated forms in Microsoft Forms for now.</p>
{HK_PLANS}
<h2>Moving a form from Microsoft Forms to Haikuform</h2>
{ol(["<b>Export the responses</b> to Excel so you keep your history.",
     "<b>Copy the questions</b> into the <a href='/ai-form-builder'>AI form builder</a>, which turns a list of questions into a form, or start from a matching <a href='/templates'>template</a>.",
     "<b>Rebuild branching</b> as jump rules. Haikuform's preview shows a logic trace, so you can check every path before you publish.",
     "<b>Add what Microsoft Forms couldn't do:</b> your branding, a payment or booking step, or a file upload for people outside your organisation.",
     "<b>Connect alerts</b> to Microsoft Teams or Slack, and send responses to Google Sheets, your CRM or your own systems.",
     "<b>Test on a phone</b> and swap the link on your website and emails."])}
<h2>Advice for different teams</h2>
<h3>Schools and universities</h3>
<p>Keep classroom quizzes and staff surveys in Microsoft Forms if your school runs on Microsoft 365. For admissions enquiries, event registrations with fees and applications that need documents from families, a form builder that accepts payments and uploads without sign-in saves a lot of email. See our <a href="/course-enquiry-form">course enquiry form</a> and <a href="/guides/admission-enquiry-form">admission enquiry form</a> guides.</p>
<h3>HR teams</h3>
<p>Microsoft Forms suits staff pulse surveys and training quizzes. For job applications from outside candidates, you need uploads without sign-in, which points to a dedicated builder. For <a href="/360-feedback-form">360 feedback</a>, anonymity and per-person reports matter more than the tool's brand.</p>
<h3>Sales and marketing</h3>
<p>Lead forms need branding, tracking and a CRM connection. That's the clearest case for a dedicated builder, with hidden fields for campaign tracking and integrations with HubSpot, Salesforce, Zoho CRM or Pipedrive.</p>
<h2>Which one should you pick?</h2>
{ul(["<b>Keep Microsoft Forms</b> for internal surveys, staff quizzes, class polls and anything only colleagues fill in.",
     "<b>Use Haikuform</b> for forms customers, applicants, donors or suppliers see: branded forms, payments, bookings, file uploads without sign-in and lead forms that feed your CRM.",
     "<b>Use both</b> without guilt. Many Microsoft 365 companies keep internal forms in Microsoft Forms and run customer-facing forms in a dedicated builder."])}'''
    faq = [("Is Microsoft Forms free?", "It's included with Microsoft 365 business and education plans, and free with a personal Microsoft account, which is limited to 200 responses per form."),
           ("Can people outside my organisation upload files in Microsoft Forms?", "No. Microsoft's support pages say file upload only works on forms limited to people in your organisation. Haikuform lets anyone upload without signing in."),
           ("Can Microsoft Forms take payments?", "No, it has no payment question. Haikuform takes payments through Stripe, Razorpay or PayPal with no Haikuform fee."),
           ("Can staff sign in to Haikuform with Microsoft accounts?", "Yes, with SAML single sign-on on the Business plan, which works with Microsoft Entra ID."),
           ("Can I send Haikuform responses to Excel?", "Export to Excel or CSV at any time, or send each response to Google Sheets or your own systems with webhooks.")]
    xpage("/compare/microsoft-forms", ("Compare", "/compare"), "Haikuform vs Microsoft Forms: for forms your customers see",
          "Compare Haikuform and Microsoft Forms on response limits, file uploads, branding, payments and bookings. Microsoft limits checked 12 December 2026.",
          "Haikuform vs Microsoft Forms", "Microsoft Forms is great for colleagues. Haikuform is built for the forms your customers, applicants and donors fill in.",
          "Keep Microsoft Forms for internal surveys and quizzes. Use Haikuform for customer-facing forms: your branding, one question at a time, payments, bookings, and file uploads from people outside your organisation, which Microsoft Forms doesn't allow. Free personal Microsoft accounts are also capped at 200 responses per form.",
          body, faq, "Comparison", related=["/compare/surveymonkey", ("/guides/google-forms-vs-microsoft-forms", "Google Forms vs Microsoft Forms", "The two free office form tools compared."), ("/guides/microsoft-forms-alternatives", "Microsoft Forms alternatives", "Branded forms, payments and logic beyond Microsoft 365.")])
