import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createProductionServer } from './production-server.mjs';
import { MeetingsStore } from './server/meetings-store.mjs';
const store = new MeetingsStore();
const server = createProductionServer(store);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel:'chrome', headless:true });
try {
  const { meeting, hostToken } = await store.createMeeting({name:'친구 모임',participantLimit:5,year:2026,month:10,rangeStart:2,rangeEnd:8,hostAvailability:{5:{periods:['morning','afternoon','evening']}}});
  await store.submitAvailability(meeting.code,{availability:{5:{periods:['evening'],startTime:'21:00',endTime:'23:00'},6:{periods:['afternoon'],startTime:'15:00',endTime:'16:00'}}});
  await store.submitAvailability(meeting.code,{availability:{5:{periods:['evening'],startTime:'22:00',endTime:'24:00'}}});
  const context = await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(({code,token}) => {localStorage.setItem('meetpick:last-host',code);localStorage.setItem(`meetpick:host:${code}`,token);}, {code:meeting.code,token:hostToken});
  const page = await context.newPage();
  await page.goto(origin);
  await page.locator('#resumeHost').click();
  await page.getByRole('heading',{name:'친구별 가능 일정'}).waitFor();
  assert.equal(await page.locator('.person-chip').count(),5);
  assert.equal(await page.locator('.person-chip.waiting').count(),2);
  assert.match(await page.locator('#schedule-person-0').innerText(), /하루 종일 가능/);
  assert.match(await page.locator('#schedule-person-1').innerText(), /15:00–16:00/);
  assert.match(await page.locator('.slot-people').first().innerText(), /주최자, 참여자 1, 참여자 2/);
  await page.locator('.person-chip').nth(1).click();
  assert.ok(await page.locator('#schedule-person-1').isVisible());
  await context.close();
  console.log('Browser: five people, two waiting, availability and overlap details passed');
} finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
