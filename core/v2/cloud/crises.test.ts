import { describe, expect, it } from "vitest";
import { LONG_DASH } from "./catalog";
import { CRISES, briefingBreaths, demoFix, evaluateFix, pressure, studentStart } from "./crises";
import type { CloudGraph } from "./graph";
import { EXAM, answerExam, cloudFormationSnippet, revealNames, summary } from "./underhood";

describe("Level 2 crises", () => {
  it("has five calm crises with short briefings", () => {
    expect(CRISES.map((c) => c.id)).toEqual(["traffic-rush", "open-shelf", "cost-leak", "region-dark", "leaked-secret"]);
    for (const c of CRISES) {
      expect(c.briefing.length).toBeLessThanOrEqual(4);
      expect(briefingBreaths(c)).toHaveLength(1);
      for (const f of c.briefing) expect(LONG_DASH.test(f)).toBe(false);
    }
  });

  it("makes the trigger hurt the numbers", () => {
    for (const c of CRISES) {
      const p = pressure(c);
      expect(p.summary[0], c.id).not.toBe("Nothing changes in the numbers.");
    }
  });

  it("is not solved by doing nothing", () => {
    for (const c of CRISES) {
      const r = evaluateFix(c, studentStart(c));
      expect(r.solved, c.id).toBe(false);
      expect(r.why.length).toBeGreaterThan(0);
    }
  });

  it("is solved by at least one fix", () => {
    for (const c of CRISES) {
      const solved = c.fixes.filter((f) => evaluateFix(c, demoFix(c, f)).solved);
      expect(solved.length, c.id).toBeGreaterThanOrEqual(1);
      const r = evaluateFix(c, demoFix(c, c.fixes[0]!));
      expect(r.fixId).toBe(c.fixes[0]!.id);
      expect(r.debrief.length).toBeGreaterThan(0);
      expect(r.debrief.length).toBeLessThanOrEqual(4);
    }
  });

  it("pins the rush numbers (teaching model, not a measurement)", () => {
    const c = CRISES[0]!;
    const p = pressure(c);
    expect(p.after.demandRps).toBe(2000);
    expect(p.after.throughputRps).toBe(1000);
    expect(evaluateFix(c, demoFix(c, c.fixes[0]!)).debrief[0]).toContain("from 1000 to 2000");
  });
});

const plan: CloudGraph = {
  nodes: [
    { id: "visitor", actor: "user" },
    { id: "door", service: "api-gateway" },
    { id: "worker", service: "lambda" },
    { id: "notebook", service: "dynamodb" },
    { id: "brain", service: "bedrock" },
  ],
  edges: [
    { from: "visitor", to: "door" },
    { from: "door", to: "worker" },
    { from: "worker", to: "notebook" },
    { from: "worker", to: "brain" },
  ],
};

describe("Level 3 under the hood", () => {
  it("refuses names and the template unless asked", () => {
    expect(revealNames(plan, { asked: false }).ok).toBe(false);
    expect(cloudFormationSnippet(plan, { asked: false }).ok).toBe(false);
    const r = revealNames(plan, { asked: true });
    expect(r.ok && r.names.map((n) => n.awsName)).toEqual(["API Gateway", "Lambda", "DynamoDB", "Bedrock"]);
    expect(summary(plan)[0]).toBe("The plan has 4 parts and 4 links.");
  });

  it("writes a template that looks like YAML with real types", () => {
    const r = cloudFormationSnippet(plan, { asked: true });
    if (!r.ok) throw new Error("expected a template");
    for (const t of ["AWS::ApiGateway::RestApi", "AWS::Lambda::Function", "AWS::DynamoDB::Table"]) expect(r.yaml).toContain(`Type: ${t}`);
    expect(r.notes).toHaveLength(1);
    const lines = r.yaml.split("\n").filter((l) => l.length > 0);
    for (const line of lines) {
      const indent = line.length - line.trimStart().length;
      expect(indent % 2, line).toBe(0);
      expect(/^\s*(#.*|[A-Za-z][A-Za-z0-9]*:( \S.*)?)$/.test(line), line).toBe(true);
    }
    expect(LONG_DASH.test(r.yaml)).toBe(false);
  });

  it("has five valid exam questions", () => {
    expect(EXAM).toHaveLength(5);
    expect(new Set(EXAM.map((q) => q.id)).size).toBe(5);
    for (const q of EXAM) {
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.choices.length);
      expect(new Set(q.choices).size).toBe(q.choices.length);
      expect(q.explanation.length).toBeGreaterThan(20);
      expect(answerExam(q.id, q.answer)?.correct).toBe(true);
      expect(answerExam(q.id, (q.answer + 1) % q.choices.length)?.correct).toBe(false);
    }
  });
});
