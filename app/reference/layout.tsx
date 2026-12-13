import StageProvider from "@/components/stage/Stage";
import PreviewShell from "../_preview/PreviewShell";

/**
 * Reference pages: the preview shell, inside the shared 3D stage (ADR-042) so Explore and the
 * challenge can show the relief plate. No smooth scrolling here: these are working pages.
 */
export default function ReferenceLayout({ children }: { children: React.ReactNode }) {
  return (
    <StageProvider>
      <PreviewShell>{children}</PreviewShell>
    </StageProvider>
  );
}
