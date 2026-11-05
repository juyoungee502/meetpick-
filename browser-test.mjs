import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const problems = [];
page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
page.on("console", (message) => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });

await page.goto("http://127.0.0.1:4311", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "모임 만들기" }).click();
await page.locator("#meetingName").fill("토이프로젝트 회의");
await page.locator("#participantCount").fill("6");
await page.locator("#detailsNext").click();
await page.getByRole("heading", { name: "언제 만날까요?" }).waitFor();

const initialRangeText = await page.locator("#rangeSummary strong").textContent();
const initialDateTabs = await page.locator("#dateStrip button").count();
await page.locator("#resetRange").click();
const hiddenAfterReset = await page.locator("#rangeDetail").isHidden();
await page.locator(".calendar-grid .day").filter({ hasText: /^9$/ }).click();
await page.locator(".calendar-grid .day").filter({ hasText: /^13$/ }).click();
const inRangeDays = await page.locator(".calendar-grid .in-range").count();
const dateTabs = await page.locator("#dateStrip button").count();
await page.locator('[data-period="evening"]').click();
await page.locator("#applyRange").click();
const completedTabs = await page.locator("#dateStrip button.completed").count();
await page.locator("#aiToggle").click();
const aiPanelVisible = await page.locator("#aiPanel").isVisible();
await page.screenshot({ path: "screenshots/meetpick-range-flow.png", fullPage: true });

await page.locator("#availabilityNext").click();
await page.getByRole("heading", { name: "모임 준비가 끝났어요!" }).waitFor();
const reviewSchedule = await page.locator("#reviewSchedule").textContent();
const dimensions = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));

console.log(JSON.stringify({ initialRangeText, initialDateTabs, hiddenAfterReset, inRangeDays, dateTabs, completedTabs, aiPanelVisible, reviewSchedule, dimensions, problems }, null, 2));
await browser.close();
if (initialDateTabs !== 5 || !hiddenAfterReset || inRangeDays !== 3 || dateTabs !== 5 || completedTabs !== 5 || !aiPanelVisible || dimensions.scrollWidth !== dimensions.clientWidth || problems.length) process.exitCode = 1;
