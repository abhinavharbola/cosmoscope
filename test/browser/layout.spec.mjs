import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { bootDone, installStubs } from "./harness.mjs";

const sizes = [
  [320, 640], [360, 740], [390, 844], [430, 932], [768, 1024], [844, 390],
  [1000, 640], [1120, 800], [1200, 800], [1280, 720], [1440, 900],
];

test("menus, information and tour controls stay reachable across viewports", async ({ page }) => {
  const stub = await readFile(new URL("../ui/world-stub.mjs", import.meta.url), "utf8");
  await page.route("**/src/world.js", (route) => route.fulfill({
    contentType: "text/javascript", body: stub.replaceAll("../../src/", "./"),
  }));
  await installStubs(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#f=Earth&p=1");
  await bootDone(page);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.keyboard.press("3");
    const failures = await page.evaluate(() => {
      const issues = [];
      const el = (id) => document.getElementById(id);
      const check = (id) => {
        const b = el(id).getBoundingClientRect();
        if (!b.width || !b.height || b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) {
          issues.push([id, b.toJSON()]);
        }
        return b;
      };
      check("plate");
      check("dock");
      for (const [trigger, panel] of [["btn-jump", "jump"], ["btn-view", "view"], ["dispatch-toggle", "dispatch"]]) {
        el(trigger).click();
        check(panel);
        el(trigger).click();
      }
      el("btn-help").click();
      check("help-card");
      check("help-close");
      el("help-close").click();
      el("tours").querySelector("button").click();
      const tour = check("tour");
      const index = el("index").getBoundingClientRect();
      if (index.bottom > tour.top && index.right > tour.left) issues.push("tour overlaps index");
      el("tour-exit").click();
      return issues;
    });
    expect.soft(failures, [width, height].join(" x ")).toEqual([]);
  }
});
