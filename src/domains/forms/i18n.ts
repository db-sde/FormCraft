import type { FormSchemaV1 } from "./schema/v1";
import { withTextAt } from "./translation-paths";

/**
 * Multilingual forms (PRD P2.21). Two parts:
 * 1. The form's own text in other languages — `schema.translations`,
 *    keyed by the same stable question / option / ending ids, so every
 *    language shares one response schema and one set of analytics.
 *    `translateSchema` lays a language over the form; anything not
 *    translated falls back to the default language's text.
 * 2. Haikuform's own interface words (OK, Back, Submit…) — `uiStrings`.
 */

export const LANGUAGES = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  it: "Italiano",
  nl: "Nederlands",
  hi: "हिन्दी",
  ja: "日本語",
  zh: "中文",
  ar: "العربية",
  // P2 spec 10.
  mr: "मराठी",
  gu: "ગુજરાતી",
  bn: "বাংলা",
  ta: "தமிழ்",
  te: "తెలుగు",
  kn: "ಕನ್ನಡ",
  ml: "മലയാളം",
  pa: "ਪੰਜਾਬੀ",
  ur: "اردو",
  he: "עברית",
} as const;
export type LanguageCode = keyof typeof LANGUAGES;
export const LANGUAGE_CODES = Object.keys(LANGUAGES) as LanguageCode[];
export const RTL_LANGUAGES = new Set<LanguageCode>(["ar", "ur", "he"]);

/** Each language's name in English, for the builder ("मराठी · Marathi"). */
export const LANGUAGE_ENGLISH_NAMES: Record<LanguageCode, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  nl: "Dutch",
  hi: "Hindi",
  ja: "Japanese",
  zh: "Chinese",
  ar: "Arabic",
  mr: "Marathi",
  gu: "Gujarati",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  ml: "Malayalam",
  pa: "Punjabi",
  ur: "Urdu",
  he: "Hebrew",
};

/** "मराठी · Marathi"; English alone for English. */
export function languageLabel(code: string): string {
  const native = LANGUAGES[code as LanguageCode];
  const english = LANGUAGE_ENGLISH_NAMES[code as LanguageCode];
  if (!native) return code;
  return native === english ? native : `${native} · ${english}`;
}

export type UiStrings = {
  ok: string;
  /** The classic layout's "next page" button. */
  next: string;
  submit: string;
  start: string;
  continue: string;
  back: string;
  pressEnter: string;
  newLine: string;
  typeAnswer: string;
  chooseMany: string;
  welcomeBack: string;
  /** Offered with "welcome back", to begin again (QA FC17-B05). */
  startOver: string;
  savedAsYouGo: string;
  detailsSaved: string;
  finishLater: string;
  language: string;
  followUp: string;
  followUpHint: string;
  thinking: string;
  skippedKnown: string;
  /** Next to a suggested default answer until it's touched (spec 15). */
  defaultTag: string;
  /** A required question left at its suggested default. */
  checkDefault: string;
  answerAgain: string;
  /** The review before submitting (F-60). */
  reviewAnswers: string;
  reviewTitle: string;
  reviewIntro: string;
  edit: string;
  notAnswered: string;
  backToReview: string;
  fileUploaded: string;
  signed: string;
  /** Read out after a required question's title (QA FC15-50). */
  required: string;
  /** Read out when a logic rule makes the question required (P1 spec 9). */
  nowRequired: string;
  /** Under an ending's title when it has no text of its own (P2-1). */
  responseSent: string;
  /** Video on a question (P1 spec 2): OK while Next waits for the end. */
  watchToContinue: string;
  videoWatched: string;
  /** Content blocks pushed the answer below the fold (P1 spec 13). */
  answerBelow: string;
  /** An ending's countdown (P1 spec 17); {host} and {n} are filled in. */
  takingYouTo: string;
  stayHere: string;
  showTranscript: string;
  /** Under the language picker (P2 spec 10). */
  answersStay: string;
};

const EN: UiStrings = {
  ok: "OK",
  next: "Next",
  submit: "Submit",
  start: "Start",
  continue: "Continue",
  back: "Back",
  pressEnter: "press Enter ↵",
  newLine: "Shift ⇧ + Enter ↵ for a new line",
  typeAnswer: "Type your answer here…",
  chooseMany: "Choose as many as you like",
  welcomeBack: "Welcome back. Picking up where you left off.",
  startOver: "Start over",
  savedAsYouGo: "Your answers are saved as you go.",
  detailsSaved: "Your details are saved when you continue, even if you don't finish.",
  finishLater: "Finish later",
  language: "Language",
  followUp: "One more question",
  followUpHint: "Optional. Leave it blank to skip.",
  thinking: "One moment…",
  skippedKnown: "We skipped what you've answered before.",
  defaultTag: "Default",
  checkDefault: "Check this answer and press OK",
  answerAgain: "Answer again",
  reviewAnswers: "Review answers",
  reviewTitle: "Check your answers",
  reviewIntro: "Nothing is sent until you submit. Change anything with Edit.",
  edit: "Edit",
  notAnswered: "Not answered",
  backToReview: "Back to review",
  fileUploaded: "File uploaded",
  signed: "Signed",
  required: "(required)",
  nowRequired: "This question is now required.",
  responseSent: "Your response has been sent.",
  watchToContinue: "Watch to continue",
  videoWatched: "Video watched. You can go on.",
  answerBelow: "Answer below",
  takingYouTo: "Taking you to {host} in {n}…",
  stayHere: "Stay here",
  showTranscript: "Show transcript",
  answersStay: "Your answers stay when you switch",
};

const UI: Partial<Record<LanguageCode, Partial<UiStrings>>> = {
  es: {
    answersStay: "Tus respuestas se conservan al cambiar",
    answerBelow: "Responde abajo",
    takingYouTo: "Te llevamos a {host} en {n}…",
    stayHere: "Quedarme aquí",
    watchToContinue: "Mira el vídeo para continuar",
    videoWatched: "Vídeo visto. Puedes continuar.",
    showTranscript: "Mostrar transcripción",
    responseSent: "Tu respuesta se ha enviado.",
    startOver: "Empezar de nuevo",
    required: "(obligatoria)",
    nowRequired: "Esta pregunta ahora es obligatoria.",
    reviewAnswers: "Revisar respuestas",
    reviewTitle: "Revisa tus respuestas",
    edit: "Editar",
    notAnswered: "Sin respuesta",
    backToReview: "Volver a la revisión",
    next: "Siguiente",
    ok: "Aceptar",
    submit: "Enviar",
    start: "Empezar",
    continue: "Continuar",
    back: "Atrás",
    pressEnter: "pulsa Intro ↵",
    newLine: "Mayús ⇧ + Intro ↵ para una nueva línea",
    typeAnswer: "Escribe tu respuesta aquí…",
    chooseMany: "Elige todas las que quieras",
    welcomeBack: "Bienvenido de nuevo. Seguimos donde lo dejaste.",
    savedAsYouGo: "Tus respuestas se guardan sobre la marcha.",
    detailsSaved: "Tus datos se guardan al continuar, aunque no termines.",
    finishLater: "Terminar más tarde",
    language: "Idioma",
  },
  fr: {
    answersStay: "Vos réponses restent si vous changez",
    answerBelow: "Répondez plus bas",
    takingYouTo: "Redirection vers {host} dans {n}…",
    stayHere: "Rester ici",
    watchToContinue: "Regardez pour continuer",
    videoWatched: "Vidéo regardée. Vous pouvez continuer.",
    showTranscript: "Afficher la transcription",
    responseSent: "Votre réponse a bien été envoyée.",
    startOver: "Recommencer",
    required: "(obligatoire)",
    nowRequired: "Cette question est maintenant obligatoire.",
    reviewAnswers: "Vérifier mes réponses",
    reviewTitle: "Vérifiez vos réponses",
    edit: "Modifier",
    notAnswered: "Sans réponse",
    backToReview: "Retour à la vérification",
    next: "Suivant",
    ok: "OK",
    submit: "Envoyer",
    start: "Commencer",
    continue: "Continuer",
    back: "Retour",
    pressEnter: "appuyez sur Entrée ↵",
    newLine: "Maj ⇧ + Entrée ↵ pour aller à la ligne",
    typeAnswer: "Saisissez votre réponse ici…",
    chooseMany: "Choisissez-en autant que vous voulez",
    welcomeBack: "Bon retour. On reprend là où vous en étiez.",
    savedAsYouGo: "Vos réponses sont enregistrées au fur et à mesure.",
    detailsSaved:
      "Vos coordonnées sont enregistrées quand vous continuez, même si vous ne terminez pas.",
    finishLater: "Terminer plus tard",
    language: "Langue",
  },
  de: {
    answersStay: "Deine Antworten bleiben beim Wechseln erhalten",
    answerBelow: "Antwort weiter unten",
    takingYouTo: "Weiter zu {host} in {n}…",
    stayHere: "Hier bleiben",
    watchToContinue: "Zum Fortfahren ansehen",
    videoWatched: "Video angesehen. Du kannst weitermachen.",
    showTranscript: "Transkript anzeigen",
    responseSent: "Deine Antwort wurde gesendet.",
    startOver: "Neu beginnen",
    required: "(Pflichtfeld)",
    nowRequired: "Diese Frage ist jetzt ein Pflichtfeld.",
    reviewAnswers: "Antworten prüfen",
    reviewTitle: "Prüfe deine Antworten",
    edit: "Bearbeiten",
    notAnswered: "Nicht beantwortet",
    backToReview: "Zurück zur Übersicht",
    next: "Weiter",
    ok: "OK",
    submit: "Absenden",
    start: "Starten",
    continue: "Weiter",
    back: "Zurück",
    pressEnter: "Eingabe drücken ↵",
    newLine: "Umschalt ⇧ + Eingabe ↵ für eine neue Zeile",
    typeAnswer: "Antwort hier eingeben…",
    chooseMany: "Wähle so viele, wie du möchtest",
    welcomeBack: "Willkommen zurück. Es geht dort weiter, wo du aufgehört hast.",
    savedAsYouGo: "Deine Antworten werden laufend gespeichert.",
    detailsSaved:
      "Deine Angaben werden beim Weitergehen gespeichert, auch wenn du nicht fertig wirst.",
    finishLater: "Später fertigstellen",
    language: "Sprache",
  },
  pt: {
    answersStay: "Suas respostas continuam ao trocar",
    answerBelow: "Responda abaixo",
    takingYouTo: "Levando você para {host} em {n}…",
    stayHere: "Ficar aqui",
    watchToContinue: "Assista para continuar",
    videoWatched: "Vídeo assistido. Você pode continuar.",
    showTranscript: "Mostrar transcrição",
    responseSent: "A sua resposta foi enviada.",
    startOver: "Recomeçar",
    required: "(obrigatória)",
    nowRequired: "Esta pergunta agora é obrigatória.",
    next: "Seguinte",
    ok: "OK",
    submit: "Enviar",
    start: "Começar",
    continue: "Continuar",
    back: "Voltar",
    pressEnter: "pressione Enter ↵",
    newLine: "Shift ⇧ + Enter ↵ para nova linha",
    typeAnswer: "Digite sua resposta aqui…",
    chooseMany: "Escolha quantas quiser",
    welcomeBack: "Bem-vindo de volta. Continuando de onde você parou.",
    savedAsYouGo: "Suas respostas são salvas enquanto você responde.",
    detailsSaved: "Seus dados são salvos ao continuar, mesmo que não termine.",
    finishLater: "Terminar depois",
    language: "Idioma",
  },
  it: {
    answersStay: "Le tue risposte restano quando cambi",
    answerBelow: "Rispondi qui sotto",
    takingYouTo: "Ti portiamo su {host} tra {n}…",
    stayHere: "Resta qui",
    watchToContinue: "Guarda per continuare",
    videoWatched: "Video guardato. Puoi proseguire.",
    showTranscript: "Mostra trascrizione",
    responseSent: "La tua risposta è stata inviata.",
    required: "(obbligatoria)",
    nowRequired: "Questa domanda ora è obbligatoria.",
    next: "Avanti",
    ok: "OK",
    submit: "Invia",
    start: "Inizia",
    continue: "Continua",
    back: "Indietro",
    pressEnter: "premi Invio ↵",
    typeAnswer: "Scrivi qui la tua risposta…",
    chooseMany: "Scegli tutte quelle che vuoi",
    savedAsYouGo: "Le tue risposte vengono salvate man mano.",
    finishLater: "Finisci più tardi",
    language: "Lingua",
  },
  nl: {
    answersStay: "Je antwoorden blijven bewaard als je wisselt",
    answerBelow: "Antwoord hieronder",
    takingYouTo: "We sturen je naar {host} over {n}…",
    stayHere: "Hier blijven",
    watchToContinue: "Bekijk om verder te gaan",
    videoWatched: "Video bekeken. Je kunt verder.",
    showTranscript: "Transcript tonen",
    responseSent: "Je antwoord is verzonden.",
    required: "(verplicht)",
    nowRequired: "Deze vraag is nu verplicht.",
    next: "Volgende",
    ok: "OK",
    submit: "Versturen",
    start: "Starten",
    continue: "Doorgaan",
    back: "Terug",
    pressEnter: "druk op Enter ↵",
    typeAnswer: "Typ hier je antwoord…",
    chooseMany: "Kies er zoveel als je wilt",
    savedAsYouGo: "Je antwoorden worden onderweg bewaard.",
    finishLater: "Later afmaken",
    language: "Taal",
  },
  hi: {
    answersStay: "भाषा बदलने पर भी आपके उत्तर बने रहते हैं",
    answerBelow: "जवाब नीचे दें",
    takingYouTo: "{n} में आपको {host} पर ले जा रहे हैं…",
    stayHere: "यहीं रहें",
    watchToContinue: "आगे बढ़ने के लिए देखें",
    videoWatched: "वीडियो देख लिया। आप आगे बढ़ सकते हैं।",
    showTranscript: "ट्रांसक्रिप्ट दिखाएँ",
    responseSent: "आपका जवाब भेज दिया गया है।",
    required: "(आवश्यक)",
    nowRequired: "यह प्रश्न अब आवश्यक है।",
    next: "आगे",
    ok: "ठीक है",
    submit: "जमा करें",
    start: "शुरू करें",
    continue: "जारी रखें",
    back: "पीछे",
    pressEnter: "Enter ↵ दबाएँ",
    typeAnswer: "अपना उत्तर यहाँ लिखें…",
    chooseMany: "जितने चाहें उतने चुनें",
    savedAsYouGo: "आपके उत्तर साथ-साथ सहेजे जाते हैं।",
    finishLater: "बाद में पूरा करें",
    language: "भाषा",
  },
  ja: {
    answersStay: "切り替えても回答はそのまま残ります",
    answerBelow: "回答は下へ",
    takingYouTo: "{n} 秒後に {host} へ移動します…",
    stayHere: "このページにとどまる",
    watchToContinue: "視聴して続ける",
    videoWatched: "動画を視聴しました。次に進めます。",
    showTranscript: "文字起こしを表示",
    responseSent: "回答を送信しました。",
    required: "(必須)",
    nowRequired: "この質問は必須になりました。",
    next: "次へ",
    ok: "OK",
    submit: "送信",
    start: "開始",
    continue: "続ける",
    back: "戻る",
    pressEnter: "Enter ↵ を押す",
    typeAnswer: "ここに回答を入力…",
    chooseMany: "いくつでも選べます",
    savedAsYouGo: "回答は自動で保存されます。",
    finishLater: "あとで続ける",
    language: "言語",
  },
  zh: {
    answersStay: "切换后你的回答仍会保留",
    answerBelow: "在下方作答",
    takingYouTo: "{n} 秒后前往 {host}…",
    stayHere: "留在此页",
    watchToContinue: "观看后继续",
    videoWatched: "视频已看完，可以继续。",
    showTranscript: "显示文字稿",
    responseSent: "你的回答已提交。",
    required: "（必填）",
    nowRequired: "此问题现在为必填。",
    next: "下一页",
    ok: "确定",
    submit: "提交",
    start: "开始",
    continue: "继续",
    back: "返回",
    pressEnter: "按 Enter ↵",
    typeAnswer: "在此输入你的回答…",
    chooseMany: "可多选",
    savedAsYouGo: "你的回答会自动保存。",
    finishLater: "稍后完成",
    language: "语言",
  },
  ar: {
    answersStay: "تبقى إجاباتك عند التبديل",
    answerBelow: "أجب في الأسفل",
    takingYouTo: "سننقلك إلى {host} خلال {n}…",
    stayHere: "البقاء هنا",
    watchToContinue: "شاهد للمتابعة",
    videoWatched: "تمت مشاهدة الفيديو. يمكنك المتابعة.",
    showTranscript: "عرض النص",
    responseSent: "تم إرسال ردك.",
    required: "(مطلوب)",
    nowRequired: "هذا السؤال مطلوب الآن.",
    next: "التالي",
    ok: "موافق",
    submit: "إرسال",
    start: "ابدأ",
    continue: "متابعة",
    back: "رجوع",
    pressEnter: "اضغط Enter ↵",
    typeAnswer: "اكتب إجابتك هنا…",
    chooseMany: "اختر ما تشاء",
    savedAsYouGo: "تُحفظ إجاباتك أثناء الإجابة.",
    finishLater: "أكمل لاحقًا",
    language: "اللغة",
  },
  mr: {
    answersStay: "भाषा बदलली तरी तुमची उत्तरे राहतात",
    answerBelow: "उत्तर खाली द्या",
    takingYouTo: "{n} मध्ये तुम्हाला {host} वर नेत आहोत…",
    stayHere: "इथेच राहा",
    watchToContinue: "पुढे जाण्यासाठी पाहा",
    videoWatched: "व्हिडिओ पाहून झाला. तुम्ही पुढे जाऊ शकता.",
    showTranscript: "उतारा दाखवा",
    responseSent: "तुमचा प्रतिसाद पाठवला आहे.",
    required: "(आवश्यक)",
    nowRequired: "हा प्रश्न आता आवश्यक आहे.",
    next: "पुढे",
    ok: "ठीक आहे",
    submit: "सबमिट करा",
    start: "सुरू करा",
    continue: "पुढे चला",
    back: "मागे",
    pressEnter: "Enter ↵ दाबा",
    typeAnswer: "तुमचे उत्तर इथे लिहा…",
    chooseMany: "हवे तितके निवडा",
    savedAsYouGo: "तुमची उत्तरे सोबतच जतन होतात.",
    finishLater: "नंतर पूर्ण करा",
    language: "भाषा",
  },
  gu: {
    answersStay: "ભાષા બદલો તો પણ તમારા જવાબો રહે છે",
    answerBelow: "જવાબ નીચે આપો",
    takingYouTo: "{n} માં તમને {host} પર લઈ જઈ રહ્યા છીએ…",
    stayHere: "અહીં જ રહો",
    watchToContinue: "આગળ વધવા માટે જુઓ",
    videoWatched: "વીડિયો જોઈ લીધો. તમે આગળ વધી શકો છો.",
    showTranscript: "ટ્રાન્સક્રિપ્ટ બતાવો",
    responseSent: "તમારો જવાબ મોકલાઈ ગયો છે.",
    required: "(જરૂરી)",
    nowRequired: "આ પ્રશ્ન હવે જરૂરી છે.",
    next: "આગળ",
    ok: "બરાબર",
    submit: "સબમિટ કરો",
    start: "શરૂ કરો",
    continue: "ચાલુ રાખો",
    back: "પાછળ",
    pressEnter: "Enter ↵ દબાવો",
    typeAnswer: "તમારો જવાબ અહીં લખો…",
    chooseMany: "જેટલા જોઈએ એટલા પસંદ કરો",
    savedAsYouGo: "તમારા જવાબો સાથે સાથે સચવાય છે.",
    finishLater: "પછી પૂરું કરો",
    language: "ભાષા",
  },
  bn: {
    answersStay: "ভাষা বদলালেও আপনার উত্তর থেকে যায়",
    answerBelow: "নিচে উত্তর দিন",
    takingYouTo: "{n}-এ আপনাকে {host}-এ নিয়ে যাওয়া হচ্ছে…",
    stayHere: "এখানেই থাকুন",
    watchToContinue: "এগোতে ভিডিওটি দেখুন",
    videoWatched: "ভিডিও দেখা হয়েছে। আপনি এগোতে পারেন।",
    showTranscript: "ট্রান্সক্রিপ্ট দেখান",
    responseSent: "আপনার উত্তর পাঠানো হয়েছে।",
    required: "(আবশ্যক)",
    nowRequired: "এই প্রশ্নটি এখন আবশ্যক।",
    next: "পরবর্তী",
    ok: "ঠিক আছে",
    submit: "জমা দিন",
    start: "শুরু করুন",
    continue: "চালিয়ে যান",
    back: "পিছনে",
    pressEnter: "Enter ↵ চাপুন",
    typeAnswer: "এখানে আপনার উত্তর লিখুন…",
    chooseMany: "যত খুশি বেছে নিন",
    savedAsYouGo: "আপনার উত্তর সঙ্গে সঙ্গে সংরক্ষিত হয়।",
    finishLater: "পরে শেষ করুন",
    language: "ভাষা",
  },
  ta: {
    answersStay: "மொழியை மாற்றினாலும் உங்கள் பதில்கள் இருக்கும்",
    answerBelow: "கீழே பதிலளிக்கவும்",
    takingYouTo: "{n} இல் உங்களை {host} க்கு அழைத்துச் செல்கிறோம்…",
    stayHere: "இங்கேயே இருங்கள்",
    watchToContinue: "தொடர வீடியோவைப் பாருங்கள்",
    videoWatched: "வீடியோ பார்த்தாயிற்று. நீங்கள் தொடரலாம்.",
    showTranscript: "எழுத்துப்படியைக் காட்டு",
    responseSent: "உங்கள் பதில் அனுப்பப்பட்டது.",
    required: "(கட்டாயம்)",
    nowRequired: "இந்தக் கேள்வி இப்போது கட்டாயம்.",
    next: "அடுத்து",
    ok: "சரி",
    submit: "சமர்ப்பிக்கவும்",
    start: "தொடங்கு",
    continue: "தொடரவும்",
    back: "பின்செல்",
    pressEnter: "Enter ↵ அழுத்தவும்",
    typeAnswer: "உங்கள் பதிலை இங்கே தட்டச்சு செய்யவும்…",
    chooseMany: "எத்தனை வேண்டுமானாலும் தேர்ந்தெடுக்கவும்",
    savedAsYouGo: "உங்கள் பதில்கள் உடனுக்குடன் சேமிக்கப்படும்.",
    finishLater: "பிறகு முடிக்கவும்",
    language: "மொழி",
  },
  te: {
    answersStay: "భాష మార్చినా మీ సమాధానాలు అలాగే ఉంటాయి",
    answerBelow: "కింద సమాధానం ఇవ్వండి",
    takingYouTo: "{n}లో మిమ్మల్ని {host}కి తీసుకెళ్తున్నాం…",
    stayHere: "ఇక్కడే ఉండండి",
    watchToContinue: "కొనసాగడానికి వీడియో చూడండి",
    videoWatched: "వీడియో చూశారు. మీరు కొనసాగవచ్చు.",
    showTranscript: "ట్రాన్స్‌క్రిప్ట్ చూపించు",
    responseSent: "మీ సమాధానం పంపబడింది.",
    required: "(తప్పనిసరి)",
    nowRequired: "ఈ ప్రశ్న ఇప్పుడు తప్పనిసరి.",
    next: "తదుపరి",
    ok: "సరే",
    submit: "సమర్పించండి",
    start: "ప్రారంభించండి",
    continue: "కొనసాగించండి",
    back: "వెనుకకు",
    pressEnter: "Enter ↵ నొక్కండి",
    typeAnswer: "మీ సమాధానాన్ని ఇక్కడ టైప్ చేయండి…",
    chooseMany: "ఎన్నైనా ఎంచుకోండి",
    savedAsYouGo: "మీ సమాధానాలు ఎప్పటికప్పుడు సేవ్ అవుతాయి.",
    finishLater: "తర్వాత పూర్తి చేయండి",
    language: "భాష",
  },
  kn: {
    answersStay: "ಭಾಷೆ ಬದಲಿಸಿದರೂ ನಿಮ್ಮ ಉತ್ತರಗಳು ಉಳಿಯುತ್ತವೆ",
    answerBelow: "ಕೆಳಗೆ ಉತ್ತರಿಸಿ",
    takingYouTo: "{n} ನಲ್ಲಿ ನಿಮ್ಮನ್ನು {host} ಗೆ ಕರೆದೊಯ್ಯುತ್ತಿದ್ದೇವೆ…",
    stayHere: "ಇಲ್ಲೇ ಇರಿ",
    watchToContinue: "ಮುಂದುವರಿಯಲು ವೀಡಿಯೊ ನೋಡಿ",
    videoWatched: "ವೀಡಿಯೊ ನೋಡಿ ಆಯಿತು. ನೀವು ಮುಂದುವರಿಯಬಹುದು.",
    showTranscript: "ಪ್ರತಿಲಿಪಿ ತೋರಿಸಿ",
    responseSent: "ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಕಳುಹಿಸಲಾಗಿದೆ.",
    required: "(ಕಡ್ಡಾಯ)",
    nowRequired: "ಈ ಪ್ರಶ್ನೆ ಈಗ ಕಡ್ಡಾಯವಾಗಿದೆ.",
    next: "ಮುಂದೆ",
    ok: "ಸರಿ",
    submit: "ಸಲ್ಲಿಸಿ",
    start: "ಪ್ರಾರಂಭಿಸಿ",
    continue: "ಮುಂದುವರಿಸಿ",
    back: "ಹಿಂದೆ",
    pressEnter: "Enter ↵ ಒತ್ತಿ",
    typeAnswer: "ನಿಮ್ಮ ಉತ್ತರವನ್ನು ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…",
    chooseMany: "ಎಷ್ಟು ಬೇಕಾದರೂ ಆಯ್ಕೆಮಾಡಿ",
    savedAsYouGo: "ನಿಮ್ಮ ಉತ್ತರಗಳನ್ನು ಜೊತೆಜೊತೆಗೇ ಉಳಿಸಲಾಗುತ್ತದೆ.",
    finishLater: "ನಂತರ ಮುಗಿಸಿ",
    language: "ಭಾಷೆ",
  },
  ml: {
    answersStay: "ഭാഷ മാറ്റിയാലും നിങ്ങളുടെ ഉത്തരങ്ങൾ നിലനിൽക്കും",
    answerBelow: "താഴെ ഉത്തരം നൽകുക",
    takingYouTo: "{n}-ൽ നിങ്ങളെ {host}-ലേക്ക് കൊണ്ടുപോകുന്നു…",
    stayHere: "ഇവിടെ തുടരുക",
    watchToContinue: "തുടരാൻ വീഡിയോ കാണുക",
    videoWatched: "വീഡിയോ കണ്ടു. നിങ്ങൾക്ക് തുടരാം.",
    showTranscript: "ട്രാൻസ്ക്രിപ്റ്റ് കാണിക്കുക",
    responseSent: "നിങ്ങളുടെ പ്രതികരണം അയച്ചു.",
    required: "(നിർബന്ധം)",
    nowRequired: "ഈ ചോദ്യം ഇപ്പോൾ നിർബന്ധമാണ്.",
    next: "അടുത്തത്",
    ok: "ശരി",
    submit: "സമർപ്പിക്കുക",
    start: "ആരംഭിക്കുക",
    continue: "തുടരുക",
    back: "പിന്നോട്ട്",
    pressEnter: "Enter ↵ അമർത്തുക",
    typeAnswer: "നിങ്ങളുടെ ഉത്തരം ഇവിടെ ടൈപ്പ് ചെയ്യുക…",
    chooseMany: "എത്ര വേണമെങ്കിലും തിരഞ്ഞെടുക്കാം",
    savedAsYouGo: "നിങ്ങളുടെ ഉത്തരങ്ങൾ അപ്പപ്പോൾ സേവ് ചെയ്യപ്പെടും.",
    finishLater: "പിന്നീട് പൂർത്തിയാക്കുക",
    language: "ഭാഷ",
  },
  pa: {
    answersStay: "ਭਾਸ਼ਾ ਬਦਲਣ 'ਤੇ ਵੀ ਤੁਹਾਡੇ ਜਵਾਬ ਰਹਿੰਦੇ ਹਨ",
    answerBelow: "ਹੇਠਾਂ ਜਵਾਬ ਦਿਓ",
    takingYouTo: "{n} ਵਿੱਚ ਤੁਹਾਨੂੰ {host} 'ਤੇ ਲੈ ਜਾ ਰਹੇ ਹਾਂ…",
    stayHere: "ਇੱਥੇ ਹੀ ਰਹੋ",
    watchToContinue: "ਅੱਗੇ ਵਧਣ ਲਈ ਵੀਡੀਓ ਦੇਖੋ",
    videoWatched: "ਵੀਡੀਓ ਦੇਖ ਲਈ। ਤੁਸੀਂ ਅੱਗੇ ਵਧ ਸਕਦੇ ਹੋ।",
    showTranscript: "ਟ੍ਰਾਂਸਕ੍ਰਿਪਟ ਦਿਖਾਓ",
    responseSent: "ਤੁਹਾਡਾ ਜਵਾਬ ਭੇਜ ਦਿੱਤਾ ਗਿਆ ਹੈ।",
    required: "(ਲਾਜ਼ਮੀ)",
    nowRequired: "ਇਹ ਸਵਾਲ ਹੁਣ ਲਾਜ਼ਮੀ ਹੈ।",
    next: "ਅੱਗੇ",
    ok: "ਠੀਕ ਹੈ",
    submit: "ਜਮ੍ਹਾਂ ਕਰੋ",
    start: "ਸ਼ੁਰੂ ਕਰੋ",
    continue: "ਜਾਰੀ ਰੱਖੋ",
    back: "ਪਿੱਛੇ",
    pressEnter: "Enter ↵ ਦਬਾਓ",
    typeAnswer: "ਆਪਣਾ ਜਵਾਬ ਇੱਥੇ ਲਿਖੋ…",
    chooseMany: "ਜਿੰਨੇ ਚਾਹੋ ਚੁਣੋ",
    savedAsYouGo: "ਤੁਹਾਡੇ ਜਵਾਬ ਨਾਲ-ਨਾਲ ਸੰਭਾਲੇ ਜਾਂਦੇ ਹਨ।",
    finishLater: "ਬਾਅਦ ਵਿੱਚ ਪੂਰਾ ਕਰੋ",
    language: "ਭਾਸ਼ਾ",
  },
  ur: {
    answersStay: "زبان بدلنے پر بھی آپ کے جوابات برقرار رہتے ہیں",
    answerBelow: "نیچے جواب دیں",
    takingYouTo: "{n} میں آپ کو {host} پر لے جا رہے ہیں…",
    stayHere: "یہیں رہیں",
    watchToContinue: "آگے بڑھنے کے لیے ویڈیو دیکھیں",
    videoWatched: "ویڈیو دیکھ لی۔ آپ آگے بڑھ سکتے ہیں۔",
    showTranscript: "ٹرانسکرپٹ دکھائیں",
    responseSent: "آپ کا جواب بھیج دیا گیا ہے۔",
    required: "(لازمی)",
    nowRequired: "یہ سوال اب لازمی ہے۔",
    next: "اگلا",
    ok: "ٹھیک ہے",
    submit: "جمع کریں",
    start: "شروع کریں",
    continue: "جاری رکھیں",
    back: "پیچھے",
    pressEnter: "Enter ↵ دبائیں",
    typeAnswer: "اپنا جواب یہاں لکھیں…",
    chooseMany: "جتنے چاہیں منتخب کریں",
    savedAsYouGo: "آپ کے جوابات ساتھ ساتھ محفوظ ہوتے ہیں۔",
    finishLater: "بعد میں مکمل کریں",
    language: "زبان",
  },
  he: {
    answersStay: "התשובות שלך נשמרות גם כשמחליפים שפה",
    answerBelow: "התשובה למטה",
    takingYouTo: "מעבירים אותך אל {host} בעוד {n}…",
    stayHere: "להישאר כאן",
    watchToContinue: "יש לצפות בסרטון כדי להמשיך",
    videoWatched: "הסרטון נצפה. אפשר להמשיך.",
    showTranscript: "הצגת תמליל",
    responseSent: "התשובה שלך נשלחה.",
    required: "(חובה)",
    nowRequired: "שאלה זו היא עכשיו חובה.",
    next: "הבא",
    ok: "אישור",
    submit: "שליחה",
    start: "התחלה",
    continue: "המשך",
    back: "הקודם",
    pressEnter: "יש ללחוץ Enter ↵",
    typeAnswer: "יש להקליד את התשובה כאן…",
    chooseMany: "אפשר לבחור כמה שרוצים",
    savedAsYouGo: "התשובות שלך נשמרות תוך כדי.",
    finishLater: "להשלים מאוחר יותר",
    language: "שפה",
  },
};

export function uiStrings(language: string | undefined): UiStrings {
  return { ...EN, ...(UI[language as LanguageCode] ?? {}) };
}

/** The languages a form can be filled in, default first. */
export function formLanguages(schema: Pick<FormSchemaV1, "languages">): LanguageCode[] {
  const base = (schema.languages?.default ?? "en") as LanguageCode;
  return [
    base,
    ...((schema.languages?.others ?? []) as LanguageCode[]).filter((l) => l !== base),
  ];
}

/** Which language to show: an explicit choice if the form offers it,
 * else the best match from the browser, else the default. */
export function pickLanguage(
  schema: Pick<FormSchemaV1, "languages">,
  requested: string | null | undefined,
  acceptLanguage?: string | null,
): LanguageCode {
  const offered = formLanguages(schema);
  if (requested && offered.includes(requested as LanguageCode))
    return requested as LanguageCode;
  for (const part of (acceptLanguage ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (offered.includes(code as LanguageCode)) return code as LanguageCode;
  }
  return offered[0];
}

/** The form in `language`: translated text over the default, by id.
 * Ids, order, logic and settings never change. */
export function translateSchema(schema: FormSchemaV1, language: string): FormSchemaV1 {
  const t = schema.translations?.[language as LanguageCode];
  if (!t || language === (schema.languages?.default ?? "en")) return schema;
  const pick = (value: string | undefined, fallback: string) => value?.trim() || fallback;
  const pickOptional = (value: string | undefined, fallback: string | undefined) =>
    value?.trim() || fallback;
  return {
    ...schema,
    meta: {
      ...schema.meta,
      title: pick(t.meta?.title, schema.meta.title),
      description: pickOptional(t.meta?.description, schema.meta.description),
    },
    questions: schema.questions.map((q) => {
      const tq = t.questions?.[q.id];
      if (!tq) return q;
      const settings = { ...(q.settings as Record<string, unknown>) };
      if (Array.isArray(settings.options)) {
        settings.options = (settings.options as { id: string; label: string }[]).map(
          (o) => ({
            ...o,
            label: pick(tq.options?.[o.id], o.label),
          }),
        );
      }
      for (const key of ["rows", "columns"] as const) {
        if (Array.isArray(settings[key])) {
          settings[key] = (settings[key] as { id: string; label: string }[]).map(
            (item) => ({
              ...item,
              label: pick(tq[key]?.[item.id], item.label),
            }),
          );
        }
      }
      for (const key of ["placeholder", "buttonLabel", "yesLabel", "noLabel"] as const) {
        const value = tq[key];
        if (value?.trim()) settings[key] = value.trim();
      }
      let shown = {
        ...q,
        label: pick(tq.label, q.label),
        description: pickOptional(tq.description, q.description),
        settings,
      } as typeof q;
      // Everything else, by path; only where the question has text.
      for (const [path, value] of Object.entries(tq.fields ?? {})) {
        if (value?.trim()) shown = withTextAt(shown, path, value.trim());
      }
      return shown;
    }),
    endings: schema.endings.map((e) => {
      const te = t.endings?.[e.id];
      if (!te) return e;
      return {
        ...e,
        title: pick(te.title, e.title),
        description: pickOptional(te.description, e.description),
        buttonLabel: pickOptional(te.buttonLabel, e.buttonLabel),
      };
    }),
    // Outcome quizzes (P3 spec 56): names and descriptions.
    ...(schema.outcomes
      ? {
          outcomes: {
            ...schema.outcomes,
            list: schema.outcomes.list.map((o) => {
              const to = t.outcomes?.[o.id];
              if (!to) return o;
              return {
                ...o,
                label: pick(to.label, o.label),
                description: pickOptional(to.description, o.description),
              };
            }),
          },
        }
      : {}),
  };
}
