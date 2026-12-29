import { describe, expect, test } from "vitest";
import { decidePolicy, effectiveLabel, type Finding, type Source } from "../../supabase/functions/_shared/policy-rules";

const source = (text: string, status: Source["status"] = "ok", url = "https://x.test/a"): Source => ({ url, text, status });
const docs = [source("You may use AI tools.\n  Tell us\n when you did."), source("Never submit AI-generated code.", "ok", "https://x.test/b")];
const allowed: Finding = { sourceIndex: 0, label: "allowed", quote: "You may use AI tools." };
const disclose: Finding = { sourceIndex: 0, label: "disclose", quote: "Tell us when you did." };
const ban: Finding = { sourceIndex: 1, label: "no_ai_content", quote: "Never submit AI-generated code." };
const label = (sources: Source[], findings: Finding[]) => decidePolicy(sources, findings).label;

describe("decidePolicy", () => {
  test("no findings is unclear", () => expect(decidePolicy(docs, [])).toEqual({ label: "unclear", quote: null, sourceUrl: null }));
  test("the strictest rule wins and brings its evidence", () => {
    expect(decidePolicy(docs, [allowed, ban, disclose])).toEqual({ label: "no_ai_content", quote: ban.quote, sourceUrl: "https://x.test/b" });
    expect(label(docs, [allowed, disclose])).toBe("disclose");
    expect(label(docs, [ban, { ...ban, label: "no_ai_at_all" }])).toBe("no_ai_at_all");
  });
  test("line breaks do not matter when checking a quote", () => expect(label(docs, [disclose])).toBe("disclose"));
  test("an invented quote is dropped, and a stricter one makes the result unclear", () => {
    const invented = { ...ban, quote: "AI is banned here." };
    expect(label(docs, [allowed, invented])).toBe("unclear");
    expect(label(docs, [ban, { ...allowed, quote: "AI is welcome." }])).toBe("no_ai_content");
  });
  test.each([{ ...allowed, quote: "" }, { ...allowed, quote: "  " }, { ...allowed, sourceIndex: 9 }, { ...allowed, sourceIndex: 1 }])(
    "a finding without real evidence is dropped: %j", (finding) => expect(label(docs, [finding])).toBe("unclear"));
  test.each(["unreadable", "too_long"] as const)("a page that is %s blocks a permission but not a ban", (status) => {
    const partly = [...docs, source("", status)];
    expect(label(partly, [allowed])).toBe("unclear");
    expect(label(partly, [disclose])).toBe("unclear");
    expect(label(partly, [ban])).toBe("no_ai_content");
  });
  test("a missing file changes nothing", () => expect(label([...docs, source("", "absent")], [allowed])).toBe("allowed"));
});

test("your correction replaces the found label", () => {
  expect(effectiveLabel({ label: "unclear", override_label: "disclose" })).toBe("disclose");
  expect(effectiveLabel({ label: "allowed", override_label: null })).toBe("allowed");
});
