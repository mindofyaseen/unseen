import Link from "next/link";
import { PAGES, pageMetadata } from "@/components/page/pages";
import s from "@/components/page/paper.module.css";

export const metadata = pageMetadata(PAGES.terms);

/** Terms of use in plain words. Not legal advice; a school that needs its own terms should add them. */
export default function Page() {
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.terms.title}</h1>
      <p className={s.lede}>Unseen is free. These are the few rules for using it, in plain words.</p>

      <section className={s.section} aria-labelledby="free">
        <h2 id="free" className={s.h2}>Free, for learning</h2>
        <p>Students, teachers, parents and schools may use Unseen for free, for learning and teaching. There are no adverts and nothing to buy. The code is open on <a href="https://github.com/mindofyaseen/unseen">GitHub</a>, so a school can run its own copy.</p>
      </section>

      <section className={s.section} aria-labelledby="fair">
        <h2 id="fair" className={s.h2}>Fair use</h2>
        <ul>
          <li>Do not try to break the site, read other people&apos;s work or send so many requests that others cannot use it. Limits stop too many requests from one network.</li>
          <li>Only upload photos and PDFs you may use for teaching. Do not upload pictures of people.</li>
          <li>A teacher account is for one teacher. Students need no account.</li>
        </ul>
      </section>

      <section className={s.section} aria-labelledby="ai">
        <h2 id="ai" className={s.h2}>AI can be wrong</h2>
        <p>Photo of a graph, the book page reader and the tutor use AI. They can make mistakes, so they say how sure they are. Check important results, and do not use Unseen for marks that decide a student&apos;s future without a teacher checking them.</p>
      </section>

      <section className={s.section} aria-labelledby="no-guarantee">
        <h2 id="no-guarantee" className={s.h2}>No guarantee</h2>
        <p>Unseen is offered as it is, by a small team. We work to keep it running and correct, but we cannot promise it will always be available or free of mistakes. Save what matters to you; the Teacher page lets you download all of your data.</p>
      </section>

      <section className={s.section} aria-labelledby="data">
        <h2 id="data" className={s.h2}>Your data</h2>
        <p>
          What we keep and for how long is on <Link href={PAGES.privacy.href}>{PAGES.privacy.title}</Link>. These terms may change; the page will say when.
        </p>
      </section>
    </main>
  );
}
