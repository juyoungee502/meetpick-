import { chromium } from "playwright-core";
import assert from "node:assert/strict";

if (!process.argv.includes("--create-test-meeting")) throw new Error("This test creates a labelled meeting. Pass --create-test-meeting to run it.");
const base = "https://meetpick-v2.vercel.app";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const host = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await host.goto(base, { waitUntil: "networkidle" });
  await host.getByRole("button", { name: "모임 만들기" }).click();
  await host.locator("#meetingName").fill("배포 연결 점검");
  await host.locator("#detailsNext").click();
  await host.locator("#availabilityNext").click();
  await host.locator('#participantCalendar .day[aria-label^="11월 5일"]').click();
  await host.locator('[data-participant-period="evening"]').click();
  await host.locator("#submitAvailability").click();
  await host.locator("#createMeeting").click();
  await host.getByRole("heading", { name: "모임이 만들어졌어요!" }).waitFor({ timeout: 30000 });
  const linkText = await host.locator("#meetingLink").textContent();
  assert.match(linkText, /^meetpick-v2\.vercel\.app\/join\/[A-F0-9]{16}$/);
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await guest.goto(`https://${linkText}`, { waitUntil: "networkidle" });
  await guest.getByRole("heading", { name: "언제 시간 괜찮아요?" }).waitFor();
  await guest.locator('#participantCalendar .day[aria-label^="11월 5일"]').click();
  await guest.locator('[data-participant-period="evening"]').click();
  await guest.locator("#submitAvailability").click();
  await guest.getByText("주최자에게 가능 시간을 전달했어요.").waitFor({ timeout: 30000 });
  await host.locator("#viewResults").click();
  await host.getByText("2명", { exact: true }).first().waitFor({ timeout: 30000 });
  const best = await host.locator("#bestSlotsList").innerText();
  assert.match(best, /2\/2/);
  console.log(JSON.stringify({ publicUrl: base, createdTestMeetingCode: linkText.split("/").pop(), guestSubmission: "ok", hostResults: "2/2" }, null, 2));
} finally {
  await browser.close();
}
