import { describe, expect, it } from "vitest";
import { BUILDS, markStory, STORIES, type CloudGraph } from "@/core/v2/cloud";
import { cloudReducer, loadCloud, lockedReason, MAX_MESSAGES, newCloud, saveCloud } from "./useCloud";

const heardAll = () => STORIES.reduce((p, s) => markStory(p, s.id), newCloud().progress);
const plan: CloudGraph = { nodes: [{ id: "visitor", actor: "user" }, { id: "site", service: "amplify" }], edges: [] };

describe("cloud playground reducer", () => {
  it("starts on level 0 with an empty plan", () => {
    const st = newCloud();
    expect(st.level).toBe(0);
    expect(st.graph).toEqual({ nodes: [], edges: [] });
  });

  it("refuses a locked level and says why", () => {
    const st = cloudReducer(newCloud(), { kind: "setLevel", level: 1 });
    expect(st.level).toBe(0);
    expect(st.messages.at(-1)).toBe("Level 1 is locked. Hear every story in level 0.");
  });

  it("opens level 1 once every story is heard", () => {
    const st = cloudReducer({ ...newCloud(), progress: heardAll() }, { kind: "setLevel", level: 1 });
    expect(st.level).toBe(1);
    expect(lockedReason(st.progress, 1)).toBe("");
    expect(lockedReason(st.progress, 2)).toContain("Finish every build");
  });

  it("keeps only the latest messages", () => {
    let st = newCloud();
    for (let i = 0; i < MAX_MESSAGES + 5; i++) st = cloudReducer(st, { kind: "say", text: `m${i}` });
    expect(st.messages).toHaveLength(MAX_MESSAGES);
    expect(st.messages.at(-1)).toBe(`m${MAX_MESSAGES + 4}`);
  });

  it("saves and loads the plan, progress and level but not messages", () => {
    let st = cloudReducer({ ...newCloud(), progress: heardAll() }, { kind: "setLevel", level: 1 });
    st = cloudReducer(st, { kind: "setGraph", graph: plan });
    st = cloudReducer(st, { kind: "say", text: "hello" });
    const back = loadCloud(saveCloud(st));
    expect(back.level).toBe(1);
    expect(back.graph.nodes).toHaveLength(2);
    expect(back.progress.storiesHeard).toHaveLength(STORIES.length);
    expect(back.messages).toEqual([]);
  });

  it("starts fresh from broken or tampered saves", () => {
    expect(loadCloud("not json")).toEqual(newCloud());
    expect(loadCloud(null)).toEqual(newCloud());
    const tampered = loadCloud(JSON.stringify({ graph: { nodes: "x" }, progress: {}, level: 3 }));
    expect(tampered.level).toBe(0);
    expect(tampered.graph).toEqual({ nodes: [], edges: [] });
  });

  it("resets everything", () => {
    const st = cloudReducer({ ...newCloud(), progress: { ...heardAll(), buildsDone: BUILDS.map((b) => b.id) } }, { kind: "reset" });
    expect(st).toEqual(newCloud());
  });
});
