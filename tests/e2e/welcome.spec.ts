import { expect, test } from "@playwright/test";

test("a signed-out visitor sees the landing page and can go to sign in", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("GSoC 2027");
  await expect(page.locator("[data-scene=ready]")).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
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
