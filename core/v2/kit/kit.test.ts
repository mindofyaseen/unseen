import { TOPICS } from "@unseen/curriculum";
import { describe, expect, it } from "vitest";
import { makeSession, rawTlx, sessionsCsv, summary, cleanLabel, TLX_SCALES } from "../study/tlx";
import { teacherKit } from "./kit";
import { crc32, zip, zipNames } from "./zip";

describe("zip writer", () => {
  it("gives the standard CRC and lists its files", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = zip([{ name: "a.txt", data: "hello" }, { name: "dir/b.txt", data: "x" }]);
    expect(zipNames(z)).toEqual(["a.txt", "dir/b.txt"]);
    expect(z[0]).toBe(0x50);
  });
});

describe("teacher kit (4.2)", () => {
  it("packs every file for each topic with a README", () => {
    const k = teacherKit(TOPICS.slice(0, 2), "Test kit");
    const names = zipNames(k.bytes);
    expect(names[0]).toBe("README.txt");
    expect(k.included).toHaveLength(2);
    expect(names.filter((n) => n.endsWith("relief.stl"))).toHaveLength(2);
    expect(names.some((n) => n.endsWith("explanation-ur.txt"))).toBe(true);
  }, 60_000);
});

describe("NASA-TLX recorder (5.2)", () => {
  const ratings = { mental: 50, physical: 10, temporal: 30, performance: 20, effort: 40, frustration: 12 };
  it("scores Raw TLX as the plain mean of six scales in steps of 5", () => {
    expect(TLX_SCALES).toHaveLength(6);
    // 12 snaps to 10: (50 + 10 + 30 + 20 + 40 + 10) / 6.
    expect(rawTlx(ratings)).toBe(26.7);
  });

  it("keeps no personal data", () => {
    expect(cleanLabel("ali@school.pk")).toBeNull();
    expect(cleanLabel("03001234567")).toBeNull();
    const s = makeSession({ condition: "layers on", task: "find the vertex", ratings }, new Date("2027-01-02T10:11:12Z"));
    expect("code" in s && s.date).toBe("2027-01-02");
    expect(makeSession({ condition: "", task: "x", ratings })).toHaveProperty("error");
  });

  it("says pending until sessions are recorded, then summarises by condition", () => {
    expect(summary([])).toBe("pending");
    const a = makeSession({ condition: "layers on", task: "t", ratings });
    const b = makeSession({ condition: "layers off", task: "t", ratings: { ...ratings, mental: 90 } });
    if ("error" in a || "error" in b) throw new Error("bad");
    const sum = summary([a, b]);
    expect(sum !== "pending" && sum.map((x) => x.condition)).toEqual(["layers on", "layers off"]);
    expect(sessionsCsv([a]).split("\r\n")[0]).toBe("code,date,condition,task,mental,physical,temporal,performance,effort,frustration,raw_tlx");
  });
});
