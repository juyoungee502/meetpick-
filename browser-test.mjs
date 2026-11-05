import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const problems = [];
page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") problems.push(`console: ${message.text()}`);
});

await page.goto("http://127.0.0.1:4311", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: "언제 만날 수 있어요?" }).waitFor();
const initialSelectedDays = await page.locator(".day.selected").count();

await page.getByRole("button", { name: "15일엔 3시부터 2시간" }).click();
await page.getByText("11월 15일 · 15:00–17:00").waitFor();
await page.getByRole("button", { name: "시간표에서 확인" }).click();
await page.locator("#exactPanel").waitFor({ state: "visible" });
const exactSlots = await page.locator(".time-slot.selected").count();
await page.screenshot({ path: "screenshots/meetpick-desktop.png", fullPage: true });

await page.locator("#naturalInput").fill("15일엔 3시부터 돼");
await page.locator("#naturalInput").press("Enter");
await page.getByText("끝나는 시간을 한 번만 알려주세요").waitFor();
const clarificationButtons = await page.locator("#interpretation [data-hours]").count();

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
mobile.on("pageerror", (error) => problems.push(`mobile pageerror: ${error.message}`));
await mobile.goto("http://127.0.0.1:4311", { waitUntil: "networkidle" });
await mobile.getByRole("heading", { name: "언제 만날 수 있어요?" }).waitFor();
await mobile.screenshot({ path: "screenshots/meetpick-mobile.png", fullPage: true });

console.log(JSON.stringify({
  title: await page.title(),
  initialSelectedDays,
  exactSlots,
  clarificationButtons,
  mobileScrollWidth: await mobile.evaluate(() => document.documentElement.scrollWidth),
  mobileClientWidth: await mobile.evaluate(() => document.documentElement.clientWidth),
  problems,
}, null, 2));

await browser.close();
if (problems.length || initialSelectedDays !== 5 || exactSlots !== 4 || clarificationButtons !== 3) process.exitCode = 1;
