// Five simulated groups. Uses independent browser contexts and an isolated local database.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createProductionServer } from './production-server.mjs';
import { MeetingsStore } from './server/meetings-store.mjs';

const store=new MeetingsStore(), server=createProductionServer(store);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});
const contexts=[];
async function newPage() {
  const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul'});
  contexts.push(context);
  const page=await context.newPage();
  await page.clock.install({time:new Date('2026-11-06T09:00:00+09:00')});
  return page;
}
async function createHost(name) {
  const page=await newPage(); await page.goto(origin);
  await page.locator('#startButton').click();
  await page.locator('#meetingName').fill(name);
  await page.locator('#participantCount').fill('5');
  await page.locator('#detailsNext').click();
  assert.match(await page.locator('#monthLabel').innerText(),/2026년 11월/);
  await page.locator('#calendar button.day').filter({hasText:/^7$/}).click();
  await page.locator('#calendar button.day').filter({hasText:/^30$/}).click();
  await page.locator('#availabilityNext').click();
  await page.locator('#modeManual').click();
  await page.locator('[data-participant-period="evening"]').click();
  await page.locator('#submitAvailability').click();
  await page.locator('#createMeeting').click();
  await page.getByRole('heading',{name:'모임이 만들어졌어요!'}).waitFor();
  return {page,link:`http://${await page.locator('#meetingLink').innerText()}`};
}
async function participate(link,number,mode='same') {
  const page=await newPage(); await page.goto(link);
  await page.getByRole('button',{name:'초대에 응답하기'}).click();
  await page.getByRole('heading',{name:'언제 시간 괜찮아요?'}).waitFor();
  await page.locator('#participantName').fill(`친구${number}`);
  if(mode==='none') {
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#submitUnavailable').click();
    await page.getByRole('heading',{name:'가능한 시간이 없다고 전했어요'}).waitFor();
  } else if(mode==='natural') {
    await page.locator('#participantNaturalInput').fill('7일과 9일 9시 이후 가능');
    await page.locator('#participantParseButton').click();
    await page.getByRole('button',{name:'밤 9시',exact:true}).click();
    assert.equal(await page.locator('#participantCalendar .has-input').count(),0);
    assert.equal(await page.locator('.natural-preview-row').count(),2);
    await page.locator('#confirmNaturalInput').click();
    assert.equal(await page.locator('#participantCalendar .has-input').count(),2);
    await page.locator('#submitAvailability').click();
    await page.getByRole('heading',{name:'가능한 시간을 전했어요!'}).waitFor();
  } else {
    await page.locator('#modeManual').click();
    if(mode==='different') await page.locator('#participantCalendar .day[aria-label^="11월 8일"]').click();
    await page.locator('[data-participant-period="evening"]').click();
    await page.locator('#submitAvailability').click();
    await page.getByRole('heading',{name:'가능한 시간을 전했어요!'}).waitFor();
  }
  return page;
}
async function results(host,count) {
  await host.page.locator('#viewResults').click();
  await host.page.locator('#resultResponseCount').getByText(`${count}명`,{exact:true}).waitFor();
}
async function finalize(host) {
  await host.page.getByRole('button',{name:'이 시간 선택'}).first().click();
  host.page.once('dialog',dialog=>dialog.accept());
  await host.page.locator('#finalizeMeeting').click();
  await host.page.getByRole('heading',{name:'드디어 만나요!'}).waitFor();
  return host.page.locator('#finalTime').innerText();
}
try {
  {
    const host=await createHost('다섯명 모두 가능');
    const guests=await Promise.all([1,2,3,4].map(i=>participate(host.link,i)));
    await results(host,5);
    assert.match(await host.page.locator('#bestSlotsList').innerText(),/5명 중 5명이 가능/);
    const chosen=await finalize(host);
    await guests[0].locator('#checkFinal').click();
    await guests[0].getByRole('heading',{name:'드디어 만나요!'}).waitFor();
    assert.equal(await guests[0].locator('#finalTime').innerText(),chosen);
    console.log(`1 통과: 5명 응답 및 7일 ${chosen} 확정, 참여자 확인`);
  }
  {
    const host=await createHost('시간이 안 맞는 모임');
    const guests=await Promise.all([1,2,3,4].map(i=>participate(host.link,i,i===4?'different':'same')));
    await results(host,5);
    assert.match(await host.page.locator('#resultStatus').innerText(),/함께 가능한 시간이 없어요/);
    assert.equal(await host.page.getByRole('button',{name:'이 시간 선택'}).count(),0);
    assert.match(await host.page.locator('#participantSchedules').innerText(),/친구4/);
    await guests[3].locator('#editGuest').click();
    await guests[3].locator('#participantCalendar .day[aria-label^="11월 8일"]').click();
    await guests[3].locator('[data-participant-period="evening"]').click();
    await guests[3].locator('#participantCalendar .day[aria-label^="11월 7일"]').click();
    await guests[3].locator('[data-participant-period="evening"]').click();
    await guests[3].locator('#submitAvailability').click();
    await guests[3].getByRole('heading',{name:'가능한 시간을 전했어요!'}).waitFor();
    await host.page.locator('#refreshResults').click();
    await host.page.getByRole('button',{name:'이 시간 선택'}).first().waitFor();
    console.log('2 통과: 처음에는 공통 시간 없어 확정 불가, 친구가 응답 수정 후 확정 가능');
  }
  {
    const host=await createHost('가능한 시간 없는 친구');
    await Promise.all([1,2,3,4].map(i=>participate(host.link,i,i===4?'none':'same')));
    await results(host,5);
    assert.match(await host.page.locator('#participantSchedules').innerText(),/가능한 시간이 없다고 응답/);
    assert.equal(await host.page.getByRole('button',{name:'이 시간 선택'}).count(),0);
    console.log('3 확인: 불가능 응답 표시, 공통 시간이 없어 확정 불가');
  }
  {
    const host=await createHost('한 명 미응답');
    await Promise.all([1,2,3].map(i=>participate(host.link,i)));
    await results(host,4);
    assert.match(await host.page.locator('#resultStatus').innerText(),/1명의 응답을 기다리고/);
    assert.equal(await host.page.getByRole('button',{name:'이 시간 선택'}).count(),0);
    await host.page.locator('#hostLimit').fill('4');
    host.page.once('dialog',dialog=>dialog.accept());
    await host.page.locator('#saveHostLimit').click();
    await host.page.getByRole('button',{name:'이 시간 선택'}).first().waitFor();
    const chosen=await finalize(host);
    const late=await newPage(); await late.goto(host.link);
    await late.getByRole('heading',{name:'드디어 만나요!'}).waitFor();
    assert.equal(await late.locator('#finalTime').innerText(),chosen);
    console.log(`4 통과: 미응답자를 제외하고 4명으로 변경해 ${chosen} 확정; 늦게 온 사람은 확정 화면만 봄`);
  }
  {
    const host=await createHost('자연어 확인 모임');
    await Promise.all([1,2,3,4].map(i=>participate(host.link,i,i===4?'natural':'same')));
    await results(host,5);
    assert.match(await host.page.locator('#bestSlotsList').innerText(),/21:00–24:00/);
    assert.match(await host.page.locator('#participantSchedules').innerText(),/11월 9일/);
    console.log('5 통과: 오전·밤 확인 후 7일과 9일 반영, 7일 21:00–24:00 겹침');
  }
} finally {
  await Promise.all(contexts.map(c=>c.close())); await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
