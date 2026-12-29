import { expect, test, type Page } from "@playwright/test";
import { admin, OWNER } from "../db/helpers";
import { seedDashboard } from "./seed";

const STATE = "test-results/owner-session.json";
const UNCLEAR = "Treat as no AI content until you ask the maintainers";
let ids: { alpha: number; beta: number };

test.beforeAll(async ({ browser }) => {
  await seedDashboard();
  const page = await browser.newPage({ baseURL: "http://localhost:3100", storageState: { cookies: [], origins: [] } });
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.context().storageState({ path: STATE });
  await page.close();
});
test.beforeEach(async () => { ids = await seedDashboard(); });

const section = (page: Page, name: string) => page.getByRole("region", { name });
const jobs = async () => (await admin().from("jobs").select("kind, payload")).data!;

test.describe("signed in", () => {
  test.use({ storageState: STATE });

  for (const [name, width] of [["phone", 375], ["desktop", 1280]] as const) {
    test(`every page fits on a ${name} and shows its data`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const fits = async (shot: string) => {
        const touching = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll("[data-season-label]")].map((e) => e.getBoundingClientRect());
          return boxes.some((a, i) => boxes.some((b, j) => i < j && a.left < b.right + 4 && b.left < a.right + 4 && a.top < b.bottom && b.top < a.bottom));
        });
        expect(touching).toBe(false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `test-results/shots/${shot}-${name}.png`, fullPage: true });
      };
      await page.goto("/");
      await expect(page.getByText(/^GSoC .+ in \d+ days?$/)).toBeVisible();
      await expect(page.getByText("Agents OK")).toBeVisible();
      await expect(section(page, "Waiting for you")).toContainText("My date parsing fix");
      await expect(section(page, "Issues for you").getByRole("listitem")).toHaveCount(3);
      await expect(section(page, "Issues for you")).toContainText("AI help is allowed if you disclose it");
      await expect(section(page, "Project updates").getByRole("listitem")).toHaveCount(5);
      await expect(section(page, "My contributions")).toContainText("Coming in phase 2");
      await expect(page.getByText(/^Updated /)).toHaveCount(3);
      await fits("today");

      await page.goto("/projects");
      await expect(page.getByRole("listitem").filter({ hasText: "beta/tool" })).toContainText("Unclear");
      await expect(page.getByText(/^Updated /).first()).toBeVisible();
      await fits("projects");

      await page.goto(`/projects/${ids.alpha}`);
      await expect(section(page, "Health").getByRole("listitem")).toHaveCount(5);
      await expect(section(page, "Health")).toContainText("Not measured");
      await expect(section(page, "AI rules")).toContainText("Please disclose any AI assistance.");
      await expect(section(page, "AI rules").getByRole("link", { name: "Read the source" })).toHaveAttribute("href", "https://github.com/alpha/a/CONTRIBUTING.md");
      await expect(section(page, "Maintainers")).toContainText("ann");
      await expect(page.getByRole("link", { name: "GSoC 2027 ideas" })).toHaveAttribute("href", "https://example.test/2027");
      await expect(section(page, "Activity").getByRole("listitem")).toHaveCount(6);
      await expect(section(page, "Newcomer issues").getByRole("listitem")).toHaveCount(4);
      await expect(page.getByText(/^Updated /)).toHaveCount(5);
      await fits("project");

      await page.goto("/settings");
      await expect(page.getByLabel("Skills")).toHaveValue("python");
      await expect(page.getByText("$0.01 used this month")).toBeVisible();
      await fits("settings");

      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/");
      await expect(page.getByText("Agents OK")).toBeVisible();
      await fits("today-dark");
      await page.goto(`/projects/${ids.beta}`);
      await page.getByText("Correct this").click();
      await fits("unchecked-dark");
    });
  }

  test("an agent that stopped is reported", async ({ page }) => {
    await admin().from("agent_runs").delete().eq("agent", "scout");
    await page.goto("/");
    await expect(page.getByText("1 agent needs attention")).toBeVisible();
    await expect(page.getByText("Scout has not finished a run in 26 hours")).toBeVisible();
  });

  test("a reply can be marked as done", async ({ page }) => {
    await page.goto("/");
    await section(page, "Waiting for you").getByRole("button", { name: /^Done/ }).click();
    await expect(section(page, "Waiting for you")).toContainText("No replies are waiting");
  });

  test("projects can be filtered", async ({ page }) => {
    await page.goto("/projects");
    const list = page.getByRole("list", { name: "Projects" });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await page.getByLabel("AI rules").selectOption("unclear");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(list.getByRole("listitem")).toHaveText([/beta\/tool/]);
    await page.goto("/projects?match=67");
    await expect(list.getByRole("listitem")).toHaveText([/alpha\//]);
    await page.goto("/projects");
    await page.getByLabel("GSoC").selectOption("2027");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(list.getByRole("listitem")).toHaveText([/Preparing for GSoC 2027/]);
    await page.goto("/projects?followed=on");
    await expect(list.getByRole("listitem")).toHaveText([/alpha\//]);
    await page.goto("/projects?ai=no_ai_at_all");
    await expect(page.getByText("No projects match these filters")).toBeVisible();
  });

  test("a pasted repository is added, followed and checked", async ({ page }) => {
    await page.goto("/projects");
    const box = page.getByLabel("Add a repository");
    await box.fill("https://gitlab.com/a/b");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("Only GitHub repositories work for now")).toBeVisible();
    await box.fill("https://github.com/kubevirt");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("Add the repository name too, like owner/repo")).toBeVisible();
    await box.fill("https://github.com/New/Thing");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByRole("heading", { name: "new/thing" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Unfollow" })).toBeVisible();
    await expect(section(page, "AI rules")).toContainText("Not checked");
    await expect(section(page, "AI rules")).toContainText(UNCLEAR);
    expect((await jobs()).map((j) => j.kind).sort()).toEqual(["check_policy", "score_repo", "watch_repo"]);
  });

  test("adding a project Scout already found follows it", async ({ page }) => {
    await page.goto("/projects");
    await page.getByLabel("Add a repository").fill("beta/tool");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${ids.beta}$`));
    await expect(page.getByRole("button", { name: "Unfollow" })).toBeVisible();
  });

  test("the AI rules can be checked again and corrected with evidence", async ({ page }) => {
    await page.goto(`/projects/${ids.beta}`);
    const rules = section(page, "AI rules");
    await expect(rules).toContainText(UNCLEAR);
    await rules.getByRole("button", { name: "Check rules" }).click();
    await expect(rules).toContainText("Checking");
    expect(await jobs()).toEqual([{ kind: "check_policy", payload: { repositoryId: ids.beta } }]);

    await rules.getByText("Correct this").click();
    await rules.getByLabel("Correct rule").selectOption("no_ai_at_all");
    await rules.getByLabel("Link that proves it").fill("http://example.test/rules");
    await rules.getByRole("button", { name: "Save correction" }).click();
    await expect(rules).toContainText("Add a link that starts with https://");
    await rules.getByLabel("Link that proves it").fill("https://example.test/rules");
    await rules.getByRole("button", { name: "Save correction" }).click();
    await expect(rules).toContainText("Set by you");
    await expect(rules).toContainText("No AI at all");
    await expect(rules).toContainText("The page itself says: Unclear");
    await rules.getByRole("button", { name: "Remove correction" }).click();
    await expect(rules).not.toContainText("Set by you");
  });

  test("settings are checked and saved", async ({ page }) => {
    await page.goto("/settings");
    await page.getByLabel("Skills").fill("Python, js , python,, Rust");
    await page.getByLabel("Level").selectOption("intermediate");
    await page.getByLabel("GitHub username").fill("bad name!");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Enter your GitHub username without spaces")).toBeVisible();
    await expect(page.getByLabel("Skills")).toHaveValue("Python, js , python,, Rust");
    await page.getByLabel("GitHub username").fill("@Octocat");
    await page.getByLabel("Time zone").fill("Mars/Base");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Choose a time zone from the list")).toBeVisible();
    await page.getByLabel("Time zone").fill("America/New_York");
    await page.getByLabel("AI limit").fill("12.5");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved")).toBeVisible();
    const { data } = await admin().from("profile").select("skills, level, github_username, time_zone, ai_budget_usd, email").single();
    expect(data).toEqual({ skills: ["python", "js", "rust"], level: "intermediate", github_username: "Octocat", time_zone: "America/New_York", ai_budget_usd: 12.5, email: OWNER.email });
  });

  test("a new account is asked for skills first", async ({ page }) => {
    await admin().from("profile").update({ skills: [] }).eq("email", OWNER.email);
    await page.goto("/");
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByText("Add your skills to get matches")).toBeVisible();
  });

  test("an unknown project says so", async ({ page }) => {
    await page.goto("/projects/999999999");
    await expect(page.getByText("This project is not on your list")).toBeVisible();
  });
});
