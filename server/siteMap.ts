import { topicById } from "@unseen/curriculum";
import { speakable } from "@unseen/engine";
import { PAGES } from "@/components/page/pages";

/**
 * What a page says about itself on arrival (ADR-022, POST /api/voices/page): its title, what it is for
 * and what to do there. The title and the purpose come from the page's own entry in PAGES.
 */

/** The embedded player has no narrator, and Home has no entry in PAGES. */
export type PageId = "home" | Exclude<keyof typeof PAGES, "embed">;

/**
 * What to do on each page, in order. Words in [brackets] are the name of a control: they are spoken
 * without the brackets, and siteMap.test.ts looks for them on the page, so a new name on a button
 * cannot leave a wrong one here.
 */
export const STEPS: Record<PageId, string[]> = {
  home: ["Press [Hear this graph] to hear a curve. A higher sound is a higher point.", "The main menu opens every page."],
  explore: [
    "Choose a category and a diagram.",
    "Press [Start exploring], then use the arrow keys or the buttons under the graph. Pitch is height, and left and right are in your ears.",
    "Press L for the next key point, W for where am I and H for all keys.",
    "[Touch copy] makes the diagram for Braille, print or a 3D printer.",
  ],
  challenge: [
    "Check your headphones first, then choose a challenge. Each one says what to find.",
    "Press [Start with the graph hidden] and move with the left and right arrow keys.",
    "Press Space or [Lock my guess] when you think you are there.",
  ],
  equation: [
    "Type up to four equations, for example y equals x squared minus 4 x plus 3.",
    "Press [Make diagram]. It is exact and ready at once.",
    "Press [Hear it in the sound explorer] to explore it.",
  ],
  photo: [
    "Choose a clear photo of one graph or one circuit.",
    "Press [Convert]. Reading and checking it take about 20 seconds.",
    "Hear how sure Unseen is and what to check, then press [Open and hear].",
  ],
  pageLesson: [
    "Choose a photo of a whole textbook page and press [Read the page].",
    "[Next], [Repeat] and [Previous] move through its parts in reading order.",
    "At a diagram, press [Convert this diagram] to hear it.",
  ],
  book: ["Choose a PDF, then the first and the last page you want to hear.", "Press [Read the pages], then [Play].", "[Download HTML] and [Download text] keep the book for later."],
  surface: [
    "Choose a surface, or type a rule for its height.",
    "Press [Explore this surface] and walk with the arrow keys. A higher place has a higher sound.",
    "Press Enter to hear which way is uphill, R for the whole row and C for the whole column.",
  ],
  learn: ["Go on with your last lesson, or choose a level and a subject.", "[Search topics] finds a topic by its name."],
  topic: [
    "Listen to the study text, then press [Start exploring] to hear the diagram.",
    "Press [Mark as studied] when it is clear, then do the practice tasks. Each one has three hints.",
  ],
  studyClass: ["Type the class code and your first name, then press [Join the class].", "Your topics and your tests are listed here."],
  test: [
    "The time starts when you press [Start test] and does not stop. Press I to hear what is left.",
    "Answer each task in its diagram. The last answer you save counts.",
    "Press [Hand in] when you are done. When the time is up, your saved answers are handed in by themselves.",
  ],
  homework: ["Type the code your teacher gave you and your name.", "Press [Start exploring], find the answer by sound and mark it.", "Press [Submit]. You hear your result at once."],
  join: ["Type the 6 digit code and your name, then press [Join class].", "Explore at your own pace. When your teacher changes a value, you hear the curve change.", "[I found it] and [I need help] tell your teacher."],
  teacher: ["Sign in, or create an account.", "Homework, live classes, study classes and tests start from the diagrams in [My library].", "A diagram stays private until you press [Publish]."],
  library: ["Type what you are looking for and press [Search].", "Open a result to explore it by sound."],
  voice: ["Choose who speaks: Unseen, or your own screen reader.", "Choose a voice, a style and a speed, then press [Try my choice].", "[How diagrams sound] changes the sound of the graphs."],
  impact: ["Each number says what it counts and for which time.", "Press [Hear this chart] to listen to a chart. Every chart also has a table."],
  offline: ["The lists say what works on this device now, what needs a download and what needs a connection.", "[Remove offline copy] frees the space of a saved lesson."],
  privacy: ["For everything you share, it says who sees it, what it is for and how it goes away."],
  demo: ["Six stops, about three minutes. Each stop has Do it for me, so it works without headphones.", "Press S or Skip this step to skip a stop."],
  start: ["Five steps: how Unseen speaks, headphones, a first graph, a cloud story and where next.", "Press S or Skip this step to skip any step."],
  help: ["First steps with a screen reader or without one, then every key.", "At the end, rate a page and press [Send] to tell us what to fix."],
  accessibility: ["What Unseen aims for, how it is tested, and what is not ready yet."],
  terms: ["The few rules for using Unseen, in plain words. It is free."],
  v2Lab: [
    "Choose a diagram and press Start. Layer 1 is the shape alone; press 2 and 3 to add the axes, key points, grid and labels.",
    "Press O for an overview, P for a sonar ping, S to sweep the curve as music, X for the highest or lowest point and B for the Braille line.",
    "Press E to export a 3D print, swell paper, a slate guide or a glue stencil. Alt U switches between English and Urdu.",
  ],
  v2Chemistry: ["Open a molecule to walk it atom by atom. Each element has its own sound.", "To build one, type the atoms and the bonds by number, then check and build."],
  v2Reader: ["Open a PDF, a page photo or a WhatsApp chat. Space reads and pauses, N and P move by block, S repeats and D goes to the next diagram.", "At a diagram the Conductor guides you, then brings you back to the same sentence."],
  v2Desk: ["Open the homework on the left. F6 moves between the homework and your working.", "Add each step, then Copy for WhatsApp sends your working as text."],
  v2Scratchpad: ["Type or say a step and press Add. Each step is checked against the one before it.", "Alt 1 to Alt 9 read a step again, Alt 0 reads them all."],
  v2Cloud: ["Level 0 is four short stories. Then build small apps by keyboard, link the parts and run them.", "Press Play my plan to hear it breathe; ask the mentor when you are stuck."],
  v2Studio: ["Choose a mission or tell the coach your own idea, then find the missing part.", "Ask your coach why a part is there, take a hint, take a challenge or teach it back."],
  v2Track: ["Start a session for five questions. Make your guess, then hear why. Questions you miss come back sooner.", "Practice only: it does not certify anyone."],
  v2TourMaker: ["Pick a diagram, explore it, write a note and add a stop. Copy the link to share your tour.", "Open a tour link to hear it stop by stop."],
  v2LightsOut: ["Choose a task. The screen goes dark and you have two minutes, by ear and keyboard. Escape turns the lights back on."],
  v2Check: ["It checks the shared diagram again on this device and lists its layers, key points and gaps."],
  v2Tlx: ["Name the condition and the task, rate each of the six scales from 0 to 100, then save.", "Export CSV gives every session; nothing leaves the device before that."],
  v2Kit: ["Choose a level and a subject, then make the kit. It downloads as one ZIP."],
  v2Costs: ["Three tables: running Unseen, making touch diagrams, and what is not measured yet."],
  v2Syllabus: ["Choose your board. Each lesson shows its class and subject; type the chapter from your own book."],
  v2Offline: ["Choose a level, then save every tour of it in your natural voice.", "Tours already saved are skipped; you can stop after any tour."],
  v2Class: ["Type the code of your open class to show its QR code.", "Then point at a key point, or type x and y; every student hears where."],
  v2Tour: ["Seven links in order, about five minutes. Lite mode is at the end."],
};

/** Two pages have an address of their own for each topic and each test. */
const TOPIC = /^\/learn\/([a-z0-9-]+)$/;
const TEST = /^\/learn\/class\/test\/[\w-]+$/;

export function pageOf(path: string): PageId | null {
  if (path === "/") return "home";
  if (TEST.test(path)) return "test";
  const id = (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((p) => PAGES[p].href === path);
  if (id && id !== "embed") return id;
  return topicById(TOPIC.exec(path)?.[1] ?? "") ? "topic" : null;
}

/** The words for one address, or null when there is no such page. */
export function pageSummary(path: string): string | null {
  const id = pageOf(path);
  if (!id) return null;
  const topic = id === "topic" ? topicById(TOPIC.exec(path)![1]!) : undefined;
  const intro = id === "home" ? ["Unseen.", "A website for blind students. It turns graphs into sound, Braille and 3D prints."] : [`${topic ? speakable(topic.title) : PAGES[id].title}.`, PAGES[id].purpose];
  return [...intro, ...STEPS[id], "Press V to give a voice command, or say help."].join(" ").replace(/[[\]]/g, "");
}
