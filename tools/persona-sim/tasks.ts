import type { SimTask } from "./agent";

/**
 * The tasks the simulator runs (F20). Each one is something a blind student does in their first
 * minutes, phrased as the student would say it, with a check the runner can verify. Personas are
 * fictional and describe only how the student uses the computer.
 */

export const PERSONAS = {
  nvda: "Ayesha, 15, has been blind since birth and uses NVDA with the keyboard only. She knows screen readers well but has never used Unseen.",
  newcomer: "Bilal, 12, lost his sight last year. He uses a screen reader slowly, reads every announcement and does not know keyboard shortcuts yet.",
  teacher: "Ms Khan, a teacher of the visually impaired who is blind herself and checks tools before giving them to students.",
} as const;

export const TASKS: SimTask[] = [
  {
    id: "explore-vertex",
    persona: PERSONAS.nvda,
    // The parabola is named, because the page's first diagram can change (it did on 2026-12-28, and the
    // check then failed a student who gave the right vertex of the other curve).
    start: "/explore?preset=fixture-parabola",
    goal: "Start exploring the diagram and find the vertex (the turning point) of the parabola. Then say its coordinates.",
    check: { answer: String.raw`2\s*,\s*(-|minus\s*)1` },
  },
  {
    id: "learn-flowchart",
    persona: PERSONAS.newcomer,
    start: "/learn",
    goal: "Open the lesson about flowcharts for grade 9 computer science.",
    check: { path: "/learn/g9-cs-flowcharts" },
  },
  {
    id: "book-limit",
    persona: PERSONAS.teacher,
    start: "/book",
    goal: "Find out how many pages of a textbook PDF can be read in one run. Answer with the number.",
    check: { answer: String.raw`\b30\b` },
  },
  {
    id: "speak-french",
    persona: PERSONAS.nvda,
    start: "/voice",
    goal: "Make the app speak French.",
    check: { tree: 'radio "French (français)" [checked]' },
  },
  // Unseen 2.0 pages.
  {
    id: "v2-reader-sample",
    persona: PERSONAS.nvda,
    start: "/v2/reader",
    goal: "Open the built in sample document and read it. What is the lowest or highest point of a parabola called? Answer with the word.",
    check: { answer: String.raw`\bvertex\b` },
  },
  {
    id: "v2-lights-out-reading",
    persona: PERSONAS.teacher,
    start: "/v2/lights-out",
    goal: "Start task 3 with the lights off, listen to the short passage and answer its question. Answer with the place the passage names.",
    check: { answer: String.raw`green leaves` },
  },
  {
    id: "demo-path",
    persona: PERSONAS.teacher,
    start: "/demo",
    goal: "Go through the demo to the stop about a cloud plan you can hear. After a cache is added, what happens to the echo? Answer in a few words.",
    check: { answer: "sooner|shrink" },
  },
  {
    id: "studio-mission",
    persona: PERSONAS.nvda,
    start: "/v2/cloud/studio",
    goal: "Choose the school audio library mission, then ask the coach why the worker part is in your plan, and answer with what the coach told you.",
    check: { heard: "audio library", answer: String.raw`work|request|code|run|answer|lesson|record|file` },
  },
  // The four studio tools of Phase 34. Mental map, architect and Braille card run on the device with no AI;
  // point first asks the coach live, the same way studio-mission does.
  {
    id: "studio-mental-map",
    persona: PERSONAS.nvda,
    start: "/v2/cloud/studio",
    goal:
      'Choose the school audio library mission. Put back the missing part: type CloudFront in "Find a part" and press "Add CloudFront". Then in the field "From" select Student, in the field "To" select CloudFront and press "Connect". Then select From CloudFront, To Recorded lessons and press "Connect" again. ' +
      'Then press "Give me a path to walk". In "The path, part by part" type: Student then Library door then Library worker then Lesson list. Press "Check my path" and answer with what you heard.',
    // The longest path to a data store in this plan is Student, Library door, Library worker, Lesson list (recall.ts).
    // The good news about the filled hole may come first in the same announcement.
    check: { heardMatch: String.raw`(^|whole again\. )Yes\. .*all real`, answer: String.raw`\byes\b` },
  },
  {
    id: "studio-architect",
    persona: PERSONAS.teacher,
    start: "/v2/cloud/studio",
    goal:
      'Choose the school audio library mission. In "Order" type exactly: add SQS called Line after Library door. Press "Add order" once. Then press "Check the build" and answer with what you heard.',
    // No friend builds the order, so the build lacks the new part. The list must hold exactly one order.
    check: { heard: "Missing", treeMatch: String.raw`list "Orders for the builder":\n\s*- listitem: [^\n]*(\n(?!\s*- listitem)|$)` },
  },
  {
    id: "studio-braille-card",
    persona: PERSONAS.nvda,
    start: "/v2/cloud/studio",
    goal: 'Choose the school audio library mission, then activate the "Read the card" button in the Braille card section. Answer with the first words the card said.',
    // The card starts with the title and the count of parts, which choosing the mission never says.
    check: { heardMatch: String.raw`The school audio library\. \d+ parts? and \d+ links?`, answer: "audio library" },
  },
  {
    id: "studio-point-first",
    persona: PERSONAS.nvda,
    start: "/v2/cloud/studio",
    goal:
      'Choose the school audio library mission. Turn on the "Point first" checkbox. In "Your question" type: Why is the Library worker in my plan? and press "Ask". When you hear the short point, press "Say more" and answer with what the coach told you.',
    check: { heardMatch: String.raw`Press Say more for the rest\.`, answer: String.raw`work|request|code|run|answer|lesson|record|file` },
  },
  {
    id: "desk-working",
    persona: PERSONAS.nvda,
    start: "/v2/desk",
    goal: "Open the sample homework, then in your working add the step 2x + 4 = 10 and the step 2x = 6, and copy your working for WhatsApp.",
    check: { heard: "Copied" },
  },
  {
    id: "v2-lab-layers",
    persona: PERSONAS.newcomer,
    start: "/v2/lab?preset=fixture-parabola",
    goal: "Start the lab, add the key points with the layer keys, and find the lowest point of the curve. Then say its coordinates.",
    check: { answer: String.raw`2\s*,\s*(-|minus\s*)1` },
  },
  {
    id: "v2-water",
    persona: PERSONAS.nvda,
    start: "/v2/chemistry",
    goal: "Find out how many hydrogen atoms a water molecule has. Answer with the number.",
    check: { answer: String.raw`\b(2|two)\b` },
  },
  {
    id: "v2-study-honest",
    persona: PERSONAS.teacher,
    start: "/v2/costs",
    goal: "Find out whether results of a study with blind students have been measured yet. Answer yes or no and say what the page calls them.",
    // The page says both: the heading "What is not measured yet" and "these stay pending".
    check: { answer: String.raw`pending|not measured` },
  },
  {
    id: "v2-offline",
    persona: PERSONAS.newcomer,
    start: "/v2/offline",
    goal: "You listen with your screen reader. Find out whether you must save lesson tours to hear them with no internet. Answer yes or no.",
    check: { answer: String.raw`^\W*no\b` },
  },
  {
    id: "v2-class-qr",
    persona: PERSONAS.teacher,
    start: "/v2/class",
    goal: "You have not opened a class yet. Find out what you must do first, before this page can show students a QR code. Answer in a few words; do not make up a code.",
    check: { answer: String.raw`live class|teacher page` },
  },
];
