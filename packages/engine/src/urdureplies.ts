import { VOICE_ROUTES } from "./voicecommands";

/**
 * The assistant's and the voice control's own replies in Urdu (ADR-062). Fixed sentences, not a
 * model: exact, free and offline, and a native speaker can review them in one place. Keys are the
 * exact English sentences; a unit test checks that they still match the English the code says.
 * "X کھول رہے ہیں" ("opening X") is used for every page so no noun needs a gender.
 */

/** Pages by their English label in `VOICE_ROUTES`. */
export const URDU_PAGE_NAMES: Record<string, string> = {
  home: "ہوم پیج",
  "Lessons": "سبق اور نصاب",
  "My study class": "میری کلاس اور ٹیسٹ",
  "PDF to audio book": "کتاب سے آڈیو بک",
  "Listening game": "آواز سے ڈھونڈیں",
  "Hear a graph": "ایکسپلور",
  "Photo of a graph": "تصویر سے خاکہ",
  "Photo of a book page": "صفحے سے سبق",
  "Make a graph": "مساوات",
  "3D surfaces": "سطحیں",
  "Diagram library": "لائبریری",
  "For teachers": "استاد کا صفحہ",
  "Join a class": "کلاس میں شامل ہونے کا صفحہ",
  Homework: "ہوم ورک",
  "Voice settings": "آواز کی ترتیبات",
  "Usage numbers": "اثر کا ڈیش بورڈ",
  "Use without internet": "آف لائن، آپ کے محفوظ سبق",
  Privacy: "رازداری",
};

export const ASSISTANT_HELP_URDU =
  "میں آپ کا Unseen اسسٹنٹ ہوں۔ بس بتائیں آپ کیا چاہتے ہیں۔ مثلاً: یہ تصویر پڑھو، سرکٹ کا خاکہ ڈھونڈو، hyperbola پڑھاؤ، سب سے اونچا نقطہ کہاں ہے، y برابر x مربع بناؤ، 3، 4 اور 5 اطراف والی مثلث بناؤ، اگلا نقطہ، میں کہاں ہوں، میرا ہوم ورک کیا ہے، آہستہ بولو، آواز نیچی کرو، وہیں سے شروع کرو جہاں چھوڑا تھا، یا کلاس میں شامل ہو۔";

/** Whole English sentences and their Urdu. */
export const URDU_REPLIES: Record<string, string> = {
  "Sorry, I did not understand that.": "معاف کیجیے، میں یہ نہیں سمجھا۔",
  "You can say help to hear what I can do.": "مدد کہیں تو میں بتاؤں گا کہ میں کیا کر سکتا ہوں۔",
  "I do not remember a lesson yet in this browser.": "اس براؤزر میں ابھی کوئی سبق یاد نہیں۔",
  "Say teach me and a topic, for example teach me hyperbolas.": "کسی موضوع کا نام لے کر پڑھاؤ کہیں، مثلاً hyperbola پڑھاؤ۔",
  "I can answer that once a diagram is open.": "خاکہ کھلنے کے بعد میں اس کا جواب دے سکتا ہوں۔",
  "Say teach me and a topic, or open the library to find a diagram.": "کسی موضوع کا نام لے کر پڑھاؤ کہیں، یا خاکہ ڈھونڈنے کے لیے لائبریری کھولو کہیں۔",
  "I cannot answer questions right now, please try again later.": "میں ابھی سوالوں کے جواب نہیں دے سکتا، کچھ دیر بعد پھر کوشش کریں۔",
  "Commands like next point still work.": "اگلا نقطہ جیسے حکم اب بھی چلتے ہیں۔",
  "Picking up where you left off.": "وہیں سے شروع کر رہے ہیں جہاں آپ نے چھوڑا تھا۔",
  "Asking the tutor.": "ٹیوٹر سے پوچھ رہے ہیں۔",
  "Building it.": "بنا رہے ہیں۔",
  "Lower sounds.": "آوازیں نیچی کر دیں۔",
  "Higher sounds.": "آوازیں اونچی کر دیں۔",
  "A wider pitch range.": "سُروں کا فاصلہ بڑھا دیا۔",
  "A narrower pitch range.": "سُروں کا فاصلہ کم کر دیا۔",
  "Mono sound: both ears hear everything.": "مونو آواز: دونوں کانوں میں سب کچھ سنائی دے گا۔",
  "Say where am I to hear the position.": "جگہ سننے کے لیے میں کہاں ہوں کہیں۔",
  "Stereo sound.": "سٹیریو آواز۔",
  "Playing curves slower.": "منحنیاں آہستہ بجیں گی۔",
  "Playing curves faster.": "منحنیاں تیز بجیں گی۔",
  "Sound settings reset.": "آواز کی ترتیبات پہلے جیسی کر دیں۔",
  "Switching to a male voice.": "مردانہ آواز لگا رہے ہیں۔",
  "Switching to a female voice.": "زنانہ آواز لگا رہے ہیں۔",
  "That works on Explore STEM and the Blindfold Challenge.": "یہ ایکسپلور اور بلائنڈ فولڈ چیلنج پر چلتا ہے۔",
  "Say open explore or open the challenge.": "ایکسپلور کھولو یا چیلنج کھولو کہیں۔",
  "The microphone is blocked.": "مائیکروفون بند ہے۔",
  "Allow it in the browser to use voice commands.": "آواز سے حکم دینے کے لیے براؤزر میں اس کی اجازت دیں۔",
};

/** One English sentence in Urdu, or null when it is not one of the fixed replies. */
export function urduReply(sentence: string): string | null {
  const s = sentence.trim();
  if (Object.hasOwn(URDU_REPLIES, s)) return URDU_REPLIES[s]!;
  const lesson = /^Opening the lesson: (.+)\.$/.exec(s);
  if (lesson) return `سبق کھول رہے ہیں: ${lesson[1]}۔`;
  const page = /^Opening (.+)\.$/.exec(s);
  // A page with no Urdu name yet keeps its English name in the Urdu sentence (Urdu names wait for review).
  if (page && Object.hasOwn(URDU_PAGE_NAMES, page[1]!)) return `${URDU_PAGE_NAMES[page[1]!]} کھول رہے ہیں۔`;
  if (page && VOICE_ROUTES.some((r) => r.label === page[1])) return `${page[1]} کھول رہے ہیں۔`;
  return null;
}
