const state = {
  year: 2026,
  month: 10,
  selectedDays: new Set([9, 12, 15, 18, 20]),
  periods: new Set(["evening"]),
  mode: "wide",
  selectedTimes: new Set(["15:00", "15:30", "16:00", "16:30"]),
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const periodLabels = { morning: "오전", afternoon: "오후", evening: "저녁" };
const monthTitle = $("#monthTitle");
const calendar = $("#calendar");
const interpretation = $("#interpretation");
let toastTimer;

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function renderCalendar() {
  const first = new Date(state.year, state.month, 1).getDay();
  const days = new Date(state.year, state.month + 1, 0).getDate();
  monthTitle.textContent = `${state.year}년 ${state.month + 1}월`;
  calendar.setAttribute("aria-label", `${state.year}년 ${state.month + 1}월 달력`);
  calendar.innerHTML = "";
  for (let i = 0; i < first; i += 1) {
    const blank = document.createElement("span");
    blank.className = "day blank";
    calendar.append(blank);
  }
  for (let day = 1; day <= days; day += 1) {
    const date = new Date(state.year, state.month, day);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    if (date.getDay() === 0) button.classList.add("sunday");
    if (state.selectedDays.has(day)) button.classList.add("selected");
    if ([12, 15, 20, 24].includes(day)) button.classList.add("popular");
    if (state.year === 2026 && state.month === 10 && day === 5) button.classList.add("today");
    button.setAttribute("aria-label", `${state.month + 1}월 ${day}일${state.selectedDays.has(day) ? ", 선택됨" : ""}`);
    button.innerHTML = `<span class="num">${day}</span>${[9, 12, 15, 18, 20, 24].includes(day) ? '<i class="status-dot"></i>' : ""}`;
    button.addEventListener("click", () => {
      if (state.selectedDays.has(day)) state.selectedDays.delete(day);
      else state.selectedDays.add(day);
      renderCalendar();
      updateSummary();
    });
    calendar.append(button);
  }
}

function updateSummary() {
  const sorted = [...state.selectedDays].sort((a, b) => a - b);
  const count = sorted.length;
  $("#selectionCount").textContent = `${count}일 선택`;
  $("#dateBadge").textContent = `${count}일`;
  $("#applyAll").textContent = count ? `선택한 ${count}일에 한 번에 적용` : "날짜를 먼저 선택해주세요";
  $("#applyAll").disabled = count === 0;
  const periodText = [...state.periods].map((p) => periodLabels[p]).join("·") || "시간 미선택";
  $("#footerSummary").textContent = count
    ? (state.mode === "exact" ? `${state.month + 1}월 ${sorted[0]}일 · ${$("#timeSummary")?.textContent || "정확한 시간"}` : `${state.month + 1}월 ${sorted.join(", ")}일 · ${periodText}`)
    : "선택한 날짜가 없어요";
  $("#dateChips").innerHTML = sorted.map((day) => `<button class="date-chip" type="button" data-day="${day}">${state.month + 1}/${day} · ${periodText}</button>`).join("");
  $$(".date-chip").forEach((chip) => chip.addEventListener("click", () => showToast(`${chip.dataset.day}일만 수정할 수 있는 상태예요.`)));
}

function setMode(mode) {
  state.mode = mode;
  $$(".mode").forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
  $("#widePanel").hidden = mode !== "wide";
  $("#exactPanel").hidden = mode !== "exact";
  if (mode === "exact" && !state.selectedDays.has(15)) state.selectedDays.add(15);
  renderCalendar();
  updateSummary();
}

function renderTimeGrid() {
  const grid = $("#timeGrid");
  grid.innerHTML = "";
  for (let minutes = 12 * 60; minutes <= 20 * 60 + 30; minutes += 30) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minute = String(minutes % 60).padStart(2, "0");
    const time = `${hour}:${minute}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `time-slot${state.selectedTimes.has(time) ? " selected" : ""}`;
    button.textContent = time;
    button.addEventListener("click", () => {
      if (state.selectedTimes.has(time)) state.selectedTimes.delete(time);
      else state.selectedTimes.add(time);
      renderTimeGrid();
      updateTimeSummary();
    });
    grid.append(button);
  }
}

function updateTimeSummary() {
  const sorted = [...state.selectedTimes].sort();
  if (!sorted.length) {
    $("#timeSummary").textContent = "시간을 선택해주세요";
    return updateSummary();
  }
  const start = sorted[0];
  const [h, m] = sorted.at(-1).split(":").map(Number);
  const endMinutes = h * 60 + m + 30;
  const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  $("#timeSummary").textContent = `${start} – ${end} · ${sorted.length / 2}시간`;
  if (state.mode === "exact") updateSummary();
}

function showInterpretation(kind, input) {
  interpretation.hidden = false;
  if (kind === "ambiguous") {
    interpretation.innerHTML = `<span class="check">?</span><p><strong>끝나는 시간을 한 번만 알려주세요</strong>“${input}”을 15:00 시작으로 이해했어요. 얼마나 가능하세요?</p><div class="clarify"><button data-hours="1">1시간</button><button data-hours="2" class="accept">2시간</button><button data-hours="3">3시간</button></div>`;
    interpretation.querySelectorAll("[data-hours]").forEach((button) => button.addEventListener("click", () => {
      applyExact(Number(button.dataset.hours));
      interpretation.innerHTML = `<span class="check">✓</span><p><strong>11월 15일 15:00부터 ${button.dataset.hours}시간</strong>시간표에 표시했어요. 확인 후 수정할 수 있어요.</p><button class="accept" type="button" id="reviewExact">시간표에서 확인</button>`;
      $("#reviewExact").addEventListener("click", () => setMode("exact"));
    }));
    return;
  }
  if (kind === "exact") {
    interpretation.innerHTML = `<span class="check">✓</span><p><strong>11월 15일 · 15:00–17:00</strong>날짜와 2시간을 시간표에 표시했어요. 아직 확정 전이에요.</p><button class="accept" type="button" id="reviewExact">시간표에서 확인</button>`;
    $("#reviewExact").addEventListener("click", () => setMode("exact"));
    return;
  }
  interpretation.innerHTML = `<span class="check">✓</span><p><strong>11월 평일 · 저녁(18:00–24:00)</strong>평일을 모두 선택하고 저녁 가능으로 표시했어요. 달력에서 제외할 날을 눌러주세요.</p><button class="accept" type="button" id="acceptWide">달력에서 확인</button>`;
  $("#acceptWide").addEventListener("click", () => setMode("wide"));
}

function applyExact(hours = 2) {
  state.selectedDays = new Set([15]);
  state.selectedTimes.clear();
  for (let i = 0; i < hours * 2; i += 1) {
    const minutes = 15 * 60 + i * 30;
    state.selectedTimes.add(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  }
  renderTimeGrid();
  updateTimeSummary();
  renderCalendar();
  updateSummary();
}

function parseNaturalInput() {
  const input = $("#naturalInput").value.trim();
  if (!input) return showToast("가능한 시간을 문장으로 적어주세요.");
  const has15 = /15일/.test(input);
  const hasThree = /3시|15시/.test(input);
  const duration = input.match(/(\d+)\s*시간/);
  if (has15 && hasThree && !duration) return showInterpretation("ambiguous", input);
  if (has15 && hasThree) {
    applyExact(Number(duration?.[1] || 2));
    return showInterpretation("exact", input);
  }
  const weekdays = [];
  const days = new Date(state.year, state.month + 1, 0).getDate();
  for (let day = 1; day <= days; day += 1) {
    const weekday = new Date(state.year, state.month, day).getDay();
    if (/주말/.test(input) ? [0, 6].includes(weekday) : ![0, 6].includes(weekday)) weekdays.push(day);
  }
  state.selectedDays = new Set(weekdays);
  state.periods = new Set([/오후/.test(input) ? "afternoon" : "evening"]);
  setMode("wide");
  renderPeriods();
  showInterpretation("wide", input);
}

function renderPeriods() {
  $$(".period").forEach((button) => {
    const selected = state.periods.has(button.dataset.period);
    button.classList.toggle("selected", selected);
    button.querySelector("i").textContent = selected ? "✓" : "";
  });
  updateSummary();
}

$$('.mode').forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));
$$('.period').forEach((button) => button.addEventListener('click', () => {
  const period = button.dataset.period;
  if (state.periods.has(period)) state.periods.delete(period); else state.periods.add(period);
  renderPeriods();
}));
$$('.examples button').forEach((button) => button.addEventListener('click', () => {
  $("#naturalInput").value = button.textContent;
  parseNaturalInput();
}));
$("#parseButton").addEventListener("click", parseNaturalInput);
$("#naturalInput").addEventListener("keydown", (event) => { if (event.key === "Enter") parseNaturalInput(); });
$("#editDates").addEventListener("click", () => $("#dateChips").classList.toggle("open"));
$("#applyAll").addEventListener("click", () => showToast("선택한 날짜에 같은 가능 시간을 표시했어요."));
$("#saveTimes").addEventListener("click", () => showToast("정확한 시간을 달력에 표시했어요."));
$("#saveDraft").addEventListener("click", () => showToast("이 브라우저에 임시 저장했어요."));
$("#confirmButton").addEventListener("click", () => {
  $("#confirmButton").innerHTML = "친구들에게 공유했어요 ✓";
  showToast("가능 시간이 안전하게 공유됐어요.");
});
$("#prevMonth").addEventListener("click", () => { state.month -= 1; if (state.month < 0) { state.month = 11; state.year -= 1; } state.selectedDays.clear(); renderCalendar(); updateSummary(); });
$("#nextMonth").addEventListener("click", () => { state.month += 1; if (state.month > 11) { state.month = 0; state.year += 1; } state.selectedDays.clear(); renderCalendar(); updateSummary(); });
$("#todayButton").addEventListener("click", () => { state.year = 2026; state.month = 10; renderCalendar(); updateSummary(); });

renderCalendar();
renderTimeGrid();
updateTimeSummary();
updateSummary();
