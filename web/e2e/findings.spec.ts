import { test, expect } from "@playwright/test";

const vehicle = {
  id: "v1",
  make: "Toyota",
  model: "Vios",
  plate_number: "ABC-1234",
  year: 2023,
  photo_version: "v1",
};
const sample =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("access_token", "isolated-ui-test");
    localStorage.setItem(
      "user",
      JSON.stringify({
        id: "tester",
        role: location.pathname.includes("inspector")
          ? "vehicle_inspector"
          : "service_advisor",
      }),
    );
  });
  const job = {
    id: "job1",
    job_number: "SF-TEST",
    vehicle,
    status: "on_hold",
    inspection_report: { status: "submitted", findings: [] },
    appointment: {
      service: { name: "Test repair" },
      customer: { user: { name: "Demo" } },
    },
    estimate: { status: "approved", items: [], revisions: [] },
    completion_source: "review",
    completion_proposal: {
      id: "p1",
      state: "pending",
      at: "2030-05-14T08:30:00Z",
      note: "Allow time for testing",
    },
    review_history: [] as Array<Record<string, unknown>>,
    additional_findings: ["Bracket", "Seal"].map((title, i) => ({
      id: "f" + i,
      title,
      number: i + 1,
      description: "Visible wear",
      recommendation: "Replace",
      severity: "major",
      blocking: true,
      minutes: 30,
      has_photo: true,
      photo_count: 2,
      status: "under_review",
      mine: true,
    })),
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === new URL(page.url()).origin &&
      url.pathname.startsWith("/_next")
    )
      return route.continue();
    const path = url.pathname;
    if (
      !/^\/(repair-jobs|vehicle|staff|notifications|services|realtime|chat)(\/|$)/.test(
        path,
      )
    )
      return route.continue();
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON();
      if (path.endsWith("/completion-estimate")) {
        const confirm = body.decision === "confirm";
        job.completion_proposal.state = confirm ? "confirmed" : "clarification";
        job.review_history.push({
          id: "h1",
          created_at: "2026-12-18T08:00:00Z",
          action: confirm ? "completion_confirmed" : "completion_clarification",
          at: job.completion_proposal.at,
          note: body.feedback,
        });
      } else if (path.includes("/findings/")) {
        const f = job.additional_findings.find((f) =>
          path.endsWith("/" + f.id),
        )!;
        f.status = "dismissed";
        job.review_history.push({
          id: f.id,
          created_at: "2026-12-18T08:00:00Z",
          action: "finding_dismiss",
          finding_id: f.id,
          note: body.note,
        });
      }
      return route.fulfill({ json: {} });
    }
    const json = path.endsWith("/photo")
      ? { uri: sample }
      : path === "/repair-jobs"
        ? [job]
        : path === "/repair-jobs/inspector-assigned"
          ? [
              {
                ...job,
                additional_findings: [
                  {
                    ...job.additional_findings[0],
                    severity: "critical",
                    status: "inspection_required",
                  },
                ],
              },
            ]
          : path === "/staff/workspace"
            ? { jobs: [job], mechanics: [] }
            : path.endsWith("inspection-report")
              ? job.inspection_report
              : [];
    await route.fulfill({ json });
  });
});
test("advisor sees grouped findings, vehicle and evidence", async ({
  page,
}) => {
  await page.goto("/advisor/repair-jobs/job1");
  await expect(page.getByText("Additional findings (2)")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Review additional findings" })
    .click();
  await expect(page.getByText("Additional findings (2)")).toBeVisible();
  await expect(page.getByAltText("Customer vehicle").first()).toBeVisible();
  await page.getByRole("button", { name: "Photo 2" }).first().click();
  await expect(page.getByAltText("Bracket")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("findings.png") });
  await page.getByText("Prepare additional quotation").first().click();
  await expect(page.getByText("Group additional findings")).toBeVisible();
  await expect(
    page
      .locator("select")
      .filter({ has: page.locator("option", { hasText: "#2 Seal" }) })
      .first(),
  ).toBeVisible();
});
test("inspector needs a technical conclusion to clear a hold", async ({
  page,
}) => {
  await page.goto("/inspector/dashboard");
  const verify = page.getByRole("button", {
    name: "Verified safe for approved work",
  });
  await expect(verify).toBeDisabled();
  await page
    .getByLabel("Technical conclusion")
    .fill("Checked the independent repair.");
  await expect(verify).toBeEnabled();
  const sent = page.waitForRequest(
    (r) => r.url().endsWith("/findings/f0") && r.method() === "PATCH",
  );
  await verify.click();
  expect((await sent).postDataJSON().action).toBe("verify");
});

for (const confirm of [true, false])
  test(
    confirm
      ? "Confirm finish and retain timeline"
      : "Clarify at phone width and retain timeline",
    async ({ page }, info) => {
      await page.setViewportSize({ width: confirm ? 1536 : 360, height: 860 });
      await page.goto("/advisor/repair-jobs/job1");
      const review = page.getByRole("button", {
        name: "Review estimated completion",
      });
      await expect(review).toBeVisible();
      const pos = await review.boundingBox();
      if (confirm) expect(pos!.x).toBeGreaterThan(900);
      await page.screenshot({ path: info.outputPath("sidebar.png") });
      await review.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText(/Allow time for testing/)).toBeVisible();
      await expect(dialog.getByText("Request clarification")).toBeDisabled();
      expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
        true,
      );
      await page.screenshot({ path: info.outputPath("estimate.png") });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await review.click();
      if (!confirm)
        await dialog.getByRole("textbox").fill("Check parts delivery");
      await dialog
        .getByText(
          confirm ? "Confirm and notify customer" : "Request clarification",
        )
        .click();
      await expect(review).toHaveCount(0);
      await expect(
        page.getByText(
          confirm ? "Completion time confirmed" : "Check parts delivery",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Review additional findings" }),
      ).toBeVisible();
    },
  );
test("Dismiss findings individually and inspect completed records", async ({
  page,
}) => {
  await page.goto("/advisor/repair-jobs/job1");
  const review = page.getByRole("button", {
    name: "Review additional findings",
  });
  await review.click();
  const dialog = page.getByRole("dialog");
  for (const title of ["Bracket", "Seal"]) {
    await dialog
      .getByLabel("Review note for " + title)
      .fill("Verified " + title);
    await dialog.getByText("Dismiss finding").first().click();
    await expect(dialog.getByLabel("Review note for " + title)).toHaveCount(0);
  }
  await expect(review).toHaveCount(0);
  await expect(page.getByText("Finding dismissed")).toHaveCount(2);
  await page.getByText("View finding records (2)").click();
  await expect(dialog.getByText("Dismiss finding")).toHaveCount(0);
  await expect(dialog.getByText("#1 Bracket")).toBeVisible();
});
