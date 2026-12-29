import { PredictionItemSchema, type PredictionItem } from "../neuro/prediction";

/**
 * AWS Playground by Ear, Level 0: "What is the Cloud?". Four short two voice stories for a
 * student who has never heard of the cloud. They use everyday pictures only: no short letter
 * names and no product names. Each story ends with one prediction question, so the student
 * guesses before the answer is told.
 */

export type Speaker = "narrator" | "student";
export type StoryVoice = "Joanna" | "Matthew";

export interface StoryLine {
  speaker: Speaker;
  voice: StoryVoice;
  text: string;
}

export interface StoryPrediction {
  /** What the narrator asks out loud. */
  question: string;
  item: PredictionItem;
  /** Said after the student answers. */
  reveal: string;
}

export interface Story {
  id: string;
  title: string;
  lines: StoryLine[];
  prediction: StoryPrediction;
}

const n = (text: string): StoryLine => ({ speaker: "narrator", voice: "Joanna", text });
const s = (text: string): StoryLine => ({ speaker: "student", voice: "Matthew", text });

const choice = (id: string, truth: string, options: string[]): PredictionItem =>
  PredictionItemSchema.parse({ id, kind: "choice", truth, options });

export const LEVEL0_TITLE = "What is the Cloud?";

export const STORIES: readonly Story[] = [
  {
    id: "rental-computer",
    title: "The rental computer",
    lines: [
      n("Imagine you need a very strong computer, but only for one evening."),
      s("Buying one would cost a lot."),
      n("Right. So you rent one, like renting a bicycle for an hour."),
      n("The computer lives in a big building far away. You reach it through the internet."),
      s("So the cloud is someone else's computer?"),
      n("Yes. You borrow it, use it and hand it back. You pay only for the time you used."),
    ],
    prediction: {
      question: "You rent a computer for two hours, then hand it back. Do you keep paying after that?",
      item: choice("story-rental-computer", "No, you stop paying", ["Yes, every day", "No, you stop paying"]),
      reveal: "You stop paying. You pay only while you are using it.",
    },
  },
  {
    id: "warehouse",
    title: "The warehouse",
    lines: [
      n("Picture a giant warehouse full of shelves."),
      n("Instead of boxes, the shelves hold thousands of computers, all humming quietly."),
      s("Who looks after them?"),
      n("A team works there day and night. They fix broken parts and keep the power on."),
      n("There are many warehouses in many cities, so if one has trouble, another can help."),
      s("So my photos could live on a shelf in another city."),
      n("Exactly. And a copy can live in a second warehouse, just in case."),
    ],
    prediction: {
      question: "One warehouse loses power. Where can your photos still be found?",
      item: choice("story-warehouse", "In a copy at another warehouse", ["Nowhere, they are gone", "In a copy at another warehouse"]),
      reveal: "A copy in another warehouse keeps your photos safe.",
    },
  },
  {
    id: "corner-shop",
    title: "The corner shop",
    lines: [
      n("Think of a small corner shop near your home."),
      n("The big factory is far away, but the shop keeps the popular things close to you."),
      s("So I do not wait for the factory."),
      n("Right. When you ask for something popular, the shop already has it."),
      n("Websites do the same. Copies of pages wait in a shop near you, so they open fast."),
      s("And if the shop does not have it?"),
      n("Then the shop asks the factory. That takes a little longer, but only the first time."),
    ],
    prediction: {
      question: "Which is faster: getting a page from the near shop, or from the far factory?",
      item: choice("story-corner-shop", "The near shop", ["The near shop", "The far factory"]),
      reveal: "The near shop is faster, because the page has less distance to travel.",
    },
  },
  {
    id: "token-line",
    title: "The token line",
    lines: [
      n("At a busy bank, you take a numbered token and sit down."),
      s("Then I wait for my number to be called."),
      n("Yes. The counter works through the tokens one by one. Nobody is turned away."),
      n("Apps do this too. When too many requests arrive at once, they wait in a calm line."),
      s("So nothing is lost when it gets busy."),
      n("Right. The work waits its turn, and you can open a second counter to go faster."),
    ],
    prediction: {
      question: "Twenty people arrive at once and there is one counter. What happens to the twenty tokens?",
      item: choice("story-token-line", "They wait in line and are served in turn", ["Most are thrown away", "They wait in line and are served in turn"]),
      reveal: "They wait in line. Every token is served, one after another.",
    },
  },
];

/** Every line of every story, in order, for checks and for reading aloud. */
export function allStoryText(stories: readonly Story[] = STORIES): string[] {
  return stories.flatMap((st) => [st.title, ...st.lines.map((l) => l.text), st.prediction.question, st.prediction.reveal, ...("options" in st.prediction.item ? st.prediction.item.options : [])]);
}
