import { expect, test, type Page } from "@playwright/test";
import { admin } from "../db/helpers";

test("a signed-out visitor sees the landing page and can go to sign in", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("GSoC 2027");
  await expect(page.locator("[data-scene=ready]")).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});

test("choosing a skill shows how many organizations use it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Rust" }).click();
  await expect(page.getByRole("button", { name: "Rust" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("16 of 183 past organizations use Rust")).toBeVisible();
});

for (const width of [320, 375, 768, 1440]) {
  test(`the landing page fits ${width} px, also without motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    for (const heading of await page.getByRole("heading").all()) {
      await heading.scrollIntoViewIfNeeded();
      await expect(heading).toBeInViewport();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("a shared link has a title, a text and a picture", async ({ page, request }) => {
  await page.goto("/");
  const meta = (name: string) => page.locator(`meta[property="og:${name}"]`).getAttribute("content");
  expect(await meta("title")).toContain("GSoC 2027");
  expect(await meta("description")).toContain("AI rules");
  const picture = new URL((await meta("image"))!);
  expect(picture.host).toBe("contribution-agents.vercel.app");
  const answer = await request.get(picture.pathname + picture.search);
  expect(answer.headers()["content-type"]).toContain("image/");
});

test.describe("the waitlist form", () => {
  const db = admin();
  const saved = async () => (await db.from("waitlist").select("email, skill")).data;
  const button = (page: Page) => page.getByRole("button", { name: "Join the waitlist" });
  test.beforeEach(async ({ page }) => {
    await db.from("waitlist").delete().gte("id", 0);
    await page.goto("/");
    await page.getByRole("link", { name: "Join the waitlist" }).click();
    await expect(button(page)).toBeInViewport();
  });

  test("saves an email and a main skill, and nothing twice", async ({ page }) => {
    for (let visit = 0; visit < 2; visit++) {
      await page.getByLabel("Email").fill("visitor@example.test");
      await page.getByLabel("Main skill").selectOption("Python");
      await button(page).click();
      await expect(page.getByText("You're on the waitlist")).toBeVisible();
      await page.goto("/");
    }
    expect(await saved()).toEqual([{ email: "visitor@example.test", skill: "Python" }]);
  });

  test("keeps what you typed when the email is wrong", async ({ page }) => {
    await page.getByLabel("Email").fill("visitor@example"); // the browser accepts this, the server does not
    await page.getByLabel("Main skill").selectOption("Rust");
    await button(page).click();
    await expect(page.getByText("Enter an email address like")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue("visitor@example");
    await expect(page.getByLabel("Main skill")).toHaveValue("Rust");
    expect(await saved()).toEqual([]);
  });

  test("does not save a program that fills in the hidden field", async ({ page }) => {
    await page.getByLabel("Email").fill("robot@example.test");
    await page.getByLabel("Main skill").selectOption("Java");
    await page.locator("[name=website]").evaluate((el: HTMLInputElement) => { el.value = "https://example.test"; });
    await button(page).click();
    await expect(page.getByText("You're on the waitlist")).toBeVisible();
    expect(await saved()).toEqual([]);
  });
});
