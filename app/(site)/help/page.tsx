import Link from "next/link";
import { KEY_BINDINGS } from "@unseen/engine";
import { PAGES, pageMetadata } from "@/components/page/pages";
import s from "@/components/page/paper.module.css";
import { FeedbackForm } from "./FeedbackForm";

export const metadata = pageMetadata(PAGES.help);

/**
 * Help (product essentials): first steps with and without a screen reader, every key from the
 * engine's own list (KEY_BINDINGS, so this page never says a key the code does not have), and the
 * feedback form.
 */
export default function Page() {
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.help.title}</h1>
      <p className={s.lede}>Unseen turns graphs and diagrams into sound you can follow. Here is how to start, every key, and how to tell us what to fix.</p>

      <section className={s.section} aria-labelledby="start">
        <h2 id="start" className={s.h2}>Start in one minute</h2>
        <ol>
          <li>Put on headphones if you can. A sound on the left is on the left of the graph, and a higher sound is higher up.</li>
          <li>
            Open <Link href={PAGES.explore.href}>{PAGES.explore.title}</Link> and press <strong>Start exploring</strong>.
          </li>
          <li>Press the right arrow to move along the line. Press <kbd>L</kbd> to jump to the next key point, such as a root or the lowest point.</li>
          <li>
            Press <kbd>W</kbd> to hear where you are and <kbd>H</kbd> for help at any time.
          </li>
        </ol>
      </section>

      <section className={s.section} aria-labelledby="sr">
        <h2 id="sr" className={s.h2}>With a screen reader</h2>
        <p>
          Unseen speaks through your screen reader. The diagram is one field: when it has focus, NVDA and JAWS switch to focus mode by themselves, so the arrow keys move the sound and not the reading cursor. If they do not, press <kbd>Insert</kbd> and <kbd>Space</kbd> in NVDA, or <kbd>Enter</kbd> on the field in JAWS. With VoiceOver on a Mac, turn Quick Nav off by pressing <kbd>Left</kbd> and <kbd>Right</kbd> arrow together.
        </p>
        <p>
          On a phone, drag one finger across the diagram to hear it. TalkBack and VoiceOver keep gestures for themselves: double tap and hold, then drag. The large buttons under the diagram (Left, Right, Next key point, Where am I) work with a double tap.
        </p>
      </section>

      <section className={s.section} aria-labelledby="no-sr">
        <h2 id="no-sr" className={s.h2}>Without a screen reader</h2>
        <p>
          Choose a voice on <Link href={PAGES.voice.href}>{PAGES.voice.title}</Link>: the voice of this browser, or a natural voice. Everything is said aloud and also written on the page.
        </p>
      </section>

      <section className={s.section} aria-labelledby="keys">
        <h2 id="keys" className={s.h2}>Every key in Hear a graph</h2>
        <table>
          <caption className={s.muted}>Keys work when the diagram has focus.</caption>
          <thead>
            <tr>
              <th scope="col">Key</th>
              <th scope="col">What it does</th>
            </tr>
          </thead>
          <tbody>
            {KEY_BINDINGS.map((k) => (
              <tr key={k.keys}>
                <th scope="row">{k.keys}</th>
                <td>{k.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          The <Link href={PAGES.v2Lab.href}>{PAGES.v2Lab.title}</Link> adds layers (<kbd>1</kbd>, <kbd>2</kbd>, <kbd>3</kbd>), an overview (<kbd>O</kbd>), a sweep (<kbd>S</kbd>) and a sonar ping (<kbd>P</kbd>). Press <kbd>H</kbd> there for its short help, and <kbd>H</kbd> again for every key.
        </p>
      </section>

      <section className={s.section} aria-labelledby="students">
        <h2 id="students" className={s.h2}>For students</h2>
        <ul>
          <li>
            <Link href={PAGES.learn.href}>{PAGES.learn.title}</Link>: {PAGES.learn.purpose}
          </li>
          <li>
            <Link href={PAGES.join.href}>{PAGES.join.title}</Link>: type the 6 digit code your teacher says, or scan the QR code.
          </li>
          <li>
            <Link href={PAGES.homework.href}>{PAGES.homework.title}</Link>: type the homework code, do the task and press Submit.
          </li>
          <li>
            <Link href={PAGES.offline.href}>{PAGES.offline.title}</Link>: {PAGES.offline.purpose}
          </li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="teachers">
        <h2 id="teachers" className={s.h2}>For teachers</h2>
        <ul>
          <li>
            <Link href={PAGES.teacher.href}>{PAGES.teacher.title}</Link>: make a free account, then set homework, start a live class or a study class with tests.
          </li>
          <li>
            <Link href={PAGES.v2Class.href}>{PAGES.v2Class.title}</Link>: {PAGES.v2Class.purpose}
          </li>
          <li>
            <Link href={PAGES.v2Kit.href}>{PAGES.v2Kit.title}</Link>: {PAGES.v2Kit.purpose}
          </li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="feedback">
        <h2 id="feedback" className={s.h2}>Tell us what to fix</h2>
        <p>Every note is read. It is the fastest way to make Unseen better for the next student.</p>
        <FeedbackForm />
        <p className={s.muted}>
          You can also report a problem on <a href="https://github.com/mindofyaseen/unseen/issues">GitHub</a>. Issues there are public, so never put a student&apos;s name in one.
        </p>
      </section>
    </main>
  );
}
