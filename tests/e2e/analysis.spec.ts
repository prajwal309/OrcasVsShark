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
  await expect(page.getByRole("button", { name: /^c3, empty/ })).toBeVisible();
  const recordedMove = page.getByRole("button", { name: /^Move 1, \+c3/ });
  await recordedMove.click();
  await expect(page.getByText("Position 1 / 1")).toBeVisible();
  await expect(recordedMove).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("button", { name: /^c3, shark/ })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("Position 0 / 1")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Position 1 / 1")).toBeVisible();
  await page.getByRole("button", { name: "First", exact: true }).click();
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

for (const theme of ["ocean", "tigers-goats"] as const) {
  test(`evaluation visuals follow the ${theme} board theme`, async ({
    page,
  }) => {
    await page.goto("/play");
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.getByLabel("Board theme").selectOption(theme);
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: /^c3,/ }).click();
    await page.getByRole("button", { name: "Agree draw" }).click();
    await page.getByRole("button", { name: "Opponent: accept draw" }).click();
    await page.getByRole("button", { name: "Analyze Game" }).click();
    await expect(page.getByText(/Analyzed 1 of 1 moves/)).toBeVisible({
      timeout: 15000,
    });

    const bar = page.getByRole("meter", { name: "Position evaluation" });
    const zero = bar.locator(".analysis-eval-zero");
    const checkMidpoint = async () => {
      const bounds = await bar.boundingBox();
      const marker = await zero.boundingBox();
      expect(bounds).not.toBeNull();
      expect(marker).not.toBeNull();
      expect(
        Math.abs(
          marker!.y + marker!.height / 2 - (bounds!.y + bounds!.height / 2),
        ),
      ).toBeLessThan(1);
    };
    await checkMidpoint();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await checkMidpoint();

    const colors = await page.locator(".analysis-page").evaluate((root) => {
      const style = (selector: string) =>
        getComputedStyle(root.querySelector(selector)!);
      return {
        hunter: style(".analysis-eval-hunter").backgroundColor,
        defender: style(".analysis-eval-bar").backgroundColor,
        positive: style(".analysis-chart-positive").fill,
        negative: style(".analysis-chart-negative").fill,
        boardLine: getComputedStyle(root)
          .getPropertyValue("--board-line")
          .trim(),
        gold: getComputedStyle(root).getPropertyValue("--gold").trim(),
        hunterVariable: getComputedStyle(root)
          .getPropertyValue("--analysis-hunter")
          .trim(),
        defenderVariable: getComputedStyle(root)
          .getPropertyValue("--analysis-defender")
          .trim(),
      };
    });
    expect(colors.hunter).toBe(colors.positive);
    expect(colors.defender).toBe(colors.negative);
    expect(colors.hunter).not.toBe(colors.defender);
    expect(colors.hunterVariable).toBe(
      theme === "ocean" ? colors.boardLine : colors.gold,
    );
    expect(colors.defenderVariable).toBe(
      theme === "ocean" ? colors.gold : colors.boardLine,
    );
    const baseline = page.locator(".analysis-chart-zero");
    await expect(baseline).toHaveAttribute("y1", "75");
    await expect(baseline).toHaveAttribute("y2", "75");
    await expect(page.locator(".analysis-chart-readout")).toContainText(
      "Selected",
    );
  });
}
