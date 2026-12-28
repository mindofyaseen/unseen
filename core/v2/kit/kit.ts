import type { Topic } from "@unseen/curriculum";
import { explainScene } from "../copilot/explain";
import { glueStencilPdf, slateGuidePdf, swellSvg } from "../exporters/paper";
import { reliefV2 } from "../exporters/relief";
import { gateScene } from "../sceneGraph";
import { zip, type ZipEntry } from "./zip";

/**
 * The teacher kit (Unseen 2.0, item 4.2): one ZIP per lesson set with, for each topic, a 3D print,
 * swell paper, a slate guide, a glue stencil and the spoken explanation in English and Urdu, plus
 * a README that says how to use each file and that every 3D file passed the watertight check.
 * Only diagrams that pass the gate go in; any that do not are listed, never silently left out.
 */
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "topic";

export function teacherKit(topics: readonly Topic[], title = "Unseen teacher kit"): { bytes: Uint8Array; included: string[]; skipped: { id: string; why: string }[] } {
  const files: ZipEntry[] = [];
  const included: string[] = [];
  const skipped: { id: string; why: string }[] = [];
  topics.forEach((t, i) => {
    const g = gateScene(t.doc);
    if (!g.ok) return void skipped.push({ id: t.id, why: g.issues.map((x) => x.message).join(" ") });
    const relief = reliefV2(t.doc);
    if (!relief.check.ok) return void skipped.push({ id: t.id, why: relief.badge });
    const dir = `${String(i + 1).padStart(2, "0")}-${slug(t.title)}`;
    files.push(
      { name: `${dir}/relief.stl`, data: new Uint8Array(relief.stl) },
      { name: `${dir}/swell-paper.svg`, data: swellSvg(t.doc) },
      { name: `${dir}/slate-guide.pdf`, data: slateGuidePdf(t.doc) },
      { name: `${dir}/glue-stencil.pdf`, data: glueStencilPdf(t.doc) },
      { name: `${dir}/explanation-en.txt`, data: `${explainScene(t.doc, g.scene, "en").join("\n")}\n` },
      { name: `${dir}/explanation-ur.txt`, data: `\uFEFF${explainScene(t.doc, g.scene, "ur").join("\n")}\n` },
      { name: `${dir}/check.txt`, data: `${relief.badge}\nSize: ${relief.sizeMm.join(" x ")} mm.\n` },
    );
    included.push(t.id);
  });
  files.unshift({
    name: "README.txt",
    data: [
      title,
      "",
      "One folder per topic:",
      "  relief.stl          3D print. Raised at several heights; Braille dots are round. Checked watertight.",
      "  swell-paper.svg     Print on swell paper, then pass it through the heater. Pure black and white.",
      "  slate-guide.pdf     For a sighted helper: each Braille line mirrored, to write with slate and stylus.",
      "  glue-stencil.pdf    Trace the lines with a hot glue gun under thin card. Numbered circles are glue dots.",
      "  explanation-*.txt   What the diagram shows, in English and Urdu, from the checked diagram.",
      "",
      `Topics: ${included.length}.${skipped.length ? ` Left out because they failed a check: ${skipped.map((s) => s.id).join(", ")}.` : ""}`,
      "",
    ].join("\r\n"),
  });
  return { bytes: zip(files), included, skipped };
}

