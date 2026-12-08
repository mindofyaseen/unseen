import Link from "next/link";
import PreviewShell from "./_preview/PreviewShell";
import LandingPreview from "./_preview/LandingPreview";

/**
 * Landing page of the temporary preview UI. The flagship 3D interface replaces this file
 * and app/_preview (see docs/API_HANDOFF.md, "Temporary preview UI").
 */

const FEATURES = [
  {
    icon: "🎧",
    title: "Blindfold Challenge",
    text: "Find the top of a curve using only your ears. Takes one minute.",
    tips: ["Play the sound legend first", "Arrow keys move, Enter answers", "Score out of 100"],
    href: "/reference/challenge",
    cta: "Play the challenge",
  },
  {
    icon: "🧭",
    title: "Explore 7 STEM categories",
    text: "Functions, circuits, geometry, statistics, motion, trees and calculus, all by sound.",
    tips: ["Pitch is height, ears are position", "L jumps between landmarks", "Sliders change the shape live"],
    href: "/reference/explore",
    cta: "Start exploring",
  },
  {
    icon: "📷",
    title: "Photo to Tactile",
    text: "Photograph a textbook graph or circuit. AI reads it, a second check verifies it.",
    tips: ["Clear, flat photo works best", "About 20 seconds", "Shows confidence and every check"],
    href: "/reference/photo",
    cta: "Upload a photo",
  },
  {
    icon: "∑",
    title: "Equation to Tactile",
    text: "Type an equation and get an exact, verified sound diagram instantly. No AI needed.",
    tips: ["Up to four equations", "Shows the verification report", "One click to hear it"],
    href: "/reference/equation",
    cta: "Type an equation",
  },
  {
    icon: "👩‍🏫",
    title: "Teacher studio",
    text: "Sign in, build your library, publish diagrams and set homework with a 6 digit code.",
    tips: ["Mark diagrams as checked", "Publish to the open library", "Replay each student's moves"],
    href: "/reference/teacher",
    cta: "Open teacher studio",
  },
  {
    icon: "✍️",
    title: "Homework and Draw-Back",
    text: "Students enter the code, solve by sound and draw their answer back. Teachers replay it.",
    tips: ["No student account needed", "Every move is recorded", "Audio replay for the teacher"],
    href: "/reference/homework",
    cta: "Do homework",
  },
  {
    icon: "🏫",
    title: "Live Inclusive Classroom",
    text: "The teacher moves the graph on the projector and every blind student hears it change at the same moment.",
    tips: ["Teacher starts it from the teacher studio", "Students join with a 6 digit code", "Found it and Need help signals"],
    href: "/reference/join",
    cta: "Join a live class",
  },
  {
    icon: "⠿",
    title: "Braille and 3D print",
    text: "Turn any diagram into a touch copy: Nemeth or UEB Braille on swell paper, or a 3D printed relief.",
    tips: ["PDF with a Braille key page", "STL that fits a home 3D printer", "Matches the slider values you hear"],
    href: "/reference/explore",
    cta: "Make a touch copy",
  },
  {
    icon: "📚",
    title: "Open Tactile Library",
    text: "Search diagrams published by teachers and explore any of them by sound.",
    tips: ["Search by title or subject", "Checked by teachers"],
    href: "/reference/library",
    cta: "Browse the library",
  },
  {
    icon: "🎧",
    title: "Guided audio tours",
    text: "A natural Amazon Polly voice walks through any diagram, and the sound cursor jumps to each key point as it is described.",
    tips: ["Four voices, two speeds", "Pause, skip or replay any step", "Works offline with the browser voice"],
    href: "/reference/explore",
    cta: "Play a tour",
  },
  {
    icon: "📈",
    title: "Impact dashboard",
    text: "Live totals: photos turned into sound, touch copies made, classes taught. Every chart can be heard.",
    tips: ["Totals only, nothing personal", "Charts with tables and sound"],
    href: "/reference/impact",
    cta: "See the impact",
  },
];

const NEXT = [
  "Blind Persona Simulator",
  "AI Audio Tutor with guardrails",
];

export default function Home() {
  return (
    <PreviewShell>
      <main id="main" className="pv-landing">
        <section className="pv-hero" aria-labelledby="hero-h">
          <div>
            <h1 id="hero-h">A STEM lab you can hear and touch.</h1>
            <p className="pv-lead">
              Unseen turns graphs, circuits and diagrams into spatial sound, vibration, Braille and 3D-printable relief,
              so blind students and sighted teachers can learn the same lesson together. It runs in any browser. No
              special hardware.
            </p>
            <div className="pv-actions">
              <Link className="pv-btn pv-btn-primary" href="/reference/challenge">
                Try the Blindfold Challenge
              </Link>
              <Link className="pv-btn" href="/reference/teacher">
                I am a teacher
              </Link>
            </div>
            <p className="pv-caption">Use headphones for the best result. Everything works with the keyboard and a screen reader.</p>
          </div>
          <LandingPreview />
        </section>

        <section className="pv-section" aria-labelledby="how-h">
          <h2 id="how-h">How it works</h2>
          <ol className="pv-steps">
            <li>
              <strong>1. Bring a diagram</strong>
              Pick one of the examples, type an equation or snap a photo of a textbook page.
            </li>
            <li>
              <strong>2. It is checked</strong>
              The math is recomputed and every landmark is verified before a student relies on it.
            </li>
            <li>
              <strong>3. Explore by sound</strong>
              Pitch means height, left and right ears mean position, and special sounds mark peaks, zeros and crossings.
            </li>
          </ol>
        </section>

        <section className="pv-section" aria-labelledby="feat-h">
          <h2 id="feat-h">Try every feature</h2>
          <p>Each card says what to do. A short guide also appears at the top of every page.</p>
          <ul className="pv-cards">
            {FEATURES.map((f) => (
              <li key={f.title} className="pv-card">
                <span className="pv-icon" aria-hidden="true">
                  {f.icon}
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
                <ul>
                  {f.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <Link className="pv-btn" href={f.href}>
                  {f.cta}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="pv-section" aria-labelledby="next-h">
          <h2 id="next-h">Coming next</h2>
          <p>Being built now. These will appear here as they go live.</p>
          <ul className="pv-cards">
            {NEXT.map((n) => (
              <li key={n} className="pv-card">
                <span className="pv-chip">In progress</span>
                <p style={{ marginTop: "0.5rem" }}>{n}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </PreviewShell>
  );
}
