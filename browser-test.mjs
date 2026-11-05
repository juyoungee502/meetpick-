import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const problems = [];
page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
page.on("console", (message) => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });

await page.goto("http://127.0.0.1:4311", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: /모임 시간/ }).waitFor();
const heroLoaded = await page.locator(".hero-art img").evaluate((img) => img.complete && img.naturalWidth > 0);
await page.screenshot({ path: "screenshots/meetpick-home-v2.png", fullPage: true });

await page.getByRole("button", { name: "모임 만들기" }).click();
await page.getByRole("heading", { name: "어떤 모임인가요?" }).waitFor();
const initiallyDisabled = await page.locator("#detailsNext").isDisabled();
await page.locator("#meetingName").fill("토이프로젝트 회의");
await page.locator("#participantCount").fill("6");
const enabledAfterInput = await page.locator("#detailsNext").isEnabled();
await page.locator("#detailsNext").click();

await page.getByRole("heading", { name: "언제 만날까요?" }).waitFor();
await page.getByRole("button", { name: "15일 3시부터 2시간" }).click();
await page.locator("#exactTimePanel").waitFor({ state: "visible" });
const exactSlots = await page.locator(".time-grid button.selected").count();
await page.screenshot({ path: "screenshots/meetpick-availability-v2.png", fullPage: true });

await page.locator("#availabilityNext").click();
await page.getByRole("heading", { name: "모임 준비가 끝났어요!" }).waitFor();
const outsideIntegrationText = await page.getByText("외부 서비스 연결 없이").isVisible();
await page.locator("#createMeeting").click();
await page.getByRole("heading", { name: "모임이 만들어졌어요" }).waitFor();

const dimensions = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
console.log(JSON.stringify({ title: await page.title(), heroLoaded, initiallyDisabled, enabledAfterInput, exactSlots, outsideIntegrationText, dimensions, problems }, null, 2));
await browser.close();
if (!heroLoaded || !initiallyDisabled || !enabledAfterInput || exactSlots !== 4 || !outsideIntegrationText || dimensions.scrollWidth !== dimensions.clientWidth || problems.length) process.exitCode = 1;
