import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

async function register(page: Page, name = "Mira") {
  await page.goto("/register");
  const email = randomUUID() + "@example.com";
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByPlaceholder("Create a password").fill("ExamplePassword12");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  return email;
}

test("protected pages, validation, signup, reload refresh, logout and login", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/login/);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Enter your email")).toBeVisible();
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByPlaceholder("Enter your password")).toHaveAttribute(
    "type",
    "text",
  );
  const email = await register(page);
  const refresh = page.waitForResponse((r) =>
    r.url().endsWith("/auth/refresh"),
  );
  await page.reload();
  expect((await refresh).status()).toBe(200);
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByPlaceholder("Enter your password").fill("wrong");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByPlaceholder("Enter your password").fill("ExamplePassword12");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
});

test("workspace empty state, group search and failed load retry", async ({
  page,
}) => {
  await register(page);
  await expect(page.getByText("No groups yet")).toBeVisible();
  await page.getByLabel("Search groups").fill("missing");
  await expect(page.getByText("No matching groups")).toBeVisible();
  await page.route(
    "**/api/groups",
    (route) =>
      route.fulfill({ status: 500, json: { message: "Groups unavailable" } }),
    { times: 1 },
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Groups unavailable");
  await page.getByText("Retry").click();
  await expect(page.getByText("No groups yet")).toBeVisible();
});

async function createGroup(page: Page) {
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("Group name").fill("Goa trip");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { name: "Goa trip" })).toBeVisible();
}
async function invite(owner: Page, friend: Page) {
  await createGroup(owner);
  await owner.getByLabel("Group settings").click();
  const code = await owner.locator("dialog .summary strong").innerText();
  await owner.getByLabel("Close").click();
  await register(friend, "Adi");
  await friend.getByRole("button", { name: "Join" }).click();
  await friend.getByLabel("Invite code").fill(code);
  await friend.getByRole("button", { name: "Join group" }).click();
  await expect(friend.locator("header")).toContainText("2 members");
  await owner.reload();
  await expect(owner.locator("header")).toContainText("2 members");
}
test("create, invite and view group details with two accounts", async ({
  page,
  browser,
}) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  await friend.getByLabel("Group settings").click();
  await expect(friend.getByRole("dialog")).toContainText("Creator");
  await friend.close();
});

test("expense validation, title edit, settlement and creator-only deletion", async ({
  page,
  browser,
}) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  await page.getByText("Add expense").click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Expense title").fill("Pizza");
  await modal.getByText("Add expense").click();
  await expect(modal.getByRole("alert")).toContainText("positive total");
  await modal.getByLabel("Total").fill("100.01");
  await modal.getByText("Add expense").click();
  await page.getByText("Pizza").click();
  await expect(modal).toContainText("₹50.01");
  await modal.getByText("Edit expense").click();
  await modal.getByLabel("Expense title").fill("Pasta");
  await modal.getByText("Save changes").click();
  await expect(page.getByText("Pasta")).toBeVisible();
  await friend.reload();
  await friend.getByText("Pasta").click();
  await expect(friend.getByRole("dialog").getByText("Delete")).toHaveCount(0);
  await friend.getByLabel("Close").click();
  await friend.getByText("Balances").click();
  await friend.getByRole("button", { name: "Settle", exact: true }).click();
  await friend.getByText("Record payment").click();
  await expect(friend.getByRole("status")).toContainText("Sent");
  await page.reload();
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.getByText("Yes, received").click();
  await expect(page.getByText("confirmed", { exact: true })).toBeVisible();
  await page.getByText("Pasta").click();
  await modal.getByText("Delete").click();
  await modal.getByRole("button", { name: "Delete expense" }).click();
  await expect(page.getByText("Pasta")).toHaveCount(0);
  await friend.close();
});

test("live chat, room remount, reconnect, expense delivery and no duplicates", async ({
  page,
  browser,
}) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  await expect(page.getByText("● Live")).toBeVisible();
  await expect(friend.getByText("● Live")).toBeVisible();
  await friend.getByLabel("Message", { exact: true }).fill("Dinner?");
  await friend.getByLabel("Send message").click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  await expect(page.locator(".bubble")).toContainText("Dinner?");
  await page.context().setOffline(true);
  await expect(page.getByText("● Live")).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByText("● Live")).toBeVisible({ timeout: 15000 });
  await page.getByText("New", { exact: true }).click();
  await page.getByLabel("Group name").fill("Other");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.locator("header")).toContainText("Other");
  await expect(page.locator(".bubble")).toHaveCount(0);
  await page.getByRole("link", { name: /Goa trip/ }).click();
  await expect(page.getByText("● Live")).toBeVisible();
  await friend.getByText("Add expense").click();
  const modal = friend.getByRole("dialog");
  await modal.getByLabel("Expense title").fill("Taxi");
  await modal.getByLabel("Total").fill("80");
  await modal.getByText("Add expense").click();
  await expect(page.locator(".event")).toContainText("Taxi");
  await expect(page.locator(".bubble")).toHaveCount(1);
  await friend.close();
});

test("AI clarification, upload validation and explicit draft confirmation", async ({
  page,
}) => {
  await register(page);
  await createGroup(page);
  const dialog = page.getByRole("dialog");
  await page.getByLabel("AI expense").click();
  await dialog.getByRole("textbox").fill("missing");
  await dialog.getByText("Preview expense").click();
  await expect(dialog).toContainText("Complete the missing details");
  await page.getByLabel("Close").click();
  await page.getByLabel("Voice expense").click();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "voice.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from("RIFF0000WAVEfmt data"),
    });
  await dialog.getByText("Preview expense").click();
  await expect(dialog).toContainText("rupaye");
  await page.getByLabel("Close").click();
  await page.getByLabel("Scan receipt").click();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "file.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"),
    });
  await dialog.getByText("Preview expense").click();
  await expect(dialog).toContainText("Tea");
  await page.getByLabel("Close").click();
  await page.getByLabel("AI expense").click();
  await dialog.getByRole("textbox").fill("Lunch 10 today");
  await dialog.getByText("Preview expense").click();
  await expect(dialog.getByLabel("Expense title")).toHaveValue("Lunch");
  await expect(page.locator(".event")).toHaveCount(0);
  await dialog.getByLabel("Expense title").fill("Team meal");
  await dialog.getByText("Confirm expense").click();
  await expect(page.locator(".event")).toContainText("Team meal");
});

test("mobile account separates paid, share and outstanding across calendar periods", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page);
  await createGroup(page);
  await page.getByText("Add expense").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Expense title").fill("Chai");
  await dialog.getByLabel("Total").fill("75");
  await dialog.getByText("Add expense").click();
  await expect(page.locator(".event")).toContainText("₹75");
  await page.getByLabel("Back", { exact: true }).click();
  await page.getByText("Personal account").click();
  for (const key of ["today", "week", "month", "year", "all"]) {
    await page.getByLabel("Spending period").selectOption(key);
    await expect(page.locator(".report").first()).toContainText("₹75");
  }
  await expect(page.locator("main .summary")).toContainText("₹0");
  await expect(page.getByText("All settled")).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("concurrent expired requests share one token rotation and recover", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Jai");
  await page.getByLabel("Email address").fill(randomUUID() + "@example.com");
  await page.getByPlaceholder("Create a password").fill("ExamplePassword12");
  let refreshes = 0;
  await page.route("**/api/auth/refresh", async (route) => {
    refreshes++;
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });
  for (const path of ["groups", "personal/dashboard"]) {
    await page.route(
      "**/api/" + path,
      (r) => r.fulfill({ status: 401, json: { message: "Expired" } }),
      { times: 1 },
    );
  }
  await page.getByText("Create account", { exact: true }).click();
  await expect(page.getByRole("status").first()).toBeVisible();
  await expect(page.getByText("No groups yet")).toBeVisible();
  await expect(page.locator(".summary")).toContainText("₹0");
  expect(refreshes).toBe(1);
});

test("multi-payer validation and percentage to exact edit", async ({
  page,
  browser,
}) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  const d = page.getByRole("dialog");
  await page.getByText("Add expense").click();
  await d.getByLabel("Expense title").fill("Trip");
  await d.getByLabel("Total").fill("10");
  await d.getByLabel("I paid").uncheck();
  await d.getByLabel("Paid by Mira").fill("4");
  await d.getByLabel("Paid by Adi").fill("5");
  await d.getByLabel("Split method").selectOption("PERCENTAGE");
  await d.getByLabel("Share for Mira").fill("30");
  await d.getByLabel("Share for Adi").fill("70");
  await d.getByText("Add expense").click();
  await expect(d.getByRole("alert")).toContainText("Payer amounts");
  await d.getByLabel("Paid by Adi").fill("6");
  await d.getByText("Add expense").click();
  await expect(page.locator(".event")).toContainText("Your share ₹3");
  await page.locator(".event button").click();
  await d.getByText("Edit expense").click();
  await d.getByLabel("Change amount").check();
  await d.getByLabel("Split method").selectOption("EXACT");
  await d.getByLabel("Share for Mira").fill("1.50");
  await d.getByLabel("Share for Adi").fill("8.50");
  await d.getByText("Save changes").click();
  await expect(page.locator(".event")).toContainText("Your share ₹1.5");
  await friend.close();
});

test("AI quota, invalid upload and simulated mic recording", async ({
  page,
}) => {
  await register(page);
  await createGroup(page);
  const d = page.getByRole("dialog");
  await page.getByLabel("AI expense").click();
  await d.getByRole("textbox").fill("limited");
  await d.getByText("Preview expense").click();
  await expect(d.getByRole("alert")).toContainText("25s");
  await page.getByLabel("Close").click();
  await page.getByLabel("Voice expense").click();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "wrong.png",
      mimeType: "image/png",
      buffer: Buffer.from("no"),
    });
  await d.getByText("Preview expense").click();
  await expect(d.getByRole("alert")).toContainText("Unsupported");
  await d.getByText("Record up to").click();
  await expect(d.getByText("Stop recording")).toBeVisible();
  await page.waitForTimeout(850);
  await d.getByText("Stop recording").click();
  await expect(d).toContainText("expense.wav");
  await d.getByText("Preview expense").click();
  await expect(d).toContainText("rupaye");
});

test("group deletion requires confirmation and removes the room for both members", async ({ page, browser }) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  await expect(friend.getByText("● Live", { exact: true })).toBeVisible();
  await friend.getByLabel("Group settings").click();
  await expect(friend.getByRole("button", { name: "Delete group" })).toHaveCount(0);
  await page.getByLabel("Group settings").click();
  const remove = page.getByRole("button", { name: "Delete group" });
  await remove.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await remove.click();
  await expect(page.getByText("Delete group?")).toBeVisible();
  await remove.click();
  for (const member of [page, friend]) {
    await expect(member).toHaveURL(/\/$/);
    await expect(member.getByText("Goa trip")).toHaveCount(0);
  }
  await friend.close();
});

test("theme follows system until toggled, persists both choices and covers dialogs", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await register(page);
  const root = page.locator("html");
  const toggle = page.getByRole("button", { name: "Toggle dark mode" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await toggle.click();
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "New group" }).click();
  await expect(page.locator("dialog")).toHaveCSS("background-color", "rgb(24, 39, 34)");
  await expect(page.getByLabel("Group name")).toHaveCSS("color", "rgb(237, 246, 240)");
  await page.getByLabel("Close").click();
  await toggle.click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
});

test("personal dashboard refreshes outside chat when another member adds an expense", async ({ page, browser }) => {
  await register(page);
  const friend = await browser.newPage();
  await invite(page, friend);
  await page.getByRole("link", { name: /Personal net balance/ }).click();
  await expect(page.locator(".figures")).toContainText("₹0");
  await friend.getByText("Add expense").click();
  const modal = friend.getByRole("dialog");
  await modal.getByLabel("Expense title").fill("Bus");
  await modal.getByLabel("Total").fill("60");
  await modal.getByText("Add expense").click();
  await expect(page.locator(".figures .negative").first()).toHaveText("-₹30");
  await friend.close();
});
