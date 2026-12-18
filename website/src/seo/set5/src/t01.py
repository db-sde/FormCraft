from vcommon import *

def build():
    yp = table(["Youform plan", "Billed yearly", "Billed monthly", "What it adds"], [
        ("Free", "$0", "$0", "Unlimited forms and responses, logic, calculations, signatures, 10 MB uploads, 25 video or audio answers a month, 1 user"),
        ("Pro", "$20 a month ($240 a year)", "$29 a month", "Branding off, Stripe payments, custom domain, partial submissions, drop-off, redirects, multi-language, 3 members"),
        ("Business", "$60 a month ($720 a year)", "$89 a month", "Email codes, SMS checks through your own Twilio account, activity log, 5 members; extra seats $10"),
    ], hl=-1, caption=f"From Youform's pricing page, checked {C}.")

    pay = scene_phone_custom([
        q(1, "Which class are you booking?", opts("Saturday pottery, 10 am", "Sunday wheel basics", pick=0)),
        q(2, "How many places?", opts("1", "2", "3", pick=1)),
        q(3, "Pay your deposit", '<div class="field">Card ending 4242 · $40.00</div>'),
        done("You're booked", "A receipt and the class details are on their way."),
    ], "A class booking form on a phone that takes a card deposit in the last step",
       cap="A class booking that takes a deposit. On Youform, Stripe needs Pro; on Haikuform, Tally and Fillout you can take the payment on a free plan.")

    cost = scene_bars("First year for payments plus no badge", [
        ("Haikuform Starter", 180, "$180", True), ("Fillout Pro", 480, "$480", False),
        ("Youform Pro", 240, "$240", False), ("Tally Pro (monthly)", 288, "$288", False), ("Typeform Plus", 672, "$672", False)],
        "Bar chart of a year's cost for a plan that takes payments without the builder's badge: Haikuform Starter $180, Fillout Pro $480, Youform Pro $240, Tally Pro $288 on monthly billing, Typeform Plus $672",
        note=f"List prices checked {C}. Tally Pro is $24 a month billed monthly; yearly billing takes two months off.")

    cmp = hl(table(["Tool", "Free responses", "Payments on free", "Badge removal from", "Open source"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "Yes, 0% fee", "$15 a month yearly", "No"),
        ("Tally", "Unlimited, fair use", "Yes", "$24 a month monthly", "No"),
        ("Fillout", "1,000 a month", "Yes", "$40 a month yearly", "No"),
        ("OpnForm", "Unlimited", "Check plan page", "$25 a month yearly", "Yes"),
        ("HeyForm", "No hosted free plan", "Basic, 3% fee", "$24 a month yearly", "Yes"),
        ("Typeform", "10 a month", "Paid plans", "$56 a month yearly", "No"),
    ], hl=-1, caption=f"From each company's own pricing page, checked {C}."))

    tools = "".join([
     hk(1, "Best Youform alternative if you sell or book through forms", [("Free plan", "Fair use 5,000 a month"), ("Payments", "Free, 0% Haikuform fee"), ("Badge off", "$15 a month yearly"), ("Seats", "1 free, 3 on Starter")],
      ["Stripe, Razorpay and PayPal on the free plan", "Bookings with time slots on the free plan", "One question at a time or a classic page, per form", "Drop-off for each question in the results"],
      ["Fair use cap where Youform has none", "Unfinished responses need Starter", "Video answers are capped by storage, not by count"],
      "you want to take money or bookings without paying for a plan first.",
      "Youform's free plan is about collecting answers. Haikuform's free plan is also about getting paid: Stripe, Razorpay and PayPal, coupons, deposits and booking slots work before you upgrade, and Haikuform takes no cut. Starter at $180 a year removes the badge and adds a custom domain and three seats, which is less than Youform Pro."),
     card(2, "Tally", about="Tally is the closest match to Youform on generosity: unlimited forms and submissions within fair use, logic, calculations and payments, all free. It builds by typing, like a document, rather than with Youform's card editor, and its Pro plan adds unlimited team members where Youform Pro stops at three.",
          verdict="you want Youform's free generosity plus payments, and a team that grows past three people."),
     card(3, "Fillout", about="Fillout gives you 1,000 responses a month free, but with unlimited file uploads (20 MB each), payments, PDFs and scheduling on that free plan. If Youform's 10 MB upload cap is what hurts, Fillout is the fix, though its badge stays until Pro at $40 a month billed yearly.",
          verdict="your forms collect big files or need PDFs and your volume is under 1,000 a month."),
     card(4, "OpnForm", about="OpnForm is open source, so you can start on its hosted free plan and move to your own server later. The hosted free plan allows unlimited submissions with branding, and Pro at $25 a month billed yearly removes it and raises uploads to 50 MB.",
          verdict="you like Youform's simplicity but want the option to host forms yourself."),
     card(5, "HeyForm", about="HeyForm looks and feels the most like Youform: one question per screen, keyboard shortcuts and clean themes. It's open source and free to self-host, but the hosted version has no free plan, and Basic takes 3% of payments.",
          verdict="you'll host it yourself, or you'll pay for hosting and want Youform's style."),
     card(6, "Typeform", about="Youform began as a lighter take on Typeform, so moving 'up' to Typeform buys the original's polish and its analytics. It costs much more: 10 responses a month free, and branding removal on Plus at $56 a month billed yearly.",
          verdict="a brand team wants Typeform's design and the budget is there."),
    ])

    body = f'''
<h2>Why Youform users start looking</h2>
<p>Youform's pitch is simple and honest: a Typeform-style builder with unlimited forms and responses on the free plan. For surveys, contact forms and sign-ups, that's hard to beat, and most people who leave it aren't unhappy with it. They leave because a form started doing a new job. These are the usual triggers:</p>
{ul(["<b>You need to take a payment.</b> Stripe is a Pro feature on Youform, so a class booking or a paid application means $20 to $29 a month before the first sale.",
     "<b>The badge has to go.</b> Branding removal and a custom domain also sit on Pro.",
     "<b>You want to see who quit halfway.</b> Partial submissions and drop-off are Pro features too.",
     "<b>A fourth person joins.</b> Pro includes three members and Business five; each extra seat on Business is $10.",
     "<b>Files are bigger than 10 MB.</b> That's the free upload cap per file, which rules out most video and many scanned documents."])}
<p>So the question is rarely "what's better than Youform?" It's "which builder includes the one thing I now need without a jump in price?" The answer depends on which of those five triggers you hit.</p>
{figure(cost)}

<h2>Youform plans and what each unlocks</h2>
{yp}
<p>Youform's yearly Pro price of $240 is fair for what it adds. The catch is that payments, branding and drop-off come as a bundle, so you pay for all three even if you only need one. The builders below split those features differently, and three of them include payments on the free plan.</p>

<h2>Youform alternatives at a glance</h2>
{cmp}
<p>We read each company's pricing and help pages on {C}. We picked tools a Youform user would actually consider: one-question-at-a-time builders with generous free plans, plus two open-source options for people who chose Youform because it felt independent. Haikuform is our product, and its card says where it falls short.</p>

<h2>The six alternatives in detail</h2>
{tools}

<h2>Match the alternative to the trigger</h2>
{table(["What changed", "Best move", "Cost to fix it"], [
  ("You need card payments", "Haikuform or Tally", "Free"),
  ("You need bookings with time slots", "Haikuform", "Free"),
  ("Files over 10 MB", "Fillout (20 MB, unlimited count)", "Free"),
  ("Badge and custom domain", "Haikuform Starter", "$180 a year"),
  ("More than 3 teammates", "Tally Pro (unlimited members)", "$24 a month monthly"),
  ("You want to self-host", "OpnForm's community edition or HeyForm", "Free plus your server"),
], hl=-1, caption=f"Prices checked {C}.")}
<p>If two triggers hit at once, say payments and a fourth teammate, add up the plans rather than reading the headline price. Haikuform Starter covers payments, the badge and three seats for $180 a year; a fourth seat means Pro. Tally Pro covers payments, the badge and unlimited members for $24 a month billed monthly. Youform Pro covers payments, the badge and three members for $240 a year.</p>

<h2>Video and audio answers</h2>
<p>One thing Youform does that most rivals don't is take video and audio answers on the free plan, 25 a month. If you run video testimonials or spoken interview screens, check this row carefully. Haikuform has video and audio answer questions on every plan, limited by storage (1 GB free) and the 10 MB file cap on Free rather than by a monthly count. Tally and Fillout handle recordings as file uploads, which is clumsier for the person answering.</p>

<h2>Moving from Youform</h2>
<p>Youform exports responses as CSV, so your history comes with you. Forms have to be rebuilt, which usually takes ten to twenty minutes each for a simple form. Three things are worth checking before you switch:</p>
{ol(["<b>Hidden fields and URL parameters.</b> If your ads or emails pass a source into the form, recreate the same field names so reports keep working.",
     "<b>Webhooks and Sheets.</b> Youform sends to Sheets, Slack and webhooks on the free plan; point each one at the new form and send a test answer.",
     "<b>Embedded forms.</b> Replace the embed code on every page. A search of your site for the old form address finds the ones people forget."])}
<p>The wider checklist, including testing on phones, is in our <a href="/guides/best-online-form-builders#how-to-switch-form-builders">switching guide</a>.</p>

<h2>When Youform is still the right choice</h2>
<p>Stay on Youform's free plan if you collect plain answers with no payments, keep the badge and work alone. Unlimited responses with logic and signatures, free, is a genuinely good deal, and none of the alternatives beats it for that exact job. Stay on Youform Pro if you need its SMS and email verification later, since Business adds both and few builders at this price do. The reason to move is a specific missing feature, not a general sense that something bigger must be better.</p>

<h2>Our verdict</h2>
<p>For most Youform users the pressure point is payments. Haikuform takes payments and bookings on its free plan with no fee and removes its badge for $15 a month billed yearly. Tally is the pick if a growing team matters more than bookings, Fillout if files are large, and OpnForm or HeyForm if open source is the point. Typeform only makes sense if design budget isn't a concern.</p>
'''
    faq = [
     ("What is the best Youform alternative?", "For most people it's Haikuform, because payments and bookings are on its free plan and the badge comes off for $15 a month billed yearly. Tally suits growing teams, and Fillout suits large file uploads."),
     ("Is Youform really free?", f"Yes. Its free plan has unlimited forms and responses, logic, calculations and signatures. Payments, branding removal, partial submissions and drop-off need Pro, checked {C}."),
     ("How much is Youform Pro?", "$20 a month billed yearly ($240 a year) or $29 billed monthly. Business is $60 yearly or $89 monthly."),
     ("Can Youform take payments on the free plan?", "No. Stripe payments are a Pro feature. Haikuform, Tally and Fillout take payments on their free plans."),
     ("Which Youform alternative is open source?", "OpnForm and HeyForm. Both can be hosted on your own server for free; OpnForm also has a hosted free plan."),
     ("What's the upload limit on Youform's free plan?", "10 MB per file. Fillout's free plan allows 20 MB per file with no cap on the number of uploads."),
     ("Can I move my Youform responses?", "Yes. Export them as CSV from Youform, then rebuild the form in the new tool and import or keep the file as your archive."),
     ("Does Haikuform have unlimited responses like Youform?", "Its free plan has fair use of 5,000 responses a month. Over that, answers are still saved, and Haikuform may suggest a plan."),
    ]
    alt_page("youform-alternatives", "6 best Youform alternatives in 2026 (payments on free plans) | Haikuform",
      "Youform alternatives compared on free plans, payments, badge removal, uploads and seats: Haikuform, Tally, Fillout, OpnForm, HeyForm and Typeform, checked December 2026.",
      "The best Youform alternatives in 2026", "Youform's free plan is generous. These builders win when you need payments, bigger files or more teammates.",
      "The best Youform alternative for most people is Haikuform, which takes payments and bookings on its free plan with no fee and removes its badge for $15 a month billed yearly. Tally is best for growing teams, Fillout for large files, and OpnForm or HeyForm if you want open source. On Youform, payments, branding removal and drop-off need Pro at $20 a month billed yearly.",
      body, faq, items=["Haikuform", "Tally", "Fillout", "OpnForm", "HeyForm", "Typeform"],
      related=("tally-alternatives", "fillout-alternatives", "typeform-alternatives", "best-free-form-builders"),
      lede_scene=figure(pay))
