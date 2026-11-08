import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createProductionServer } from './production-server.mjs';
import { MeetingsStore } from './server/meetings-store.mjs';

const store=new MeetingsStore(), server=createProductionServer(store);
for (;;) {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  if (![4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080].includes(server.address().port)) break;
  await new Promise(resolve=>server.close(resolve));
}
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const {meeting}=await store.createMeeting({name:'입력 방법 테스트',participantLimit:2,year:2026,month:10,rangeStart:7,rangeEnd:30,hostAvailability:{7:{periods:['evening']}}});
  const context=await browser.newContext({viewport:{width:390,height:844}}), page=await context.newPage();
  await page.goto(`${origin}/join/${meeting.code}`);
  await page.locator('#invitationRespond').click();
  assert.equal(await page.locator('#modeNatural').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#naturalModePanel').isVisible(),true);
  assert.equal(await page.locator('#manualModePanel').isVisible(),false);
  assert.equal(await page.locator('#submitAvailability').isVisible(),false);
  if (process.env.MEETPICK_SCREENSHOTS) await page.screenshot({path:'outputs/input-natural.png',fullPage:true});
  await page.locator('#participantNaturalInput').fill('7일과 9일 밤 9시 이후 가능');
  await page.locator('#participantParseButton').click();
  await page.locator('#confirmNaturalInput').waitFor();
  assert.equal(await page.locator('#participantCalendar .has-input').count(),0);
  await page.locator('#modeManual').click();
  assert.equal(await page.locator('#participantCalendar .has-input').count(),0);
  await page.locator('#modeNatural').click();
  await page.locator('#participantParseButton').click();
  await page.locator('#confirmNaturalInput').click();
  assert.equal(await page.locator('#modeManual').getAttribute('aria-pressed'),'true');
  if (process.env.MEETPICK_SCREENSHOTS) await page.screenshot({path:'outputs/input-manual.png',fullPage:true});
  assert.equal(await page.locator('#participantCalendar .has-input').count(),2);
  assert.match(await page.locator('#manualSelectionSummary').innerText(),/2개 날짜 선택됨/);
  await page.locator('#participantCalendar .day[aria-label^="11월 8일"]').click();
  await page.locator('[data-participant-period="evening"]').click();
  await page.locator('#modeNatural').click(); await page.locator('#modeManual').click();
  assert.equal(await page.locator('#participantCalendar .has-input').count(),3);
  assert.equal(await page.locator('.exact-time-picker').getAttribute('open'),null);
  await page.locator('.exact-time-picker summary').click();
  await page.locator('#exactStart').fill('20:00'); await page.locator('#exactEnd').fill('22:00');
  await page.locator('#applyExactTime').click();
  assert.match(await page.locator('#exactAiNote').innerText(),/20:00–22:00/);
  await page.locator('#submitAvailability').click();
  await page.getByRole('heading',{name:'가능한 시간을 전했어요!'}).waitFor();
  await page.locator('#editGuest').click();
  assert.equal(await page.locator('#modeManual').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#participantCalendar .has-input').count(),3);
  await context.close();
  console.log('Input modes: separate views, confirmation, switching, manual edits, and saved choices passed');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
