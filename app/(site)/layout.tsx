import Link from "next/link";
import type { ReactNode } from "react";
import { AccessMenu } from "@/components/access/AccessMenu";
import { OfflineSupport } from "@/components/offline/OfflineSupport";
import { PageVoice } from "@/components/speak/PageVoice";
import { SpeakButton, SpeakStrip } from "@/components/speak/Speak";
import { StageCanvas } from "@/components/stage/StageCanvas";
import { BarOnScroll } from "@/components/ui/BarOnScroll";
import { LightSwitch } from "@/components/ui/LightSwitch";
import { NavLinks } from "@/components/ui/NavLinks";
import { ReturnFocus } from "@/components/ui/ReturnFocus";
import { ReturnTab } from "@/components/ui/ReturnTab";
import { SiteMenu } from "@/components/ui/SiteMenu";

/**
 * The site around every page but the embed player: skip link, stage, the menu bar (the five things to do,
 * Ask by voice, dark or light, Settings and the Menu), the strip that answers and the offline notice.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <StageCanvas />
      <ReturnFocus />
      <BarOnScroll />
      <header className="site-header">
        <Link href="/" className="wordmark">
          <svg viewBox="0 0 28 24" aria-hidden="true" className="wordmark-mark">
            <path d="M3 3c2.5 10 5.5 16 11 16S22.5 13 25 3" />
            <circle cx="14" cy="19" r="3.2" />
          </svg>
          Unseen
        </Link>
        <NavLinks />
        <div className="header-tools">
          <SpeakButton />
          <LightSwitch />
          <AccessMenu />
          <SiteMenu />
        </div>
      </header>
      <SpeakStrip />
      <PageVoice />
      <OfflineSupport />
      <ReturnTab />
      {children}
    </>
  );
}
