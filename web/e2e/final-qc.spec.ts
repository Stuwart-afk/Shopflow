import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("access_token", "fixture");
    localStorage.setItem(
      "user",
      JSON.stringify({ role: "vehicle_inspector", name: "JR" }),
    );
  });
  const items = [
    "Front brake pad replacement",
    "Front caliper service",
    "Left tail lamp replacement",
    "Brake noise road test",
  ].map((label, i) => ({
    id: String(i),
    estimate_revision_item_id: "line" + i,
    label,
    is_required: true,
    result: null as null | string,
  }));
  const draft = (n: number) => ({
    id: "a" + n,
    attempt_number: n,
    status: "draft",
    outcome: "",
    checklist_items: items.map((c) => ({ ...c })),
  });
  const job = {
    id: "job1",
    status: "quality_check",
    job_number: "SF-2026-0042",
    vehicle: {
      year: 2023,
      make: "Honda",
      model: "Civic",
      plate_number: "POP-3345",
    },
    assigned_mechanic: { name: "J. Reyes" },
    work_performed:
      "Replaced front brake pads, serviced both calipers and replaced the left tail lamp. Road test completed.",
    odometer_reading: 45200,
    quality_inspections: [draft(1)],
  };
  await page.route("**/*", async (r) => {
    const req = r.request(),
      path = new URL(req.url()).pathname;
    if (!/^\/(repair-jobs|staff|notifications|realtime|chat)(\/|$)/.test(path))
      return r.continue();
    if (!path.includes("/quality-inspections")) return r.fulfill({ json: [] });
    const a = job.quality_inspections[0];
    if (req.method() === "GET") return r.fulfill({ json: job });
    if (req.method() === "PATCH") {
      const data = req.postDataJSON();
      for (const change of data.checklist_items ?? [])
        Object.assign(
          a.checklist_items.find((c) => c.id === change.id)!,
          change,
          { photos: change.photos?.map((uri: string) => ({ uri })) },
        );
    }
    if (path.endsWith("/submit")) {
      a.status = "submitted";
      a.outcome = a.checklist_items.some((c) => c.result === "fail")
        ? "failed"
        : "passed";
      job.status =
        a.outcome === "failed"
          ? "completed_for_quality_check"
          : "ready_for_pickup";
    }
    if (path.endsWith("/start")) {
      job.status = "quality_check";
      job.quality_inspections.unshift(draft(2));
    }
    return r.fulfill({ json: job.quality_inspections[0] });
  });
});
for (const width of [1440, 360])
  test(
    "QC fail, evidence and reinspection " + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 960 });
      await page.goto("/inspector/quality/job1");
      const btn = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const review = btn("Review report");
      await expect(btn("Pass")).toHaveCount(4);
      await expect(page.getByText(/pass all remaining/i)).toHaveCount(0);
      await review.click();
      await btn("Show pending checks").click();
      await btn("All 4").click();
      await btn("Pass").first().click();
      await btn("Pass").nth(1).click();
      await btn("Fail").nth(2).click();
      await page.getByRole("textbox").fill("bad");
      await btn("Save failure").click();
      await expect(
        page.getByText("Describe the defect in at least 15 characters."),
      ).toBeVisible();
      await page
        .getByRole("textbox")
        .fill(
          "Left lamp flickers with the parking lights on. Check the socket.",
        );
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: "bulb.png",
          mimeType: "image/png",
          buffer: await page.screenshot({
            clip: { x: 0, y: 0, width: 90, height: 90 },
          }),
        });
      await expect(btn("Remove photo 1")).toBeVisible();
      await btn("Save failure").click();
      await expect(page.getByText("Edit reason and photos")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({ path: info.outputPath("qc.png") });
      await btn("Pass").last().click();
      await review.click();
      await btn("Return to mechanic").click();
      await expect(
        page.getByText("Returned for correction").first(),
      ).toBeVisible();
      await page.reload();
      await btn("Start reinspection").click();
      await expect(btn("Pass")).toHaveCount(4);
      await expect(page.getByText(/Previous failure/)).toBeVisible();
      for (const b of await btn("Pass").all()) await b.click();
      await review.click();
      await btn("Mark ready for pickup").click();
      await expect(
        page.getByText("Inspection passed; job is ready for pickup."),
      ).toBeVisible();
      await expect(btn("Pass")).toHaveCount(0);
    },
  );
