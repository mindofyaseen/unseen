import { describe, expect, it } from "vitest";
import type { CloudGraph } from "../graph";
import { beginPlan, compareBuild, giveOrder, orderListText, orderSentences, readOrder, undoOrder, type ArchitectPlan } from "./architect";
import { missionById, MISSIONS } from "./missions";

const student: CloudGraph = { nodes: [{ id: "visitor", actor: "user", label: "Student" }], edges: [] };

function orders(start: CloudGraph, ...words: string[]): ArchitectPlan {
  let plan = beginPlan(start);
  for (const w of words) {
    const r = giveOrder(plan, w);
    if (!r.ok) throw new Error(r.reason);
    plan = r.plan;
  }
  return plan;
}

describe("orders in words", () => {
  it("turns orders into a list of plain sentences", () => {
    const plan = orders(student, "Add CloudFront and call it Nearby copies", "link student to nearby copies", "add s3 called Recorded lessons after Nearby copies");
    expect(orderSentences(plan)).toEqual([
      "Add CloudFront and call it Nearby copies.",
      "Link Student to Nearby copies.",
      "Add S3 and call it Recorded lessons. Link Nearby copies to Recorded lessons.",
    ]);
    expect(orderListText(plan)).toBe(
      "1. Add CloudFront and call it Nearby copies. 2. Link Student to Nearby copies. 3. Add S3 and call it Recorded lessons. Link Nearby copies to Recorded lessons.",
    );
    expect(plan.intended.nodes).toHaveLength(3);
    expect(plan.intended.edges).toHaveLength(2);
    expect(plan.start).toBe(student);
  });

  it("reads rename, remove and sends to", () => {
    const start = missionById("audio-library")!.plan;
    const plan = orders(start, "rename the library worker to Reader", "remove CloudWatch", "Reader sends to Recorded lessons.");
    expect(orderSentences(plan)).toEqual(["Rename Library worker to Reader.", "Remove CloudWatch and its links.", "Link Reader to Recorded lessons."]);
  });

  it("keeps out an order it does not understand and says so", () => {
    const r = giveOrder(beginPlan(student), "make it faster please");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/did not understand/);
    const unknown = giveOrder(beginPlan(student), "add a flux capacitor");
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.reason).toMatch(/do not know a part called flux capacitor/);
  });

  it("refuses a link the playground does not allow, with its reason, and keeps the plan", () => {
    const plan = orders(student, "add DynamoDB called Score book");
    const r = giveOrder(plan, "link Student to Score book");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/^That order was kept out\. A database should sit behind a door/);
    expect(plan.orders).toHaveLength(1);
  });

  it("asks which one when a name fits two parts", () => {
    const plan = orders(student, "add lambda called One", "add lambda called Two");
    const r = readOrder(plan.intended, "link student to lambda");
    expect("reason" in r && r.reason).toMatch(/more than one lambda\. Say its name, such as One and Two/);
  });

  it("undoes the last order and rebuilds from the start", () => {
    const plan = orders(student, "add CloudFront called Nearby copies", "link Student to Nearby copies");
    const back = undoOrder(plan);
    expect(back.orders).toHaveLength(1);
    expect(back.intended.edges).toEqual([]);
    expect(undoOrder(undoOrder(back)).intended).toEqual(student);
  });
});

describe("compareBuild", () => {
  it("matches every mission plan with itself, with new ids and a new order", () => {
    for (const m of MISSIONS) {
      const rename = (id: string) => `x-${id}`;
      const shuffled: CloudGraph = {
        nodes: [...m.plan.nodes].reverse().map((n) => ({ ...n, id: rename(n.id) })),
        edges: [...m.plan.edges].reverse().map((e) => ({ from: rename(e.from), to: rename(e.to) })),
      };
      const r = compareBuild(m.plan, shuffled);
      expect(r.same, m.id).toBe(true);
      expect(r.said).toBe("The build matches your plan.");
    }
  });

  it("names missing and extra parts and links", () => {
    const intended = missionById("audio-library")!.plan;
    const built: CloudGraph = {
      nodes: [...intended.nodes, { id: "q", service: "sqs", label: "Line" }],
      edges: intended.edges.filter((e) => !(e.from === "visitor" && e.to === "near")),
    };
    const r = compareBuild(intended, built);
    expect(r.same).toBe(false);
    expect(r.missingLinks).toEqual(["link from Student to Nearby copies"]);
    expect(r.extraParts).toEqual(["a queue called Line (SQS)"]);
    expect(r.said).toBe("Missing: link from Student to Nearby copies. Extra: a queue called Line (SQS).");
  });

  it("sees a wrong service or a wrong name as one missing part and one extra part", () => {
    const intended = missionById("shop-orders")!.plan;
    const built: CloudGraph = {
      nodes: intended.nodes.map((n) => (n.id === "orders" ? { ...n, service: "aurora" } : n.id === "line" ? { ...n, label: "Receipts" } : n)),
      edges: intended.edges,
    };
    const r = compareBuild(intended, built);
    expect(r.missingParts).toEqual(["a database called Order book (RDS)", "a queue called Receipt line (SQS)"]);
    expect(r.extraParts).toEqual(["a database called Order book (Aurora)", "a queue called Receipts (SQS)"]);
    expect(r.missingLinks).toHaveLength(3);
    expect(r.extraLinks).toHaveLength(3);
  });

  it("counts two parts of the same kind and name as two", () => {
    const one: CloudGraph = { nodes: [{ id: "a", service: "lambda", label: "Worker" }], edges: [] };
    const two: CloudGraph = { nodes: [...one.nodes, { id: "b", service: "lambda", label: "Worker" }], edges: [] };
    expect(compareBuild(two, one).said).toBe("Missing: a compute worker called Worker (Lambda).");
    expect(compareBuild(one, two).said).toBe("Extra: a compute worker called Worker (Lambda).");
  });

  it("agrees with a build made by following the orders", () => {
    const plan = orders(missionById("newspaper")!.plan, "add SQS called Paper line after Six o'clock alarm", "link Paper line to Paper worker");
    const built: CloudGraph = {
      nodes: [{ id: "mine", service: "sqs", label: "paper line" }, ...missionById("newspaper")!.plan.nodes],
      edges: [...missionById("newspaper")!.plan.edges, { from: "clock", to: "mine" }, { from: "mine", to: "worker" }],
    };
    expect(compareBuild(plan.intended, built).same).toBe(true);
  });
});
