import {inbox as startStaffInbox} from "./staff-inbox";
import { expect, test, type Page } from "@playwright/test";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

async function loginWeb(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

test.describe("ShopFlow End-to-End UI + Mobile API Workflow", () => {
  test("Full 10-step Happy Path + Admin Oversight UI", async ({
    browser,
    request,
  }) => {
    const health = await request.get(`${API_URL}/`);
    expect(health.ok()).toBeTruthy();

    // Separate browser contexts per role so each logs in once
    const adminCtx = await browser.newContext();
    const advisorCtx = await browser.newContext();
    const inspectorCtx = await browser.newContext();

    const adminPage = await adminCtx.newPage();
    for (const ctx of [adminCtx,advisorCtx,inspectorCtx])ctx.setDefaultTimeout(10000);
    const advisorPage = await advisorCtx.newPage();
    const inspectorPage = await inspectorCtx.newPage();

    try {
      // ── 1. Admin UI checks (Dashboard, Shop settings, Reports, Operations) ──
      await loginWeb(adminPage, "admin@admin.com", "admin12345");
      await expect(adminPage).toHaveURL(/\/admin\/dashboard/);
      await expect(adminPage.getByText("Approved value")).toBeVisible();
      await adminPage.getByRole("link", { name: "Shop settings" }).click();
      await expect(adminPage).toHaveURL(/\/admin\/settings/);
      await expect(
        adminPage.getByRole("heading", { name: "Operating calendar" }),
      ).toBeVisible();

      const closing=adminPage.getByLabel("Monday closing time");
      const oldClose=await closing.inputValue();
      await closing.fill(oldClose==="18:00"?"18:30":"18:00");
      await adminPage.getByRole("button",{name:"Review changes"}).click();
      await expect(adminPage.getByRole("button",{name:"Publish calendar"})).toBeVisible();
      await adminPage.getByRole("button",{name:"Discard draft"}).click();
      await expect(closing).toHaveValue(oldClose);
      await adminPage.getByRole("link", { name: "Reports & analytics" }).click();
      await expect(adminPage).toHaveURL(/\/admin\/reports/);
      await expect(
        adminPage.getByRole("button", { name: "Print report" }),
      ).toBeVisible();

      await adminPage.getByRole("link", { name: "Live operations" }).click();
      await expect(adminPage).toHaveURL(/\/admin\/operations/);
      await adminPage.getByRole("button", { name: "Appointments" }).click();
      await expect(
        adminPage.getByPlaceholder("Search customer, vehicle, plate, service..."),
      ).toBeVisible();

      // ── 2. Setup Customer, Vehicle, Inspector, and Booking via Mobile API ──
      const uid = Date.now();
      const inspEmail = `pw-insp-${uid}@shopflow.invalid`;
      const mail=await startStaffInbox();
      let inspUser:{id:string};
      try{
        await adminPage.goto("/admin/users");
        await adminPage.getByRole("button",{name:/Add staff/}).click();
        const dialog=adminPage.getByRole("dialog");
        await expect(dialog.getByLabel("Staff role")).toHaveValue("");
        await dialog.getByLabel("Staff role").selectOption("admin");
        await expect(dialog.getByLabel("Your administrator password")).toBeVisible();
        await dialog.getByLabel("Staff role").selectOption("vehicle_inspector");
        await expect(dialog.locator("input[type=password]")).toHaveCount(0);
        await dialog.getByLabel("First name").fill("PW");
        await dialog.getByLabel("Last name").fill("Inspector");
        await dialog.getByLabel("Email address").fill(inspEmail);
        await dialog.getByLabel("Contact number").fill("0917 123 4567");
        await dialog.locator('input[type=file]').setInputFiles("app/icon.png");
        await expect(dialog.getByAltText("Staff profile")).toBeVisible();
        await adminPage.screenshot({path:test.info().outputPath("staff-invite.png")});
        await adminPage.setViewportSize({width:360,height:800});
        expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
        await adminPage.screenshot({path:test.info().outputPath("staff-phone.png")});
        const created=adminPage.waitForResponse(r=>r.url().endsWith("/admin/users")&&r.request().method()==="POST");
        await dialog.getByRole("button",{name:"Send invitation"}).click();
        const response=await created;expect(response.status()).toBe(201);
        inspUser=await response.json();
        await expect(adminPage.getByText(/Invitation sent to/)).toBeVisible();
        const code=mail.code(inspEmail);expect(code).toBeTruthy();
        await adminPage.getByRole("button",{name:new RegExp(inspEmail)}).click();
        await expect(dialog.getByAltText("Staff profile")).toBeVisible();
        await expect(dialog.getByRole("button",{name:"Resend invitation"})).toBeVisible();
        await dialog.getByRole("button",{name:"Edit staff"}).click();
        await dialog.getByLabel("Middle name").fill("M");
        await dialog.getByRole("button",{name:"Save changes"}).click();
        await expect(adminPage.getByText("Staff details updated.")).toBeVisible();
        await inspectorPage.setViewportSize({width:360,height:800});
        await inspectorPage.goto("/login");
        await inspectorPage.getByText("Activate staff account").click();
        await inspectorPage.getByLabel("Email address").fill(inspEmail);
        expect(await inspectorPage.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
        await inspectorPage.screenshot({path:test.info().outputPath("staff-activation.png")});
        await inspectorPage.getByLabel("Invitation code").fill(code!);
        await inspectorPage.getByLabel("New password").fill("Password123!");
        await inspectorPage.getByLabel("Confirm password").fill("Password123!");
        await inspectorPage.getByRole("button",{name:"Activate account"}).click();
        await expect(inspectorPage.getByText("Your account is active")).toBeVisible();
        await inspectorPage.setViewportSize({width:1366,height:900});
        await adminPage.setViewportSize({width:1366,height:900});
        await adminPage.getByRole("button",{name:/Active staff/}).click();
        await adminPage.getByRole("button",{name:"Refresh",exact:true}).click();
        await adminPage.getByRole("searchbox",{name:"Search accounts"}).fill(inspEmail);
        await expect(adminPage.getByText("PW M Inspector")).toBeVisible();
        await adminPage.getByText("PW M Inspector").click();
        await expect(dialog.getByText("Active",{exact:true})).toBeVisible();
        await adminPage.screenshot({path:test.info().outputPath("staff-profile.png")});
        await dialog.getByRole("button",{name:"Close"}).click();
        await adminPage.getByRole("searchbox",{name:"Search accounts"}).clear();
        await adminPage.screenshot({path:test.info().outputPath("staff-list.png")});
      }finally{mail.close()}
      const custEmail = `pw-cust-${uid}@shopflow.test`;
      const regRes = await request.post(`${API_URL}/auth/register`, {
        data: {
          name: "PW Customer",
          email: custEmail,
          password: "Password123!",
        },
      });
      expect(regRes.ok()).toBeTruthy();
      const regJson = await regRes.json();
      const custToken = (regJson.access_token ||
        (
          await (
            await request.post(`${API_URL}/auth/login`, {
              data: { email: custEmail, password: "Password123!" },
            })
          ).json()
        ).access_token) as string;

      expect(custToken, "custToken missing after register/login").toBeTruthy();
      const plate = `PWT-${String(uid).slice(-4)}`;
      const vehRes = await request.post(`${API_URL}/vehicle`, {
        headers: { Authorization: `Bearer ${custToken}` },
        data: {
          make: "Toyota",
          model: "Innova",
          year: 2023,
          plate_number: plate,
        },
      });
      const vehJson = await vehRes.json();
      expect(vehRes.ok(), JSON.stringify(vehJson)).toBeTruthy();
      const vehicle = vehJson.data ?? vehJson.vehicle ?? vehJson;

      const svcRes = await request.get(`${API_URL}/services`, {
        headers: { Authorization: `Bearer ${custToken}` },
      });
      const services = await svcRes.json();
      const serviceId = services[0].id as string;

      const settingsRes = await request.get(`${API_URL}/booking-settings`, {
        headers: { Authorization: `Bearer ${custToken}` },
      });
      expect(settingsRes.ok(), await settingsRes.text()).toBeTruthy();
      const settings = await settingsRes.json();
      const closedDates = new Set(
        (settings.closed_days || []).map((c: { date: string }) =>
          new Date(c.date).toISOString().slice(0, 10),
        ),
      );
      const openDays = settings.operating_hours?.length
        ? new Set(
            settings.operating_hours
              .filter((h: { is_closed: boolean }) => !h.is_closed)
              .map((h: { day_of_week: number }) => h.day_of_week),
          )
        : new Set([1, 2, 3, 4, 5, 6]);
      let appt: { id: string; start_at:string } | null = null;
      let lastApptErr = "";
      outer: for (let offset = 2; offset <= 21; offset++) {
        for (const hour of [9, 10, 11, 13, 14, 15]) {
          const candidate = new Date(Date.now() + offset * 86_400_000);
          candidate.setHours(hour, 0, 0, 0);
          const dateStr = candidate.toISOString().slice(0, 10);
          if (!openDays.has(candidate.getDay()) || closedDates.has(dateStr)) {
            continue;
          }
          const tryRes = await request.post(`${API_URL}/appointments`, {
            headers: { Authorization: `Bearer ${custToken}` },
            data: {
              vehicle_id: vehicle.id,
              service_id: serviceId,
              start_at: candidate.toISOString(),
              notes: "PW E2E brake noise",
            },
          });
          if (tryRes.ok()) {
            appt = await tryRes.json();
            break outer;
          }
          lastApptErr = await tryRes.text();
        }
      }
      expect(appt, lastApptErr).toBeTruthy();
      if (!appt) throw new Error(lastApptErr || "Appointment creation failed");

      // ── 3. Advisor UI: Confirm + Create Repair Job & Check In ──
      await loginWeb(advisorPage, "advisor@advisor.com", "advisor123");
      await expect(advisorPage).toHaveURL(/\/advisor\/dashboard/);

      await advisorPage
        .getByRole("navigation")
        .getByRole("link", { name: "Appointments" })
        .click();
      await expect(advisorPage).toHaveURL(/\/advisor\/appointments/);
      await advisorPage
        .getByPlaceholder("Customer name, plate, service, or notes...")
        .fill(plate);
      await advisorPage.getByRole("button", { name: new RegExp(plate) }).click();
      await expect(advisorPage.getByText("Slot capacity")).toBeVisible();

      await advisorPage.getByRole("button", { name: "Confirm appointment" }).click();
      await expect(
        advisorPage.getByText("Appointment Updated"),
      ).toBeVisible();
      await advisorPage.getByRole("button", { name: "OK" }).click();
      await expect(
        advisorPage.getByRole("button", { name: /Create repair job/i }),
      ).toBeVisible();
      await advisorPage
        .getByRole("button", { name: /Create repair job/i })
        .click();

      // Submit Create Repair Job modal
      const advisorToken = await advisorPage.evaluate(() =>
        localStorage.getItem("access_token"),
      );
      await advisorPage
        .getByPlaceholder("Describe the customer's reported concern...")
        .fill("PW E2E brake noise");
      await advisorPage
        .getByRole("button", { name: "Create repair job", exact: true })
        .click();

      // Fetch created RepairJob ID via Advisor API to navigate directly to Job Hub
      let jobId = "";
      await expect
        .poll(async () => {
          const jobsRes = await request.get(`${API_URL}/repair-jobs`, {
            headers: { Authorization: `Bearer ${advisorToken}` },
          });
          const jobs = await jobsRes.json();
          const found = jobs.find(
            (j: { appointment_id: string }) => j.appointment_id === appt.id,
          );
          if (found) jobId = found.id;
          return Boolean(found && found.checked_in_at);
        })
        .toBeTruthy();

      // Verify Inspection Gate Lock in Advisor Job Hub BEFORE inspection
      await advisorPage.goto(`/advisor/repair-jobs/${jobId}`);
      await expect(
        advisorPage.getByText("Estimate locked (awaiting inspection)"),
      ).toBeVisible();

      await advisorPage.bringToFront();
      const chatUrl=API_URL+'/chat/'+jobId+'/ca';
      const headers={Authorization:'Bearer '+custToken};
      await advisorPage.getByRole('button',{name:'Open messages'}).click();
      const inbox=advisorPage.getByRole('dialog',{name:'Workshop messages'});
      await expect(inbox.getByText('Shared advisor inbox')).toBeVisible();
      const sent=await request.post(chatUrl,{headers,data:{body:'Has the inspection started?',clientId:jobId}});
      expect(sent.ok()).toBeTruthy();
      await expect(inbox.getByText('Has the inspection started?')).toBeVisible({timeout:8000});
      await advisorPage.screenshot({path:test.info().outputPath('inbox.png')});
      await inbox.getByText('Has the inspection started?').click();
      const input=inbox.getByPlaceholder('Write a message...');
      await input.fill('Saved draft');
      await inbox.getByRole('button',{name:'Minimize messages'}).click();
      await advisorPage.getByRole('button',{name:'Open messages'}).click();
      await expect(input).toHaveValue('Saved draft');
      await inbox.getByRole('button',{name:'Take chat'}).click();
      await expect(inbox.getByText('You are handling this chat')).toBeVisible();
      await inbox.getByRole('button',{name:'Release'}).click();
      await expect(inbox.getByRole('button',{name:'Take chat'})).toBeVisible();
      await input.fill('Your car is checked in. I will update you after inspection.');
      await advisorPage.route(chatUrl, route=>route.request().method()==='POST'?route.abort():route.continue());
      await inbox.getByRole('button',{name:'Send'}).click();
      await expect(inbox.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
      await advisorPage.unroute(chatUrl);
      await inbox.getByRole('button',{name:'Retry',exact:true}).click();
      await expect(inbox.getByText('Your car is checked in.',{exact:false})).toBeVisible();
      await expect.poll(async()=> (await (await request.get(chatUrl,{headers})).json())[0].read).toBe(true);
      await advisorPage.screenshot({path:test.info().outputPath('chat.png')});
      await advisorCtx.setOffline(true);
      try {
        const missed=await request.post(chatUrl,{headers,data:{body:'Thanks for the update!',clientId:jobId+'-second'}});
        expect(missed.ok()).toBeTruthy();
      } finally {
        await advisorCtx.setOffline(false);
      }
      await advisorPage.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await expect(inbox.getByText('Thanks for the update!')).toBeVisible({timeout:8000});
      await inbox.getByRole('button',{name:'Minimize messages'}).click();

      await advisorPage.getByRole('button',{name:'Notifications',exact:true}).click();
      await advisorPage.getByRole('button').filter({hasText:'New message for SF-'}).last().click();
      await expect(inbox.getByText('Thanks for the update!')).toBeVisible();
      await inbox.getByRole('button',{name:'Minimize messages'}).click();

      // Assign Inspector
      const assignInspRes = await request.patch(
        `${API_URL}/repair-jobs/${jobId}/assign-inspector`,
        {
          headers: { Authorization: `Bearer ${advisorToken}` },
          data: { inspector_id: inspUser.id },
        },
      );
      expect(assignInspRes.ok()).toBeTruthy();

      // ── 4. Inspector UI: Submit Initial Inspection Report ──
      await loginWeb(inspectorPage, inspEmail, "Password123!");
      await expect(inspectorPage).toHaveURL(/\/inspector\/dashboard/);

      await inspectorPage.goto(`/inspector/inspection/${jobId}`);
      await inspectorPage.getByText("＋ Add finding").click();
      const form=inspectorPage.getByRole("dialog");
      await form.getByLabel("Component").fill("Front brake pads");
      await form.getByLabel("Severity").selectOption("high");
      await form.getByPlaceholder("What did you observe and why does it matter?").fill("Uneven pad wear");
      await form.getByLabel("Recommendation").fill("Check rotor and replace pads");
      await form.getByRole("button",{name:"Add finding"}).click();
      await expect(inspectorPage.getByText("Uneven pad wear")).toBeVisible();
      await inspectorPage.reload();
      await expect(inspectorPage.getByText("Uneven pad wear")).toBeVisible();
      await inspectorPage.getByText("Review report →").click();
      await form.getByText("Submit to advisor").click();
      await expect(inspectorPage.getByText(/Submitted to advisor/)).toBeVisible();

      await advisorPage.goto(`/advisor/repair-jobs/${jobId}/inspection`);
      const printReport = advisorPage.getByRole("button", { name: "Print / Save as PDF" });
      await expect(printReport).toBeVisible();
      await expect(advisorPage.getByText(plate, { exact: false }).first()).toBeVisible();
      await advisorPage.emulateMedia({ media: "print" });
      await expect(printReport).toBeHidden();
      await expect(advisorPage.getByText(/Finding 1:/)).toBeVisible();
      await advisorPage.pdf({ path: test.info().outputPath("inspection.pdf"), format: "A4",
        margin: { top: "14mm", bottom: "14mm", left: "14mm", right: "14mm" } });
      await advisorPage.emulateMedia({ media: "screen" });

      // ── 5. Advisor UI: Prepare & Send Estimate (unlocked now!) ──
      await advisorPage.goto(`/advisor/repair-jobs/${jobId}`);
      await expect(
        advisorPage.getByRole("link", { name: /Prepare catalog estimate/i }),
      ).toBeVisible();

      // Send estimate via API or Builder UI
      const estRes = await request.post(`${API_URL}/repair-jobs/${jobId}/estimate`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
        data: {
          description: "PW Brake Pad Service",
          labor_amount: Number(services[0].labor_price || 500),
          parts_amount: 0,
          items: [
            {
              description: services[0].name,
              quantity: 1,
              unit_price: Number(services[0].labor_price || 500),
              item_type: "labor",
              catalog_service_id: serviceId,
              source_type: "requested_service",
              source_id: serviceId,
              source_label: services[0].name,
            },
          ],
        },
      });
      expect(estRes.ok(), await estRes.text()).toBeTruthy();

      // Verify awaiting_approval no longer says "Estimate locked (awaiting inspection)"
      await advisorPage.reload();
      await expect(
        advisorPage.getByText("Awaiting customer decision").first(),
      ).toBeVisible();

      // ── 6. Customer Approves Estimate via Mobile API ──
      const approveRes = await request.post(
        `${API_URL}/repair-jobs/${jobId}/estimate/decision`,
        {
          headers: { Authorization: `Bearer ${custToken}` },
          data: { decision: "approved" },
        },
      );
      expect(approveRes.ok()).toBeTruthy();

      // ── 7. Advisor UI: Assign Mechanic & Mark as Scheduled ──
      await advisorPage.reload();
      await expect(
        advisorPage.getByRole("button", { name: /Assign mechanic/i }).first(),
      ).toBeVisible();

      const mechRes = await request.get(`${API_URL}/repair-jobs/mechanics`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
      });
      const mechanics = await mechRes.json();
      const mech = mechanics.find(
        (m: { email: string }) => m.email === "stuwart@mechanic.com",
      ) || mechanics[0];

      await advisorPage
        .getByRole("button", { name: /Assign mechanic/i })
        .first()
        .click();
      await advisorPage
        .getByLabel(/Assign active mechanic/i)
        .selectOption(mech.id);
      await advisorPage
        .getByRole("button", { name: "Assign mechanic", exact: true })
        .last()
        .click();
      await expect(
        advisorPage.getByText("Mechanic assigned to approved scope.").first(),
      ).toBeVisible();
      await advisorPage.reload();
      await expect(
        advisorPage.getByText("Awaiting repair").first(),
      ).toBeVisible();
      await expect(
        advisorPage.getByRole("button", { name: /Mark as scheduled/i }),
      ).toHaveCount(0);
      const mechLogin = await request.post(`${API_URL}/auth/login`, {
        data: { email: "stuwart@mechanic.com", password: "mechanic123" },
      });
      expect(
        mechLogin.ok(),
        `Mechanic login failed (${mechLogin.status()}): ${await mechLogin.text()}`,
      ).toBeTruthy();
      const mechToken = (await mechLogin.json()).access_token as string;

      const propose = async (id: string, start: string) => {
        const at = new Date(Date.parse(start) + 3600000).toISOString();
        const res = await request.post(
          API_URL + "/repair-jobs/" + id + "/completion-proposals",
          {
            headers: { Authorization: "Bearer " + mechToken },
            data: { at, note: "Allow time for final checks" },
          },
        );
        expect(res.ok(), await res.text()).toBeTruthy();
      };
      await propose(jobId, appt.start_at);
      await advisorPage.reload();
      await advisorPage.getByRole("button",{name:"Review estimated completion"}).click();
      await advisorPage
        .getByRole("button", { name: "Confirm and notify customer" })
        .click();
      await expect(advisorPage.getByRole("button",{name:"Review estimated completion"})).toHaveCount(0);
      await expect(advisorPage.getByRole("dialog").filter({hasText:"Proposed finish"})).toHaveCount(0);
      const published = await request.get(
        API_URL + "/repair-jobs/me/" + jobId,
        { headers: { Authorization: "Bearer " + custToken } },
      );
      expect((await published.json()).estimated_completion_at).toBe(
        new Date(Date.parse(appt.start_at) + 3600000).toISOString(),
      );
      await request.patch(`${API_URL}/repair-jobs/${jobId}/status`, {
        headers: { Authorization: `Bearer ${mechToken}` },
        data: { status: "in_progress" },
      });
      const qcSubmitRes = await request.patch(
        `${API_URL}/repair-jobs/${jobId}/status`,
        {
          headers: { Authorization: `Bearer ${mechToken}` },
          data: {
            status: "completed_for_quality_check",
            work_performed:
              "Completed brake service and verified braking performance on test.",
          },
        },
      );
      expect(qcSubmitRes.ok(), await qcSubmitRes.text()).toBeTruthy();
      console.log("[E2E] Step 8 done: QC submitted");

      // ── 9. Inspector UI: Pass Final QC ──
      await inspectorPage.goto(`/inspector/quality/${jobId}`);
      await inspectorPage
        .getByRole("button", { name: /Start final inspection/i })
        .click();
      const passButtons = inspectorPage.getByRole("button", {
        name: "Pass",
        exact: true,
      });
      await expect(passButtons.first()).toBeVisible();
      const passCount = await passButtons.count();
      for (let i = 0; i < passCount; i++) {
        await passButtons.nth(i).click();
      }
      await inspectorPage
        .getByRole("button", { name: /Review report/i })
        .first()
        .click();
      await inspectorPage
        .getByRole("dialog")
        .getByRole("button", { name: /Mark ready for pickup/i })
        .click();
      await expect(
        inspectorPage.getByText("Inspection passed; job is ready for pickup."),
      ).toBeVisible();
      console.log("[E2E] Step 9 done: QC passed");

      // ── 10. Advisor UI: Printable Release Slip & Complete Delivery ──
      await advisorPage.reload();
      await advisorPage
        .getByRole("button", { name: /Review & record delivery/i })
        .click();
      await expect(
        advisorPage.getByRole("button", { name: "Print release slip" }).first(),
      ).toBeVisible();
      await advisorPage.getByRole("checkbox").check();
      await advisorPage
        .getByRole("button", { name: "Confirm and record delivery" })
        .click();
      await expect(advisorPage.getByText("Delivered").first()).toBeVisible();
      console.log("[E2E] Step 10a done: Delivered");

      // Also verify Admin "Open hub →" stays in /admin/repair-jobs/... and Overview returns to /admin/dashboard
      await adminPage.goto("/admin/reports");
      await expect(adminPage.getByRole("heading", { name: "Rework rate" })).toBeVisible();
      await expect(adminPage.getByText(/missed out of/)).toBeVisible();
      await adminPage.setViewportSize({ width: 390, height: 844 });
      await adminPage.screenshot({ path: test.info().outputPath("reports-phone.png") });
      await adminPage.setViewportSize({ width: 1366, height: 900 });
      await adminPage.screenshot({ path: test.info().outputPath("reports-desktop.png") });
      const download=adminPage.waitForEvent("download");
      await adminPage.getByRole("button",{name:"Export CSV"}).click();
      expect((await download).suggestedFilename()).toMatch(/csv$/);
      for(const name of ["Appointments","Mechanics","Quality","Repairs"]){
        await adminPage.getByRole("button",{name,exact:true}).click();
        await expect(adminPage.getByRole("heading",{name:new RegExp("^"+name+" ·")})).toBeVisible();
      }
      await adminPage.setViewportSize({width:360,height:800});
      for(const [route,label] of [["dashboard","Approved value"],["reports","Rework rate"],["appointments","Weekly calendar · Manila"],["settings","Operating calendar"],["users","Inactive accounts"],["audit","Export all matches"],["operations","Quality & release"],["services","Catalog management"]]){
        await adminPage.goto("/admin/"+route);
        await expect(adminPage.getByText(label,{exact:true}).last()).toBeVisible();
        await adminPage.waitForTimeout(450);
        await adminPage.screenshot({path:test.info().outputPath("admin-"+route+".png")});
        expect.soft(await adminPage.evaluate(()=>document.documentElement.scrollWidth),route).toBeLessThanOrEqual(360);
        if(route==="operations"){
         for(const name of ["Inspectors","Quality & release","Mechanics","Appointments"]){
          await adminPage.getByRole("button",{name,exact:true}).first().click();
          await adminPage.waitForTimeout(350);
          expect.soft(await adminPage.evaluate(()=>document.documentElement.scrollWidth),name).toBeLessThanOrEqual(360);
         }
        }
      }
      await adminPage.setViewportSize({width:1366,height:900});
      await adminPage.goto(`/admin/repair-jobs/${jobId}`);
      await expect(adminPage).toHaveURL(new RegExp(`/admin/repair-jobs/${jobId}`));
      await adminPage.getByRole("link", { name: "Overview" }).first().click();
      await expect(adminPage).toHaveURL(/\/admin\/dashboard/);
      console.log("[E2E] Step 10b done: Admin oversight verified");

      // ═══════════════════════════════════════════════════════════════════════
      // SCENARIO 2: Mechanic Proposal -> On Hold -> Advisor Revision #2 UI ->
      //             Customer Rejects -> Job & Appointment Cancelled (Unblocked)
      // ═══════════════════════════════════════════════════════════════════════
      let appt2: { id: string; start_at: string } | null = null;
      outer2: for (let offset = 3; offset <= 24; offset++) {
        for (const hour of [9, 10, 11, 13, 14, 15]) {
          const candidate = new Date(Date.now() + offset * 86_400_000);
          candidate.setHours(hour, 0, 0, 0);
          const dateStr = candidate.toISOString().slice(0, 10);
          if (!openDays.has(candidate.getDay()) || closedDates.has(dateStr)) {
            continue;
          }
          const tryRes = await request.post(`${API_URL}/appointments`, {
            headers: { Authorization: `Bearer ${custToken}` },
            data: {
              vehicle_id: vehicle.id,
              service_id: serviceId,
              start_at: candidate.toISOString(),
              notes: "PW E2E Scenario 2 proposal test",
            },
          });
          if (tryRes.ok()) {
            appt2 = await tryRes.json();
            break outer2;
          }
        }
      }
      expect(appt2).toBeTruthy();
      if (!appt2) throw new Error("Scenario 2 appointment creation failed");

      const confirm2 = await request.post(
        `${API_URL}/appointments/${appt2.id}/confirm`,
        { headers: { Authorization: `Bearer ${advisorToken}` } },
      );
      expect(confirm2.ok(), await confirm2.text()).toBeTruthy();

      const job2Res = await request.post(`${API_URL}/repair-jobs`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
        data: {
          appointment_id: appt2!.id,
          complaint: "PW E2E Scenario 2 complaint",
        },
      });
      expect(job2Res.ok(), await job2Res.text()).toBeTruthy();
      const job2 = await job2Res.json();

      await request.post(`${API_URL}/repair-jobs/${job2.id}/check-in`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
      });

      await request.patch(`${API_URL}/repair-jobs/${job2.id}/assign-inspector`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
        data: { inspector_id: inspUser.id },
      });

      const inspToken = await inspectorPage.evaluate(() =>
        localStorage.getItem("access_token"),
      );
      const insp2Res = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/inspection-report`,
        {
          headers: { Authorization: `Bearer ${inspToken}` },
          data: {
            findings: [
              {
                component: "Brake pads",
                description: "Initial check OK, minor pad wear.",
                result: "attention_needed",
                severity: "low",
                recommendation: "Proceed with quoted service.",
                source: "requested_service",
              },
            ],
          },
        },
      );
      expect(insp2Res.ok(), await insp2Res.text()).toBeTruthy();
      const insp2Json = await insp2Res.json();

      const insp2Submit = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/inspection-report/submit`,
        {
          headers: { Authorization: `Bearer ${inspToken}` },
        },
      );
      expect(insp2Submit.ok(), await insp2Submit.text()).toBeTruthy();

      const est2Rev1 = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/estimate`,
        {
          headers: { Authorization: `Bearer ${advisorToken}` },
          data: {
            description: "Scenario 2 Rev 1",
            labor_amount: Number(services[0].labor_price || 500),
            parts_amount: 0,
            items: [
              {
                description: services[0].name,
                quantity: 1,
                unit_price: Number(services[0].labor_price || 500),
                item_type: "labor",
                catalog_service_id: serviceId,
                source_type: "requested_service",
                source_id: serviceId,
                source_label: services[0].name,
              },
            ],
          },
        },
      );
      expect(est2Rev1.ok(), await est2Rev1.text()).toBeTruthy();

      const approve2Rev1 = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/estimate/decision`,
        {
          headers: { Authorization: `Bearer ${custToken}` },
          data: { decision: "approved" },
        },
      );
      expect(approve2Rev1.ok(), await approve2Rev1.text()).toBeTruthy();

      await request.patch(`${API_URL}/repair-jobs/${job2.id}/assign`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
        data: { mechanic_id: mech.id },
      });
      await propose(job2.id, appt2.start_at);
      await request.patch(`${API_URL}/repair-jobs/${job2.id}/status`, {
        headers: { Authorization: `Bearer ${mechToken}` },
        data: { status: "in_progress" },
      });

      // Mechanic proposes additional work -> puts job on_hold + posts [MECHANIC_PROPOSAL] note
      const propRes = await request.patch(
        `${API_URL}/repair-jobs/${job2.id}/status`,
        {
          headers: { Authorization: `Bearer ${mechToken}` },
          data: {
            status: "on_hold",
            reason: "Found warped brake rotor during repair",
          },
        },
      );
      expect(propRes.ok(), await propRes.text()).toBeTruthy();

      const propNoteRes = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/notes`,
        {
          headers: { Authorization: `Bearer ${mechToken}` },
          data: {
            note: "[MECHANIC_PROPOSAL] Replace warped front brake rotor (+PHP 2500)",
            visibility: "internal",
          },
        },
      );
      expect(propNoteRes.ok(), await propNoteRes.text()).toBeTruthy();

      // Advisor UI: verify On hold & New Proposed Findings unlocked in Job Hub + Builder
      await advisorPage.goto(`/advisor/repair-jobs/${job2.id}`);
      await expect(advisorPage.getByText("On hold").first()).toBeVisible();
      await expect(
        advisorPage.getByRole("link", { name: /Add new proposed findings/i }),
      ).toBeVisible();
      await advisorPage
        .getByRole("link", { name: /Add new proposed findings/i })
        .click();
      await expect(
        advisorPage.getByRole("heading", { name: /New proposed findings/i }),
      ).toBeVisible();
      await expect(
        advisorPage.getByText("Mechanic proposal required to revise"),
      ).toHaveCount(0);

      // Send Statement #2 (only new finding) and have Customer reject Statement #2 ->
      // Statement #1 stays approved, or Advisor cancels job
      const est2Rev2 = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/estimate`,
        {
          headers: { Authorization: `Bearer ${advisorToken}` },
          data: {
            description: "Scenario 2 Statement 2 (New Proposed Findings)",
            labor_amount: 1000,
            parts_amount: 1500,
            items: [
              {
                description: "Front Brake Rotor Replacement",
                quantity: 1,
                unit_price: 2500,
                item_type: "part",
                source_type: "inspection_finding",
                source_id: insp2Json.findings?.[0]?.id,
                source_label: "Mechanic proposal: warped brake rotor",
              },
            ],
          },
        },
      );
      expect(est2Rev2.ok(), await est2Rev2.text()).toBeTruthy();

      const reject2Res = await request.post(
        `${API_URL}/repair-jobs/${job2.id}/estimate/decision`,
        {
          headers: { Authorization: `Bearer ${custToken}` },
          data: { decision: "rejected" },
        },
      );
      expect(reject2Res.ok(), await reject2Res.text()).toBeTruthy();

      await advisorPage.goto(`/advisor/repair-jobs/${job2.id}`);
      await advisorPage.getByRole("button",{name:/Estimate & approvals/}).click();
      await expect(advisorPage.getByText(/Statement #2 · New proposed findings/i)).toBeVisible();
      await expect(advisorPage.getByText(/rejected/i).first()).toBeVisible();

      const cancel2Res = await request.patch(
        `${API_URL}/repair-jobs/${job2.id}/status`,
        {
          headers: { Authorization: `Bearer ${advisorToken}` },
          data: {
            status: "cancelled",
            reason: "Customer declined revised estimate",
          },
        },
      );
      expect(cancel2Res.ok(), await cancel2Res.text()).toBeTruthy();

      await advisorPage.reload();
      await expect(advisorPage.getByText("Cancelled").first()).toBeVisible();
      console.log("[E2E] Scenario 2 done: Proposal -> Rev #2 -> Rejected -> Cancelled");
    } finally {
      await adminCtx.close();
      await advisorCtx.close();
      await inspectorCtx.close();
    }
  });
});
