/**
 * Urdu voice commands (ADR-059). A student can speak to Unseen in Urdu, as the browser writes it in
 * Urdu script, or in Roman Urdu ("agla nukta", "main kahan hoon"). Each phrase is turned into the
 * English phrase the command grammar already knows, so there is one grammar, one whitelist and
 * no model: exact, free and offline. Phrases are fixed tables a native speaker can review.
 */

/** Urdu script: fold letter variants, drop diacritics, punctuation and joiners, Urdu digits to ASCII. */
export function normalizeUrdu(text: string): string {
  return text
    .replace(/[ً-ٰٟٕٔ]/g, "")
    .replace(/[‌‍‎‏]/g, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[هة]/g, "ہ")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۔،؟!?.,؛:"'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const hasUrduScript = (text: string) => /[؀-ۿ]/.test(text);

/** Whole Urdu phrases and the English phrase they mean. */
const URDU: [string[], string][] = [
  [["بائیں", "بائیں جاؤ", "بائیں چلو", "بائیں طرف", "الٹی طرف", "پیچھے", "پیچھے جاؤ", "پیچھے چلو"], "left"],
  [["دائیں", "دائیں جاؤ", "دائیں چلو", "دائیں طرف", "سیدھی طرف", "آگے", "آگے جاؤ", "آگے چلو", "اگے"], "right"],
  [["تھوڑا بائیں", "تھوڑا سا بائیں", "تھوڑا پیچھے"], "a little left"],
  [["تھوڑا دائیں", "تھوڑا سا دائیں", "تھوڑا آگے"], "a little right"],
  [["بہت بائیں", "کافی بائیں", "بہت پیچھے"], "a lot left"],
  [["بہت دائیں", "کافی دائیں", "بہت آگے"], "a lot right"],
  [["اوپر", "اوپر جاؤ", "اوپر چلو"], "up"],
  [["نیچے", "نیچے جاؤ", "نیچے چلو"], "down"],
  [["اگلا", "اگلا نقطہ", "اگلا پوائنٹ", "اگلے نقطے پر جاؤ", "اگلے پوائنٹ پر جاؤ"], "next point"],
  [["پچھلا", "پچھلا نقطہ", "پچھلا پوائنٹ", "پچھلے نقطے پر جاؤ", "پچھلے پوائنٹ پر جاؤ"], "previous point"],
  [["اگلی لکیر", "اگلا خط", "اگلی کرو", "اگلا منحنی", "اگلا گراف"], "next curve"],
  [["پچھلی لکیر", "پچھلا خط", "پچھلی کرو", "پچھلا منحنی", "پچھلا گراف"], "previous curve"],
  [["شروع پر جاؤ", "شروع میں جاؤ", "شروع پہ جاؤ"], "go to the start"],
  [["آخر", "آخر پر جاؤ", "آخر میں جاؤ", "آخر پہ جاؤ"], "go to the end"],
  [["میں کہاں ہوں", "کہاں ہوں", "میں کدھر ہوں", "ابھی کہاں ہوں"], "where am i"],
  [["بیان کرو", "بیان کریں", "یہ کیا ہے", "تفصیل بتاؤ", "خاکہ بیان کرو", "بتاؤ"], "describe"],
  [["ٹریس موڈ"], "trace mode"],
  [["آزاد موڈ", "فری موڈ"], "free mode"],
  [["واک موڈ", "چلنے کا موڈ"], "walk mode"],
  [["موڈ بدلو", "موڈ تبدیل کرو"], "switch mode"],
  [["لاک کرو", "لاک", "یہی ہے", "مل گیا", "یہاں ہے"], "lock"],
  [["دوبارہ بولو", "پھر سے بولو", "دہراؤ", "دوبارہ"], "repeat"],
  [["مدد", "میں کیا کہہ سکتا ہوں", "میں کیا کہہ سکتی ہوں", "کیا بول سکتا ہوں", "کیا بول سکتی ہوں"], "help"],
  [["رکو", "بس", "خاموش", "چپ", "بند کرو"], "stop"],
  [["شروع", "شروع کرو", "شروع کریں"], "start"],
  [["ٹور چلاؤ", "ٹور سناؤ"], "play the tour"],
  [["آہستہ", "آہستہ بولو", "آرام سے بولو"], "speak slower"],
  [["تیز", "تیز بولو", "جلدی بولو"], "speak faster"],
  [["عام رفتار", "نارمل رفتار"], "normal speed"],
  [["انگریزی میں بولو", "انگلش میں بولو", "انگریزی"], "speak english"],
  [["اردو میں بولو", "اردو"], "speak urdu"],
  [["مردانہ آواز", "مرد کی آواز"], "use a male voice"],
  [["زنانہ آواز", "عورت کی آواز"], "use a female voice"],
];

/** Page names in Urdu, by the English route word the grammar knows. */
const URDU_PAGES: [string[], string][] = [
  [["ہوم", "مین پیج", "پہلا صفحہ"], "home"],
  [["سبق", "اسباق", "سیکھیں", "نصاب"], "learn"],
  [["میری کلاس", "ٹیسٹ", "امتحان"], "my class"],
  [["کتاب", "پی ڈی ایف"], "book"],
  [["چیلنج", "کھیل"], "challenge"],
  [["ایکسپلور", "خاکے"], "explore"],
  [["تصویر", "فوٹو", "کیمرہ"], "photo"],
  [["صفحہ", "صفحے کا سبق"], "page"],
  [["مساوات", "فارمولا"], "equation"],
  [["لائبریری", "کتب خانہ"], "library"],
  [["استاد", "ٹیچر"], "teacher"],
  [["ہوم ورک", "گھر کا کام"], "homework"],
  [["آواز", "آواز کی ترتیبات"], "voice"],
  [["آف لائن", "محفوظ سبق"], "offline"],
  [["رازداری", "پرائیویسی"], "privacy"],
];

/** Roman Urdu phrases (already normalized: lower case, a to z) and the English phrase they mean. */
const ROMAN: [string[], string][] = [
  [["baen", "bayen", "baayen", "baen jao", "bayen jao", "bayen chalo", "ulti taraf", "peeche", "peechay", "pichay", "peeche jao", "peechay jao"], "left"],
  [["daen", "dayen", "daayen", "dayen jao", "daen jao", "dayen chalo", "seedhi taraf", "aage", "aagay", "agay", "aage chalo", "agay jao", "aage jao"], "right"],
  [["thora bayen", "thoda bayen", "thora left", "thoda left", "thora peeche"], "a little left"],
  [["thora dayen", "thoda dayen", "thora right", "thoda right", "thora aage"], "a little right"],
  [["bohat bayen", "bahut bayen", "kafi bayen"], "a lot left"],
  [["bohat dayen", "bahut dayen", "kafi dayen"], "a lot right"],
  [["upar", "oopar", "upar jao"], "up"],
  [["neeche", "neechay", "niche", "neeche jao"], "down"],
  [["agla", "agla point", "agla nukta", "agla nuqta", "aglay point par jao", "aglay nuqtay par jao"], "next point"],
  [["pichla", "pichhla", "pichla point", "pichla nukta", "pichla nuqta", "pichlay point par jao"], "previous point"],
  [["agli line", "agli curve", "agla graph"], "next curve"],
  [["pichli line", "pichli curve", "pichla graph"], "previous curve"],
  [["shuru par jao", "shuru mein jao", "shuru pe jao"], "go to the start"],
  [["aakhir par jao", "akhir par jao", "akhir mein jao", "aakhir mein jao"], "go to the end"],
  [["main kahan hoon", "mein kahan hoon", "main kahan hun", "mein kahan hun", "kahan hoon", "main kidhar hoon"], "where am i"],
  [["batao", "bayan karo", "ye kya hai", "yeh kya hai", "tafseel batao"], "describe"],
  [["mode badlo", "mode change karo"], "switch mode"],
  [["lock karo", "yahi hai", "mil gaya", "mil gya", "yahan hai"], "lock"],
  [["dobara bolo", "phir se bolo", "dobara", "dohrao"], "repeat"],
  [["madad", "help karo", "kya bol sakta hoon", "kya bol sakti hoon", "kya keh sakta hoon"], "help"],
  [["ruko", "bas", "khamosh", "chup", "band karo"], "stop"],
  [["shuru", "shuru karo", "shuru karen"], "start"],
  [["tour chalao", "tour sunao"], "play the tour"],
  [["aahista bolo", "ahista bolo", "dheere bolo", "aram se bolo"], "speak slower"],
  [["tez bolo", "jaldi bolo"], "speak faster"],
];

const ROMAN_PAGES = new Map(Object.entries({ kitab: "book", tasveer: "photo", tasvir: "photo", sabaq: "learn", asbaq: "learn", "meri class": "my class", awaz: "voice", aawaz: "voice" }));

const urduTable = new Map<string, string>();
for (const [phrases, en] of URDU) for (const p of phrases) urduTable.set(normalizeUrdu(p), en);
const romanTable = new Map<string, string>();
for (const [phrases, en] of ROMAN) for (const p of phrases) romanTable.set(p, en);

function urduPage(name: string): string | null {
  const n = normalizeUrdu(name);
  for (const [names, en] of URDU_PAGES) if (names.some((x) => normalizeUrdu(x) === n)) return en;
  return null;
}

/**
 * The English command phrase for an Urdu one, or null when it is not a known Urdu command.
 * `raw` may be in Urdu script; `normalized` is the grammar's own normalized form (for Roman Urdu).
 */
export function fromUrdu(raw: string, normalized: string): string | null {
  if (hasUrduScript(raw)) {
    const t = normalizeUrdu(raw);
    const hit = urduTable.get(t);
    if (hit) return hit;
    // "چیلنج کھولو", "لائبریری پر جاؤ", "کتاب دکھاؤ"
    const open = /^(.+?) (کھولو|کھولیں|پر جاؤ|پہ جاؤ|میں جاؤ|دکھاؤ|دکھائیں)$/.exec(t);
    if (open) {
      const page = urduPage(open[1]!);
      if (page) return `open ${page}`;
    }
    // "ٹیوٹر سے پوچھو ...": the question goes on as the student said it.
    const ask = /^(ٹیوٹر سے پوچھو|ٹیوٹر سے پوچھیں|استاد سے پوچھو|سوال) (.+)$/.exec(t);
    if (ask) return `ask the tutor ${ask[2]}`;
    return null;
  }
  const t = normalized;
  const hit = romanTable.get(t);
  if (hit) return hit;
  const open = /^(.+?) (kholo|kholen|par jao|pe jao|mein jao|dikhao)$/.exec(t);
  if (open) return `open ${ROMAN_PAGES.get(open[1]!) ?? open[1]}`;
  const teach = /^(.+?) (parhao|parhaen|sikhao|sikhaen|parhna hai|seekhna hai|ka sabaq)$/.exec(t);
  if (teach) return `teach me ${teach[1]}`;
  const ask = /^(tutor se (poocho|pucho|poochen)|sawal) (.+)$/.exec(t);
  if (ask) return `ask the tutor ${ask[3]}`;
  return null;
}

/**
 * The topic of an Urdu script lesson request ("قطع زائد پڑھاؤ", "مجھے دو درجی گراف سکھائیں"), kept in
 * Urdu for the curriculum's own Urdu search (ADR-063), or null.
 */
export function urduTeachTopic(raw: string): string | null {
  if (!hasUrduScript(raw)) return null;
  const t = normalizeUrdu(raw).replace(/^(مجھے|ہمیں) /, "");
  const m = /^(.+?) (پڑھاؤ|پڑھائیں|پڑھا دو|سکھاؤ|سکھائیں|سکھا دو|کا سبق|کا سبق کھولو|کا سبق دو|پڑھنا ہے|سیکھنا ہے)$/.exec(t);
  return m ? m[1]!.trim() : null;
}

export const VOICE_HELP_URDU =
  "آپ کہہ سکتے ہیں: بائیں، دائیں، تھوڑا بائیں، بہت دائیں، اوپر، نیچے، اگلا نقطہ، پچھلا نقطہ، اگلی لکیر، شروع پر جاؤ، آخر پر جاؤ، میں کہاں ہوں، بیان کرو، ٹریس موڈ، آزاد موڈ، واک موڈ، لاک کرو، دوبارہ بولو، رکو، شروع کرو، ٹور چلاؤ، آہستہ بولو، تیز بولو، انگریزی میں بولو، چیلنج کھولو، لائبریری کھولو، یا ٹیوٹر سے پوچھو اور پھر اپنا سوال۔ رومن اردو بھی چلتی ہے، جیسے agla nukta یا main kahan hoon۔";

/** Every Urdu and Roman Urdu phrase the voice grammar knows, for a native speaker's review (Unseen 2.0, 5.4). Read only. */
export const URDU_VOICE_TABLES: {
  readonly urdu: readonly (readonly [readonly string[], string])[];
  readonly urduPages: readonly (readonly [readonly string[], string])[];
  readonly roman: readonly (readonly [readonly string[], string])[];
  readonly romanPages: ReadonlyMap<string, string>;
} = { urdu: URDU, urduPages: URDU_PAGES, roman: ROMAN, romanPages: ROMAN_PAGES };
