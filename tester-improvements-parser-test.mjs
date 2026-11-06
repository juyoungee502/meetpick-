import test from 'node:test';
import assert from 'node:assert/strict';
import parser from './dist/availability-parser.js';
const context={year:2026,month:10,rangeStart:2,rangeEnd:25};
test('explicit date lists and adjacent weekdays share their stated time',()=>{
  for(const input of ['3일과 5일 밤 10시 이후 돼','3일이랑 5일 밤 10시 이후 돼','3일, 5일 밤 10시 이후 돼','3일 5일 밤 10시 이후 돼']) {
    const result=parser.parseAvailability(input,context);
    assert.equal(result.status,'applied',input);
    assert.deepEqual(result.schedules.flatMap(s=>s.days),[3,5]);
    assert.equal(result.schedules[0].startTime,'22:00');
  }
  const weekends=parser.parseAvailability('토요일 일요일 저녁 돼',context);
  assert.deepEqual(weekends.schedules.flatMap(s=>s.days),[7,14,21,8,15,22]);
  assert.notEqual(parser.parseAvailability('3일이나 5일 중 하루 저녁',context).status,'applied');
  const separate=parser.parseAvailability('6일은 밤 8시 이후, 9일은 밤 9시 이후',context);
  assert.deepEqual(separate.schedules.map(s=>[s.days[0],s.startTime]),[[6,'20:00'],[9,'21:00']]);
});
