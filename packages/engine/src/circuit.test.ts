import { describe, expect, it } from "vitest";
import { assertTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { answerExactly } from "./askdiagram";
import { circuitLandmarks, parseValue, solveCircuit, speakQuantity } from "./circuit";
import { curveDoc } from "./testdocs";

describe("parseValue", () => {
  it.each([
    ["100 ohm", 100],
    ["100", 100],
    ["4.7 k\u03A9", 4700], // Greek capital omega
    ["4.7 k\u2126", 4700], // the ohm sign
    ["2.2kohm", 2200],
    ["1 M\u03A9", 1e6],
    ["5 m\u03A9", 0.005],
    ["10 \u00B5\u03A9", 1e-5], // the micro sign
    ["10 \u03BC\u03A9", 1e-5], // Greek mu, which looks the same
    ["1,000 ohm", 1000],
    [".5 ohm", 0.5],
    ["4k7", 4700],
    ["4R7", 4.7],
    ["330R", 330],
    ["9 V", null],
    ["big", null],
    ["", null],
  ])("reads %s as ohms", (text, ohms) => {
    if (ohms === null) expect(parseValue(text, "ohm")).toBeNull();
    else expect(parseValue(text, "ohm")).toBeCloseTo(ohms, 9);
  });

  it("wants a unit for a battery", () => {
    expect(parseValue("9 V", "volt")).toBe(9);
    expect(parseValue("1.5V", "volt")).toBe(1.5);
    expect(parseValue("500 mV", "volt")).toBe(0.5);
    expect(parseValue("9", "volt")).toBeNull();
    expect(parseValue("9 ohm", "volt")).toBeNull();
  });
});

describe("solveCircuit", () => {
  type Elements = TactileDocInput["elements"];
  const nodes = (...ids: string[]): Elements => ids.map((id, i) => ({ id, type: "node", at: [i, i % 2], label: id }));
  const part = (id: string, from: string, to: string, component: "battery" | "resistor" | "wire" | "switch", value?: string): Elements[number] => ({ id, type: "edge", from, to, component, value });
  const doc = (elements: Elements) => assertTactileDoc({ ...curveDoc("x"), elements });

  it("says that a node on no wire is not connected, instead of a voltage", () => {
    const d = doc([...nodes("a", "b", "spare"), part("bat", "a", "b", "battery", "9 V"), part("r", "a", "b", "resistor", "3 ohm")]);
    const s = solveCircuit(d);
    expect(s.ok && Object.keys(s.nodeVolts)).toEqual(["a", "b"]);
    expect(circuitLandmarks(d, s).find((l) => l.id === "spare-v")?.say).toBe("spare, not connected");
    expect(answerExactly(d, "what is the voltage at spare")?.say).toBe("spare is not connected to the battery.");
    expect(answerExactly(d, "what is the voltage at b")?.say).toBe("b is at 9 volts, measured from the battery's negative side.");
  });

  it("finds the place a question names, not a letter inside another word", () => {
    const top: Elements[number] = { id: "n3", type: "node", at: [2, 0], label: "top B" };
    const d = doc([...nodes("A", "B"), top, part("bat", "A", "B", "battery", "9 V"), part("r", "A", "B", "resistor", "3 ohm"), part("w", "B", "n3", "wire")]);
    const say = (q: string) => answerExactly(d, q)?.say.split(",")[0];
    expect(say("what is the voltage at B")).toBe("B is at 9 volts");
    expect(say("what is the voltage at A?")).toBe("A is at 0 volts");
    expect(say("what is a voltage at the top B")).toBe("top B is at 9 volts");
  });

  it("lets no current through an open switch", () => {
    const with_ = (value?: string) => doc([...nodes("a", "b", "c"), part("bat", "a", "b", "battery", "9 V"), part("r", "b", "c", "resistor", "3 ohm"), part("s", "c", "a", "switch", value)]);
    const amps = (value?: string) => {
      const s = solveCircuit(with_(value));
      return s.ok ? s.supplyAmps : s.reason;
    };
    expect(amps()).toBe(3);
    expect(amps("closed")).toBe(3);
    expect(amps("open")).toBe(0);
  });
});

describe("speakQuantity", () => {
  it("chooses the unit, and the singular only for one", () => {
    expect(speakQuantity(0.045, "amp")).toBe("45 milliamps");
    expect(speakQuantity(-0.5, "volt")).toBe("minus 500 millivolts");
    expect(speakQuantity(1, "volt")).toBe("1 volt");
    expect(speakQuantity(0.001, "amp")).toBe("1 milliamp");
    expect(speakQuantity(1.004, "amp")).toBe("1 amp");
    expect(speakQuantity(0.00002, "amp")).toBe("0.02 milliamps");
    expect(speakQuantity(0, "amp")).toBe("0 amps");
  });
});
