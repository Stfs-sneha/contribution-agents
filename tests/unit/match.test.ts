import { expect, test } from "vitest";
import { matchScore } from "../../supabase/functions/_shared/match";

const tags = ["python", "javascript", "c++"];
test.each([
  [["Python", "JS"], 100],
  [["python", "js", "go"], 67],
  [["c"], 0],
  [["js", "JavaScript"], 100],
  [["python", "js", "cpp", "go", "rust"], 100],
  [[], 0],
])("skills %j score %i", (skills, score) => expect(matchScore(skills, tags)).toBe(score));

test("no tags scores 0", () => expect(matchScore(["python"], [])).toBe(0));
test.each([["ts", "TypeScript"], ["golang", "go"], ["postgres", "PostgreSQL"], ["reactjs", "react"], ["nodejs", "node.js"]])(
  "%s means %s", (skill, tag) => expect(matchScore([skill], [tag])).toBe(100));
