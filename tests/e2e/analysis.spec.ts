import { expect, test } from "@playwright/test";

test("review a completed game without changing it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/play");
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.getByRole("button", { name: /^c3,/ }).click();
  await page.getByRole("button", { name: "Agree draw" }).click();
  await page.getByRole("button", { name: "Opponent: accept draw" }).click();
  const result = page.getByRole("region", { name: "Game drawn" });
  await expect(result.getByRole("button")).toHaveText([
    "Analyze Game",
    "Play again",
    "View board",
  ]);
  await result.getByRole("button", { name: "Analyze Game" }).click();
  await expect(
    page.getByRole("heading", { name: "BagchalZero analysis" }),
  ).toBeVisible();
  await expect(page.getByText(/Analyzed 1 of 1 moves/)).toBeVisible({
    timeout: 15000,
  });
  const bar = page.getByRole("meter", { name: "Position evaluation" });
  const board = page.locator(".analysis-board-surface");
  expect(
    Math.abs(
      (await bar.boundingBox())!.height - (await board.boundingBox())!.height,
    ),
  ).toBeLessThan(1);
  await expect(page.getByText(/20/).first()).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Evaluation history" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Position 1 / 1")).toBeVisible();
  await page.getByRole("button", { name: /Go to position 0/ }).click();
  await expect(page.getByText("Position 0 / 1")).toBeVisible();
  await page.getByRole("button", { name: /^b2,/ }).click();
  await expect(page.getByText(/exploring 1 alternative/)).toBeVisible();
  await page.getByRole("button", { name: "Back to game" }).click();
  await expect(page.getByRole("button", { name: /^c3, shark/ })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "A shared tide." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
