import { test, expect } from "@playwright/test";

const job = (id: number, status: string, extra: object = {}) => ({
  id: String(id),
  job_number: "SF-2026-000" + id,
  status,
  vehicle: { make: "Honda", model: "Civic", plate_number: "ABC-100" + id },
  appointment: { customer: { user: { name: "Mika Ramos" } } },
  created_at: "2026-01-01T00:00:00Z",
  ...extra,
});
const delivered = [1, 2, 3, 4].map((i) => job(i, "delivered"));
const active = [
  job(5, "scheduled", { assigned_mechanic: { name: "Rico Reyes" } }),
  job(6, "on_hold"),
  job(7, "in_progress", { estimated_completion_at: "2020-01-01T00:00:00Z" }),
  job(8, "awaiting_approval", {
    checked_in_at: "2026-01-01T00:00:00Z",
    estimate: { items: [{ decision: "approved" }] },
  }),
  job(9, "inspection"),
];
for (const path of [
  "/advisor/repair-jobs",
  "/admin/repair-jobs",
  "/admin/operations",
]) {
  test("Repair board " + path, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem("access_token", "fixture");
      localStorage.setItem(
        "user",
        JSON.stringify({
          id: "staff",
          role: location.pathname.startsWith("/admin")
            ? "admin"
            : "service_advisor",
          name: "Alex Reyes",
        }),
      );
    });
    let jobs = [...delivered];
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/staff/workspace")
        return route.fulfill({
          json: { jobs, customers: [], appointments: [], mechanics: [] },
        });
      if (u.pathname === "/admin/requests") return route.fulfill({ json: {} });
      if (/^\/(notifications|chat|realtime)(\/|$)/.test(u.pathname))
        return route.fulfill({ json: [] });
      return route.continue();
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const board = page.getByRole("region", { name: "Repair stages" });
    const filter = page.getByRole("searchbox", { name: "Search repair jobs" });
    const fit = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(path);
    await expect(page.getByText("No active repair jobs")).toBeVisible();
    await expect(button("All active")).toContainText("0");
    await expect(button("History")).toContainText("4");
    await expect(board.getByRole("heading")).toHaveCount(7);
    await expect(board.locator(":scope > div > :first-child")).toContainText(
      "Intake & inspection",
    );
    await expect(page.getByText("No jobs match this view.")).toHaveCount(0);
    await fit();
    await page.screenshot({
      path: info.outputPath("empty.png"),
      fullPage: true,
    });
    await button("View history").click();
    await expect(button("History")).toHaveAttribute("aria-pressed", "true");
    await expect(button("View all 4 jobs")).toBeVisible();
    await button("List view").click();
    await expect(page.getByText("SF-2026-0004", { exact: true })).toBeVisible();
    await button("All active").click();
    await expect(page.getByText("No active repair jobs")).toHaveCount(1);
    await expect(page.getByText(/No records found/)).toHaveCount(0);
    await button("Board view").click();
    await page.setViewportSize({ width: 360, height: 800 });
    await fit();
    await page.screenshot({
      path: info.outputPath("empty-phone.png"),
      fullPage: true,
    });
    jobs = [...active, ...delivered, job(0, "cancelled")];
    await button("Refresh data").click();
    for (const [label, count] of Object.entries({
      "All active": 5,
      History: 5,
      "On hold": 1,
      "Needs attention": 3,
      Overdue: 1,
      "Awaiting assignment": 1,
    })) {
      await expect(button(label)).toContainText(String(count));
    }
    await fit();
    await page.goto(path + "?stage=quality_check");
    await expect(page.getByText("No jobs in this stage")).toBeVisible();
    await button("View all active").click();
    expect(new URL(page.url()).searchParams.has("stage")).toBe(false);
    await button("Awaiting assignment").click();
    await expect(board.getByText("SF-2026-0008")).toBeVisible();
    await button("On hold").click();
    await expect(board.getByText("SF-2026-0006")).toBeVisible();
    await button("All active").click();
    await filter.fill("Rico");
    await expect(button("All active")).toContainText("1");
    await expect(board.getByText("SF-2026-0005")).toBeVisible();
    await filter.fill("ABC-1004");
    await expect(button("History")).toContainText("1");
    await button("View history").click();
    await expect(board.getByText("SF-2026-0004")).toBeVisible();
    await filter.fill("unmatched");
    await expect(page.getByText("No matching repair jobs")).toBeVisible();
    await button("Clear filters").click();
    await expect(filter).toHaveValue("");
    await expect(board.getByText("SF-2026-0000")).toBeVisible();
    await button("All active").click();
    await page.setViewportSize({ width: 768, height: 1024 });
    await fit();
    await page.screenshot({
      path: info.outputPath("mixed.png"),
      fullPage: true,
    });
    jobs = [];
    await button("Refresh data").click();
    await expect(
      page.getByRole("link", { name: "View appointments" }),
    ).toHaveAttribute(
      "href",
      path.startsWith("/admin")
        ? "/admin/appointments"
        : "/advisor/appointments",
    );
    await button("History").click();
    await expect(page.getByText("No repair history yet")).toBeVisible();
    await button("View all active").click();
    await expect(board.getByRole("heading")).toHaveCount(7);
    expect(errors).toEqual([]);
  });
}
