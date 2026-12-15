import Link from "next/link";
import "lenis/dist/lenis.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/world.css";
import "@/styles/learn.css";
import MotionProvider from "@/components/motion/Motion";
import Magnetic from "@/components/motion/Magnetic";
import StageProvider from "@/components/stage/Stage";
import VoiceControl from "../_preview/VoiceControl";

const NAV = [
  { href: "/world", label: "World" },
  { href: "/learn", label: "Learn" },
  { href: "/reference/explore", label: "Lab" },
  { href: "/reference/challenge", label: "Challenge" },
  { href: "/reference/voice", label: "Voice" },
] as const;

/**
 * Shell of the flagship site (ADR-042, ADR-050): one shared 3D stage, one motion clock and the
 * voice assistant on every page. The stage is decorative; the header, landmarks and page text
 * carry everything.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <StageProvider className="site-obsidian">
        <Magnetic />
        <header className="site-header">
          {/* Second skip link, right after "Skip to main content": straight to the hands-on lab. */}
          <a className="skip-link" href="/world#lab">
            Skip to the lab
          </a>
          <Link href="/" className="site-mark">
            <span className="site-mark-dot" aria-hidden="true" />
            Unseen
          </Link>
          <nav aria-label="Main">
            <ul>
              {NAV.map((n, i) => (
                <li key={n.href}>
                  <Link href={n.href}>
                    <span className="nav-index" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <VoiceControl />
        </header>
        {children}
        <footer className="site-footer">
          <div className="footer-statement">
            <p className="footer-mark">Unseen</p>
            <p>A STEM lab you can hear, touch and print. Made for blind and low-vision students and the teachers beside them.</p>
          </div>
          <nav aria-label="Footer">
            <ul>
              <li>
                <Link href="/learn">Learn by ear</Link>
              </li>
              <li>
                <Link href="/book">Textbook to audio book</Link>
              </li>
              <li>
                <Link href="/reference/explore">The lab</Link>
              </li>
              <li>
                <Link href="/reference/challenge">Blindfold challenge</Link>
              </li>
              <li>
                <Link href="/reference/teacher">For teachers</Link>
              </li>
              <li>
                <Link href="/reference/impact">Impact</Link>
              </li>
              <li>
                <Link href="/privacy">Privacy</Link>
              </li>
            </ul>
          </nav>
          <p className="footer-note">Audio carries every feature on its own. The 3D is a picture of what you hear.</p>
        </footer>
      </StageProvider>
    </MotionProvider>
  );
}
