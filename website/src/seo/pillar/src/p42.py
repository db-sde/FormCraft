from alt import *

def build():
    quiz = scene_phone_custom([
        q(1, "Which planet has the most moons?", opts("Jupiter", "Saturn", "Uranus", pick=1)),
        q(2, "Time left: 0:18. Who painted the Mona Lisa?", opts("Michelangelo", "Leonardo da Vinci", "Raphael", pick=1)),
        q(3, "How many bones are in the adult human body?", opts("186", "206", "226", pick=1)),
        done("You scored 3 of 3", "You're on the leaderboard. Review your answers or get your certificate."),
    ], "A timed trivia quiz on a phone that scores answers and shows a leaderboard place", "A timed quiz in Haikuform: scoring, answer review, a leaderboard place and a certificate.")

    pers = scene_phone_custom([
        q(1, "Pick your ideal weekend", opts("A long hike", "A new café", "A good book", pick=0)),
        q(2, "How do you choose a gift?", opts("Something useful", "Something fun", "Something personal", pick=2)),
        done("You're The Explorer", "Here's the plan that suits you, and a 10% code by email."),
    ], "A personality quiz on a phone that gives a named result", "An outcome quiz: answers point to a result, and the result can recommend a product.")

    cmp = hl(table(["Tool", "Free plan", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "$15 a month yearly", "Quizzes plus forms, surveys and payments"),
        ("Google Forms", "Free", "Free", "Classroom quizzes"),
        ("Microsoft Forms", "Free", "Included in 365", "Schools on Microsoft 365"),
        ("Typeform", "10 a month", "$28 a month yearly", "Polished short quizzes"),
        ("Jotform", "5 forms, 100 a month", "$34 a month yearly", "Quizzes alongside many form types"),
        ("FlexiQuiz", "Check site", "$17 a month", "Online tests and training"),
        ("ProProfs Quiz Maker", "12 questions", "$19.99 a month (listing)", "Teachers and trainers"),
        ("Riddle", "None listed", "$59 a month (listing)", "Publishers and media"),
        ("Interact", "100 leads, 5 quizzes", "$27 a month yearly", "Personality quiz funnels"),
        ("Outgrow", "Forms and surveys only", "$14 a month yearly", "Calculators and assessments"),
        ("involve.me", "50 a month, 1 funnel", "$29 a month yearly", "Quiz and calculator funnels"),
        ("ScoreApp", "1 scorecard, 10 a month", "$30 a month yearly", "Scorecards for coaches"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}. 'Listing' means the figure is from a Capterra listing because the vendor's page didn't show it."))

    bars = scene_bars("Responses or leads included free each month", [
        ("Haikuform (fair use)", 5000, "5,000", True), ("Interact", 100, "100 leads", False), ("involve.me", 50, "50", False),
        ("Typeform", 10, "10", False), ("ScoreApp", 10, "10", False)],
        "Bar chart of free monthly allowances: Haikuform 5,000 fair use, Interact 100 leads, involve.me 50, Typeform 10, ScoreApp 10",
        note=f"Checked {C}. Google Forms and Microsoft Forms are free with their own limits.")

    tools = "".join([
     hk(1, "Best all-round free quiz maker", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Quiz tools", "Timers, certificates, leaderboards"), ("Outcomes", "Scored and personality")],
      ["Timers, certificates, leaderboards and answer review on the free plan", "Scored quizzes and personality outcomes with logic", "Payments, bookings and lead capture in the same tool", "More than 60 ready quiz templates, from trivia to product finders"],
      ["No proctoring or webcam monitoring", "Not a live game-show quiz for classrooms", "Zapier and Make come after launch"],
      "you want trivia, tests, personality and lead quizzes in one tool with a generous free plan.", HK_ABOUT, link="/quiz-maker"),
     card(2, "Google Forms", best="Best free quiz maker for classrooms", verdict="you teach with Google Classroom and need simple self-marking quizzes."),
     card(3, "Microsoft Forms", best="Best for Microsoft 365 schools", verdict="your school runs on Teams and you want quick self-marking quizzes."),
     card(4, "FlexiQuiz"), card(5, "ProProfs Quiz Maker"), card(6, "Interact"), card(7, "Typeform", best="Best for polished short quizzes"),
     card(8, "Riddle"), card(9, "involve.me"), card(10, "Outgrow"), card(11, "Jotform", best="Best for quizzes alongside other forms"),
     card(12, "ScoreApp"),
    ])

    body = f'''
<h2>Which quiz maker should you choose?</h2>
<p>The right quiz maker depends on what the quiz is for. Most tools are built for one job: classroom tests, staff training, viral content, or lead generation. Start with your goal:</p>
{table(["Your goal", "Look at", "Why"], [
  ("A free quiz for a class", "Google Forms, Microsoft Forms, Haikuform", "Self-marking and free"),
  ("Timed tests with certificates", "Haikuform, FlexiQuiz, ProProfs", "Timers, scoring and certificates"),
  ("Staff training and compliance", "FlexiQuiz, ProProfs", "Training focus and reporting"),
  ("Personality quiz to grow an email list", "Haikuform, Interact", "Outcomes and lead capture"),
  ("Product recommendation quiz", "Haikuform, involve.me, Outgrow", "Outcomes with product suggestions"),
  ("Scorecard for coaches or consultants", "ScoreApp, Haikuform", "Scored results and follow-up"),
  ("Quizzes on a news or media site", "Riddle", "Built for publishers"),
], hl=-1, caption="Our suggestions by goal.")}
{figure(bars)}

<h2>The best online quiz makers compared</h2>
{cmp}

<h2>How we chose these tools</h2>
<p>We started with the tools that rank when people search for an online quiz maker, then added the ones teachers, trainers and marketers ask us about most. For each one we read its own pricing and help pages, checked {C}. Where a vendor's page didn't show prices, we used a Capterra listing and say so. We judged each tool on:</p>
{ol(["<b>Quiz types:</b> scored tests, trivia, personality and outcome quizzes, assessments.",
     "<b>Quiz features:</b> timers, answer review, certificates, leaderboards, question order.",
     "<b>Lead capture and follow-up</b> for marketing quizzes.",
     "<b>Free plan and price</b> for a typical user.",
     "<b>Design and phone experience.</b>"])}
<p>Haikuform is our own product. We've listed it, said plainly what it doesn't do, and kept every other tool's figures to what its own pages say.</p>

<h2>The best online quiz makers in detail</h2>
{tools}

<p>If you make lead quizzes with Interact today, our guide to <a href="/guides/interact-alternatives">Interact alternatives</a> compares tools that don't charge by the lead.</p>

<h2>The four kinds of online quiz</h2>
<h3>Scored tests and trivia</h3>
<p>Each question has a right answer and points. The quiz adds up the score and can show it at the end, with the correct answers. Use this for classroom tests, training checks, pub quizzes and fun trivia. Timers, answer review and certificates matter here.</p>
{figure(quiz)}
<h3>Personality and outcome quizzes</h3>
<p>There are no right answers. Each answer points towards one or more outcomes, and the quiz shows the outcome with the most points, such as "You're The Explorer". Marketers use these to recommend products and grow email lists.</p>
{figure(pers)}
<h3>Assessments and scorecards</h3>
<p>A scored quiz about the person or their business, such as "How ready is your marketing?" The score places them in a band, with advice for each band. Coaches, consultants and agencies use these to start sales conversations.</p>
<h3>Live quizzes</h3>
<p>A host shows questions on a screen and players answer on their phones in real time. These game-show tools are a separate category from the quiz makers on this page. Most of the tools here are self-paced: people take the quiz whenever they open the link.</p>

<h2>Quiz features compared</h2>
{table(["Feature", "Haikuform", "Google Forms", "FlexiQuiz", "Interact"], [
  ("Scored quizzes", "Yes", "Yes", "Yes", "Yes"),
  ("Personality outcomes", "Yes", "No", "Check plan", "Yes"),
  ("Timers", "Yes", "No", "Yes", "Check plan"),
  ("Answer review", "Yes", "Yes", "Check plan", "Check plan"),
  ("Certificates", "Yes", "No", "Yes", "No"),
  ("Leaderboards", "Yes", "No", "Check plan", "No"),
  ("Lead capture", "Yes", "Email collection", "Check plan", "Yes"),
  ("Payments", "Yes, every plan", "No", "Check plan", "No"),
  ("Free plan", "Fair use 5,000 a month", "Free", "Check site", "100 leads a month"),
], hl=1, caption=f"From each company's pages, checked {C}. 'Check plan' means the pages we read didn't make it clear.")}

<h2>How to make an online quiz in Haikuform</h2>
{ol(["<b>Pick a template</b>, such as <a href='/templates/trivia-quizzes/general-knowledge-trivia-quiz'>general knowledge trivia</a>, <a href='/templates/personality-quizzes/career-path-quiz'>career path</a> or <a href='/templates/personality-quizzes/which-product-is-right-for-you-quiz'>which product is right for you</a>, or start blank.",
     "<b>Choose the type:</b> scored, or outcomes for a personality quiz.",
     "<b>Write your questions</b> and mark the right answers, or link each answer to an outcome.",
     "<b>Add a timer</b> for the whole quiz or per question if you want one.",
     "<b>Set the ending:</b> show the score, let people review answers, show their leaderboard place or send a certificate.",
     "<b>Ask for an email</b> before the result if you're growing a list, and connect Mailchimp or HubSpot from Starter.",
     "<b>Brand it</b> with your colours and fonts; remove the badge and use your own domain from Starter.",
     "<b>Test it on a phone,</b> then share the link or embed it on your site."])}
<p>See the full <a href="/quiz-maker">Haikuform quiz maker</a> page for every quiz feature.</p>

<h2>Writing good quiz questions</h2>
<p>The tool matters less than the questions. A few rules make any quiz better:</p>
{table(["Rule", "Weak", "Better"], [
  ("Ask one thing", "Which city is the capital and largest city of Australia?", "Which city is the capital of Australia?"),
  ("Make wrong answers believable", "Canberra, Banana, Mars", "Canberra, Sydney, Melbourne"),
  ("Avoid trick wording", "Which is NOT a planet that isn't a gas giant?", "Which planet is a gas giant?"),
  ("Keep answers a similar length", "One long right answer among short ones", "All options about the same length"),
  ("For personality quizzes, no right answer", "Which is the best way to spend a weekend?", "Pick your ideal weekend"),
], hl=-1, caption="Quiz question examples.")}
<p>For a test, write two or three questions for each thing you want to check, so one confusing question doesn't decide the result. For a personality quiz, make sure every outcome gets a fair share of answers, or most people will land on the same result.</p>

<h2>Understanding your quiz results</h2>
<p>A quiz tells you more than a score. Look at which questions most people get wrong, which may mean the teaching or the question needs work, and where people stop, which often points to a question that's too long or too personal. For marketing quizzes, compare how many people start, finish and give an email, and which outcome leads to the most sales. Haikuform shows charts for every question and sends results to Google Sheets on every plan, and Pro adds cross-tabs and A/B tests so you can compare two versions of a quiz title or result page.</p>

<h2>Quiz makers for teachers</h2>
<p>Teachers usually want free, self-marking quizzes that students can take on any device. Google Forms and Microsoft Forms are the obvious picks if your school already uses Google Classroom or Microsoft Teams. Look further when you want timers, certificates, leaderboards to motivate a class, or quizzes that don't need students to sign in. Haikuform's free plan includes all of those, and there are ready quizzes such as <a href="/templates/education/english-grammar-quiz">English grammar</a>, <a href="/templates/education/times-tables-quiz-for-kids">times tables for kids</a> and <a href="/templates/education/coding-basics-quiz">coding basics</a>. ProProfs offers a teacher plan listed at $4 a month.</p>
{callout("For younger students", "Collect as little personal information as possible. A first name or a class code is usually enough, and many schools have rules about which tools teachers may use.")}

<h2>Quiz makers for training and HR</h2>
<p>Training quizzes check that staff understood a course or policy. Look for scoring with a pass mark, certificates, timers, a record of who passed, and exports for your records. FlexiQuiz and ProProfs are built for this, with question banks and training features. Haikuform covers scored quizzes with timers, pass messages and certificates, and sends results to Google Sheets on every plan. If you need proctoring, such as webcam monitoring, choose a specialist testing tool.</p>

<p>Opinion Stage is another tool for marketing quizzes and polls. Our guide to <a href="/guides/opinion-stage-alternatives">Opinion Stage alternatives</a> compares it with tools that cost less.</p>

<p>For contests and giveaways rather than quizzes, see our guide to <a href="/guides/woorise-alternatives">Woorise alternatives</a>.</p>

<h2>Quiz makers for marketing and lead generation</h2>
<p>A quiz is one of the most engaging ways to collect leads, because people want their result. The key features are outcome logic, an email step before the result, product recommendations on the result page, and a link to your email or CRM tool.</p>
{ul(["<b>Interact</b> is built for this and has many marketing templates, priced by leads.",
     "<b>involve.me and Outgrow</b> add calculators and funnels alongside quizzes.",
     "<b>ScoreApp</b> focuses on scorecards for coaches and consultants.",
     "<b>Haikuform</b> includes outcome quizzes on the free plan, with fair use of 5,000 responses a month, and connects to HubSpot, Mailchimp and Notion from Starter."])}
<p>Our <a href="{BASE}/lead-generation-form-examples">lead generation form examples</a> and <a href="{BASE}/scoreapp-alternatives">ScoreApp alternatives</a> guides go deeper. Templates such as the <a href="/templates/lead-generation/marketing-readiness-assessment-quiz">marketing readiness assessment</a> and <a href="/templates/lead-generation/mattress-finder-quiz">mattress finder</a> are ready to edit.</p>

<h2>Sharing a quiz</h2>
<p>Most quizzes are shared in one of four ways: a link in an email, a social post or a learning platform; an embed on a web page or blog post; a pop-up that appears on your site; or a QR code on a poster or slide. Embeds work well for content marketing because the quiz sits inside the article people are already reading. For classroom quizzes, a short link posted in Google Classroom or Microsoft Teams is usually simplest.</p>
{figure(scene_site_embed("popup", cap="A quiz opening as a pop-up on a website.", head="Which plan fits your team? Find out in 60 seconds.", q1="How many people are on your team?", o=("Just me", "2 to 10", "11 or more")))}

<h2>What a year costs</h2>
{hl(table(["Tool", "Plan", "Cost for a year"], [
  ("<b>Haikuform</b>", "Free", "$0"),
  ("<b>Haikuform</b>", "Starter", "$180"),
  ("FlexiQuiz", "Essentials", "$204 at the monthly price"),
  ("ProProfs Quiz Maker", "Business", "About $240 (listing)"),
  ("Interact", "Lite", "$324"),
  ("Typeform", "Basic", "$336"),
  ("involve.me", "Start", "$348"),
  ("ScoreApp", "Starter", "$360"),
  ("Riddle", "Essential", "$708 (listing)"),
], hl=-1, caption=f"Calculated from each pricing page or listing, checked {C}. Taxes not included."))}

<h2>Questions to ask before you pay for a quiz maker</h2>
{ol(["<b>How is it priced?</b> By response, by lead, by quiz or by user. A tool priced by lead gets more expensive as your quiz succeeds.",
     "<b>What happens when you reach the limit?</b> Some tools stop collecting; others charge for extra responses.",
     "<b>Can people take the quiz without signing in?</b> Sign-ins cut completion sharply.",
     "<b>Does it look right on a phone?</b> Take the quiz yourself on a small screen.",
     "<b>Where do results go?</b> Check the email, CRM or spreadsheet links you need are on the plan you'll buy.",
     "<b>Can you remove the vendor's branding?</b> Often only on paid plans.",
     "<b>Where is the data stored,</b> and does that suit your school or company rules?"])}
<p>Write your answers next to the price of each plan. The cheapest tool on paper is often not the cheapest once you add the features and volume you actually need.</p>

<h2>Tips for a quiz people finish</h2>
{ul(["<b>Keep it short:</b> 5 to 10 questions for a marketing quiz, more for a test.",
     "<b>Write a title people want to click,</b> such as 'Which plan fits your team?' rather than 'Product quiz'.",
     "<b>Show progress</b> so people know how far they've got.",
     "<b>Use images</b> on answers where they help.",
     "<b>Make the result worth it:</b> a clear outcome, a useful tip and a next step.",
     "<b>Ask for an email only when you'll use it,</b> and say what you'll send.",
     "<b>Test on a phone,</b> where most people will take it."])}

<h2>Mistakes to avoid</h2>
{ul(["<b>Choosing a test tool for a marketing quiz,</b> or the other way round.",
     "<b>Paying by lead before you know your volume,</b> which can make a successful quiz expensive.",
     "<b>Asking for too much before the result,</b> which makes people leave.",
     "<b>Unclear right answers</b> in trivia, which leads to complaints.",
     "<b>Forgetting accessibility:</b> describe images in words and don't rely on colour alone."])}

<h2>Our verdict</h2>
<p>For most people, Haikuform is the best all-round online quiz maker: scored, timed and personality quizzes with certificates, leaderboards and answer review on a free plan with fair use of 5,000 responses a month, plus payments and lead capture in the same tool. Teachers on Google or Microsoft can start with the tools they already have. FlexiQuiz and ProProfs suit formal training, Interact and involve.me suit marketing funnels, ScoreApp suits coaches, and Riddle suits publishers.</p>
'''
    faq = [
     ("What is the best free online quiz maker?", "Haikuform's free plan includes scored and personality quizzes, timers, certificates, leaderboards and answer review, with fair use of 5,000 responses a month. Google Forms and Microsoft Forms are free for simple classroom quizzes."),
     ("Can I make a timed quiz online for free?", "Yes. Haikuform includes timers on its free plan. Google Forms has no built-in timer."),
     ("Which quiz maker is best for lead generation?", "Interact is built for lead quizzes and priced by leads. Haikuform includes outcome quizzes with email capture on its free plan and connects to HubSpot and Mailchimp from Starter."),
     ("Can a quiz give a certificate?", "Yes. Haikuform, FlexiQuiz and ProProfs can issue certificates when someone passes."),
     ("How do I make a personality quiz?", "Choose outcome scoring, create your results, link each answer to one or more results, then add an email step and a result page with a next step."),
     ("Is Google Forms good for quizzes?", "Yes, for simple self-marking classroom quizzes. It has no timers, certificates, leaderboards or personality outcomes."),
    ]
    pillar("online-quiz-makers", "12 best online quiz makers in 2026 (free and paid) | Haikuform",
      "The best online quiz makers for teachers, trainers and marketers, compared on quiz features, free plans and price, checked December 2026.",
      "The best online quiz makers in 2026", "From classroom tests to personality quizzes that grow your email list, here's which quiz maker fits each job, and what each costs.",
      "The best all-round online quiz maker is Haikuform: scored, timed and personality quizzes with certificates, leaderboards and answer review on a free plan with fair use of 5,000 responses a month. Google Forms and Microsoft Forms suit simple classroom quizzes, FlexiQuiz and ProProfs suit staff training, Interact and involve.me suit marketing quizzes, ScoreApp suits coaches and Riddle suits publishers.",
      body, faq, kind="Comparison", items=["Haikuform", "Google Forms", "Microsoft Forms", "FlexiQuiz", "ProProfs Quiz Maker", "Interact", "Typeform", "Riddle", "involve.me", "Outgrow", "Jotform", "ScoreApp"],
      related=("scoreapp-alternatives", "lead-generation-form-examples", "conversational-forms", "google-forms-vs-microsoft-forms"),
      lede_scene=figure(quiz))
