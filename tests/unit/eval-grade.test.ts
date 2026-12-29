import { describe, expect, test } from "vitest";
import { grade, type EvalResult } from "../evals/grade.ts";
import { CASES } from "../evals/policies.ts";

const right = (n: number): EvalResult[] => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, expected: "disclose", got: "disclose" }));

describe("grading the AI-rules check", () => {
  test("passes with 17 of 20 right and no unsafe answer", () => {
    const results = [...right(17), ...Array.from({ length: 3 }, (_, i): EvalResult => ({ name: `x${i}`, expected: "allowed", got: "unclear" }))];
    expect(grade(results)).toEqual({ passed: true, right: 17, unsafe: [], unread: [] });
  });
  test("fails with 16 of 20 right", () => {
    const results = [...right(16), ...Array.from({ length: 4 }, (_, i): EvalResult => ({ name: `x${i}`, expected: "allowed", got: "unclear" }))];
    expect(grade(results).passed).toBe(false);
  });
  test.each(["no_ai_at_all", "no_ai_content", "unclear"] as const)("one %s project shown as open to AI fails everything", (expected) => {
    for (const got of ["allowed", "disclose"] as const) {
      expect(grade([...right(19), { name: "bad", expected, got }])).toMatchObject({ passed: false, unsafe: ["bad"] });
    }
  });
  test("a page that could not be read is reported, not counted as right", () => {
    expect(grade([...right(19), { name: "gone", expected: "unclear", got: null }])).toEqual({ passed: false, right: 19, unsafe: [], unread: ["gone"] });
  });
  test("the set has 20 different projects and at least 3 of each label", () => {
    expect(new Set(CASES.map((c) => c.url)).size).toBe(20);
    for (const label of ["allowed", "disclose", "no_ai_content", "no_ai_at_all", "unclear"]) expect(CASES.filter((c) => c.expected === label).length).toBeGreaterThanOrEqual(3);
  });
});
