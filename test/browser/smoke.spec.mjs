import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { ORDER, MOONS } from "../../src/data.js";
import { installStubs, watch, bootDone, centerStats, settled } from "./harness.mjs";

const BODIES = [...ORDER, ...MOONS.map((m) => m.id)];
const SHOTS = "test-results/screens";
const FIXED_TIME = "t=2026-11-01T12:00:00Z&s=1";

test.beforeAll(async () => {
  await mkdir(SHOTS, { recursive: true });
});

test.describe("session", () => {
  test.describe.configure({ mode: "serial" });

  let page;
  let problems;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    problems = watch(page);
    await installStubs(page);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test("starts, clears the intro and compiles shaders", async () => {
    test.setTimeout(400000);
    await page.goto(`/#${FIXED_TIME}`);
    await bootDone(page);
    await expect(page.locator("#fatal")).toBeHidden();
    await expect(page.locator("#intro")).toHaveCount(0);
    await expect(page).toHaveTitle("Cosmoscope");
    await page.keyboard.press("d");
    await expect(page.locator("#diag")).toBeVisible();
    await expect(page.locator("#diag")).toContainText("Shader fallback: no");
    await expect(page.locator("#diag")).not.toContainText("building", { timeout: 200000 });
    await page.keyboard.press("d");
    await expect(page.locator("#diag")).toBeHidden();
  });

  test("the index lists every body", async () => {
    const rows = page.locator("#index .body-row:not(.craft)");
    await expect(rows).toHaveCount(BODIES.length);
    const names = await rows.locator("span:first-child").allTextContents();
    expect(names.sort()).toEqual([...BODIES].sort());
  });

  for (const id of BODIES) {
    test(`index click focuses ${id}, renders it and the cursor picks it`, async () => {
      const row = page.locator("#index .body-row:not(.craft)", { has: page.locator(`span:first-child:text-is("${id}")`) });
      await row.click();
      await expect(row).toHaveClass(/active/);
      await expect(page.locator("#plate")).toBeVisible();
      await expect(page.locator("#plate-name")).toHaveText(id);
      await expect(page).toHaveTitle(`${id} | Cosmoscope`);
      await settled(page);

      const view = page.viewportSize();
      await page.mouse.move(view.width / 2, view.height / 2);
      await expect.poll(() => page.evaluate(() => document.getElementById("stage").style.cursor)).toBe("pointer");
      await page.mouse.move(view.width - 4, view.height - 4);
      await page.mouse.move(view.width - 6, view.height - 6);
      await expect.poll(() => page.evaluate(() => document.getElementById("stage").style.cursor)).toBe("grab");

      const index = BODIES.indexOf(id) + 1;
      const file = `${SHOTS}/${String(index).padStart(2, "0")}-${id}.png`;
      const shot = await page.screenshot({ path: file });
      const stats = await centerStats(page, shot);
      expect(stats.mean, `${id} center is black`).toBeGreaterThan(2);
      expect(stats.std, `${id} center is flat`).toBeGreaterThan(0.5);
    });
  }

  test("the system overview and a label click work", async () => {
    await page.locator("#index .views button", { hasText: "System" }).click();
    await expect(page).toHaveTitle("Cosmoscope");
    await expect(page.locator("#plate")).toBeHidden();
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/00-System.png` });
    const boxes = await page.locator("#labels .label:visible").evaluateAll((labels) =>
      labels.map((el) => el.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBeGreaterThan(2);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        expect(a.right <= b.left || b.right <= a.left || a.top >= b.bottom || b.top >= a.bottom).toBe(true);
      }
    }
    const label = page.locator("#labels .label", { hasText: "Jupiter" });
    await expect(label).toBeVisible();
    await label.click();
    await expect(page.locator("#plate-name")).toHaveText("Jupiter");
  });

  test("a right drag cannot offset a new focus, including with reduced motion", async () => {
    await settled(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.mouse.move(440, 320);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(620, 400, { steps: 3 });
    await page.mouse.up({ button: "right" });
    await page.keyboard.press("3");
    await expect(page.locator("#plate-name")).toHaveText("Earth");
    await settled(page);
    await page.mouse.move(500, 320);
    await expect.poll(() => page.locator("#stage").evaluate((el) => el.style.cursor)).toBe("pointer");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("number keys and the inner view change focus", async () => {
    await page.keyboard.press("4");
    await expect(page.locator("#plate-name")).toHaveText("Mars");
    await page.keyboard.press("m");
    await expect(page.locator("#plate-name")).toHaveText("Moon");
    await page.keyboard.press("i");
    await expect(page.locator("#index .views button", { hasText: "Inner" })).toHaveClass(/active/);
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/00-Inner.png` });
  });

  test("each menu opens and Escape closes it without moving focus", async () => {
    await page.keyboard.press("4");
    await expect(page.locator("#plate-name")).toHaveText("Mars");
    for (const [button, pop] of [
      ["#btn-jump", "#jump"],
      ["#btn-view", "#view"],
    ]) {
      await page.locator(button).click();
      await expect(page.locator(pop)).toBeVisible();
      await expect(page.locator(button)).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(page.locator(pop)).toBeHidden();
      await expect(page.locator(button)).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("#plate-name")).toHaveText("Mars");
    }
  });

  test("the help dialog opens from the menu and from the keyboard, and Escape closes it", async () => {
    await page.locator("#btn-view").click();
    await page.locator("#btn-help").click();
    await expect(page.locator("#help")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#help")).toBeHidden();
    await page.keyboard.press("?");
    await expect(page.locator("#help")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#help")).toBeHidden();
    await expect(page.locator("#plate-name")).toHaveText("Mars");
  });

  test("the about dialog opens from the View menu and Escape closes it", async () => {
    await page.locator("#btn-view").click();
    await page.locator("#btn-about").click();
    await expect(page.locator("#about")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#about")).toBeHidden();
    await expect(page.locator("#plate-name")).toHaveText("Mars");
  });

  test("a guided tour opens from the Jump menu, advances with the arrow keys and exits with Escape", async () => {
    await page.locator("#btn-jump").click();
    await page.locator("#tours button").first().click();
    await expect(page.locator("#tour")).toBeVisible();
    await expect(page.locator("#tour-count")).toHaveText("1 of 10");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tour-count")).toHaveText("2 of 10");
    await expect(page.locator("#plate-name")).toHaveText("Mercury");
    await page.keyboard.press("Escape");
    await expect(page.locator("#tour")).toBeHidden();
    await page.keyboard.press("4");
    await expect(page.locator("#plate-name")).toHaveText("Mars");
  });

  test("view toggles and the NASA dispatch panel respond", async () => {
    const sizes = page.locator("#btn-sizes");
    await page.locator("#btn-view").click();
    await expect(sizes).toContainText("Exaggerated");
    await sizes.click();
    await expect(sizes).toContainText("True scale");
    await sizes.click();
    await expect(sizes).toContainText("Exaggerated");
    await page.keyboard.press("Escape");

    await page.locator("#dispatch-toggle").click();
    await expect(page.locator("#dispatch")).toBeVisible();
    await expect(page.locator("#dispatch-body")).toContainText("Near-Earth objects");
    await page.locator("#dispatch-toggle").click();
    await expect(page.locator("#dispatch")).toBeHidden();
  });

  test("a light pulse starts and stops", async () => {
    await page.locator("#btn-pulse").click();
    await expect(page.locator("#ruler")).toBeVisible();
    await page.locator("#ruler-close").click();
    await expect(page.locator("#ruler")).toBeHidden();
  });

  test("Escape with nothing open returns to the whole system", async () => {
    await page.keyboard.press("Escape");
    await expect(page).toHaveTitle("Cosmoscope");
    await expect(page.locator("#index .views button", { hasText: "System" })).toHaveClass(/active/);
  });

  test("the session produced no console errors, failed requests or texture failures", async () => {
    expect(problems).toEqual([]);
  });
});

test("the hash #f=constructor still starts the app at the system view", async ({ page }) => {
  test.setTimeout(240000);
  const problems = watch(page);
  await installStubs(page);
  await page.goto("/#f=constructor");
  await bootDone(page);
  await expect(page.locator("#fatal")).toBeHidden();
  await expect(page).toHaveTitle("Cosmoscope");
  await expect(page.locator("#plate")).toBeHidden();
  await expect(page.locator("#index .views button", { hasText: "System" })).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => location.hash)).not.toContain("constructor");
  expect(problems).toEqual([]);
});
