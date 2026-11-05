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
  const {meeting,hostToken} = await store.createMeeting({name:'테스트 모임',participantLimit:2,year:2026,month:10,rangeStart:2,rangeEnd:8,hostAvailability:{5:{periods:['afternoon'],startTime:'15:00',endTime:'16:30'}}});
  await store.submitAvailability(meeting.code,{availability:{5:{periods:['afternoon'],startTime:'15:30',endTime:'17:00'}}});
  const context = await browser.newContext({viewport:{width:390,height:844}});
  await context.addInitScript(({code,token}) => { localStorage.setItem('meetpick:last-host',code); localStorage.setItem(`meetpick:host:${code}`,token); }, {code:meeting.code,token:hostToken});
  const host = await context.newPage();
  await host.goto(origin);
  await host.locator('#resumeHost').click();
  await host.getByRole('heading', {name:'친구별 가능 일정'}).waitFor();
  assert.equal(await host.locator('.person-chip').count(), 2);
  assert.match(await host.locator('#schedule-person-0').innerText(), /15:00–16:30/);
  assert.match(await host.locator('#schedule-person-1').innerText(), /15:30–17:00/);
  assert.match(await host.locator('.slot-people').first().innerText(), /주최자, 참여자 1/);
  await host.getByText('이 시간 선택').click();
  await host.locator('#finalStart').selectOption('15:30');
  await host.locator('#finalEnd').selectOption('16:30');
  host.once('dialog', (dialog) => dialog.accept());
  await host.locator('#finalizeMeeting').click();
  await host.getByRole('heading',{name:'드디어 만나요!'}).waitFor();
  assert.equal(await host.locator('#finalTime').textContent(), '15:30 – 16:30');
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`${origin}/join/${meeting.code}`);
  await guest.getByRole('heading',{name:'드디어 만나요!'}).waitFor();
  assert.equal(await guest.locator('#finalTime').textContent(), '15:30 – 16:30');
  await guestContext.close();
  await context.close();
  console.log('Browser: host finalization and participant shared result passed');
} finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
