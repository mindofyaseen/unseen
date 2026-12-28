import type { ReactNode } from "react";
import Link from "next/link";
import { PAGES, pageMetadata } from "@/components/page/pages";
import { ReadingMark } from "./ReadingMark";
import {
  deletedAfter,
  KEPT_DAYS,
  keptFor,
  LIVE_CLASS_HOURS,
} from "./retention";
import s from "@/components/page/paper.module.css";
import p from "./privacy.module.css";

export const metadata = pageMetadata(PAGES.privacy);

const SECTIONS = {
  students: "What students share",
  teachers: "What teachers share",
  never: "What we never store",
  where: "Where data lives",
  "how-long": "How long we keep it",
  choices: "Your choices",
} as const;
type SectionId = keyof typeof SECTIONS;
const IDS = Object.keys(SECTIONS) as SectionId[];

/** The heading itself is the target of its link, so the jump also moves the focus there. */
function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  return (
    <section className={p.section} aria-labelledby={id}>
      <h2 id={id} className={s.h2} tabIndex={-1}>
        {SECTIONS[id]}
      </h2>
      {children}
    </section>
  );
}

/** One thing that is shared: what it is, then the same three answers in the same order. */
function Shared({
  title,
  what,
  sees,
  use,
  gone,
}: {
  title: string;
  what: ReactNode;
  sees: ReactNode;
  use: ReactNode;
  gone: ReactNode;
}) {
  return (
    <div className={p.shared}>
      <h3 className={s.h3}>{title}</h3>
      <p>{what}</p>
      <dl>
        <div>
          <dt>Who sees it</dt>
          <dd>{sees}</dd>
        </div>
        <div>
          <dt>What it is for</dt>
          <dd>{use}</dd>
        </div>
        <div>
          <dt>How it goes away</dt>
          <dd>{gone}</dd>
        </div>
      </dl>
    </div>
  );
}

const HOW_LONG: [what: string, until: string][] = [
  [
    "A live class and its signals",
    `${KEPT_DAYS.liveClass} days after its ${LIVE_CLASS_HOURS} hours are over, or until the teacher deletes it`,
  ],
  [
    "Homework answers and their scores",
    `${KEPT_DAYS.homework} days, or until the teacher deletes them`,
  ],
  [
    "A student in a study class, with scores and tests",
    `Until they leave or the teacher removes them, or ${KEPT_DAYS.student} days after the last visit`,
  ],
  ["A picture you send", keptFor(KEPT_DAYS.picture)],
  [
    "A diagram made from a picture, with your hint and a scrambled network address",
    `${KEPT_DAYS.photo} days, or ${KEPT_DAYS.unfinishedPhoto} if it was not finished`,
  ],
  ["A round of the Listening game, with its score", keptFor(KEPT_DAYS.round)],
  [
    "Usage limits, with a scrambled network address or the number of a teacher's account",
    keptFor(KEPT_DAYS.usageLimit),
  ],
  [
    "Daily totals for Impact: a day, an event and a number, nothing about a person",
    "Kept for good",
  ],
  ["Sound made in a natural voice, with no name", keptFor(KEPT_DAYS.speech)],
  ["A note sent from Help, with no name", keptFor(KEPT_DAYS.feedback)],
  [
    "A teacher's account and the work in it",
    "Until the teacher deletes the account",
  ],
  [
    "A teacher's sign-in",
    `${KEPT_DAYS.signIn} days, or longer while it is used. It may hold the network address and the browser: this is being confirmed`,
  ],
  [
    "Access logs of the hosting service, with the network address, the browser and the page",
    keptFor(KEPT_DAYS.accessLog),
  ],
  ["Database logs", keptFor(KEPT_DAYS.databaseLog)],
  ["Unseen's own log, with no network address", keptFor(KEPT_DAYS.log)],
  [
    "Backups of the database",
    `Up to ${KEPT_DAYS.backup} ${KEPT_DAYS.backup === 1 ? "day" : "days"}, so a deleted record can still be in a backup for that long`,
  ],
];

/**
 * Privacy (design plan, "21 Privacy"): "What happens to my work?" The six parts stand first in a
 * short list, then each part in full. Everything that is shared answers the same three questions in
 * the same order. Every statement follows the code, the database migrations and the storage rules,
 * and every period comes from `retention.ts`; what is not confirmed says so. The page reads the same
 * without a script: only the mark on the part being read needs one.
 */
export default function Page() {
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.privacy.title}</h1>
      <p className={s.lede}>
        What happens to your work, in short answers: who sees it, what it is for
        and how it goes away.
      </p>
      <div className={p.read}>
        <nav className={p.contents} aria-label="Contents">
          <ol>
            {IDS.map((id) => (
              <li key={id}>
                <a href={`#${id}`}>
                  <span>{SECTIONS[id]}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <ReadingMark ids={IDS} />

        <div className={p.sections}>
          <Section id="students">
            <p>
              Students need no account. Where Unseen asks for a name, any name
              will do: it does not have to be your real one.
            </p>
            <Shared
              title="Practice on your own"
              what="Your answers and your progress when you are not in a study class."
              sees="You, and anyone else who uses this browser. Nothing is sent."
              use="To show what you have mastered and where you stopped."
              gone="Clear this site's data in your browser."
            />
            <Shared
              title="Homework"
              what="The name you type, your answer, the steps you took, how long it took, your grade and the feedback."
              sees="The teacher who set it. Other students never see it."
              use="To grade your work and to show your teacher how you got there."
              gone={`Ask your teacher, who can delete your answers at any time. Otherwise they are deleted after ${KEPT_DAYS.homework} days.`}
            />
            <Shared
              title="Live class"
              what="The name you type and the signals you send, with their times: joined, found it, need help and left."
              sees="The teacher of that class. Other students see no names and no signals."
              use="To show your teacher who is there and who needs help."
              gone={`Your teacher can delete the class at any time. Otherwise it goes ${KEPT_DAYS.liveClass} days after its ${LIVE_CLASS_HOURS} hours are over.`}
            />
            <Shared
              title="Study class"
              what="Your first name, when you joined and when you last came. For each task your best score, your tries and your hints; for each test your times and your scores. A random key in this browser proves that it is you, and the server keeps only a scrambled copy of it."
              sees="You and your teacher. Other students never see it."
              use="To show both of you what you have mastered and where help is needed."
              gone={
                <>
                  <Link href="/learn/class">Leave the class</Link> and it is
                  deleted at once. Your teacher can also remove you, and after{" "}
                  {KEPT_DAYS.student} days without a visit it is deleted anyway.
                </>
              }
            />
            <Shared
              title="Photos and pages"
              what="The picture you take or choose. For a diagram also what was read in it, the hint you add and a scrambled form of your network address. The words read from a page are not kept."
              sees="You. Anyone who gets the link to your diagram can open it too."
              use="To turn the picture into a diagram you can hear or a page that is read to you."
              gone={`The picture is deleted after ${KEPT_DAYS.picture} days and the diagram after ${KEPT_DAYS.photo}. There is no way to delete them sooner yet.`}
            />
            <Shared
              title="Questions and commands"
              what="What you ask the tutor or say to Unseen, your last few questions with their answers and the names of up to 5 lessons you opened."
              sees="The AI model that answers. Unseen does not save your words."
              use="To answer you or to do what you asked."
              gone={`Your words are gone once they are answered. An answer read in a natural voice is kept as sound, with no name on it. ${deletedAfter(KEPT_DAYS.speech)}`}
            />
            <Shared
              title="Listening game"
              what="The diagram and the target, your score, how far off you were, your time and how you played. There is no name and no address with it."
              sees={
                <>
                  Nobody is shown a single round.{" "}
                  <Link href="/impact">Impact</Link> shows how many were played.
                </>
              }
              use="To count the rounds."
              gone={`Nothing in a round says who played it, so nobody can look yours up. ${deletedAfter(KEPT_DAYS.round)}`}
            />
            <Shared
              title="A note from Help"
              what="The page it is about, your rating, what you wrote and whether you use a screen reader. No name, account or address. An email address or phone number you type is taken out before it is kept."
              sees="The people who build Unseen."
              use="To find and fix what does not work."
              gone={`Nothing in a note says who sent it, so nobody can look yours up. ${deletedAfter(KEPT_DAYS.feedback)}`}
            />
          </Section>

          <Section id="teachers">
            <Shared
              title="Account"
              what="Your email, your name and your password, the name you teach under and, if you add it, your school."
              sees="You. No page shows them to anyone else."
              use="To sign you in and to keep your work yours."
              gone={
                <>
                  Delete your account under{" "}
                  <Link href="/teacher?section=account">Your data</Link> and
                  your work goes with it. Pictures you sent go in their own
                  time, after {KEPT_DAYS.picture} days.
                </>
              }
            />
            <Shared
              title="Private work"
              what="Your library, homework, live classes, study classes and tests, with what your students hand in."
              sees="You. Students with your code see the homework, the live diagram or the tests you give them."
              use="To teach with it."
              gone="You can delete a diagram, a class, a test, a student or a student's answers at any time. A homework can only be closed: it goes with your account."
            />
            <Shared
              title="Published diagrams"
              what="A diagram you publish, with its title, subject and summary."
              sees="Everyone, in the diagram library. Your name is not shown."
              use="To let any student hear it, feel it and study it."
              gone="Make it private again or delete it, and it leaves the Library. Homework you have already set and copies that people saved stay as they are."
            />
          </Section>

          <Section id="never">
            <ul>
              <li>
                A student&apos;s email, password or account. Students never sign
                up.
              </li>
              <li>
                Who you are on your school&apos;s course platform. A link there
                opens Unseen, and no name, email or number of yours is kept.
              </li>
              <li>Practice you do on your own, outside a study class.</li>
              <li>What you ask the tutor or say to Unseen.</li>
              <li>
                The sound of your voice. Your browser turns it into words, and
                only the words reach Unseen.
              </li>
              <li>
                The PDF of a book. It stays in your browser, and only pictures
                of the pages you choose are sent.
              </li>
              <li>
                Anything for tracking or advertising. There is no code for
                either on this site.
              </li>
            </ul>
          </Section>

          <Section id="where">
            <Shared
              title="In your browser"
              what="Your settings, your progress and recent lessons, your study class key, offline pages and saved tours with their diagrams."
              sees="Anyone who uses this browser on this device."
              use="To remember how you like Unseen and to work offline."
              gone={
                <>
                  Remove pages and tours on <Link href="/offline">Offline</Link>
                  . Clear this site&apos;s data in your browser and all of it
                  goes.
                </>
              }
            />
            <Shared
              title="Cookies"
              what="One keeps a teacher signed in, one keeps a student in a live class and one guards the step from a course platform to Unseen."
              sees="Our own servers. No other site gets them."
              use="To know that the next request comes from the same browser."
              gone={`The class cookie goes after ${LIVE_CLASS_HOURS} hours, the one for a course platform after 10 minutes and the sign-in when you sign out.`}
            />
            <Shared
              title="On our servers"
              what="Everything else on this page: a database, a private store for pictures and sound and the live channel of a class. They are at Amazon Web Services in the United States (us-east-1)."
              sees="The people named beside each item. The people who run Unseen can reach the servers to keep them working."
              use="To keep your work and to bring it to the people you share it with."
              gone={
                <>
                  At the times under <a href="#how-long">How long we keep it</a>
                  .
                </>
              }
            />
            <Shared
              title="At the AI services of Amazon"
              what="Pictures and questions go to Amazon Bedrock, which may use other regions of the United States. Words for a natural voice go to Amazon Polly."
              sees="The AI models. Unseen adds no name and no email address."
              use="To read a picture, to answer a question and to speak."
              gone="Unseen keeps nothing there. Amazon has its own rules for these services."
            />
            <Shared
              title="At the maker of your browser"
              what="The sound of your voice while you speak to Unseen."
              sees="Your browser, which may send the sound to its maker."
              use="To turn what you say into words."
              gone="The maker of your browser decides. Unseen never gets the sound."
            />
          </Section>

          <Section id="how-long">
            <p>
              Old records are deleted about once a day, so one can stay up to a
              day longer than this.
            </p>
            <table className={p.table} aria-labelledby="how-long">
              <thead>
                <tr>
                  <th scope="col">What</th>
                  <th scope="col">How long</th>
                </tr>
              </thead>
              <tbody>
                {HOW_LONG.map(([what, until]) => (
                  <tr key={what}>
                    <th scope="row">{what}</th>
                    <td>{until}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section id="choices">
            <ul>
              <li>
                <strong>Teachers, all of it:</strong>{" "}
                <Link href="/teacher?section=account">Your data</Link> gives you
                a copy of your work and of what students sent you, or deletes
                your account now and for good.
              </li>
              <li>
                <strong>Teachers, one class or student:</strong> remove a
                student under{" "}
                <Link href="/teacher?section=classes">Study classes</Link>, a
                student&apos;s answers under{" "}
                <Link href="/teacher?section=homework">Homework</Link> and a
                class with its signals under{" "}
                <Link href="/teacher?section=live">Live class</Link>.
              </li>
              <li>
                <strong>Students in a study class:</strong>{" "}
                <Link href="/learn/class">Leave the class</Link> deletes your
                name and results at once.
              </li>
              <li>
                <strong>Students with homework or a live class:</strong> ask
                your teacher, who can delete it sooner.
              </li>
              <li>
                <strong>The microphone:</strong> it listens only after you press
                a button to speak. Your browser&apos;s settings for this site
                can turn it off for good.
              </li>
              <li>
                <strong>Offline copies:</strong> remove them on{" "}
                <Link href="/offline">Offline</Link>.
              </li>
              <li>
                <strong>Everything in this browser:</strong> clear this
                site&apos;s data in your browser&apos;s settings. Leave your
                study class first: without its key you can no longer remove
                yourself.
              </li>
            </ul>
          </Section>
        </div>
      </div>
    </main>
  );
}
