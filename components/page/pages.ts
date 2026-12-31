import type { Metadata } from "next";

/**
 * Every page of the site: its address, its name and what you do there (PLAN 5b, "One list of names").
 * The header, the menu, the list at the end of Home, the tab titles, the headings and Offline all take
 * the names from here, so what you press is what the page is called.
 */
export interface PageInfo {
  href: string;
  /** What a link to the page says, and what the page itself is called. */
  title: string;
  /** What you do there, in a few plain words: under the name in the menu. */
  hint: string;
  /** The same in a full sentence, for Offline and for search engines. */
  purpose: string;
}

export const PAGES = {
  explore: {
    href: "/explore",
    title: "Hear a graph",
    hint: "Follow a line with the arrow keys.",
    purpose:
      "Choose a graph or a diagram and follow its line by sound, touch or keyboard.",
  },
  surface: {
    href: "/surface",
    title: "3D surfaces",
    hint: "Walk over hills and valleys by ear.",
    purpose:
      "Walk over a 3D surface by sound: a higher place has a higher sound.",
  },
  library: {
    href: "/library",
    title: "Diagram library",
    hint: "Diagrams that teachers shared.",
    purpose:
      "Search the diagrams that teachers have shared and open one to hear it.",
  },
  equation: {
    href: "/equation",
    title: "Make a graph",
    hint: "Type an equation and hear it.",
    purpose:
      "Type an equation. Unseen draws the graph, and you can hear it and print it.",
  },
  photo: {
    href: "/photo",
    title: "Photo of a graph",
    hint: "Unseen turns it into sound.",
    purpose:
      "Take a photo of a graph in a book. Unseen turns it into a graph you can hear.",
  },
  pageLesson: {
    href: "/page-lesson",
    title: "Photo of a book page",
    hint: "Unseen reads the page to you.",
    purpose:
      "Take a photo of a textbook page. Unseen reads it to you, with its equations and diagrams.",
  },
  book: {
    href: "/book",
    title: "PDF to audio book",
    hint: "Choose the pages and listen.",
    purpose: "Open a textbook PDF and choose the pages you want to hear.",
  },
  learn: {
    href: "/learn",
    title: "Lessons",
    hint: "60 topics in maths and science.",
    purpose:
      "60 lessons you can hear, in maths and science, from grade 9 to first-year university.",
  },
  topic: {
    href: "/learn",
    title: "Lesson",
    hint: "",
    purpose: "Listen to the idea, explore its diagram, then practise.",
  },
  challenge: {
    href: "/challenge",
    title: "Listening game",
    hint: "Find a hidden point by ear.",
    purpose: "The graph is hidden. Find a point on it by ear.",
  },
  join: {
    href: "/join",
    title: "Join a class",
    hint: "Type the code from your teacher.",
    purpose:
      "Type the code from your teacher and follow the lesson on your own device.",
  },
  studyClass: {
    href: "/learn/class",
    title: "My study class",
    hint: "Your topics and tests.",
    purpose: "The topics and tests from your teacher, in one place.",
  },
  test: {
    href: "/learn/class",
    title: "Test",
    hint: "",
    purpose: "Know what is left, then hand in when you are ready.",
  },
  homework: {
    href: "/homework",
    title: "Homework",
    hint: "Open it with a code.",
    purpose: "Open your homework with the code from your teacher.",
  },
  teacher: {
    href: "/teacher",
    title: "For teachers",
    hint: "Homework, classes and tests.",
    purpose:
      "Prepare diagrams, set homework, teach a live class and give tests.",
  },
  embed: {
    href: "/embed",
    title: "Player for your website",
    hint: "Put a graph in any web page.",
    purpose: "A small player that puts a graph you can hear in any web page.",
  },
  impact: {
    href: "/impact",
    title: "Usage numbers",
    hint: "What has been used so far.",
    purpose: "What has been used so far, and what each number means.",
  },
  voice: {
    href: "/voice",
    title: "Voice settings",
    hint: "Choose who speaks and how fast.",
    purpose: "Choose who speaks, how fast and in which language.",
  },
  offline: {
    href: "/offline",
    title: "Use without internet",
    hint: "Save lessons on this device.",
    purpose:
      "What works without internet, and lessons you can save on this device.",
  },
  privacy: {
    href: "/privacy",
    title: "Privacy",
    hint: "What happens to your work.",
    purpose: "What happens to your work, in short answers.",
  },
  demo: { href: "/demo", title: "Three minute demo", hint: "Six short stops for judges.", purpose: "The same path as the demo video: Lights Out, a document by ear, checked math, a cloud plan you can hear, an outage drill and what is real today." },
  start: { href: "/start", title: "Start here", hint: "Five short steps for your first visit.", purpose: "Your first two minutes: choose how Unseen speaks, check your headphones, hear a graph and a cloud story, then pick where to go." },
  help: {
    href: "/help",
    title: "Help",
    hint: "Keys, first steps and feedback.",
    purpose: "How to start with a screen reader or without one, every key, and how to tell us what to fix.",
  },
  accessibility: {
    href: "/accessibility",
    title: "Accessibility",
    hint: "How it is tested, and what is not yet.",
    purpose: "How Unseen is built and tested for blind and low vision students, and what is not ready yet.",
  },
  terms: {
    href: "/terms",
    title: "Terms of use",
    hint: "Free to use, in plain words.",
    purpose: "The plain terms for using Unseen: free, for learning, with no guarantee.",
  },
  /** Unseen 2.0 pages, reached from the menu (components/ui/siteMap.ts). */
  v2Lab: {
    href: "/v2/lab",
    title: "Layered lab",
    hint: "Hear a diagram in layers.",
    purpose: "Hear a diagram in three layers, ping it by sonar, sweep it as music and export it for touch.",
  },
  v2Chemistry: {
    href: "/v2/chemistry",
    title: "Chemistry lab",
    hint: "Walk a molecule atom by atom.",
    purpose: "Walk molecules atom by atom by ear, build your own and print them for touch.",
  },
  v2Reader: { href: "/v2/reader", title: "Document reader", hint: "Hear a PDF or a chat, line by line.", purpose: "Hear a PDF, a page photo or a WhatsApp chat sentence by sentence, and explore its diagrams with the Conductor." },
  v2Desk: { href: "/v2/desk", title: "Homework desk", hint: "Hear homework, solve it, send working.", purpose: "Hear your homework from a WhatsApp chat or a PDF, solve it step by step beside it, then copy your working to send to your teacher." },
  v2Scratchpad: { href: "/v2/scratchpad", title: "Math scratchpad", hint: "Write working, hear any step again.", purpose: "Write math working step by step, hear any step again on one key and check that each step follows." },
  v2Cloud: { href: "/v2/cloud", title: "AWS Playground by Ear", hint: "Learn the cloud by ear.", purpose: "Hear stories about the cloud, build small apps by keyboard, link parts, run them, hear them breathe and ask a mentor for the right part." },
  v2Studio: { href: "/v2/cloud/studio", title: "Cloud studio", hint: "Build an app with an AI coach by ear.", purpose: "Build a small cloud app of your own by keyboard, with an AI coach that explains, gives hints, sets challenges and checks your explanation." },
  v2Track: { href: "/v2/cloud/track", title: "Cloud practice track", hint: "Cloud basics by sound, spaced out.", purpose: "Practice cloud basics by sound: spaced questions, a guess before each answer and progress by domain." },
  v2TourMaker: { href: "/v2/tour-maker", title: "Tour maker", hint: "Make a spoken tour of a diagram.", purpose: "Make a spoken tour of a diagram with your own notes and share it as a link." },
  v2LightsOut: { href: "/v2/lights-out", title: "Lights Out", hint: "Two minutes in a blind student's place.", purpose: "Spend two minutes in a blind student's place: the screen goes dark and you solve a task by ear and keyboard." },
  v2Check: { href: "/v2/check", title: "Check a shared diagram", hint: "See what a student heard.", purpose: "See the layers, key points and checks of a diagram a student shared." },
  v2Tlx: { href: "/v2/tlx", title: "Workload recorder", hint: "Rate a task, with no personal data.", purpose: "Record NASA-TLX workload after a task, with no personal data." },
  v2Kit: { href: "/v2/kit", title: "Teacher kit", hint: "Touch files for a whole subject.", purpose: "Make one ZIP of touch files for a level and a subject." },
  v2Costs: { href: "/v2/costs", title: "What it costs", hint: "Every number with its source.", purpose: "See what Unseen costs to run, what touch output costs, and what is not measured yet." },
  v2Syllabus: { href: "/v2/syllabus", title: "Syllabus", hint: "Lessons by board and class.", purpose: "See which class and subject each lesson belongs to on the Punjab, Federal and Sindh boards." },
  v2Offline: { href: "/v2/offline", title: "Offline tours of a level", hint: "Every tour of a level, saved in one step.", purpose: "Save the spoken tour of every lesson in a level for use with no connection." },
  v2Class: { href: "/v2/class", title: "Classroom tools", hint: "QR join code and a laser pointer.", purpose: "Show a QR code to join a live class and point at places students hear." },
  v2Tour: { href: "/v2/tour", title: "Site tour", hint: "Seven stops in five minutes.", purpose: "Take a five minute tour of Unseen 2.0: layers, sonar, the blindfold challenge, chemistry and touch exports." },
} satisfies Record<string, PageInfo>;

export const pageMetadata = (page: PageInfo): Metadata => ({
  title: `${page.title}: Unseen`,
  description: page.purpose,
});
