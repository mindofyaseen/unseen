import { describe, expect, it } from "vitest";
import {
  DEMO_FORM,
  EMPTY_FORM,
  checkEquationForm,
  equationRequest,
  fieldId,
  formKey,
  parseForm,
} from "./equationForm";

describe("the Equation form", () => {
  it("accepts the demo equation", () => {
    expect(checkEquationForm(DEMO_FORM)).toEqual({ errors: {}, first: null });
  });
  it("says each problem beside its own field and keeps the rest", () => {
    const r = checkEquationForm({
      ...DEMO_FORM,
      equations: ["y = x^2", "y = 2 +* x", "y = x"],
      xMin: "4",
      xMax: "1",
    });
    expect(Object.keys(r.errors).sort()).toEqual(
      [fieldId.equation(1), fieldId.xMax].sort(),
    );
    expect(r.errors[fieldId.xMax]).toBe(
      "X maximum must be greater than X minimum.",
    );
    expect(r.first).toBe(fieldId.equation(1));
  });
  it("asks for an equation when none is typed", () => {
    expect(checkEquationForm(EMPTY_FORM).first).toBe(fieldId.equation(0));
  });
  it("names a range that is not a number", () => {
    expect(
      checkEquationForm({ ...DEMO_FORM, yMin: "low" }).errors[fieldId.yMin],
    ).toBe("Y minimum must be a number.");
  });
  it("sends only filled equations and marks a changed form", () => {
    expect(
      equationRequest({ ...DEMO_FORM, equations: ["y = x", " "] }).equations,
    ).toEqual(["y = x"]);
    expect(formKey(DEMO_FORM)).not.toBe(formKey({ ...DEMO_FORM, yMax: "8" }));
  });
  it("keeps only a well formed stored form", () => {
    expect(parseForm(JSON.parse(JSON.stringify(DEMO_FORM)))).toEqual(DEMO_FORM);
    expect(parseForm({ equations: [], title: "" })).toBeNull();
    expect(parseForm("nope")).toBeNull();
  });
});
