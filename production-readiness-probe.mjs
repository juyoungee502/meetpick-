// Read-only synthetic production probe; this code does not create meetings.
import { performance } from 'node:perf_hooks';
const origin='https://meetpick-v2.vercel.app';
const durations=[], statuses={};
const started=performance.now();
for (let batch=0; batch<10; batch++) {
  await Promise.all(Array.from({length:10},async (_,i)=>{
    const begin=performance.now();
    try {
      const response=await fetch(`${origin}/api/meetings/READINESSCHECK${batch}${i}`,{signal:AbortSignal.timeout(15000)});
      statuses[response.status]=(statuses[response.status]||0)+1;
      await response.arrayBuffer();
    } catch { statuses.network_error=(statuses.network_error||0)+1; }
    durations.push(performance.now()-begin);
  }));
}
durations.sort((a,b)=>a-b);
const quantile=(p)=>Math.round(durations[Math.floor((durations.length-1)*p)]);
console.log(JSON.stringify({scenario:'100 read-only requests for non-existent meetings, concurrency 10',statuses,elapsed_ms:Math.round(performance.now()-started),request_ms:{p50:quantile(.5),p95:quantile(.95),max:quantile(1)}},null,2));
