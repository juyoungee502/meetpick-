import test from "node:test";
import assert from "node:assert/strict";
import parser from "./dist/availability-parser.js";

const context = { year: 2026, month: 10, rangeStart: 2, rangeEnd: 25 };
const allDays = Array.from({ length: 24 }, (_, index) => index + 2);
const weekdayIndex = { 일요일: 0, 월요일: 1, 화요일: 2, 수요일: 3, 목요일: 4, 금요일: 5, 토요일: 6 };
const cases = [];

function add(input, expected, category) {
  cases.push({ input, expected, category });
}

function schedule(days, periods, startTime = null, endTime = null) {
  return { days, periods, startTime, endTime };
}

function expectedDays(selector) {
  if (["매일", "모두", "전부"].includes(selector)) return allDays;
  if (selector === "평일") return allDays.filter((day) => ![0, 6].includes(new Date(2026, 10, day).getDay()));
  if (selector === "주말") return allDays.filter((day) => [0, 6].includes(new Date(2026, 10, day).getDay()));
  return allDays.filter((day) => new Date(2026, 10, day).getDay() === weekdayIndex[selector]);
}

const dateSets = [
  { text: "3,5,9,11일에는", days: [3, 5, 9, 11] },
  { text: "2, 4, 6일은", days: [2, 4, 6] },
  { text: "8，12，20일엔", days: [8, 12, 20] },
  { text: "7,14,21일에", days: [7, 14, 21] },
  { text: "10,18,25일", days: [10, 18, 25] },
];
const timeForms = [
  { text: "밤 10시 이후 가능", periods: ["evening"], start: "22:00" },
  { text: "저녁 9시부터 가능", periods: ["evening"], start: "21:00" },
  { text: "오후 3시 이후 돼", periods: ["afternoon", "evening"], start: "15:00" },
  { text: "아침 10시 이후 가능해", periods: ["morning", "afternoon", "evening"], start: "10:00" },
  { text: "오전 9시부터 돼", periods: ["morning", "afternoon", "evening"], start: "09:00" },
  { text: "22시 이후 가능", periods: ["evening"], start: "22:00" },
  { text: "저녁은 다 가능", periods: ["evening"], start: null },
  { text: "오전 가능", periods: ["morning"], start: null },
];

for (const dates of dateSets) {
  for (const time of timeForms) {
    add(`${dates.text} ${time.text}`, { status: "applied", schedules: [schedule(dates.days, time.periods, time.start)] }, "explicit_dates");
  }
}

const selectors = ["평일", "주말", "매일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"];
const groupTimes = [
  { text: "밤 9시 이후", periods: ["evening"], start: "21:00" },
  { text: "오후 2시부터", periods: ["afternoon", "evening"], start: "14:00" },
  { text: "아침 8시 이후", periods: ["morning", "afternoon", "evening"], start: "08:00" },
  { text: "저녁 가능", periods: ["evening"], start: null },
  { text: "오전 가능해", periods: ["morning"], start: null },
];

for (const selector of selectors) {
  for (const time of groupTimes) {
    add(`${selector}엔 ${time.text}`, { status: "applied", schedules: [schedule(expectedDays(selector), time.periods, time.start)] }, "groups");
  }
}

const rangeCases = [
  ["5~8일은 오후 3시 이후", [5, 6, 7, 8], ["afternoon", "evening"], "15:00"],
  ["5일부터 8일까지 밤 9시 이후", [5, 6, 7, 8], ["evening"], "21:00"],
  ["2-4일 오전 가능", [2, 3, 4], ["morning"], null],
  ["22일부터 25일까지 저녁 가능", [22, 23, 24, 25], ["evening"], null],
  ["9–13일 아침 10시 이후", [9, 10, 11, 12, 13], ["morning", "afternoon", "evening"], "10:00"],
  ["14~16일 22시 이후", [14, 15, 16], ["evening"], "22:00"],
  ["3일부터 3일까지 오후 1시", [3], ["afternoon"], "13:00"],
  ["18-20일 저녁 8시", [18, 19, 20], ["evening"], "20:00"],
  ["6~10일 오전 7시", [6, 7, 8, 9, 10], ["morning"], "07:00"],
  ["2일부터 25일까지 저녁", allDays, ["evening"], null],
];
for (const [input, days, periods, start] of rangeCases) {
  add(input, { status: "applied", schedules: [schedule(days, periods, start)] }, "date_ranges");
}

const multiCases = [
  ["5,6,7일은 밤 9시 이후엔 가능하고 8일엔 밤 8시 이후 가능", [schedule([5, 6, 7], ["evening"], "21:00"), schedule([8], ["evening"], "20:00")]],
  ["3일은 아침 9시, 4일은 밤 10시", [schedule([3], ["morning"], "09:00"), schedule([4], ["evening"], "22:00")]],
  ["평일은 오후 3시, 주말은 밤 9시", [schedule(expectedDays("평일"), ["afternoon"], "15:00"), schedule(expectedDays("주말"), ["evening"], "21:00")]],
  ["2,4일은 오전 가능하고 6,8일은 저녁 가능", [schedule([2, 4], ["morning"]), schedule([6, 8], ["evening"])]],
  ["10일 밤 8시, 11일 밤 9시, 12일 밤 10시", [schedule([10], ["evening"], "20:00"), schedule([11], ["evening"], "21:00"), schedule([12], ["evening"], "22:00")]],
  ["월요일은 아침 10시, 금요일은 저녁 7시", [schedule(expectedDays("월요일"), ["morning"], "10:00"), schedule(expectedDays("금요일"), ["evening"], "19:00")]],
  ["3~5일은 오후 2시, 9,11일은 밤 9시", [schedule([3, 4, 5], ["afternoon"], "14:00"), schedule([9, 11], ["evening"], "21:00")]],
  ["7일 오전, 8일 오후, 9일 저녁", [schedule([7], ["morning"]), schedule([8], ["afternoon"]), schedule([9], ["evening"])]],
];
for (const [input, schedules] of multiCases) add(input, { status: "applied", schedules }, "multiple_clauses");

const exclusionCases = [
  ["5일 빼고 평일 저녁", expectedDays("평일").filter((day) => day !== 5), ["evening"], null],
  ["7일 제외하고 주말 밤 9시", expectedDays("주말").filter((day) => day !== 7), ["evening"], "21:00"],
  ["2,3일 말고 매일 오전", allDays.filter((day) => ![2, 3].includes(day)), ["morning"], null],
  ["9,10일 제외하고 평일 오후 2시", expectedDays("평일").filter((day) => ![9, 10].includes(day)), ["afternoon"], "14:00"],
  ["14일 빼고 주말 저녁", expectedDays("주말").filter((day) => day !== 14), ["evening"], null],
];
add("5일 밤 9시부터 11시까지", { status: "applied", schedules: [schedule([5], ["evening"], "21:00", "23:00")] }, "bounded_time");
for (const [input, days, periods, start] of exclusionCases) {
  add(input, { status: "applied", schedules: [schedule(days, periods, start)] }, "exclusions");
}

[
  "3일 10시 이후", "평일엔 8시 이후", "주말 9시부터", "5~8일 7시 이후", "월요일 11시 가능",
  "2,4,6일 10시", "매일 6시 이후", "금요일 12시", "7일엔 9시", "10,11일 8시 가능",
  "5,6,7일은 밤 9시 이후엔 가능하고 8일엔 8시 이후 가능",
].forEach((input) => add(input, { status: "clarify" }, "clarification"));

[
  "", "3일 25시 이후", "3일 가능", "3일 오전 밤 가능", "30일 밤 9시", "다음 주 화요일 밤 9시",
  "내일 저녁 가능", "12월 3일 밤 9시", "주말 빼고 밤 9시", "5일부터 8일까지",
  "5일 밤 9시까지", "5일 밤 9시 반", "5일 밤 9시 불가",
  "5일 밤 9시 이후 말고 6일 저녁 가능",
  "5일 밤 9시부터 11시까지, 6일 밤 9시까지",
].forEach((input) => add(input, { status: "unsupported" }, "safe_rejection"));

function canonicalSchedules(result) {
  return (result.schedules || []).map(({ days, periods, startTime, endTime }) => ({ days, periods, startTime, endTime }));
}

test(`MeetPick parser golden dataset (${cases.length} cases)`, () => {
  const failures = [];
  const categoryTotals = {};
  const categoryPasses = {};

  for (const item of cases) {
    categoryTotals[item.category] = (categoryTotals[item.category] || 0) + 1;
    const actual = parser.parseAvailability(item.input, context);
    let passed = actual.status === item.expected.status;
    if (passed && actual.status === "applied") {
      try {
        assert.deepEqual(canonicalSchedules(actual), item.expected.schedules);
      } catch {
        passed = false;
      }
    }
    if (passed) categoryPasses[item.category] = (categoryPasses[item.category] || 0) + 1;
    else failures.push({ input: item.input, expected: item.expected, actual });
  }

  const passed = cases.length - failures.length;
  const accuracy = Number(((passed / cases.length) * 100).toFixed(1));
  const categories = Object.fromEntries(Object.keys(categoryTotals).map((name) => [name, `${categoryPasses[name] || 0}/${categoryTotals[name]}`]));
  console.log(JSON.stringify({ engine: "rules-v1", total: cases.length, passed, accuracy, categories }, null, 2));
  assert.deepEqual(failures, []);
});
