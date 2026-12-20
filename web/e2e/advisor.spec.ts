import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("access_token", "ui-fixture");
    localStorage.setItem(
      "user",
      JSON.stringify({ id: "advisor", name: "Alex", role: "service_advisor" }),
    );
  });
  const now = Date.now(),
    iso = (days: number) => new Date(now + days * 86400000).toISOString();
  const appointments = ["Mika Ramos", "Ana Lim", "Eli Santos"].map(
    (name, i) => ({
      id: "a" + i,
      status: i === 2 ? "requested" : "confirmed",
      start_at: iso(i),
      end_at: iso(i + 1),
      customer: { user: { name } },
      service: { name: "Brake service" },
      vehicle: {
        id: "v" + i,
        make: "Honda",
        model: "Civic",
        plate_number: "ABC-100" + i,
      },
    }),
  );
  const job = (id: number, status: string, extra: object = {}) => ({
    id: String(id),
    job_number: "SF-2026-" + String(id).padStart(4, "0"),
    status,
    vehicle: { ...appointments[0].vehicle, plate_number: "ABC-" + (1000 + id) },
    appointment: appointments[0],
    created_at: iso(-2),
    assigned_mechanic_id: "m",
    assigned_mechanic: { name: "Juan Reyes" },
    ...extra,
  });
  const jobs = [
    ...Array.from({ length: 7 }, (_, i) => job(i + 1, "scheduled")),
    job(8, "inspection", {
      assigned_inspector_id: "i",
      inspection_report: { status: "draft" },
    }),
    job(9, "inspection", {
      inspection_report: { status: "submitted", findings: [] },
    }),
    job(10, "in_progress", {
      quality_inspections: [
        {
          id: "a",
          status: "submitted",
          attempt_number: 1,
          outcome: "failed",
          checklist_items: [
            {
              id: "c",
              label: "Brake response",
              result: "fail",
              failure_reason: "Pedal still soft after bleeding.",
            },
          ],
        },
      ],
    }),
    job(11, "on_hold", {
      completion_proposal: {
        id: "p",
        at: iso(1),
        created_at: iso(-1),
        state: "pending",
        note: "Allow time for testing",
      },
      additional_findings: [
        {
          id: "f",
          title: "Worn pads",
          status: "pending_review",
          blocking: true,
          created_at: iso(-1),
          minutes: 30,
          photo_count: 0,
        },
      ],
    }),
    job(12, "delivered"),
    job(13, "cancelled"),
    job(14, "ready_for_pickup", {
      quality_inspections: [{ outcome: "passed" }],
    }),
    job(15, "in_progress", { estimated_completion_at: iso(-1) }),
    job(16, "awaiting_approval", {
      assigned_mechanic_id: null,
      checked_in_at: iso(-1),
      estimate: {
        status: "approved",
        items: [{ decision: "approved" }, { decision: "deferred" }],
      },
    }),
  ];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      url.pathname.startsWith("/_next") ||
      url.pathname.startsWith("/advisor")
    )
      return route.continue();
    const data: Record<string, unknown> = {
      "/staff/workspace": {
        appointments,
        jobs,
        mechanics: [{ id: "m", name: "Juan Reyes" }],
        customers: [],
      },
      "/appointments": {
        rows: appointments.filter((a, i) =>
          url.searchParams.get("queue") === "today"
            ? i === 0
            : url.searchParams.get("queue") === "upcoming"
              ? i === 1
              : true,
        ),
        page: 1,
        total: 1,
        pageSize: 8,
        counts: { today: 1, upcoming: 1 },
      },
      "/repair-jobs": jobs,
      "/customers": { data: [] },
      "/notifications/me": [
        {
          id: "n",
          read_at: iso(0),
          created_at: iso(0),
          type: "completion_proposed",
          message: "SF-2026-0011 needs your review",
        },
      ],
    };
    return route.fulfill({ json: data[url.pathname] ?? [] });
  });
});
for (const width of [1440, 360]) {
  test(
    "Advisor action queue and review links " + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 960 });
      await page.goto("/advisor/dashboard");
      await expect(
        page.getByRole("link", { name: /Arrivals today 1/ }),
      ).toBeVisible();
      await expect(
        page.getByText("Monitor QC correction", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Prepare estimate/ }),
      ).toHaveCount(1);
      await expect(
        page.getByText("Assign mechanic", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Follow up overdue repair", { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath("overview.png"),
        fullPage: true,
      });
      await page
        .getByRole("link", { name: /Review additional findings/ })
        .click();
      await expect(page.getByRole("dialog")).toContainText("Worn pads");
      await page.goto("/advisor/dashboard");
      await page.getByRole("button", { name: "Notifications" }).click();
      await page.getByText("SF-2026-0011 needs your review").click();
      await expect(page.getByRole("dialog")).toContainText(
        "Allow time for testing",
      );
    },
  );
}
test("Separate history and pending work", async ({ page }, info) => {
  await page.goto("/advisor/repair-jobs");
  await expect(page.getByText("SF-2026-0001", { exact: true })).toBeVisible();
  await expect(page.getByText("SF-2026-0012")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("board.png"), fullPage: true });
  await page.getByRole("button", { name: "History", exact: true }).click();
  for (const suffix of ["12", "13"])
    await expect(page.getByText("SF-2026-00" + suffix)).toBeVisible();
  await page.getByRole("button", { name: "Overdue", exact: true }).click();
  await expect(page.getByText("SF-2026-0015")).toBeVisible();
  await page.goto("/advisor/quality");
  await page.getByRole("button", { name: /Returned · 1/ }).click();
  await page.getByRole("link", { name: "SF-2026-0010" }).click();
  await expect(
    page.getByText("Returned to Juan Reyes for correction"),
  ).toBeVisible();
  await expect(
    page.getByText("Pedal still soft after bleeding.", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("correction.png"),
    fullPage: true,
  });
});
test("Today and upcoming switch the check-in customer", async ({ page }) => {
  await page.goto("/advisor/appointments?queue=today");
  await expect(page.getByText("Mika Ramos").first()).toBeVisible();
  await expect(page.getByText("Ana Lim")).toHaveCount(0);
  await page.getByRole("button", { name: /Upcoming/ }).click();
  await expect(page.getByText("Mika Ramos")).toHaveCount(0);
  await expect(page.getByText("Ana Lim").first()).toBeVisible();
});
test("Estimates and dispatch follow inspection and workload rules", async ({
  page,
}) => {
  await page.goto("/advisor/estimates");
  await page.getByLabel("Estimate status").selectOption("ready");
  await expect(page.getByRole("link", { name: "SF-2026-0009" })).toBeVisible();
  await expect(page.getByRole("link", { name: "SF-2026-0008" })).toHaveCount(0);
  await page.getByLabel("Estimate status").selectOption("partial");
  await expect(page.getByRole("link", { name: "SF-2026-0016" })).toBeVisible();
  await page.goto("/advisor/dispatch");
  await expect(page.getByText("10 assigned", { exact: true })).toBeVisible();
  await page.getByText("Review workload →").click();
  await page.getByLabel("Assign approved work").selectOption("16");
  await expect(
    page.getByRole("combobox", { name: "Active mechanic", exact: true }),
  ).toHaveValue("m");
});

test("A saved estimate stays private until sent", async ({ page }) => {
  await page.goto("/advisor/repair-jobs/9/estimate");
  const title = page.getByLabel("Summary note for customer");
  await title.fill("Brake service draft");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText(/Draft saved in this tab/)).toBeVisible();
  await page.goto("/advisor/estimates");
  await page.getByLabel("Estimate status").selectOption("draft");
  await page.getByRole("link", { name: /Resume draft/ }).click();
  await expect(page.getByText(/Draft restored from this tab/)).toBeVisible();
  await expect(title).toHaveValue("Brake service draft");
  await page.getByRole("button", { name: "Remove saved copy" }).click();
  await page.reload();
  await expect(title).toHaveValue("Estimate for SF-2026-0009");
});

test("Advisor queues fit a narrow browser", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [path, label] of [
    ["appointments", "Mika Ramos"],
    ["repair-jobs", "SF-2026-0001"],
    ["estimates", "SF-2026-0001"],
    ["quality", "SF-2026-0010"],
    ["dispatch", "10 assigned"],
    ["repair-jobs/10", "Returned to Juan Reyes for correction"],
  ]) {
    await page.goto("/advisor/" + path);
    await expect(page.getByText(label).first()).toBeVisible();
    await page.screenshot({
      path: info.outputPath(path.replace("/", "-") + ".png"),
      fullPage: true,
    });
    expect
      .soft(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path,
      )
      .toBeLessThanOrEqual(360);
  }
});
