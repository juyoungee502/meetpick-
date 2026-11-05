import parser from "./dist/availability-parser.js";

// Hand-written holdout: candidate period 2026-11-02 through 2026-11-25, inclusive.
// A bare 12-hour clock is ambiguous; no extrapolation to another day is assumed.
const context = { year: 2026, month: 10, rangeStart: 2, rangeEnd: 25 };
const cases = [];
const entry = (day, periods, startTime = null) => ({ day, periods, startTime });
const add = (category, input, expected = null) => cases.push({ category, input, expected });

add("날짜와 시간", "6일에는 밤 8시 이후에 가능해", [entry(6, ["evening"], "20:00")]);
add("날짜와 시간", "6일 밤8시부터 돼요", [entry(6, ["evening"], "20:00")]);
add("날짜와 시간", "6일 20시부터 가능", [entry(6, ["evening"], "20:00")]);
add("날짜와 시간", "6일엔 저녁 시간 돼", [entry(6, ["evening"])]);
add("날짜와 시간", "9일엔 오후 3시부터 쭉 돼", [entry(9, ["afternoon", "evening"], "15:00")]);
add("날짜와 시간", "9일 오후 3시 이후 가능", [entry(9, ["afternoon", "evening"], "15:00")]);
add("날짜와 시간", "9일 오전 10시부터 계속 가능", [entry(9, ["morning", "afternoon", "evening"], "10:00")]);
add("날짜와 시간", "9일 18시 이후 가능", [entry(9, ["evening"], "18:00")]);
add("날짜와 시간", "6일 밤 11시 이후 가능", [entry(6, ["evening"], "23:00")]);
add("날짜와 시간", "6일 오후 6시 이후 가능", [entry(6, ["evening"], "18:00")]);

add("날짜 목록", "3,5,9일 밤 10시 이후 돼", [3, 5, 9].map((day) => entry(day, ["evening"], "22:00")));
add("날짜 목록", "3일과 5일 밤 10시 이후 돼", [3, 5].map((day) => entry(day, ["evening"], "22:00")));
add("날짜 목록", "3일이랑 5일 저녁 가능", [3, 5].map((day) => entry(day, ["evening"])));
add("날짜 목록", "3일 5일 저녁 가능", [3, 5].map((day) => entry(day, ["evening"])));
add("날짜 목록", "3일, 5일, 9일 밤 9시 이후", [3, 5, 9].map((day) => entry(day, ["evening"], "21:00")));
add("날짜 목록", "3일이나 5일 중 하루 저녁", null);
add("날짜 목록", "3, 5, 9일 저녁 돼", [3, 5, 9].map((day) => entry(day, ["evening"])));
add("날짜 목록", "3일부터 5일까지 저녁", [3, 4, 5].map((day) => entry(day, ["evening"])));
add("날짜 목록", "3~5일 저녁 가능", [3, 4, 5].map((day) => entry(day, ["evening"])));
add("날짜 목록", "3일부터 5일 저녁에 가능", [3, 4, 5].map((day) => entry(day, ["evening"])));

add("복합 조건", "6일에는 밤8시이후에 가능하고 9일에는 오후3시부터 쭉되고 10일엔 3시부터 4시까지밖에 안돼요", null);
add("복합 조건", "6일은 밤 8시 이후, 9일은 밤 9시 이후", [entry(6, ["evening"], "20:00"), entry(9, ["evening"], "21:00")]);
add("복합 조건", "6일 저녁, 9일 오전 가능", [entry(6, ["evening"]), entry(9, ["morning"])]);
add("복합 조건", "6일 밤 8시, 9일 밤 10시", [entry(6, ["evening"], "20:00"), entry(9, ["evening"], "22:00")]);
add("복합 조건", "6일에는 밤 8시부터 되고 9일은 3시부터 돼", null);
add("복합 조건", "6일은 오후 3시 이후, 9일은 밤 9시 이후", [entry(6, ["afternoon", "evening"], "15:00"), entry(9, ["evening"], "21:00")]);
add("복합 조건", "6일 밤 9시 되고 9일엔 오전 10시", [entry(6, ["evening"], "21:00"), entry(9, ["morning"], "10:00")]);
add("복합 조건", "6일 저녁하고 9일 저녁 다 돼", [entry(6, ["evening"]), entry(9, ["evening"])]);

add("종료·길이", "10일엔 3시부터 4시까지밖에 안돼요", null);
add("종료·길이", "10일 오후 3시부터 오후 4시까지만 가능", null);
add("종료·길이", "10일 밤 8시부터 밤 10시까지", null);
add("종료·길이", "10일은 오후 3시에서 5시까지 돼", null);
add("종료·길이", "10일 오후 3시부터 2시간 가능", null);
add("종료·길이", "10일은 저녁 8시 전까지 가능", null);
add("종료·길이", "10일은 18:00~20:00 가능", null);
add("종료·길이", "10일 오후 3시 30분부터 가능", null);
add("종료·길이", "10일 저녁 8시 반부터 가능", null);

add("부정·예외", "6일은 밤 8시 이후 안돼", null);
add("부정·예외", "6일은 밤 8시 이후 불가능", null);
add("부정·예외", "6일 밤 8시 이후 안됨", null);
add("부정·예외", "6일 저녁은 못 가", null);
add("부정·예외", "6일 저녁은 시간이 없어", null);
add("부정·예외", "6일 저녁은 안 되고 9일 저녁은 돼", null);
add("부정·예외", "6일 밤 9시 이후 말고 9일 저녁 가능", null);
add("부정·예외", "6일 빼고 5~7일 저녁 가능", [5, 7].map((day) => entry(day, ["evening"])));
add("부정·예외", "주말 빼고 평일 저녁", null);
add("부정·예외", "6일은 저녁 아니고 오전 가능", null);

add("애매·상대 날짜", "10일 3시부터 가능", null);
add("애매·상대 날짜", "10일 12시 이후", null);
add("애매·상대 날짜", "다음 주 화요일 저녁 가능", null);
add("애매·상대 날짜", "내일 밤 9시 이후 가능", null);
add("애매·상대 날짜", "이번 주 주말 저녁 돼", null);
add("애매·상대 날짜", "11월 31일 저녁 가능", null);
add("애매·상대 날짜", "12월 6일 밤 8시", null);
add("애매·상대 날짜", "6일 밤 8시 또는 9일 밤 8시", null);

const weekend = [7, 8, 14, 15, 21, 22];
const weekdays = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20, 23, 24, 25];
add("요일·반복", "주말은 밤 9시 이후 가능", weekend.map((day) => entry(day, ["evening"], "21:00")));
add("요일·반복", "평일 저녁은 다 가능", weekdays.map((day) => entry(day, ["evening"])));
add("요일·반복", "월요일 밤 9시 이후", [2, 9, 16, 23].map((day) => entry(day, ["evening"], "21:00")));
add("요일·반복", "매주 월수금 저녁 가능", null);
add("요일·반복", "토요일 일요일 저녁 돼", [...weekend].sort((a, b) => a - b).map((day) => entry(day, ["evening"])));
add("요일·반복", "평일은 저녁, 주말은 오전", [...weekdays.map((day) => entry(day, ["evening"])), ...weekend.map((day) => entry(day, ["morning"]))]);
add("요일·반복", "둘째 주 주말 저녁", null);
add("요일·반복", "공휴일은 저녁 가능", null);

add("구어체·오타", "6일 밤 8시 이후 가능해요!", [entry(6, ["evening"], "20:00")]);
add("구어체·오타", "6일 밤 8시 이후 ㄱㄴ", [entry(6, ["evening"], "20:00")]);
add("구어체·오타", "6일은 밤 8시 이후 괜춘", [entry(6, ["evening"], "20:00")]);
add("구어체·오타", "6일 밤8시 이 후 가능", [entry(6, ["evening"], "20:00")]);
add("구어체·오타", "6일 저녁 8시 이훟 가능", [entry(6, ["evening"], "20:00")]);
add("구어체·오타", "6일 저녁은 절대 안돼요", null);
add("구어체·오타", "6일 점심 이후 가능", null);
add("구어체·오타", "6일 퇴근하고 가능", null);

function flatten(schedules) {
  const map = new Map();
  for (const item of schedules) for (const day of item.days) {
    const existing = map.get(day);
    if (existing) return null; // Multiple intervals on one day require a richer representation.
    map.set(day, { day, periods: [...item.periods].sort(), startTime: item.startTime });
  }
  return [...map.values()].sort((a, b) => a.day - b.day);
}
function canonical(expected) {
  return expected.map((item) => ({ ...item, periods: [...item.periods].sort() })).sort((a, b) => a.day - b.day);
}

const counts = { exact: 0, safely_declined: 0, incorrect_applied: 0 };
const byCategory = {};
const failures = [];
for (const item of cases) {
  const result = parser.parseAvailability(item.input, context);
  let outcome;
  if (result.status !== "applied") outcome = "safely_declined";
  else if (item.expected && JSON.stringify(flatten(result.schedules)) === JSON.stringify(canonical(item.expected))) outcome = "exact";
  else outcome = "incorrect_applied";
  counts[outcome]++;
  byCategory[item.category] ??= { exact: 0, safely_declined: 0, incorrect_applied: 0 };
  byCategory[item.category][outcome]++;
  if (outcome !== "exact") failures.push({ input: item.input, outcome, expected: item.expected, result });
}
process.stdout.write(`${JSON.stringify({ context, total: cases.length, counts, byCategory, failures }, null, 2)}\n`);
