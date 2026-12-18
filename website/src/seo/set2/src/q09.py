from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    phone = figure(scene_phone_custom([
        q(1, "Which roles would you like to help with?", opts("Registration desk", "Food stall", "Setting up and packing away", "First aid (certified)", pick=0)),
        q(2, "Which shifts can you do on Saturday?", opts("8 am to 12 pm", "12 pm to 4 pm", "4 pm to 8 pm", pick=0)),
        q(3, "What's your T-shirt size?", opts("S", "M", "L", "XL", pick=1)),
        done("You're on the team, Aisha!", "We've emailed your shift details and the volunteer briefing."),
    ], "A volunteer sign-up form on a phone: role, shift, T-shirt size, then a confirmation", "A volunteer sign-up form: pick a role and shift in a few taps, and get the details by email."))
    slots = figure(scene_bars("Saturday registration desk, places left", [("8 am to 12 pm", 1, "1 of 6 left", True), ("12 pm to 4 pm", 4, "4 of 6 left", False), ("4 pm to 8 pm", 6, "6 of 6 left", False)],
        "Bar chart of places left in three volunteer shifts", note="Per-option limits close each shift when it's full."))
    route = figure(scene_route("New volunteer: Aisha Khan", [("Role", "Registration desk"), ("Shift", "Saturday 8 to 12"), ("Size", "M"), ("Emergency contact", "Given")],
        [("mail", "Email", "Shift details and briefing"), ("grid", "Google Sheets", "Volunteer rota"), ("chat", "Slack", "#volunteer-team")],
        cap="Each sign-up confirms the volunteer by email and adds them to the rota for the team lead."))
    flds = fields([
        ("Name", "Short text", "For badges, rotas and thank-you notes"),
        ("Email and phone", "Email and phone, validated", "For confirmations and day-of changes"),
        ("Which roles interest you?", "Checkboxes", "Matches people to the work you need done"),
        ("Which shifts or dates can you do?", "Checkboxes with per-option limits", "Fills each shift without over-booking"),
        ("Skills or experience", "Checkboxes plus other", "First aid, languages, driving, lifting, working with children"),
        ("Age range or over 18?", "Multiple choice", "Some roles need adults or a guardian's consent"),
        ("Emergency contact", "Short text and phone", "Essential for events and outdoor work"),
        ("T-shirt size", "Multiple choice", "If you hand out shirts"),
        ("Dietary needs (optional)", "Checkboxes", "If you feed volunteers"),
        ("Anything we should know? (optional)", "Long text", "Access needs and other details"),
        ("Agreement to the volunteer guidelines", "Checkbox", "Link to your code of conduct and safety rules"),
    ])
    gallery = table(["Template", "Good for"], [
        (tl("events/event-volunteer-signup-form", "Event volunteer sign-up"), "Festivals, runs, conferences and community events"),
        (tl("nonprofit/nonprofit-volunteer-application-form", "Nonprofit volunteer application"), "Ongoing volunteers who need a short application"),
        (tl("nonprofit/nonprofit-volunteer-meeting-poll", "Volunteer meeting poll"), "Finding a time that suits the whole team"),
        (tl("nonprofit/mentorship-program-mentor-signup-form", "Mentor sign-up"), "Mentoring and tutoring programmes"),
        (tl("events/fun-run-registration-form", "Fun run registration"), "Pair it with volunteer sign-up for race day"),
        (tl("events/post-event-feedback-survey", "Post-event feedback survey"), "Asking volunteers how it went"),
    ], hl=-1, caption="Free Haikuform templates for volunteer programmes.")
    body = f'''<h2>What makes a good volunteer sign-up form</h2>
<p>Volunteers are giving you their time, so the form should take very little of it. A good volunteer sign-up form lets people choose what they want to do and when, tells them exactly what happens next, and gives your coordinator a rota that fills itself in. Most sign-ups happen on phones, often from a link shared in a group chat, so every question should be quick to answer with a tap.</p>
<p>There are two kinds of volunteer forms. A <b>sign-up form</b> is for one-off events and short shifts: pick a role, pick a time, done. A <b>volunteer application</b> is for ongoing roles where you need to know more, such as experience, references or checks. This page is about sign-up forms. For ongoing roles, start from the <a href="/templates/nonprofit/nonprofit-volunteer-application-form">nonprofit volunteer application template</a>.</p>
{phone}
<h2>Questions to include</h2>
<p>Ask for role and shift first, because that's what people came to do, then contact and safety details. Keep anything sensitive optional unless the role needs it.</p>
{flds}
<h2>Fill every shift without over-booking</h2>
<p>The hardest part of running volunteers is getting the right number of people in each slot. Haikuform's per-option limits let you cap each shift option, for example six people for the morning registration desk. When a shift is full, it's closed on the form, so nobody signs up for a slot that's already covered and you don't have to send apologetic emails.</p>
{slots}
<p>Use logic to show each role's shifts only to people who chose that role, and to show a guardian's consent question only to people under 18. If a role needs a certification, such as first aid, ask people to upload a copy with a file upload question.</p>
<h2>Free volunteer form templates</h2>
{gallery}
<h2>How to build a volunteer sign-up form in Haikuform</h2>
{ol(["<b>Start from the event volunteer template</b>, or describe your form to the <a href='/ai-form-builder'>AI form builder</a>, for example a volunteer sign-up for a weekend food festival with four roles and three shifts a day.",
     "<b>List your roles</b> with a one-line description of each, so people know what they're signing up for.",
     "<b>Add shifts</b> as options and set a per-option limit on each.",
     "<b>Add safety questions</b>: emergency contact, age range, and any role-specific checks.",
     "<b>Write the confirmation email</b> with the date, time, place, what to wear and bring, and who to contact.",
     "<b>Send sign-ups to a sheet</b> so team leads can see their rota, and to a Slack or Microsoft Teams channel for the coordinator.",
     "<b>Share the link</b> in group chats, on social media and on your website, or as a QR code on posters."])}
{route}
<h2>Confirm and remind</h2>
<p>A volunteer who gets a clear confirmation is far more likely to turn up. Your confirmation email should repeat the role and shift, give the address and a map link, say what to wear and bring, and name a person to contact. A few days before the event, send a reminder to everyone on the rota. If plans change, export the rota as CSV or Excel and send an update from your email tool.</p>
<div class="pp-quote"><p><b>Confirmation email example</b></p><p>Hi Aisha,</p><p>Thank you for volunteering at the Riverside Food Festival. You're on the registration desk on Saturday from 8 am to 12 pm.</p><p>Please arrive at the main gate by 7:45 am and wear comfortable shoes. We'll give you a volunteer T-shirt and lunch. Sana runs the registration desk and will meet you there.</p><p>If you can no longer make it, just reply to this email so we can find someone else.</p></div>
<h2>Share the form where volunteers are</h2>
<p>Most volunteers come through people they already know. Share the link in your WhatsApp groups, community pages and newsletter, and ask past volunteers to forward it. Haikuform gives every form a short link and a QR code, so you can put the code on posters at schools, places of worship, shops and community centres. On your website, embed the form inline on a Volunteer page, or show it as a slide-in on event pages. If your sign-up should close on a certain date, set the form to close automatically, and set it to open on a set date if you want everyone to get a fair chance at popular shifts.</p>
<h2>Shifts, roles and teams for bigger events</h2>
<p>For a large event, split volunteers into teams, each with a lead, and give every team its own view of the responses. Save a view in the responses table for each team, filtered by role, and give the lead access with roles and per-member permissions. On the day, a lead can open the view on a phone to see who's due and mark people as arrived with the status field. For check-in at a gate, kiosk mode turns a tablet into a sign-in station that resets after each volunteer.</p>
{table(["Event size", "How to set it up"], [
    ("<b>Under 20 volunteers</b>", "One form, a few roles, a shared sheet for the rota"),
    ("<b>20 to 100 volunteers</b>", "Roles with per-option shift limits, team leads with filtered views, reminder emails"),
    ("<b>Over 100 volunteers</b>", "Separate forms per team or day, check-in with kiosk mode, a follow-up survey for every team"),
], hl=-1)}
<h2>Look after volunteer data</h2>
<p>Volunteer forms collect phone numbers, emergency contacts and sometimes health or age details. Ask only what you need, say why you need it, and keep it for as long as the event or programme lasts. Haikuform's roles and permissions let you give team leads access to their own volunteers without seeing everything, and data retention on Business deletes old responses automatically. For volunteer roles with children or vulnerable adults, follow your own safeguarding rules for checks and references, which usually happen outside the sign-up form.</p>
<h2>Thank volunteers and ask how it went</h2>
<p>After the event, send a thank-you and a short feedback survey. Ask what went well, what was confusing and whether they'd volunteer again. The answers help you plan the next event, and people who say yes become your first list for next time. Our <a href="/templates/events/post-event-feedback-survey">post-event feedback survey</a> is a good starting point.</p>
<h2>Mistakes to avoid</h2>
{ul(["<b>Long applications for short shifts.</b> Ask only what you need for the day.",
     "<b>No shift limits.</b> You'll get ten people for the morning and nobody for the afternoon.",
     "<b>Vague roles.</b> Describe each one so people pick what suits them.",
     "<b>No confirmation.</b> People forget what they signed up for.",
     "<b>No emergency contact</b> for events where people work outdoors or lift heavy things."])}'''
    faq = [("What should a volunteer sign-up form include?", "Name, contact details, the roles and shifts people want, relevant skills, an emergency contact, and any role-specific questions such as age or certifications. Add T-shirt size and dietary needs if you provide them."),
           ("How do I stop too many people signing up for one shift?", "Set a per-option limit on each shift. When a shift is full, it closes on the form automatically."),
           ("Can volunteers choose more than one shift?", "Yes. Use checkboxes for shifts, with a per-option limit on each shift. If you want to cap how many shifts one person takes, say so in the question and check the rota before the event."),
           ("Is the volunteer sign-up template free?", "Yes. It works on Haikuform's Free plan, which has unlimited forms, logic and email notifications."),
           ("Can I send volunteers a reminder?", "Yes. Put the details in the confirmation email, then export the rota a few days before the event and send a reminder from your email tool.")]
    schema = [{"@type": "ItemList", "name": "Volunteer form templates", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n} for i, n in enumerate(["Event volunteer sign-up", "Nonprofit volunteer application", "Volunteer meeting poll", "Mentor sign-up", "Fun run registration", "Post-event feedback survey"])]}]
    xpage("/volunteer-sign-up-form", ("Templates", "/templates"), "Volunteer sign-up form template: free, with shift limits | Haikuform",
          "A free volunteer sign-up form template with roles, shift limits, emergency contacts and automatic confirmations. What to ask and how to fill every shift.",
          "Volunteer sign-up form template", "A free volunteer sign-up form that lets people pick a role and shift in a few taps, closes shifts when they're full and confirms every volunteer automatically.",
          "A volunteer sign-up form should ask for the roles and shifts people want, their name and contact details, an emergency contact and any role-specific checks. Cap each shift with per-option limits, send a confirmation with the time and place, and remind volunteers a few days before.",
          body, faq, "Templates", related=["/enquiry-form-template", "/360-feedback-form", ("/industries/nonprofits", "Haikuform for nonprofits", "Donations, volunteers and programme forms."), ("/templates/events", "Event templates", "Registration, RSVP and feedback forms for events.")], schema=schema)
