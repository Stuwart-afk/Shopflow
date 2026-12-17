import {test,expect} from "@playwright/test";

test.beforeEach(async({page})=>{
  const cars=[{id:"v1",make:"Toyota",model:"Vios",plate_number:"ABC-1234",year:2023,odometer:30400,repair_jobs:[],created_at:"2026-03-21"},
    {id:"v2",make:"Honda",model:"Civic",plate_number:"POP-3345",year:2024,repair_jobs:[{id:"j1",status:"inspection"}],created_at:"2026-05-20"}];
  const records=["Marian Santos","Nico Rivera","Grace Cruz","Dani Ramos","Marco Pascual","Carla Mendoza"].map((name,index)=>({
    id:"c"+index,user:{name,email:name.toLowerCase().replace(" ",".")+"@example.test"},phone:"0917 123 456"+index,vehicles:index===0?cars:[],walk_in:index===2||index===5,activation_pending:index===2,archive_request:index===3?"Customer request":null,archived_at:index===4?"2026-11-12":null
  }));
  await page.addInitScript(()=>{localStorage.setItem("access_token","fixture"); localStorage.setItem("user",JSON.stringify({name:"Alex Reyes",role:location.pathname.includes("admin")?"admin":"service_advisor"}))});
  const job={id:"j1",job_number:"SF-2026-0002",vehicle_id:"v2",vehicle:cars[1],status:"inspection",created_at:"2026-12-17",odometer_reading:35781,estimate:{revisions:[{id:"r1",revision_number:1,total_amount:1500,items:[{id:"e1",description:"Wheel alignment",quantity:1,unit_price:1500,decision:"deferred"}]}]}};
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(!/^\/(directory|services|realtime|repair-jobs|appointments|chat|notifications|customers)(\/|$)/.test(url.pathname))return route.continue();
    const data=url.pathname==="/directory"?records:url.pathname==="/repair-jobs"?[job]:url.pathname==="/services"?[{id:"s1",name:"Initial inspection",estimated_duration_minutes:60,is_active:true}]:[];
    await route.fulfill({json:data});
  });
});
test("advisor can find a customer by plate and follow the vehicle history",async({page},info)=>{
 await page.goto("/advisor/customers");
 await expect(page.getByText("Marian Santos")).toBeVisible();
 await page.screenshot({path:info.outputPath("directory.png")});
 await page.getByRole("searchbox").fill("pop3345");
 await expect(page.getByText("Nico Rivera")).toHaveCount(0);
 await page.getByText("Marian Santos").click();
 await expect(page.getByText("Wheel alignment")).toBeVisible();
 await page.getByText("2024 Honda Civic").click();
 await expect(page.getByRole("heading",{name:"2024 Honda Civic"})).toBeVisible();
 await page.getByRole("button",{name:"Mileage"}).click();
 await expect(page.getByText("35,781 km")).toBeVisible();
 await page.getByRole("button",{name:"Request archiving"}).click();
 await page.getByLabel("Reason").fill("Duplicate resolved");
 const posted=page.waitForRequest(r=>r.url().endsWith("/vehicles/v2/archive"));
 await page.getByRole("dialog").getByRole("button",{name:"Request archiving"}).click();
 expect((await posted).postDataJSON().action).toBe("request");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.getByRole("button",{name:"Book appointment"}).click();
 await expect(page.locator("select").filter({has:page.locator("option",{hasText:"POP-3345"})})).toHaveValue("v2");
});
test("admin can find requests and restore archived profiles",async({page})=>{
 await page.goto("/admin/customers");
 await page.getByRole("button",{name:/Requests/}).click();
 await page.getByText("Dani Ramos").click();
 await expect(page.getByText("Approve archive")).toBeVisible();
 await page.goto("/admin/customers/c4");
 await expect(page.getByText("Restore record")).toBeVisible();
 await expect(page.getByText("Edit customer")).toHaveCount(0);
});
test("narrow directory and walk-in editor",async({page},info)=>{
 await page.setViewportSize({width:360,height:760});
 await page.goto("/advisor/customers");
 await expect(page.getByText("Marian Santos")).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 await page.getByText("Add customer",{exact:false}).first().click();
 const editor=page.getByRole("dialog");
 await editor.getByLabel("Full name").fill("Lisa Torres");
 await editor.getByLabel("Email address").fill("lisa@example.test");
 await editor.getByLabel("Phone number").fill("09171234567");
 await editor.getByLabel("Register a vehicle now").check();
 await editor.getByLabel("Plate number").fill("ABC1234");
 await editor.getByLabel("Make").fill("Toyota");
 await editor.getByLabel("Model").fill("Vios");
 await editor.getByLabel("Year").fill("2023");
 const posted=page.waitForRequest(r=>r.url().endsWith("/customers/walk-in"));
 await editor.getByRole("button",{name:"Register customer"}).click();
 expect((await posted).postDataJSON().plate_number).toBe("ABC-1234");
 await page.goto("/advisor/vehicles/v2");
 await expect(page.getByText("Wheel alignment")).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 await page.screenshot({path:info.outputPath("profile.png"),fullPage:true});
});
