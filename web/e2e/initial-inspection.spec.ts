import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("access_token", "demo");
    localStorage.setItem(
      "user",
      JSON.stringify({
        name: "Inspector",
        role: location.pathname.startsWith("/advisor")
          ? "service_advisor"
          : "vehicle_inspector",
      }),
    );
  });
  const job = {
    id: "job1",
    job_number: "SF-2026-0042",
    vehicle: {
      make: "Honda",
      model: "Civic",
      year: 2023,
      plate_number: "POP-3345",
    },
    appointment: { service: { name: "Brake inspection" } },
    complaint: "Brakes squeak at low speed.",
    odometer_reading: 45200,
  };
  let report: object | null = null;
  let photos: { uri: string }[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    if (
      !/^\/(repair-jobs|staff|realtime|notifications|chat|vehicle)(\/|$)/.test(
        path,
      )
    )
      return route.continue();
    if (path.endsWith("inspection-report") && request.method() !== "GET") {
      const data = request.postDataJSON();
      if (data.findings[0]?.photos)
        photos = data.findings[0].photos.map((uri: string) => ({ uri }));
      report = {
        id: "report1",
        job_number: job.job_number,
        vehicle: job.vehicle,
        status: "draft",
        updated_at: new Date().toISOString(),
        ...data,
        findings: data.findings.map((f: { photos: string[] }, i: number) => ({
          ...f,
          id: String(i),
          photos,
        })),
      };
    }
    if (path.endsWith("/submit")) report = { ...report, status: "submitted" };
    await route.fulfill({
      json: path.endsWith("inspector-assigned")
        ? [job]
        : path.includes("inspection-report")
          ? report
          : [],
    });
  });
});
test("Findings, photos, edits, review and advisor handoff", async ({
  page,
}, info) => {
  await page.goto("/inspector/inspection/job1");
  await page.getByText("＋ Add finding").click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByText("Result")).toHaveCount(0);
  await modal.getByLabel("Component").fill("Front pads");
  await modal.getByLabel("Severity").selectOption("high");
  await modal
    .getByPlaceholder("What did you observe and why does it matter?")
    .fill("Uneven wear");
  await modal.getByLabel("Recommendation").fill("Measure thickness");
  await modal
    .locator("input[type=file]")
    .setInputFiles({
      name: "pad.png",
      mimeType: "image/png",
      buffer: await page.screenshot({
        clip: { x: 0, y: 0, width: 60, height: 60 },
      }),
    });
  await expect(modal.getByText("Remove photo 1")).toBeVisible();
  await modal.getByRole("button", { name: "Add finding" }).click();
  await expect(page.getByText("Uneven wear")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Edit Front pads" }).click();
  await modal.getByLabel("Recommendation").fill("Inspect caliper");
  await modal.getByText("Save changes").click();
  await expect(page.getByText("Inspect caliper")).toBeVisible();
  await page.screenshot({ path: info.outputPath("sheet.png") });
  await page.getByText("Review report →").click();
  await modal.getByRole("button", { name: "Edit Front pads" }).click();
  await expect(modal.getByText("Save changes")).toBeVisible();
  await modal.getByText("Save changes").click();
  await expect(modal).toHaveCount(0);
  await page.getByText("Review report →").click();
  await modal.getByText("Submit to advisor").click();
  await expect(page.getByText(/Submitted to advisor/)).toBeVisible();
  await expect(page.getByText("＋ Add finding")).toHaveCount(0);
  await page.goto("/advisor/repair-jobs/job1/inspection");
  await page.getByAltText("Evidence 1").click();
  await expect(page.getByText("Close photo")).toBeVisible();
});
test("Narrow web layout and no issue submission", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/inspector/inspection/job1");
  await page.getByText("Document no issue found").click();
  await page.getByRole("textbox").fill("Checked pads, no wear found.");
  await page.getByText("Save note").click();
  await expect(page.getByText("Checked pads, no wear found.")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByText("Review report →").click();
  await page.getByText("Submit to advisor").click();
  await expect(page.getByText(/Submitted to advisor/)).toBeVisible();
});
