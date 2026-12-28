import Link from "next/link";
import { PAGES, pageMetadata } from "@/components/page/pages";
import s from "@/components/page/paper.module.css";

export const metadata = pageMetadata(PAGES.accessibility);

/**
 * Accessibility statement. Every claim names how it is checked; what has not been checked with
 * people says so. Update it with the tests (tests/e2e, tools/persona-sim) and docs/proof.
 */
export default function Page() {
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.accessibility.title}</h1>
      <p className={s.lede}>
        Unseen is made for blind and low vision students first. This page says what we aim for, how we check it, and what is not ready yet. Last reviewed on 28 December 2026.
      </p>

      <section className={s.section} aria-labelledby="aim">
        <h2 id="aim" className={s.h2}>What we aim for</h2>
        <ul>
          <li>Sound carries every task on its own. Nothing needs sight or vibration.</li>
          <li>Every page works with the keyboard alone and with a screen reader.</li>
          <li>We follow the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA. This is our aim; no outside audit has been done.</li>
          <li>The 3D pictures are decoration. They are hidden from screen readers, they stop when you ask for reduced motion, and the page says everything they show.</li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="checks">
        <h2 id="checks" className={s.h2}>How we check it</h2>
        <ul>
          <li>On every change, automatic browser tests open every page and check it with axe for serious problems, at widths down to 320 pixels (400 percent zoom), in dark and light, with reduced motion and with forced colours.</li>
          <li>Browser tests go through whole tasks with the keyboard only: hearing a graph, homework, a live class, a test with extra time, and saving lessons for offline.</li>
          <li>A simulated blind student, played by an AI model that hears only what a screen reader would say, tries tasks on the site. It is not a person, but it has found real problems that we fixed: keys that went nowhere, help that was not read with its field, a word a newcomer did not know.</li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="not-yet">
        <h2 id="not-yet" className={s.h2}>What is not ready yet</h2>
        <ul>
          <li>No study with blind students has been recorded yet. Results stay pending until it is: see <Link href={PAGES.v2Costs.href}>{PAGES.v2Costs.title}</Link>.</li>
          <li>Refreshable Braille displays and the Braille line have not been tried with a real device.</li>
          <li>Photo of a graph uses AI. It can be wrong, so it tells you how sure it is. Check important results with a teacher.</li>
          <li>On Hear a graph, the arrow keys do nothing until you press Start exploring. The Layered lab starts on the first key.</li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="tell">
        <h2 id="tell" className={s.h2}>Tell us about a barrier</h2>
        <p>
          If something does not work with your screen reader, your keyboard or your settings, please tell us on <Link href={`${PAGES.help.href}#feedback`}>{PAGES.help.title}</Link>. Say which page, which screen reader and browser, and what you heard.
        </p>
      </section>
    </main>
  );
}
