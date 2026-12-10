import type { Metadata, Viewport } from "next";
import "./globals.css";
import OfflineSupport from "./OfflineSupport";

export const metadata: Metadata = {
  title: "Unseen: a STEM lab you can hear and touch",
  description:
    "Unseen turns graphs, circuits and diagrams into spatial audio, haptics, Braille and 3D-printable relief for blind and low-vision students.",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {children}
        <OfflineSupport />
      </body>
    </html>
  );
}
