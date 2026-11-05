const initialAvailability = Object.fromEntries([9, 10, 11, 12, 13].map((day) => [day, new Set(["evening"])]));
const state = {
  year: 2026,
  month: 10,
  rangeStart: 9,
  rangeEnd: 13,
  activeDay: 9,
  availability: initialAvailability,
  exactTimes: {},
};
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];
let toastTimer;

function showScreen(name) {
  $$(".screen").forEach((screen) => screen.classList.toggle("active", screen.dataset.screen === name));
  window.scrollTo({ top: 0, behavior: "instant" });
}
function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 1900);
}
function validateDetails() {
  const name = $("#meetingName").value.trim();
  const count = Number($("#participantCount").value);
  $("#nameCount").textContent = name.length;
  $("#detailsNext").disabled = !(name.length >= 2 && count >= 2 && count <= 30);
}
function rangeDays() {
  if (state.rangeStart == null || state.rangeEnd == null) return [];
  return Array.from({ length: state.rangeEnd - state.rangeStart + 1 }, (_, index) => state.rangeStart + index);
}
function ensureRangeData() {
  for (const day of rangeDays()) {
    state.availability[day] ??= new Set();
    state.exactTimes[day] ??= new Set();
  }
}
function hasAvailability(day) {
  return Boolean(state.availability[day]?.size || state.exactTimes[day]?.size);
}
function selectCalendarDay(day) {
  if (state.rangeStart == null || state.rangeEnd != null) {
    state.rangeStart = day;
    state.rangeEnd = null;
    state.activeDay = day;
    state.availability = {};
    state.exactTimes = {};
  } else {
    if (day < state.rangeStart) {
      state.rangeEnd = state.rangeStart;
      state.rangeStart = day;
    } else {
      state.rangeEnd = day;
    }
    state.activeDay = state.rangeStart;
    ensureRangeData();
  }
  renderAvailability();
}
function renderCalendar() {
  const firstDay = new Date(state.year, state.month, 1).getDay();
  const lastDate = new Date(state.year, state.month + 1, 0).getDate();
  $("#monthLabel").textContent = `${state.year}년 ${state.month + 1}월`;
  const grid = $("#calendar");
  grid.innerHTML = "";
  for (let index = 0; index < firstDay; index += 1) {
    const blank = document.createElement("span");
    blank.className = "day blank";
    grid.append(blank);
  }
  for (let day = 1; day <= lastDate; day += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    if (new Date(state.year, state.month, day).getDay() === 0) button.classList.add("sunday");
    if (state.rangeStart != null && state.rangeEnd != null && day > state.rangeStart && day < state.rangeEnd) button.classList.add("in-range");
    if (day === state.rangeStart) button.classList.add("range-start");
    if (day === state.rangeEnd) button.classList.add("range-end");
    button.textContent = day;
    button.setAttribute("aria-label", `${state.month + 1}월 ${day}일`);
    button.addEventListener("click", () => selectCalendarDay(day));
    grid.append(button);
  }
}
function renderRangeSummary() {
  const summary = $("#rangeSummary");
  const strong = summary.querySelector("strong");
  if (state.rangeStart == null) {
    strong.textContent = "시작일을 선택해주세요";
  } else if (state.rangeEnd == null) {
    strong.textContent = `${state.month + 1}월 ${state.rangeStart}일 이후 종료일 선택`;
  } else {
    strong.textContent = `${state.month + 1}월 ${state.rangeStart}일 – ${state.rangeEnd}일 · ${rangeDays().length}일`;
  }
}
function renderDateStrip() {
  const strip = $("#dateStrip");
  strip.innerHTML = "";
  for (const day of rangeDays()) {
    const weekday = weekdayLabels[new Date(state.year, state.month, day).getDay()];
    const button = document.createElement("button");
    button.type = "button";
    button.classList.toggle("active", day === state.activeDay);
    button.classList.toggle("completed", hasAvailability(day));
    button.innerHTML = `<strong>${day}</strong><small>${weekday}요일</small>`;
    button.setAttribute("aria-label", `${state.month + 1}월 ${day}일 ${weekday}요일${hasAvailability(day) ? ", 입력 완료" : ""}`);
    button.addEventListener("click", () => { state.activeDay = day; renderRangeDetails(); });
    strip.append(button);
  }
}
function renderPeriods() {
  const selected = state.availability[state.activeDay] ?? new Set();
  $$("[data-period]").forEach((button) => {
    const isSelected = selected.has(button.dataset.period);
    button.classList.toggle("selected", isSelected);
    button.querySelector("b").textContent = isSelected ? "✓" : "";
  });
}
function renderTimes() {
  const grid = $("#timeGrid");
  const selected = state.exactTimes[state.activeDay] ?? new Set();
  grid.innerHTML = "";
  for (let minutes = 12 * 60; minutes <= 20 * 60 + 30; minutes += 30) {
    const value = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = value;
    button.classList.toggle("selected", selected.has(value));
    button.addEventListener("click", () => {
      state.exactTimes[state.activeDay] ??= new Set();
      if (state.exactTimes[state.activeDay].has(value)) state.exactTimes[state.activeDay].delete(value); else state.exactTimes[state.activeDay].add(value);
      renderRangeDetails();
    });
    grid.append(button);
  }
}
function renderRangeDetails() {
  const complete = state.rangeStart != null && state.rangeEnd != null;
  $("#rangeDetail").hidden = !complete;
  $("#availabilityNext").disabled = !complete || !rangeDays().some(hasAvailability);
  if (!complete) return;
  ensureRangeData();
  if (!rangeDays().includes(state.activeDay)) state.activeDay = state.rangeStart;
  const weekday = weekdayLabels[new Date(state.year, state.month, state.activeDay).getDay()];
  $("#activeDateTitle").textContent = `${state.month + 1}월 ${state.activeDay}일 ${weekday}요일`;
  $("#dayStatus").textContent = hasAvailability(state.activeDay) ? "입력 완료" : "미입력";
  $("#applyRange").textContent = `이 시간을 ${state.rangeStart}–${state.rangeEnd}일 전체에 적용`;
  renderDateStrip();
  renderPeriods();
  renderTimes();
}
function renderAvailability() {
  renderCalendar();
  renderRangeSummary();
  renderRangeDetails();
}
function applyNaturalInput() {
  if (!rangeDays().length) return toast("후보 기간을 먼저 선택해주세요.");
  const input = $("#naturalInput").value.trim();
  if (!input) return toast("가능한 시간을 적어주세요.");
  const period = /오전/.test(input) ? "morning" : /오후/.test(input) ? "afternoon" : "evening";
  const targetDays = rangeDays().filter((day) => {
    const weekday = new Date(state.year, state.month, day).getDay();
    return /평일/.test(input) ? ![0, 6].includes(weekday) : /주말/.test(input) ? [0, 6].includes(weekday) : true;
  });
  for (const day of targetDays) state.availability[day] = new Set([period]);
  const result = $("#parseResult");
  result.hidden = false;
  result.textContent = `선택한 ${state.rangeStart}–${state.rangeEnd}일 안에서 ${targetDays.length}개 날짜에 반영했어요.`;
  renderRangeDetails();
}
function scheduleSummary() {
  const completed = rangeDays().filter(hasAvailability).length;
  return `${state.month + 1}월 ${state.rangeStart}–${state.rangeEnd}일 중 ${completed}일 입력`;
}

$("#startButton").addEventListener("click", () => showScreen("details"));
$$('[data-back]').forEach((button) => button.addEventListener('click', () => showScreen(button.dataset.back)));
$("#meetingName").addEventListener("input", validateDetails);
$("#participantCount").addEventListener("input", validateDetails);
$("#detailsNext").addEventListener("click", () => showScreen("availability"));
$$('[data-period]').forEach((button) => button.addEventListener('click', () => {
  state.availability[state.activeDay] ??= new Set();
  const selected = state.availability[state.activeDay];
  const period = button.dataset.period;
  if (selected.has(period)) selected.delete(period); else selected.add(period);
  renderRangeDetails();
}));
$("#preciseToggle").addEventListener("click", () => {
  const grid = $("#timeGrid");
  grid.hidden = !grid.hidden;
  $("#preciseToggle").textContent = grid.hidden ? "＋ 정확한 시간 직접 고르기" : "− 정확한 시간 접기";
});
$("#applyRange").addEventListener("click", () => {
  const periods = new Set(state.availability[state.activeDay] ?? []);
  const times = new Set(state.exactTimes[state.activeDay] ?? []);
  for (const day of rangeDays()) {
    state.availability[day] = new Set(periods);
    state.exactTimes[day] = new Set(times);
  }
  renderRangeDetails();
  toast("선택한 기간 전체에 같은 시간을 적용했어요.");
});
$("#resetRange").addEventListener("click", () => {
  state.rangeStart = null;
  state.rangeEnd = null;
  state.availability = {};
  state.exactTimes = {};
  renderAvailability();
});
$("#aiToggle").addEventListener("click", () => {
  const panel = $("#aiPanel");
  panel.hidden = !panel.hidden;
  $("#aiToggle").querySelector("b").textContent = panel.hidden ? "›" : "⌄";
});
$$('.suggestions button').forEach((button) => button.addEventListener('click', () => { $("#naturalInput").value = button.textContent; applyNaturalInput(); }));
$("#parseButton").addEventListener("click", applyNaturalInput);
$("#naturalInput").addEventListener("keydown", (event) => { if (event.key === "Enter") applyNaturalInput(); });
$("#prevMonth").addEventListener("click", () => { state.month -= 1; if (state.month < 0) { state.month = 11; state.year -= 1; } state.rangeStart = null; state.rangeEnd = null; state.availability = {}; state.exactTimes = {}; renderAvailability(); });
$("#nextMonth").addEventListener("click", () => { state.month += 1; if (state.month > 11) { state.month = 0; state.year += 1; } state.rangeStart = null; state.rangeEnd = null; state.availability = {}; state.exactTimes = {}; renderAvailability(); });
$("#availabilityNext").addEventListener("click", () => {
  $("#reviewName").textContent = $("#meetingName").value.trim();
  $("#reviewCount").textContent = `${$("#participantCount").value}명`;
  $("#reviewSchedule").textContent = scheduleSummary();
  showScreen("review");
});
$("#createMeeting").addEventListener("click", () => showScreen("complete"));
$("#copyLink").addEventListener("click", async () => {
  const link = `https://${$("#meetingLink").textContent}`;
  try { await navigator.clipboard.writeText(link); toast("참여 링크를 복사했어요."); } catch { toast("링크를 길게 눌러 복사해주세요."); }
});
$("#goHome").addEventListener("click", () => showScreen("home"));
renderAvailability();
