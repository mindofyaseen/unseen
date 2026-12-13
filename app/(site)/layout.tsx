import Link from "next/link";
import "lenis/dist/lenis.css";
import "@/styles/world.css";
import MotionProvider from "@/components/motion/Motion";
import StageProvider from "@/components/stage/Stage";
import VoiceControl from "../_preview/VoiceControl";

/**
 * Shell of the flagship site (ADR-042): one shared 3D stage, one motion clock and the voice
 * assistant on every page. The stage is decorative; the header, landmarks and page text carry
 * everything.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionProvider>
      <StageProvider className="site-obsidian">
        <header className="site-header">
          {/* Second skip link, right after "Skip to main content": straight to the hands-on lab. */}
          <a className="skip-link" href="/world#lab">
            Skip to the lab
          </a>
          <Link href="/" className="site-mark">
            Unseen
          </Link>
          <nav aria-label="Main">
            <ul>
              <li>
                <Link href="/world">World</Link>
              </li>
              <li>
                <Link href="/reference/explore">Lab</Link>
              </li>
              <li>
                <Link href="/reference/challenge">Challenge</Link>
              </li>
              <li>
                <Link href="/reference/voice">Voice</Link>
              </li>
            </ul>
          </nav>
          <VoiceControl />
        </header>
        {children}
      </StageProvider>
    </MotionProvider>
  );
}
