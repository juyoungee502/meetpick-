const state = {
  year: 2026,
  month: 10,
  selectedDays: new Set([9, 12, 15, 18, 20]),
  periods: new Set(["evening"]),
  selectedTimes: new Set(["15:00", "15:30", "16:00", "16:30"]),
  mode: "wide",
};
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const periodLabel = { morning: "오전", afternoon: "오후", evening: "저녁" };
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
    if (state.selectedDays.has(day)) button.classList.add("selected");
    button.textContent = day;
    button.setAttribute("aria-label", `${state.month + 1}월 ${day}일${state.selectedDays.has(day) ? " 선택됨" : ""}`);
    button.addEventListener("click", () => {
      if (state.selectedDays.has(day)) state.selectedDays.delete(day); else state.selectedDays.add(day);
      renderCalendar();
      updateSelectedCount();
    });
    grid.append(button);
  }
}
function updateSelectedCount() { $("#selectedCount").textContent = `${state.selectedDays.size}개 날짜 선택됨`; }
function setMode(mode) {
  state.mode = mode;
  $$(".schedule-mode button").forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
  $("#wideTimePanel").hidden = mode !== "wide";
  $("#exactTimePanel").hidden = mode !== "exact";
  if (mode === "exact") {
    state.selectedDays = new Set([15]);
    renderCalendar();
    updateSelectedCount();
  }
}
function renderTimes() {
  const grid = $("#timeGrid");
  grid.innerHTML = "";
  for (let minutes = 12 * 60; minutes <= 20 * 60 + 30; minutes += 30) {
    const value = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = value;
    button.classList.toggle("selected", state.selectedTimes.has(value));
    button.addEventListener("click", () => {
      if (state.selectedTimes.has(value)) state.selectedTimes.delete(value); else state.selectedTimes.add(value);
      renderTimes();
    });
    grid.append(button);
  }
}
function applyNaturalInput() {
  const input = $("#naturalInput").value.trim();
  if (!input) return toast("가능한 시간을 적어주세요.");
  const result = $("#parseResult");
  result.hidden = false;
  if (/15일/.test(input) && /(3시|15시)/.test(input)) {
    if (!/\d+\s*시간/.test(input)) {
      result.innerHTML = `15일 15시 시작으로 이해했어요. 종료 시간은 언제인가요? <button type="button" id="twoHours">2시간</button>`;
      $("#twoHours").addEventListener("click", () => {
        setMode("exact");
        result.textContent = "11월 15일 15:00–17:00로 표시했어요. 시간표에서 확인해주세요.";
      });
      return;
    }
    setMode("exact");
    result.textContent = "11월 15일 15:00–17:00로 표시했어요. 시간표에서 수정할 수 있어요.";
    return;
  }
  const picked = [];
  const days = new Date(state.year, state.month + 1, 0).getDate();
  for (let day = 1; day <= days; day += 1) {
    const weekday = new Date(state.year, state.month, day).getDay();
    if (/주말/.test(input) ? [0, 6].includes(weekday) : ![0, 6].includes(weekday)) picked.push(day);
  }
  state.selectedDays = new Set(picked);
  state.periods = new Set([/오후/.test(input) ? "afternoon" : "evening"]);
  setMode("wide");
  renderCalendar();
  renderPeriods();
  result.textContent = `${/주말/.test(input) ? "주말" : "평일"} ${/오후/.test(input) ? "오후" : "저녁"}으로 표시했어요. 달력에서 제외할 날짜를 눌러주세요.`;
}
function renderPeriods() {
  $$("[data-period]").forEach((button) => {
    const selected = state.periods.has(button.dataset.period);
    button.classList.toggle("selected", selected);
    button.querySelector("b").textContent = selected ? "✓" : "";
  });
}
function scheduleSummary() {
  if (state.mode === "exact") return "11월 15일 · 15:00–17:00";
  const days = [...state.selectedDays].sort((a, b) => a - b);
  const periods = [...state.periods].map((period) => periodLabel[period]).join("·") || "시간 미선택";
  const dateText = days.length > 6 ? `${days.length}개 날짜` : `11월 ${days.join(", ")}일`;
  return `${dateText} · ${periods}`;
}

$("#startButton").addEventListener("click", () => showScreen("details"));
$$('[data-back]').forEach((button) => button.addEventListener('click', () => showScreen(button.dataset.back)));
$("#meetingName").addEventListener("input", validateDetails);
$("#participantCount").addEventListener("input", validateDetails);
$("#detailsNext").addEventListener("click", () => showScreen("availability"));
$$('.schedule-mode button').forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));
$$('[data-period]').forEach((button) => button.addEventListener('click', () => {
  const period = button.dataset.period;
  if (state.periods.has(period)) state.periods.delete(period); else state.periods.add(period);
  renderPeriods();
}));
$$('.suggestions button').forEach((button) => button.addEventListener('click', () => { $("#naturalInput").value = button.textContent; applyNaturalInput(); }));
$("#parseButton").addEventListener("click", applyNaturalInput);
$("#naturalInput").addEventListener("keydown", (event) => { if (event.key === "Enter") applyNaturalInput(); });
$("#prevMonth").addEventListener("click", () => { state.month -= 1; if (state.month < 0) { state.month = 11; state.year -= 1; } state.selectedDays.clear(); renderCalendar(); updateSelectedCount(); });
$("#nextMonth").addEventListener("click", () => { state.month += 1; if (state.month > 11) { state.month = 0; state.year += 1; } state.selectedDays.clear(); renderCalendar(); updateSelectedCount(); });
$("#availabilityNext").addEventListener("click", () => {
  $("#reviewName").textContent = $("#meetingName").value.trim();
  $("#reviewCount").textContent = `${$("#participantCount").value}명`;
  $("#reviewSchedule").textContent = scheduleSummary();
  showScreen("review");
});
$("#createMeeting").addEventListener("click", () => showScreen("complete"));
$("#copyLink").addEventListener("click", async () => {
  const link = `https://${$("#meetingLink").textContent}`;
  try { await navigator.clipboard.writeText(link); toast("참여 링크를 복사했어요."); }
  catch { toast("링크를 길게 눌러 복사해주세요."); }
});
$("#goHome").addEventListener("click", () => showScreen("home"));
renderCalendar();
renderTimes();
updateSelectedCount();
