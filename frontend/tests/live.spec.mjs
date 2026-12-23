import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const production = process.env.TABLEPROOF_TARGET === "production";
const site = production ? "https://grow-source.amplify.app" : "https://preview-ouqz--grow-source.amplify.app";
test.use({channel: "chrome", trace:"off", screenshot:"off", video:"off"});
test.setTimeout(120000);
async function checkBrand(page) {
  await expect(page).toHaveTitle("Grow : P&L for Business");
  await expect(page.locator(".brand > span")).toHaveText("G");
  await expect(page.locator(".brand strong")).toHaveText("Grow");
  await expect(page.locator(".brand small")).toHaveText("P&L for Business");
}
test.beforeEach(async ({page})=>{
  page.setDefaultTimeout(15000);
  await page.goto(site);
  await expect(page.locator(".authSubmit")).toBeVisible({timeout:30000});
  await checkBrand(page);
});

test("rejects incorrect credentials", async ({page})=>{
  await page.getByLabel("Email").fill("test-"+randomUUID()+"@example.com");
  await page.getByLabel("Password").fill(randomUUID());
  await page.locator(".authSubmit").click();
  await expect(page.locator(".formError")).toContainText(/password/i,{timeout:20000});
  await expect(page.locator("nav")).toHaveCount(0);
});

test("owner signup, workspace, CSV and P&L", async ({page})=>{
  const email = production ? process.env.TABLEPROOF_EMAIL : "qa-"+randomUUID()+"@example.com";
  const password = production ? process.env.TABLEPROOF_PASSWORD : randomUUID()+"A1!";
  test.skip(production && !(email && password), "Requires an authorized, isolated production test identity");
  const submit = page.locator(".authSubmit");
  async function credentials(){
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await submit.click();
  }
  if(!production || process.env.TABLEPROOF_SIGNUP === "yes"){
    await page.getByRole("button",{name:"New restaurant"}).click();
    await page.getByLabel("Owner name").fill("TableProof QA");
    await credentials();
    if(production){
      await expect(page.locator(".formError, [role=status]")).toContainText("verification link",{timeout:20000});
      return;
    }
  } else await credentials();
  const create=page.getByRole("button",{name:"Create workspace"});
  await expect(create.or(page.locator("nav"))).toBeVisible({timeout:20000});
  if(production){
    // The retained test account already has a workspace. Never try to recreate it.
    expect(await create.isVisible()).toBe(false);
  } else if(await create.isVisible()){
    await page.getByLabel("Restaurant name").fill("TableProof Test Cafe");
    await page.getByLabel("Restaurant type").fill("Synthetic test data");
    await create.click();
  }
  const checkOwner=()=>expect(page.locator(".heroBand")).toContainText("TableProof Test Cafe",{timeout:20000});
  await checkOwner();
  await checkBrand(page);
  const tab=name=>page.locator("nav").getByRole("button",{name,exact:true}).click();
  const month=page.getByLabel("Reporting month");
  await tab("Transactions");
  const file=page.locator('input[type="file"]');
  const upload=async(csv,status)=>{
    await file.setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
    await expect(page.locator(".importStatus")).toContainText(status,{timeout:15000});
    await expect(file).toBeEnabled();
  };
  const bank='Date,Description,Amount\n11/30/2026,Toast POS,500.25\n12/1/2026,Toast POS,"1,000.50"\n12/2/2026,Sysco,(200.25)\n12/3/2026,Toast Payroll,-100.15\n12/4/2026,Landlord,-80.10';
  const card='Date,Memo,Amount\n12/5/26,Utility,14.99\n12/6/26,Sysco,-5.00';
  await upload('Date,Memo,Amount\n02/31/26,Invalid,12',/date|invalid/i);
  await upload(bank,production ? /imported|duplicate|already/i : /CSV imported/i);
  await expect(month).toHaveValue("2026-12");
  await upload(bank,/duplicate|already/i);
  await page.getByLabel("CSV account type").selectOption("CREDIT_CARD");
  await upload(card,production ? /imported|duplicate|already/i : /CSV imported/i);
  await expect(page.locator(".transactionRow")).toHaveCount(6,{timeout:15000});
  const select=page.getByLabel("Category for Landlord");
  await select.selectOption("Rent");
  await expect(select).toHaveValue("Rent",{timeout:10000});
  await page.reload();
  await checkOwner();
  await page.getByTitle("Sign out").click();
  await expect(submit).toBeVisible({timeout:15000});
  await credentials();
  await expect(create.or(page.locator("nav"))).toBeVisible({timeout:20000});
  expect(await create.isVisible()).toBe(false);
  await checkOwner();
  await tab("Transactions");
  await expect(select).toHaveValue("Rent");
  await tab("P&L");
  const totals=page.locator(".pnlTotal strong");
  console.log("December",await totals.allTextContents());
  await expect.soft(totals).toHaveText(["$390.49","$610.01","61.0%"]);
  await expect.soft(page.locator(".pnlRow").filter({hasText:"Food & beverage"})).toContainText("-$195.25");
  await expect.soft(page.locator(".pnlRow").filter({hasText:"Revenue"})).toContainText("+100.0%");
  await month.selectOption("2026-11");
  await expect.soft(totals).toHaveText(["$0.00","$500.25","100.0%"]);
  await expect.soft(page.locator(".pnlRow").first()).toContainText("No prior baseline");
  await month.selectOption("2026-12");
  await tab("Dashboard");
  await expect.soft(page.locator(".profitBadge strong")).toHaveText("$610.01");
  await expect.soft(page.locator(".metricStrong .metricValue")).toHaveText("$1,000.50");
  await tab("Insights");
  await expect(page.locator(".insightGrid")).toContainText("$610.01");
  await tab("Ask");
  await expect.soft(page.locator(".answerBox")).toContainText("$610.01");
  await page.getByTitle("Sign out").click();
  await expect(submit).toBeVisible({timeout:15000});
});
