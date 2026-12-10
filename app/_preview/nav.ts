/**
 * Temporary preview UI: the site map and the short guidance shown on each page.
 * The flagship 3D interface replaces this folder (see docs/API_HANDOFF.md, "Temporary preview UI").
 */

export type NavItem = { href: string; label: string; steps: string[] };

export const NAV: NavItem[] = [
  { href: "/", label: "Home", steps: [] },
  {
    href: "/reference/challenge",
    label: "Blindfold Challenge",
    steps: [
      "Play the 5 second sound legend first so you know what each sound means.",
      "Press Start, then use the left and right arrow keys to move along the curve.",
      "When the pitch stops rising and starts falling, you found the top. Press Enter to answer.",
    ],
  },
  {
    href: "/reference/explore",
    label: "Explore STEM",
    steps: [
      "Pick a diagram from any of the seven STEM categories.",
      "Press Start exploring, then use the arrow keys. Pitch is height, left and right ears are position.",
      "Press L to jump between landmarks, W for where am I and H for all keys. Move the sliders to hear the shape change.",
      "Scroll to Make a touch copy to download Braille (PDF or SVG) for swell paper, or an STL file for a 3D printer.",
    ],
  },
  {
    href: "/reference/photo",
    label: "Photo",
    steps: [
      "Choose a clear photo of a graph or circuit (a textbook page works).",
      "Wait about 20 seconds while AI reads it and a second check verifies it.",
      "Read the confidence and the checks, then open it in the sound explorer.",
    ],
  },
  {
    href: "/reference/equation",
    label: "Equation",
    steps: [
      "Type up to four equations, for example y = x^2 - 4x + 3.",
      "Press Make diagram. No AI is used, so it is instant and exact.",
      "Read the verification checks, then press Hear it to explore by sound.",
    ],
  },
  {
    href: "/reference/page-lesson",
    label: "Page lesson",
    steps: [
      "Take a photo of a whole textbook page and press Read the page.",
      "Press Next to hear each part in order. Equations are spoken in words.",
      "On a diagram, press Convert this diagram, then explore it by sound. The last part is a practice question.",
    ],
  },
  {
    href: "/reference/surface",
    label: "Surfaces",
    steps: [
      "Type z = f(x, y), for example x^2 - y^2, or pick a bowl, a dome or a saddle.",
      "Walk the surface with the arrow keys. Height is pitch: high notes are high ground.",
      "Press R or C to hear a whole row or column, Enter to hear which way is uphill.",
    ],
  },
  {
    href: "/reference/library",
    label: "Library",
    steps: ["Search diagrams that teachers have published.", "Open any result to explore it by sound."],
  },
  {
    href: "/reference/teacher",
    label: "Teacher",
    steps: [
      "Create a teacher account or sign in.",
      "Add diagrams to your library, mark them as checked and publish them.",
      "Create homework, share the 6 character code and replay how each student solved it.",
      "Live class (at the bottom): start a class, read out the 6 digit code and move the sliders while students listen.",
    ],
  },
  {
    href: "/reference/join",
    label: "Join class",
    steps: [
      "Type the 6 digit code your teacher shows and your name, then press Join class.",
      "Focus the sound area and explore with the arrow keys. When the teacher moves a slider you hear the curve change at once.",
      "Press I found it or I need help. Your teacher hears it.",
    ],
  },
  {
    href: "/reference/homework",
    label: "Homework",
    steps: [
      "Enter the code your teacher gave you and your name.",
      "Explore the diagram by sound and do the task, for example drag the point to the top of the curve (Draw-Back).",
      "Submit. Your teacher can replay every move you made.",
    ],
  },
  {
    href: "/reference/voice",
    label: "Voice",
    steps: [
      "Choose a natural voice, or keep your own screen reader.",
      "Filter by women or men and by accent, then press Try to hear each one.",
      "Pick a style such as Calm or Storyteller, and a speed. Tours and the tutor use your choice.",
    ],
  },
  {
    href: "/reference/impact",
    label: "Impact",
    steps: [
      "Live totals from the app: diagrams made accessible, students learning by sound, teachers and classrooms.",
      "Every chart has a table and a Hear this chart button that opens it in the sound explorer.",
    ],
  },
];
