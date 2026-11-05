import parser from "./dist/availability-parser.js";

// Independent exploratory prompts: inspection only; they do not define the parser's supported grammar.
const context = { year: 2026, month: 10, rangeStart: 2, rangeEnd: 25 };
const examples = [
  "5일은 밤 9시 이후 불가능",
  "평일 저녁은 안돼",
  "5일 오후 3시 이후 가능",
  "5일 오전 10시부터 오후 3시까지",
  "3일과 5일 밤 10시 가능",
  "3일 또는 5일 저녁 가능",
  "11월 31일 저녁 가능",
  "5일 밤 9시 이후 말고 6일 저녁 가능",
  "금요일 저녁은 안되고 주말만 가능",
  "5일은 밤 9시, 8일은 오전 8시 가능",
];
for (const input of examples) {
  const result = parser.parseAvailability(input, context);
  process.stdout.write(`${JSON.stringify({ input, result })}\n`);
}
