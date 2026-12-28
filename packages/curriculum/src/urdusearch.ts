/**
 * Urdu topic search (ADR-063). Pakistani Urdu medium textbooks name topics in Urdu ("دو درجی
 * مساوات", "قطع زائد"); this table turns those words into the English words the curriculum search
 * already knows, so the Learn search box and "... پڑھاؤ" find the same lessons. Fixed words, no
 * model; longer phrases are tried first. Lesson titles stay in English, the language of the exams.
 */

const TERMS: [string, string][] = [
  // Levels and subjects
  ["نویں جماعت", "grade 9"], ["نہم", "grade 9"], ["دسویں جماعت", "grade 10"], ["دہم", "grade 10"],
  ["گیارہویں جماعت", "grade 11"], ["فرسٹ ایئر", "grade 11"], ["بارہویں جماعت", "grade 12"], ["سیکنڈ ایئر", "grade 12"],
  ["ریاضی", "maths"], ["طبیعیات", "physics"], ["فزکس", "physics"], ["کیمیا", "chemistry"], ["کیمسٹری", "chemistry"],
  ["حیاتیات", "biology"], ["بیالوجی", "biology"], ["کمپیوٹر سائنس", "computer science"], ["شماریات", "statistics"], ["جغرافیہ", "geography"],
  // Maths
  ["دو درجی", "quadratic"], ["دودرجی", "quadratic"], ["مربعی", "quadratic"], ["کواڈریٹک", "quadratic"],
  ["سیدھی لکیر", "straight line"], ["خط مستقیم", "straight line"], ["خطی", "linear"],
  ["بیک وقت مساواتیں", "simultaneous equations"], ["بیک وقت", "simultaneous"],
  ["مربع مکمل کرنا", "completing the square"], ["تکمیل مربع", "completing the square"],
  ["قطع زائد", "hyperbola"], ["ہائپربولا", "hyperbola"], ["قطع ناقص", "ellipse"], ["بیضوی", "ellipse"], ["بیضہ", "ellipse"],
  ["قطع مکافی", "parabola"], ["مکافی", "parabola"], ["شلجم نما", "parabola"], ["ماسکہ", "focus"], ["خط ہادی", "directrix"],
  ["دائرہ", "circle"], ["مرکز", "centre"], ["رداس", "radius"], ["نصف قطر", "radius"],
  ["مکعبی", "cubic"], ["مکعب", "cubic"], ["قوت نمائی", "exponential"], ["لوگارتھم", "logarithm"], ["لاگ", "logarithm"],
  ["مطلق قیمت", "modulus"], ["ماڈیولس", "modulus"], ["ناطق تفاعل", "rational functions"], ["متقارب", "asymptotes"],
  ["مقلوب", "reciprocal"], ["معکوس گراف", "reciprocal"], ["سائن", "sine"], ["جیب", "sine"], ["مثلثیات", "trigonometry"],
  ["مماس", "tangent"], ["ڈھلوان", "gradient"], ["ساکن نقاط", "stationary points"], ["ساکن نقطے", "stationary points"],
  ["تکمل", "integration"], ["رقبہ", "area"], ["فیثاغورث", "pythagoras"], ["متوازی الاضلاع", "parallelogram"],
  ["مساوی الساقین", "isosceles"], ["مثلث", "triangle"],
  // Physics
  ["مقذوف", "projectile"], ["پروجیکٹائل", "projectile"], ["سادہ ہارمونک حرکت", "simple harmonic motion"],
  ["کپیسیٹر", "capacitor"], ["کپیسٹر", "capacitor"], ["تابکاری", "radioactive"], ["نصف عمر", "half life"],
  ["معکوس مربع", "inverse square"], ["سلسلہ وار", "series"], ["سیریز", "series"], ["متوازی", "parallel"], ["پیرالل", "parallel"],
  ["سرکٹ", "circuit"], ["اوہم", "ohm"], ["ہک کا قانون", "hooke"], ["ہُک", "hooke"],
  ["رفتار وقت", "velocity time"], ["فاصلہ وقت", "distance time"], ["لہریں", "waves"], ["لہر", "waves"],
  // Statistics
  ["نارمل تقسیم", "normal distribution"], ["معمول تقسیم", "normal distribution"], ["دو رقمی تقسیم", "binomial distribution"],
  ["ہسٹوگرام", "histogram"], ["بار چارٹ", "bar charts"], ["کالمی گراف", "bar charts"], ["سکیٹر", "scatter"],
  // Computer science
  ["فلو چارٹ", "flowchart"], ["لوپ", "loops"], ["درخت", "tree"], ["ٹری", "tree"], ["بائنری سرچ", "binary search"],
  ["مختصر ترین راستہ", "shortest path"], ["ہیپ", "heaps"], ["گراف ٹراورسل", "graph traversal"],
  // Chemistry, biology, geography
  ["ایتھنول", "ethanol"], ["امونیا", "ammonia"], ["پانی", "water"], ["کاربن ڈائی آکسائیڈ", "carbon dioxide"],
  ["جلد", "skin"], ["پتے", "leaf"], ["پتی", "leaf"], ["کنٹور", "contour"], ["دریا کی وادی", "river valley"], ["وادی", "valley"],
  // Common words that carry no topic
  ["گراف", "graph"], ["مساوات", "equation"], ["مساواتیں", "equations"],
];

const SORTED = [...TERMS].sort((a, b) => b[0].length - a[0].length);
const URDU = /[\u0600-\u06FF]/;

/** Fold Urdu letter variants and drop diacritics, so "ہ" and "ه" or "ی" and "ي" match. */
const fold = (s: string) =>
  s
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u0647\u0629]/g, "\u06C1");

/** An Urdu query with its known topic words in English, or the query unchanged when it has no Urdu script. */
export function urduToSearch(query: string): string {
  if (!URDU.test(query)) return query;
  let out = ` ${fold(query).replace(/[۔،؟!?.,]/g, " ").replace(/\s+/g, " ")} `;
  // Whole words only: "جلد" (skin) must not match inside "جلدی" (soon).
  for (const [ur, en] of SORTED) {
    const key = ` ${fold(ur)} `;
    while (out.includes(key)) out = out.replace(key, ` ${en} `);
  }
  // Whatever Urdu is left (verbs, particles) is not a topic word.
  return out.replace(/[\u0600-\u06FF]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Every Urdu search term and the English words it stands for, for a native speaker's review (Unseen 2.0, 5.4). Read only. */
export const URDU_TERMS: readonly (readonly [string, string])[] = TERMS;
