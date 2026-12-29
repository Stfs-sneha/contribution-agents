import { expect, test, type Page } from "@playwright/test";
import { OWNER, STRANGER } from "../db/helpers";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a signed-out visitor is sent to the login page", async ({ page }) => {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("the owner reaches the dashboard and can sign out", async ({ page }) => {
  await signIn(page, OWNER);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today" })).toHaveCount(0);
});

test("another account signs in but sees no data", async ({ page }) => {
  await signIn(page, STRANGER);
  await expect(page.getByText("This account has no access")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today" })).toHaveCount(0);
});

test("a wrong password shows a clear message", async ({ page }) => {
  await signIn(page, { email: OWNER.email, password: "not-the-password" });
  await expect(page.getByText("Email or password is incorrect")).toBeVisible();
});
