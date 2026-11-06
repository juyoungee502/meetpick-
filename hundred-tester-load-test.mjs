// Synthetic test: all requests run against an isolated, in-memory local server.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createProductionServer } from './production-server.mjs';
import { MeetingsStore } from './server/meetings-store.mjs';
const server = createProductionServer(new MeetingsStore());
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const times = [];
async function request(path, {method='GET',body,headers={}}={}) {
  const start=performance.now();
  const response = await fetch(origin + path,{method,headers:{'content-type':'application/json',...headers},body:body && JSON.stringify(body)});
  const data = await response.json();
  times.push(performance.now()-start);
  return {status:response.status,data};
}
const availability={5:{periods:['afternoon'],startTime:'15:00',endTime:'17:00'}};
try {
  const start=performance.now();
  const created=await Promise.all(Array.from({length:20},(_,i)=>request('/api/meetings',{method:'POST',body:{name:`테스트 모임 ${i}`,participantLimit:5,year:2026,month:10,rangeStart:2,rangeEnd:8,hostAvailability:availability}})));
  assert.ok(created.every(r=>r.status===201));
  const guests=await Promise.all(created.flatMap(({data})=>Array.from({length:4},()=>request(`/api/meetings/${data.meeting.code}/availability`,{method:'POST',body:{availability}}))));
  assert.ok(guests.every(r=>r.status===201));
  const results=await Promise.all(created.map(({data})=>request(`/api/meetings/${data.meeting.code}/results`,{headers:{'x-meetpick-host-token':data.hostToken}})));
  assert.ok(results.every(r=>r.status===200 && r.data.totalResponses===5 && r.data.bestSlots[0].count===5));
  const finalized=await Promise.all(created.map(({data})=>request(`/api/meetings/${data.meeting.code}/final`,{method:'POST',headers:{'x-meetpick-host-token':data.hostToken},body:{day:5,startTime:'15:00',endTime:'16:00'}})));
  assert.ok(finalized.every(r=>r.status===200 && r.data.finalization.startTime==='15:00'));
  const readFinal=await Promise.all(created.flatMap(({data})=>Array.from({length:5},()=>request(`/api/meetings/${data.meeting.code}/final`))));
  assert.ok(readFinal.every(r=>r.status===200 && r.data.finalization.endTime==='16:00'));
  const ranked=[...times].sort((a,b)=>a-b);
  const p=(n)=>Math.round(ranked[Math.floor((ranked.length-1)*n)]);
  console.log(JSON.stringify({scenario:'20 meetings, 100 simulated participants, local in-memory server',requests:times.length,failures:0,elapsed_ms:Math.round(performance.now()-start),request_ms:{p50:p(.5),p95:p(.95),max:p(1)}},null,2));
  const full=await request('/api/meetings',{method:'POST',body:{name:'동시 인원 테스트',participantLimit:30,year:2026,month:10,rangeStart:2,rangeEnd:8,hostAvailability:availability}});
  const race=await Promise.all(Array.from({length:35},()=>request(`/api/meetings/${full.data.meeting.code}/availability`,{method:'POST',body:{availability}})));
  assert.equal(race.filter(r=>r.status===201).length,29);
  assert.equal(race.filter(r=>r.status===409).length,6);
  console.log('Capacity race: 29 accepted, 6 rejected, 30 including host');
} finally { await new Promise(resolve=>server.close(resolve)); }
