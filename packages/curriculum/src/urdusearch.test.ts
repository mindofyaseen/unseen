import { describe, expect, it } from "vitest";
import { parseVoiceCommand } from "@unseen/engine";
import { matchTopic } from "./index";
import { urduToSearch } from "./urdusearch";

const cases: [string, string][] = [
  ["دو درجی گراف", "g9-math-quadratic-graphs"],
  ["نویں جماعت سیدھی لکیر کا گراف", "g9-math-linear-graphs"],
  ["بیک وقت مساواتیں", "g9-math-simultaneous-equations"],
  ["مربع مکمل کرنا", "g10-math-completing-the-square"],
  ["قطع زائد", "g11-math-hyperbola"],
  ["قطع ناقص", "g11-math-ellipse"],
  ["مکافی ماسکہ اور خط ہادی", "g11-math-parabola-focus"],
  ["مکعبی گراف", "g11-math-cubic-graphs"],
  ["مطلق قیمت", "g11-math-modulus-function"],
  ["مماس", "g11-math-tangent-lines"],
  ["ساکن نقاط", "g12-math-stationary-points"],
  ["فیثاغورث", "g9-math-pythagoras"],
  ["مقذوف کی حرکت", "g11-physics-projectile-motion"],
  ["سادہ ہارمونک حرکت", "g12-physics-shm"],
  ["کپیسیٹر", "g12-physics-capacitor-discharge"],
  ["تابکاری اور نصف عمر", "g12-physics-radioactive-decay"],
  ["اوہم کا قانون", "g9-physics-ohms-law"],
  ["نارمل تقسیم", "g12-stats-normal-distribution"],
  ["دو رقمی تقسیم", "g11-stats-binomial-distribution"],
  ["فلو چارٹ", "g9-cs-flowcharts"],
  ["مختصر ترین راستہ", "g12-cs-shortest-path"],
  ["ایتھنول", "g10-chem-ethanol"],
  ["امونیا کی شکل", "g11-chem-ammonia-shape"],
  ["دریا کی وادی", "g12-geo-river-valley"],
];

describe("Urdu topic search (ADR-063)", () => {
  it.each(cases)("%s finds %s", (q, id) => {
    expect(matchTopic(q)?.id).toBe(id);
  });

  it("leaves English untouched and drops Urdu that is not a topic word", () => {
    expect(urduToSearch("quadratic graphs")).toBe("quadratic graphs");
    expect(urduToSearch("مجھے قطع زائد پڑھاؤ")).toBe("hyperbola");
    expect(matchTopic("مجھے کچھ پڑھاؤ")).toBeNull();
  });

  it("matches whole words only", () => {
    expect(urduToSearch("جلدی سے پتا نہیں")).toBe("");
    expect(urduToSearch("جلدی بتاؤ")).toBe("");
    expect(urduToSearch("جلد کی تہیں")).toBe("skin");
  });

  it("folds Arabic letter variants typed on another keyboard", () => {
    expect(matchTopic("دو درجي گراف")?.id).toBe("g9-math-quadratic-graphs");
  });
});

describe("Urdu lesson requests by voice (ADR-063)", () => {
  const resolveTopic = (p: string) => {
    const t = matchTopic(p);
    return t ? { id: t.id, title: t.title } : null;
  };
  it.each([
    ["قطع زائد پڑھاؤ", "g11-math-hyperbola"],
    ["مجھے دو درجی گراف سکھائیں", "g9-math-quadratic-graphs"],
    ["فلو چارٹ کا سبق", "g9-cs-flowcharts"],
    ["تابکاری پڑھنا ہے", "g12-physics-radioactive-decay"],
  ])("%s opens %s", (phrase, id) => {
    expect(parseVoiceCommand(phrase, { resolveTopic })).toMatchObject({ kind: "openTopic", topic: id });
  });

  it("still runs Urdu commands that are not lessons", () => {
    expect(parseVoiceCommand("اگلا نقطہ", { resolveTopic })).toMatchObject({ kind: "command" });
    expect(parseVoiceCommand("کچھ پڑھاؤ", { resolveTopic })).toBeNull();
  });
});
