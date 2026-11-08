import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(process.env.MEETPICK_TEST_URL || "http://127.0.0.1:4311", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "모임 만들기" }).click();
  await page.getByRole("button", { name: "친구들과 저녁 약속" }).click();
  await page.locator("#detailsNext").click();
  await page.locator("#availabilityNext").click();
  await page.locator("#participantNaturalInput").fill("6일 하루 종일 가능");
  await page.locator("#participantParseButton").click();
  await page.getByText("하루 종일 다 돼요!", { exact: true }).waitFor();
  await page.getByText("오전 6시부터 자정까지", { exact: true }).waitFor();
  await page.locator("#confirmNaturalInput").click();
  const daySix = page.locator('#participantCalendar .day[aria-label^="11월 6일"]');
  assert.match(await daySix.getAttribute("aria-label"), /하루 종일 가능/);
  assert.equal(await daySix.locator(".all-day-mark").textContent(), "다 돼요!");
  assert.equal(await page.locator("#participantDayStatus").textContent(), "다 돼요!");

  await page.locator("#participantNaturalInput").fill("7일 아침 10시 이후 가능");
  await page.locator("#participantParseButton").click();
  assert.equal(await page.getByText("하루 종일 다 돼요!", { exact: true }).count(), 0);
  await page.locator("#confirmNaturalInput").click();
  const daySeven = page.locator('#participantCalendar .day[aria-label^="11월 7일"]');
  assert.equal(await daySeven.locator(".all-day-mark").count(), 0);
  assert.notEqual(await page.locator("#participantDayStatus").textContent(), "다 돼요!");

  await page.locator('#participantCalendar .day[aria-label^="11월 8일"]').click();
  for (const period of ["morning", "afternoon", "evening"]) await page.locator(`[data-participant-period="${period}"]`).click();
  assert.equal(await page.locator("#participantDayStatus").textContent(), "다 돼요!");
  console.log("All-day preview, calendar and manual selection passed; partial-day remains distinct.");
} finally {
  await browser.close();
}
