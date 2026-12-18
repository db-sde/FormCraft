from zcommon import *

def build():
    steps_scene = scene_checklist("Embed a Google Form in WordPress", [
        "Open the form and click Send",
        "Choose the < > embed tab",
        "Set width and height, then copy",
        "Add a Custom HTML block in WordPress",
        "Paste, set width to 100%, preview on a phone",
    ], "Checklist of the five steps to embed a Google Form in a WordPress page", cap="The whole job takes about five minutes.")

    embed = scene_site_embed("inline", "A form embedded in a WordPress page. A Google Form arrives in a frame with Google's styling; a form builder embed can match your site.",
        "Join our next workshop", "Which date suits you?", ("Sat 10 Jan", "Sat 17 Jan", "Sat 24 Jan"))

    code = '''<pre class="code"><code>&lt;iframe src="https://docs.google.com/forms/d/e/YOUR_FORM_ID/viewform?embedded=true"
  width="100%" height="1200" frameborder="0" marginheight="0" marginwidth="0"&gt;Loading…&lt;/iframe&gt;</code></pre>'''

    limits = table(["Issue", "Why it happens", "What you can do"], [
        ("Form doesn't fit phones", "The embed code has a fixed pixel width", "Change width to 100%"),
        ("Double scroll bars", "The frame height is fixed and the form is taller", "Raise the height, or split the form into sections"),
        ("Height can't adjust itself", "The form sits in an iframe from another site", "Set a height that fits the longest section"),
        ("Looks different from your site", "Google controls fonts and layout inside the frame", "Use Google's theme options, or a form builder"),
        ("File upload asks people to sign in", "Google Forms needs a Google account for uploads", "Remove the upload, or use a builder without that rule"),
        ("Responses aren't in WordPress", "Answers go to Google Forms and Sheets", "Expected; share the sheet with your team"),
    ], hl=-1, caption=f"Based on Google's embed option and help pages, checked {C}.")

    cmp = table(["", "Google Form embed", "Haikuform embed"], [
        ("Price", "Free", "Free plan, fair use 5,000 a month"),
        ("Fits your site's look", "Limited themes", "Your colours and fonts; badge removal on Starter"),
        ("Height", "Fixed", "Inline, popup, slide-in, side tab or button"),
        ("File upload without sign-in", "No", "Yes"),
        ("Payments", "No, add-ons only", "Stripe, Razorpay, PayPal, 0% Haikuform fee"),
        ("Logic", "Section jumps on multiple choice and dropdown", "Any question type"),
        ("WordPress plugin", "Not needed", "Plugin" + NEW + " or embed code"),
        ("Where answers live", "Google Forms and Sheets", "Haikuform, plus Sheets and other tools"),
    ], hl=-1, caption=f"From Google's help pages and Haikuform's features page, checked {C}.")

    body = f'''
<h2>The quick answer</h2>
<p>Every Google Form has an embed code. You copy it from the form's Send menu and paste it into a Custom HTML block on your WordPress page. You don't need a plugin. The only change worth making is the width: set it to 100% so the form fits phones.</p>
{figure(steps_scene)}

<h2>Step 1: Copy the embed code from Google Forms</h2>
{ol(["Open your form in Google Forms and click <b>Send</b> at the top right.",
     "In the Send form window, click the <b>&lt; &gt;</b> tab, which is the embed option.",
     "Adjust the <b>Width</b> and <b>Height</b> if you like. You'll change the width again in WordPress anyway.",
     "Click <b>Copy</b>. You now have an iframe code on your clipboard."])}
<p>The code looks like this, with your own form's ID in the link:</p>
{code}

<h2>Step 2: Paste it into WordPress</h2>
<h3>In the block editor (Gutenberg)</h3>
{ol(["Open the page or post and click the <b>+</b> button where the form should go.",
     "Search for <b>Custom HTML</b> and add the block.",
     "Paste the embed code into the block.",
     "Change <code>width=\"640\"</code> to <code>width=\"100%\"</code>.",
     "Click <b>Preview</b> to check the form, then update the page."])}
<h3>In the classic editor</h3>
<p>Switch from the Visual tab to the <b>Text</b> tab, paste the code where you want the form, and save. Switching back to Visual is fine, but some setups strip iframes when you do; if the form disappears, paste it again in Text and stay there.</p>
<h3>In a page builder</h3>
<p>Elementor, Divi, Beaver Builder and most other builders have an HTML or Code element. Drag it into place and paste the code. The same width rule applies.</p>

<h2>Step 3: Make it fit on phones</h2>
<p>Google's embed code uses a fixed width, often 640 pixels, which is wider than most phones. Setting <code>width="100%"</code> makes the frame fill whatever space the page gives it. Height is harder: the frame can't grow to fit the form, so you set a number. Pick a height that fits your longest section on a phone, where questions stack and take more room. If you still see a second scroll bar inside the form, raise the height, or split a long form into sections so each page is shorter.</p>
{figure(embed)}


<h2>Other places to put a Google Form on your site</h2>
<h3>In a sidebar or footer</h3>
<p>Go to <b>Appearance</b>, then <b>Widgets</b> (or the Site Editor in block themes), add a <b>Custom HTML</b> widget and paste the code. Sidebars are narrow, so keep the form to two or three questions and set the height generously.</p>
<h3>In a popup</h3>
<p>Google Forms has no popup option of its own. You can paste the embed code into a popup plugin that accepts HTML, but the form keeps its fixed height inside the popup, which often means scrolling. If popups matter, use a form tool with a built-in popup embed.</p>
<h3>As a button</h3>
<p>Copy the form's link from <b>Send</b>, then the link tab, and add a WordPress <b>Button</b> block pointing to it. Tick the option to open it in a new tab so people can come back to your page.</p>

<h2>Knowing where responses came from</h2>
<p>If the same form sits on several pages, you'll want to know which page each response came from. Google Forms has no hidden fields, but it does have prefilled links. Click the three-dot menu in the editor, choose <b>Get pre-filled link</b>, fill a short answer question such as "Page" with a value, and copy the link. Use a different value for each page's embed. The answer is visible and editable, so treat it as a rough guide rather than exact tracking. Form builders with hidden fields and UTM capture record this without showing it to respondents.</p>

<h2>Accessibility checks</h2>
<p>Add a <code>title</code> attribute to the iframe, such as <code>title="Workshop sign-up form"</code>, so screen reader users know what the frame is. Check that the text above the form says what it's for, and test that you can reach every question with the Tab key.</p>

<h2>Problems you may run into</h2>
{limits}

<h2>Should you use a plugin to embed Google Forms?</h2>
<p>You don't need one. The embed code works in any WordPress setup that allows Custom HTML. Some plugins and services restyle Google Forms so they match your site. WPBeginner's guide notes that Formfacade, one such service, needs a paid plan for its styling features. Before paying to restyle a Google Form, compare the price with a form builder that has styling, payments and uploads built in.</p>


<h2>If the form doesn't show at all</h2>
{ul(["<b>Check you used the embed code, not the link.</b> A plain link pasted into a paragraph shows as text or a preview card, not the form.",
     "<b>Check the block type.</b> The code must be in a Custom HTML block, not a Paragraph or Code block.",
     "<b>Check your user role.</b> On some sites, only administrators can save iframes; editors' iframes are removed on save.",
     "<b>Check security plugins.</b> Some block iframes from other sites until you allow docs.google.com.",
     "<b>Check the form's settings.</b> If the form only accepts responses from people in your organisation, visitors outside it see a sign-in page instead.",
     "<b>Clear your cache.</b> Caching plugins can keep serving the old page."])}

<h2>Tips for a better embedded form</h2>
{ul(["<b>Add a heading above the form on your page</b> and turn off the form's own title if it repeats it.",
     "<b>Keep the form short.</b> Embedded forms get less attention than full pages, so ask only what you need.",
     "<b>Use sections</b> for long forms, so each screen is shorter inside the frame.",
     "<b>Set a confirmation message</b> in Google Forms' settings that tells people what happens next.",
     "<b>Check the response sheet</b> after a test submission, so you know where answers go.",
     "<b>Test on a real phone</b>, not just a narrow browser window."])}

<h2>When a Google Form isn't the right fit</h2>
<p>Google Forms is free and reliable. On a business website, three limits come up: the frame looks like Google rather than your brand, file uploads force people to sign in to Google, and there's no way to take payments. If any of those matter, a hosted form builder is a better fit for that page. Haikuform embeds inline, as a popup, slide-in, side tab or button, and has a WordPress plugin{NEW}. File uploads and payments are on its free plan.</p>
{cmp}

<h2>Embed or link?</h2>
<p>You don't always have to embed. For a long form, such as an application, a button that opens the form on its own page often works better on phones than a tall frame inside a page. For a short form, such as a newsletter sign-up or an RSVP, embedding keeps people on your site. A good rule: embed forms under about eight questions; link to longer ones.</p>
{table(["Form", "Embed or link?", "Why"], [
  ("Newsletter sign-up", "Embed", "Two fields, no reason to leave the page"),
  ("Event RSVP", "Embed", "Short and tied to the event page"),
  ("Job application", "Link", "Long, with uploads"),
  ("Customer survey", "Link from email", "People arrive from an email, not your site"),
  ("Contact form", "Embed", "Expected on a contact page"),
], hl=-1, caption="Our suggestions.")}
'''
    faq = [
     ("How do I embed a Google Form in WordPress?", "In Google Forms, click Send, choose the < > tab and copy the code. In WordPress, add a Custom HTML block, paste the code and change the width to 100%."),
     ("Do I need a plugin to embed a Google Form?", "No. The embed code works in a Custom HTML block or a page builder's HTML element."),
     ("Why is my embedded Google Form cut off?", "The frame's height is fixed. Raise the height in the code until the longest section fits on a phone."),
     ("How do I make an embedded Google Form mobile friendly?", "Change the width in the embed code to 100%, and test on a phone."),
     ("Can I style an embedded Google Form to match my site?", "Only with Google's theme options, such as colours, a header image and a few fonts. Full styling needs a paid restyling service or a form builder."),
     ("Why does my Google Form ask people to sign in?", "File upload questions need a Google account. Remove the upload question, or use a form builder that allows uploads without sign-in."),
     ("Where do responses go when a Google Form is embedded?", "The same place as always: Google Forms' Responses tab and a linked Google Sheet. Nothing is stored in WordPress."),
    ]
    ypage(f"{BASE}/embed-google-form-wordpress", G, "How to Embed a Google Form in WordPress (2026): Step by Step | Haikuform",
      "How to embed a Google Form in WordPress with the block editor, the classic editor or a page builder, make it fit on phones, and fix common problems.",
      "How to embed a Google Form in WordPress", "Copy the code, paste it into a Custom HTML block, and set the width to 100%. Here's each step, and how to fix the usual problems.",
      "To embed a Google Form in WordPress, open the form, click Send, choose the < > embed tab and copy the code. In WordPress, add a Custom HTML block, paste the code and change the width to 100% so it fits phones. Set a height that fits your longest section, because the frame can't resize itself. No plugin is needed.",
      body, faq, "Guide", related=(("/help/embed-a-form", "Embed a Haikuform form", "Inline, popup, slide-in, side tab and button embeds."), "wordpress-form-builders", "google-forms-file-upload-without-sign-in", ("/compare/google-forms", "Haikuform vs Google Forms", "Design, uploads and payments side by side.")),
      lede_scene=figure(steps_scene), items=None)
