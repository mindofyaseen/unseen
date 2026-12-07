import PreviewShell from "../_preview/PreviewShell";

/** Temporary preview UI: wraps the reference pages in the top navigation and per-page guidance. */
export default function ReferenceLayout({ children }: { children: React.ReactNode }) {
  return <PreviewShell>{children}</PreviewShell>;
}
