/**
 * Spoken language packs (ADR-039, ADR-055). Each pack rewrites the engine's own fixed English
 * sentences ("Vertex at 2, minus 1", "Trace mode: ...") and swaps the math words it knows. Fixed
 * tables, never a model: exact, free and offline. Digits stay digits, because every voice reads
 * them in its own language. Titles and labels written by people stay as written.
 *
 * Native speakers should review every table before launch; each pack is plain data to make that easy.
 */

export type SpeechLanguage = "en" | "ur" | "hi" | "ar" | "es" | "fr";

export interface LanguagePack {
  /** The assistant's and voice control's fixed replies, one sentence at a time (ADR-062); null when unknown. */
  replies?: (sentence: string) => string | null;
  /** The engine's fixed sentences in this language. `a` to `d` are numbers already prefixed with the minus word. */
  s: {
    root: (a: string) => string;
    vertex: (a: string, b: string) => string;
    peak: (a: string, b: string) => string;
    lowest: (a: string, b: string) => string;
    crossesY: (a: string) => string;
    meets: (p: string, q: string, a: string, b: string) => string;
    onAt: (l: string, a: string, b: string) => string;
    onUndefined: (l: string, a: string) => string;
    at: (a: string, b: string) => string;
    atRel: (a: string, b: string, rel: "on" | "near" | "far from", l: string) => string;
    nowTracing: (l: string) => string;
    oneCurve: string;
    noLandmarks: string;
    trace: string;
    free: string;
    walk: string;
    traceNeedsCurve: string;
    slower: string;
    faster: string;
    normal: string;
    speaking: string;
    already: string;
    range: (a: string, b: string, c: string, d: string) => string;
    landmarks: (n: string) => string;
    oneLandmark: string;
    passed: (n: string) => string;
  };
  /** The word read before a negative number. */
  minus: string;
  /** Multi word math phrases inside longer text. */
  phrases: [english: string, local: string][];
  /** Single math words, swapped only in sentences that are pure math. */
  words: Record<string, string>;
  /** Text already in this language's script is left alone. */
  script?: RegExp;
  stop: string;
  comma: string;
}

const MATH = (w: Record<string, string>) => w;

export const HINDI: LanguagePack = {
  s: {
    root: (a) => `मूल, x बराबर ${a}`,
    vertex: (a, b) => `शीर्ष ${a}, ${b} पर`,
    peak: (a, b) => `शिखर ${a}, ${b} पर`,
    lowest: (a, b) => `सबसे निचला बिंदु ${a}, ${b} पर`,
    crossesY: (a) => `y अक्ष को ${a} पर काटता है`,
    meets: (p, q, a, b) => `${p} और ${q} ${a}, ${b} पर मिलते हैं`,
    onAt: (l, a, b) => `${l} पर, x ${a}, y ${b}`,
    onUndefined: (l, a) => `${l} पर, x ${a}, यहाँ यह परिभाषित नहीं है`,
    at: (a, b) => `x ${a}, y ${b}`,
    atRel: (a, b, rel, l) => `x ${a}, y ${b}, ${l} ${{ on: "पर", near: "के पास", "far from": "से दूर" }[rel]}`,
    nowTracing: (l) => `अब ${l} पर चल रहे हैं`,
    oneCurve: "यहाँ केवल एक वक्र है।",
    noLandmarks: "यहाँ कोई मुख्य बिंदु नहीं।",
    trace: "ट्रेस मोड: बाएँ और दाएँ वक्र के साथ चलते हैं।",
    free: "मुक्त मोड: तीर हर दिशा में चलते हैं।",
    walk: "वॉक मोड: बाएँ और दाएँ रास्ता चुनते हैं, नीचे उस पर चलता है, ऊपर वापस जाता है।",
    traceNeedsCurve: "ट्रेस मोड के लिए वक्र चाहिए। इस चित्र में कोई नहीं है।",
    slower: "धीरे बोल रहा हूँ।",
    faster: "तेज़ बोल रहा हूँ।",
    normal: "सामान्य गति।",
    speaking: "अब मैं हिंदी बोलूँगा।",
    already: "यह पहले से यही है।",
    range: (a, b, c, d) => `x ${a} से ${b} तक, y ${c} से ${d} तक।`,
    landmarks: (n) => `${n} मुख्य बिंदु। उन पर जाने के लिए L दबाएँ।`,
    oneLandmark: "1 मुख्य बिंदु। उस पर जाने के लिए L दबाएँ।",
    passed: (n) => `${n} मुख्य बिंदुओं से गुज़रे`,
  },
  minus: "ऋण",
  phrases: [
    ["divided by", "भाग"],
    ["to the power of", "की घात"],
    ["square root of", "का वर्गमूल"],
    ["is greater than", "से बड़ा है"],
    ["is less than", "से छोटा है"],
    ["y axis", "y अक्ष"],
    ["x axis", "x अक्ष"],
  ],
  words: MATH({
    equals: "बराबर", plus: "धन", minus: "ऋण", negative: "ऋण", times: "गुणा", squared: "वर्ग", cubed: "घन", root: "मूल", roots: "मूल",
    vertex: "शीर्ष", peak: "शिखर", curve: "वक्र", curves: "वक्र", point: "बिंदु", points: "बिंदु", line: "रेखा", lines: "रेखाएँ", circle: "वृत्त",
    parabola: "परवलय", triangle: "त्रिभुज", angle: "कोण", degrees: "डिग्री", slope: "ढलान", equation: "समीकरण", diagram: "चित्र", and: "और", or: "या", zero: "शून्य",
  }),
  script: /[ऀ-ॿ]/,
  stop: "।",
  comma: ",",
};

export const ARABIC: LanguagePack = {
  s: {
    root: (a) => `جذر، x تساوي ${a}`,
    vertex: (a, b) => `الرأس عند ${a}، ${b}`,
    peak: (a, b) => `القمة عند ${a}، ${b}`,
    lowest: (a, b) => `أدنى نقطة عند ${a}، ${b}`,
    crossesY: (a) => `يقطع محور y عند ${a}`,
    meets: (p, q, a, b) => `${p} و ${q} يلتقيان عند ${a}، ${b}`,
    onAt: (l, a, b) => `على ${l} عند x ${a}، y ${b}`,
    onUndefined: (l, a) => `على ${l} عند x ${a}، حيث هو غير معرّف`,
    at: (a, b) => `x ${a}، y ${b}`,
    atRel: (a, b, rel, l) => `x ${a}، y ${b}، ${{ on: "على", near: "قرب", "far from": "بعيدًا عن" }[rel]} ${l}`,
    nowTracing: (l) => `الآن نتتبع ${l}`,
    oneCurve: "يوجد منحنى واحد فقط هنا.",
    noLandmarks: "لا توجد نقاط مهمة هنا.",
    trace: "وضع التتبع: اليمين واليسار يتبعان المنحنى.",
    free: "الوضع الحر: الأسهم تتحرك في كل اتجاه.",
    walk: "وضع المشي: اليمين واليسار يختاران طريقًا، والأسفل يتبعه، والأعلى يعود.",
    traceNeedsCurve: "وضع التتبع يحتاج إلى منحنى. هذا الرسم ليس فيه منحنى.",
    slower: "أتحدث أبطأ.",
    faster: "أتحدث أسرع.",
    normal: "السرعة العادية.",
    speaking: "سأتحدث بالعربية الآن.",
    already: "هذا هو الإعداد الحالي.",
    range: (a, b, c, d) => `x من ${a} إلى ${b}، y من ${c} إلى ${d}.`,
    landmarks: (n) => `${n} نقاط مهمة. اضغط L لزيارتها.`,
    oneLandmark: "نقطة مهمة واحدة. اضغط L لزيارتها.",
    passed: (n) => `مررت بـ ${n} نقاط مهمة`,
  },
  minus: "سالب",
  phrases: [
    ["divided by", "مقسوم على"],
    ["to the power of", "أس"],
    ["square root of", "الجذر التربيعي لـ"],
    ["is greater than", "أكبر من"],
    ["is less than", "أصغر من"],
    ["y axis", "محور y"],
    ["x axis", "محور x"],
  ],
  words: MATH({
    equals: "يساوي", plus: "زائد", minus: "ناقص", negative: "سالب", times: "ضرب", squared: "تربيع", cubed: "تكعيب", root: "جذر", roots: "جذور",
    vertex: "رأس", peak: "قمة", curve: "منحنى", curves: "منحنيات", point: "نقطة", points: "نقاط", line: "خط", lines: "خطوط", circle: "دائرة",
    parabola: "قطع مكافئ", triangle: "مثلث", angle: "زاوية", degrees: "درجات", slope: "ميل", equation: "معادلة", diagram: "رسم", and: "و", or: "أو", zero: "صفر",
  }),
  script: /[؀-ۿ]/,
  stop: ".",
  comma: "،",
};

export const SPANISH: LanguagePack = {
  s: {
    root: (a) => `Raíz en x igual a ${a}`,
    vertex: (a, b) => `Vértice en ${a}, ${b}`,
    peak: (a, b) => `Máximo en ${a}, ${b}`,
    lowest: (a, b) => `Punto más bajo en ${a}, ${b}`,
    crossesY: (a) => `Corta el eje y en ${a}`,
    meets: (p, q, a, b) => `${p} y ${q} se cortan en ${a}, ${b}`,
    onAt: (l, a, b) => `En ${l}, x ${a}, y ${b}`,
    onUndefined: (l, a) => `En ${l}, x ${a}, donde no está definida`,
    at: (a, b) => `x ${a}, y ${b}`,
    atRel: (a, b, rel, l) => `x ${a}, y ${b}, ${{ on: "sobre", near: "cerca de", "far from": "lejos de" }[rel]} ${l}`,
    nowTracing: (l) => `Ahora sigues ${l}`,
    oneCurve: "Aquí solo hay una curva.",
    noLandmarks: "Aquí no hay puntos clave.",
    trace: "Modo trazo: izquierda y derecha siguen la curva.",
    free: "Modo libre: las flechas se mueven en todas las direcciones.",
    walk: "Modo recorrido: izquierda y derecha eligen un camino, abajo lo sigue, arriba vuelve.",
    traceNeedsCurve: "El modo trazo necesita una curva. Este diagrama no tiene ninguna.",
    slower: "Hablo más despacio.",
    faster: "Hablo más rápido.",
    normal: "Velocidad normal.",
    speaking: "Ahora hablo en español.",
    already: "Ya está así.",
    range: (a, b, c, d) => `x va de ${a} a ${b}, y de ${c} a ${d}.`,
    landmarks: (n) => `${n} puntos clave. Pulsa L para visitarlos.`,
    oneLandmark: "1 punto clave. Pulsa L para visitarlo.",
    passed: (n) => `Pasaste por ${n} puntos clave`,
  },
  minus: "menos",
  phrases: [
    ["divided by", "entre"],
    ["to the power of", "elevado a"],
    ["square root of", "raíz cuadrada de"],
    ["is greater than", "es mayor que"],
    ["is less than", "es menor que"],
    ["y axis", "eje y"],
    ["x axis", "eje x"],
  ],
  words: MATH({
    equals: "es igual a", plus: "más", minus: "menos", negative: "menos", times: "por", squared: "al cuadrado", cubed: "al cubo", root: "raíz", roots: "raíces",
    vertex: "vértice", peak: "máximo", curve: "curva", curves: "curvas", point: "punto", points: "puntos", line: "recta", lines: "rectas", circle: "circunferencia",
    parabola: "parábola", triangle: "triángulo", angle: "ángulo", degrees: "grados", slope: "pendiente", equation: "ecuación", diagram: "diagrama", and: "y", or: "o", zero: "cero",
  }),
  stop: ".",
  comma: ",",
};

export const FRENCH: LanguagePack = {
  s: {
    root: (a) => `Racine en x égal ${a}`,
    vertex: (a, b) => `Sommet en ${a}, ${b}`,
    peak: (a, b) => `Maximum en ${a}, ${b}`,
    lowest: (a, b) => `Point le plus bas en ${a}, ${b}`,
    crossesY: (a) => `Coupe l'axe des y en ${a}`,
    meets: (p, q, a, b) => `${p} et ${q} se coupent en ${a}, ${b}`,
    onAt: (l, a, b) => `Sur ${l}, x ${a}, y ${b}`,
    onUndefined: (l, a) => `Sur ${l}, x ${a}, où elle n'est pas définie`,
    at: (a, b) => `x ${a}, y ${b}`,
    atRel: (a, b, rel, l) => `x ${a}, y ${b}, ${{ on: "sur", near: "près de", "far from": "loin de" }[rel]} ${l}`,
    nowTracing: (l) => `Tu suis maintenant ${l}`,
    oneCurve: "Il n'y a qu'une courbe ici.",
    noLandmarks: "Aucun point clé ici.",
    trace: "Mode tracé : gauche et droite suivent la courbe.",
    free: "Mode libre : les flèches vont dans toutes les directions.",
    walk: "Mode parcours : gauche et droite choisissent un chemin, bas le suit, haut revient.",
    traceNeedsCurve: "Le mode tracé a besoin d'une courbe. Ce schéma n'en a pas.",
    slower: "Je parle plus lentement.",
    faster: "Je parle plus vite.",
    normal: "Vitesse normale.",
    speaking: "Je parle français maintenant.",
    already: "C'est déjà le réglage.",
    range: (a, b, c, d) => `x va de ${a} à ${b}, y de ${c} à ${d}.`,
    landmarks: (n) => `${n} points clés. Appuie sur L pour les visiter.`,
    oneLandmark: "1 point clé. Appuie sur L pour le visiter.",
    passed: (n) => `${n} points clés passés`,
  },
  minus: "moins",
  phrases: [
    ["divided by", "divisé par"],
    ["to the power of", "puissance"],
    ["square root of", "racine carrée de"],
    ["is greater than", "est supérieur à"],
    ["is less than", "est inférieur à"],
    ["y axis", "axe des y"],
    ["x axis", "axe des x"],
  ],
  words: MATH({
    equals: "égale", plus: "plus", minus: "moins", negative: "moins", times: "fois", squared: "au carré", cubed: "au cube", root: "racine", roots: "racines",
    vertex: "sommet", peak: "maximum", curve: "courbe", curves: "courbes", point: "point", points: "points", line: "droite", lines: "droites", circle: "cercle",
    parabola: "parabole", triangle: "triangle", angle: "angle", degrees: "degrés", slope: "pente", equation: "équation", diagram: "schéma", and: "et", or: "ou", zero: "zéro",
  }),
  stop: ".",
  comma: ",",
};
