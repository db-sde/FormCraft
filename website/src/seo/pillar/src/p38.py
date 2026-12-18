from alt import *

def build():
    up = scene_phone_custom([
        q(1, "Your full name", field("Alex Morgan")),
        q(2, "Upload your CV", field("alex-morgan-cv.pdf, 1.2 MB")),
        q(3, "Add a portfolio sample (optional)", field("site-redesign.png, 3.4 MB")),
        done("Application received", "No sign-in needed. We'll be in touch within a week."),
    ], "A phone form where someone uploads two files without signing in", "File uploads with no sign-in: the person picks a file from their phone and carries on.")

    opts_tbl = table(["Method", "Sign-in needed", "Files linked to the answer", "Effort for the person", "Good for"], [
        ("Google Forms file upload", "Yes, a Google account", "Yes", "Low, if they have Google", "Internal forms"),
        ("Ask for a shared link instead", "No", "As text only", "Medium: upload elsewhere, set sharing, paste link", "Occasional large files"),
        ("Ask people to email files", "No", "No, matched by hand", "Medium", "A few responses"),
        ("Form builder with open uploads", "No", "Yes", "Low", "Public forms, applications, claims"),
    ], hl=-1, caption=f"Ways to collect files from people without a Google account. Checked {C}.")

    body = f'''
<h2>Why Google Forms asks people to sign in</h2>
<p>When you add a File upload question to a Google Form, everyone who answers must be signed in to a Google account. Google does this so the file can be saved to the form owner's Google Drive and tied to a known uploader. Google Forms shows a notice to the form owner when you add the question, and the respondent sees a sign-in prompt before they can answer.</p>
<p>There's no setting to turn this off. If someone doesn't have a Google account, or doesn't want to sign in, they can't answer a form that contains a file upload question. That's a real problem for job applications, insurance claims, school admissions, design briefs and any form aimed at the public.</p>
{figure(up)}

<h2>How Google Forms file uploads work</h2>
{ul(["<b>Sign-in:</b> respondents must be signed in to Google.",
     "<b>Where files go:</b> into the form owner's Google Drive, in a folder for the form with a subfolder for each upload question.",
     "<b>Limits you set:</b> allowed file types, the maximum number of files per question, a maximum size per file (from 1 MB up to 10 GB, per How-To Geek's guide) and a total size for all uploads to the form.",
     "<b>When the limit is reached:</b> Indiana University's knowledge base notes that the form stops accepting responses once the total upload cap is reached.",
     "<b>Storage:</b> uploaded files count against the form owner's Drive storage."])}

<h2>Your options for uploads without sign-in</h2>
{opts_tbl}

<h2>Option 1: ask for a link instead of a file</h2>
<p>Replace the File upload question with a short-answer question that asks for a link. People upload the file to Google Drive, Dropbox, OneDrive or a file-transfer service, set it so anyone with the link can view it, and paste the link into your form.</p>
{ol(["<b>Delete the File upload question</b> so the form no longer needs a sign-in.",
     "<b>Add a short-answer question</b> such as 'Link to your CV'.",
     "<b>Turn on response validation</b> and choose Text, URL so only links are accepted.",
     "<b>Explain sharing settings</b> in the question description: 'Make sure anyone with the link can view the file.'",
     "<b>Check links promptly,</b> because some file-transfer links expire after a few days."])}
<p>This works, but it's more effort for the person and some links will be broken or private. It also means files live in many different places rather than one folder.</p>

<h2>Option 2: ask people to email their files</h2>
<p>Add a line to the confirmation message asking people to email their files to a shared inbox, with their name in the subject line. This needs no sign-in, but you'll match emails to responses by hand, and some people will forget. It's only practical for a small number of responses.</p>

<h2>Option 3: use a form builder that allows open uploads</h2>
<p>Most dedicated form builders let anyone upload files without signing in. The file is attached to the response, stored with it, and can be sent on to Google Drive or another tool. Haikuform's file upload question needs no sign-in from the person answering, on every plan. Upload size limits are 10 MB, 50 MB or 100 MB depending on the plan, and Google Drive is available as an integration from Starter, alongside Google Sheets on every plan.</p>
{table(["", "Google Forms", "<b>Haikuform</b>"], [
  ("Sign-in to upload", "Google account required", "Not required"),
  ("Where files are stored", "Owner's Google Drive", "With the response; send to Google Drive from Starter"),
  ("Size limit", "Owner sets, up to 10 GB per file", "10, 50 or 100 MB by plan"),
  ("Answers to Google Sheets", "Yes", "Yes, every plan"),
  ("One question at a time", "No", "Yes, or classic page"),
  ("Cost", "Free", "Free plan, fair use 5,000 responses a month"),
], hl=2, caption=f"Checked {C}.")}
<p>Google Forms allows much larger files than Haikuform. If people must send very large videos or design files, a shared-link question in either tool may still be the best answer.</p>

<h2>How to move a Google Form with uploads to Haikuform</h2>
{ol(["<b>List your questions</b> and note which ones are file uploads, with the file types and sizes you allow.",
     "<b>Start from a template</b> close to your form, such as a job application, or start blank.",
     "<b>Add a File upload question</b> for each file you need. Say what you expect, for example 'PDF or Word, up to 10 MB'.",
     "<b>Mark uploads optional</b> unless you really can't process the response without them.",
     "<b>Connect Google Sheets</b> so answers keep landing in a spreadsheet, and Google Drive from Starter if you want files there too.",
     "<b>Test on a phone</b> with a real file from your photos or files app, as most people will upload that way.",
     "<b>Swap the link</b> on your site, emails and job posts, and close the old Google Form with a message pointing to the new one."])}
<p>Example: a small agency hiring a designer gets most applications from people browsing job boards on their phones. With a Google Form, anyone not signed in to Google hits a sign-in screen before they can attach a CV. Moving to a form with open uploads removes that step, which matters most for people who use a work email or no Google account at all.</p>

<h2>Which option should you choose?</h2>
{table(["Situation", "Best option"], [
  ("Everyone is in your Google Workspace", "Keep the Google Forms upload question"),
  ("A few public responses with large files", "Ask for a link"),
  ("Job applications, claims or admissions from the public", "Form builder with open uploads"),
  ("Very large video files", "Ask for a link"),
  ("Many responses that need files kept together", "Form builder with open uploads"),
], hl=-1, caption="Our suggestions.")}

<h2>Forms that usually need open uploads</h2>
{table(["Form", "Typical files", "Template"], [
  ("Job application", "CV, cover letter, portfolio", '<a href="/templates/hr-recruiting/job-application-form">Job application form</a>'),
  ("Internship application", "CV, transcript", '<a href="/templates/hr-recruiting/internship-application-form">Internship application form</a>'),
  ("Scholarship application", "Marksheets, letters", '<a href="/templates/education/school-scholarship-application-form">Scholarship application form</a>'),
  ("Print orders", "Artwork files", '<a href="/templates/orders-payments/business-card-flyer-print-order-form">Print order form</a>'),
  ("Photo printing", "Photos", '<a href="/templates/orders-payments/photo-print-framing-order-form">Photo print and framing order</a>'),
  ("Art commissions", "Reference images", '<a href="/templates/orders-payments/art-commission-order-form">Art commission order form</a>'),
], hl=-1, caption="Forms where uploads from the public are common, with a Haikuform template to start from.")}

<h2>Privacy and security for uploaded files</h2>
<p>Uploaded files often contain personal details: CVs, ID documents, medical letters. Whatever tool you use:</p>
{ul(["<b>Ask only for files you need,</b> and say why in the question.",
     "<b>Limit file types</b> to what you expect, such as PDF and images.",
     "<b>Control who can see uploads</b> in your team, and don't share Drive folders more widely than needed.",
     "<b>Decide how long to keep files,</b> and delete them when they're no longer needed.",
     "<b>Don't ask for passwords, card numbers or ID numbers</b> in a form. Ask for documents only when a real process needs them."])}
<p>Haikuform is hosted in Sydney on Supabase and Vercel, which run on SOC 2 Type 2 infrastructure. Haikuform doesn't have its own SOC 2 report yet and doesn't offer HIPAA compliance, so don't use it for files covered by HIPAA.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Leaving an upload question on a public form</b> and wondering why responses dropped.",
     "<b>Setting the total upload cap too low,</b> so the form quietly stops accepting responses.",
     "<b>Forgetting Drive storage,</b> which fills up with uploads over time.",
     "<b>Asking for a link without explaining sharing,</b> so you receive private links you can't open.",
     "<b>Making uploads required when they're optional,</b> which stops people who don't have the file to hand."])}

<h2>Our verdict</h2>
<p>Google Forms can't accept file uploads without a Google sign-in, and there's no setting to change that. For internal forms, that's fine. For public forms, either ask for a link, which works but adds effort and errors, or use a form builder that allows open uploads. Haikuform does this on every plan, keeps the file with the response and still sends answers to Google Sheets.</p>
'''
    faq = [
     ("Can you upload files to Google Forms without signing in?", "No. Anyone answering a file upload question in Google Forms must be signed in to a Google account, and there's no setting to turn this off."),
     ("Why does my Google Form ask people to sign in?", "Usually because it contains a File upload question, or because you limited responses to one per person or to your organisation. Remove those to allow anonymous answers."),
     ("Where do Google Forms uploads go?", "To the form owner's Google Drive, in a folder for the form with a subfolder for each upload question. They count against the owner's storage."),
     ("What is the file size limit in Google Forms?", "The owner sets a maximum size per file, from 1 MB up to 10 GB according to How-To Geek, plus a total cap for the whole form."),
     ("How can people without a Google account send files?", "Ask them to paste a share link, email the files, or use a form builder such as Haikuform that accepts uploads with no sign-in."),
     ("Does Haikuform need a sign-in for file uploads?", "No. People can upload files without signing in, on every plan. Size limits are 10, 50 or 100 MB depending on the plan."),
    ]
    pillar("google-forms-file-upload-without-sign-in", "Google Forms file upload without sign-in: what works in 2026 | Haikuform",
      "Google Forms needs a Google sign-in for file uploads. Here's why, the workarounds, and how to collect files from anyone without sign-in.",
      "How to collect file uploads without a Google sign-in", "Google Forms makes everyone sign in to upload a file. Here's why, what you can do about it, and which option to pick.",
      "You can't. Google Forms requires every respondent to sign in to a Google account to answer a File upload question, and there's no setting to change it. To collect files from people without Google accounts, ask them to paste a share link, ask them to email the files, or use a form builder such as Haikuform, where uploads need no sign-in on any plan.",
      body, faq, kind="Guide", items=["Ask for a link", "Ask people to email files", "Use a form builder with open uploads"],
      related=("google-forms-alternatives", "google-forms-vs-microsoft-forms", "job-application-form-template", "google-forms-payments"),
      lede_scene=figure(up))
