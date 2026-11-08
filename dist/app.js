const state = {
  year: 2026,
  month: 10,
  rangeStart: 2,
  rangeEnd: 25,
  participantActiveDay: 2,
  availabilityContext: "host",
  availabilityMode: "natural",
  availabilityByContext: { host: {}, guest: {} },
  exactStartByContext: { host: {}, guest: {} },
  exactEndByContext: { host: {}, guest: {} },
  meetingCode: null,
  hostToken: null,
  meetingUrl: null,
  isSharedGuest: false,
  selectedFinalSlot: null,
  resultsReturn: "complete",
};
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];
const periodNames = { morning: "오전", afternoon: "오후", evening: "저녁" };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let toastTimer;
let pendingNaturalInput = null;

function showScreen(name) {
  $$(".screen").forEach((screen) => screen.classList.toggle("active", screen.dataset.screen === name));
  if (name === "participant") renderParticipantScreen();
  if (name === "results") renderResultsScreen();
  if (name === "hostList") renderHostMeetings();
  if (name === "home") updateHostListButton();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 1900);
}
function renderWaitingMessage(unavailable) {
  $("#waiting-title").textContent = unavailable ? "가능한 시간이 없다고 전했어요" : "가능한 시간을 전했어요!";
  $("#waitingMessage").textContent = unavailable ? "주최자가 일정을 다시 조율할 수 있어요. 가능해진 시간이 있으면 수정해 주세요." : "주최자가 시간을 확정하면 이 참여 링크에서 약속을 확인할 수 있어요.";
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
function serializeAvailability(context = state.availabilityContext) {
  const availability = state.availabilityByContext[context];
  const exactStarts = state.exactStartByContext[context];
  const exactEnds = state.exactEndByContext[context];
  return Object.fromEntries(Object.entries(availability)
    .filter(([, periods]) => periods.size)
    .map(([day, periods]) => [day, { periods: [...periods], startTime: exactStarts[day] || null, endTime: exactEnds[day] || null }]));
}
function applyMeetingToState(meeting) {
  state.meetingCode = meeting.code;
  state.year = meeting.year;
  state.month = meeting.month;
  state.rangeStart = meeting.rangeStart;
  state.rangeEnd = meeting.rangeEnd;
  state.participantActiveDay = meeting.rangeStart;
  $("#meetingName").value = meeting.name;
  $("#participantCount").value = meeting.participantLimit;
}
const resultFaces = ["🐻", "🐰", "🐱", "🐼", "🐸", "🐨", "🐯", "🦊"];
const resultMinutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const resultTime = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
function availabilityWindows(value) {
  const bounds = { morning: [360, 720], afternoon: [720, 1080], evening: [1080, 1440] };
  const windows = [];
  for (const period of ["morning", "afternoon", "evening"]) {
    if (!value.periods.includes(period)) continue;
    const [first, last] = bounds[period];
    const start = Math.max(first, value.startTime ? resultMinutes(value.startTime) : first);
    const end = Math.min(last, value.endTime ? resultMinutes(value.endTime) : last);
    if (end <= start) continue;
    const previous = windows[windows.length - 1];
    if (previous && previous[1] === start) previous[1] = end; else windows.push([start, end]);
  }
  return windows;
}
function resultPersonAvailable(participant, slot) {
  const day = participant.availability[slot.day];
  return Boolean(day && availabilityWindows(day).some(([start, end]) => start <= resultMinutes(slot.startTime) && end >= resultMinutes(slot.endTime)));
}
function renderResultPeople(results) {
  const people = results.participants || [];
  const overview = $("#resultPeople"), schedules = $("#participantSchedules");
  overview.replaceChildren(); schedules.replaceChildren();
  for (let index = 0; index < results.meeting.participantLimit; index += 1) {
    const person = people[index], label = person?.label || `참여자 ${index}`;
    const face = resultFaces[index % resultFaces.length];
    const chip = document.createElement("button");
    chip.type = "button"; chip.className = `person-chip ${person ? "" : "waiting"}`;
    chip.innerHTML = `<span class="person-face color-${index % 5}" aria-hidden="true">${face}</span><strong></strong><small>${person ? "응답 완료" : "응답 대기"}</small>`;
    chip.querySelector("strong").textContent = label;
    chip.addEventListener("click", () => document.getElementById(`schedule-person-${index}`).scrollIntoView({ behavior: "smooth", block: "center" }));
    overview.append(chip);
    const card = document.createElement("article"); card.className = "schedule-person"; card.id = `schedule-person-${index}`;
    const header = document.createElement("div"); header.className = "schedule-person-head";
    header.innerHTML = `<span class="person-face small color-${index % 5}" aria-hidden="true">${face}</span><div><strong></strong><small>${person ? "가능한 일정" : "아직 응답하지 않았어요"}</small></div><span class="schedule-status">${person ? "응답 완료" : "대기 중"}</span>`;
    header.querySelector("strong").textContent = label; card.append(header);
    if (person) {
      const days = document.createElement("div"); days.className = "schedule-days";
      if (!Object.keys(person.availability).length) { const empty = document.createElement('p'); empty.textContent = '가능한 시간이 없다고 응답했어요. 기간을 다시 조율해 주세요.'; days.append(empty); }
      for (const [rawDay, value] of Object.entries(person.availability).sort((a, b) => Number(a[0]) - Number(b[0]))) {
        const day = Number(rawDay), windows = availabilityWindows(value);
        const weekday = weekdayLabels[new Date(results.meeting.year, results.meeting.month, day).getDay()];
        const row = document.createElement("div"); row.className = "schedule-day";
        const date = document.createElement("strong"); date.textContent = `${results.meeting.month + 1}월 ${day}일 (${weekday})`;
        const time = document.createElement("span");
        time.textContent = windows.length === 1 && windows[0][0] === 360 && windows[0][1] === 1440 ? "하루 종일 가능 · 06:00–24:00" : windows.map(([start, end]) => `${resultTime(start)}–${resultTime(end)}`).join(", ") || "시간 확인 필요";
        row.append(date, time); days.append(row);
      }
      card.append(days);
    }
    schedules.append(card);
  }
}
async function renderResultsScreen() {
  const list = $("#bestSlotsList");
  $("#moreSlots").hidden = true;
  list.innerHTML = "<p>결과를 불러오는 중이에요.</p>";
  const token = state.hostToken || localStorage.getItem(`meetpick:host:${state.meetingCode}`);
  if (!state.meetingCode || !token) {
    list.innerHTML = "<p>이 기기에서 만든 모임만 결과를 볼 수 있어요.</p>";
    return;
  }
  try {
    const { finalization } = await MeetPickApi.getFinal(state.meetingCode);
    if (finalization) return showFinal(finalization);
    const results = await MeetPickApi.getResults(state.meetingCode, token);
    $("#resultResponseCount").textContent = `${results.totalResponses}명`;
    $("#resultParticipantLimit").textContent = `${results.meeting.participantLimit}명`;
    $("#hostLimit").min = Math.max(2, results.totalResponses);
    $("#hostLimit").value = results.meeting.participantLimit;
    renderResultPeople(results);
    const complete = results.totalResponses === results.meeting.participantLimit;
    $("#resultStatus").textContent = complete ? "모두 응답했어요! 아래에서 함께 가능한 시간을 선택해 확정해주세요." : `${results.meeting.participantLimit - results.totalResponses}명의 응답을 기다리고 있어요.`;
    if (!results.bestSlots.length) {
      list.innerHTML = "<p>아직 입력된 가능 시간이 없어요.</p>";
      return;
    }
    let visibleCount = 6;
    const renderSlots = () => {
    list.innerHTML = results.bestSlots.slice(0, visibleCount).map((slot, index) => {
      const weekday = weekdayLabels[new Date(results.meeting.year, results.meeting.month, slot.day).getDay()];
      const available = (results.participants || []).filter((person) => resultPersonAvailable(person, slot)).map((person) => person.label).join(", ");
      const unavailable = (results.participants || []).filter((person) => !resultPersonAvailable(person, slot)).map((person) => person.label).join(", ");
      const avatars = (slot.participantIndexes || []).map((i) => `<span class="overlap-face color-${i % 5}" aria-hidden="true">${resultFaces[i % resultFaces.length]}</span>`).join("");
      return `<article class="best-slot"><b>${slot.day}</b><div><strong>${results.meeting.month + 1}월 ${slot.day}일 ${weekday}요일 · ${slot.startTime}–${slot.endTime}</strong><small>${slot.total}명 중 ${slot.count}명이 가능해요</small><div class="overlap-avatars" aria-label="가능한 참여자 ${escapeHtml(available)}">${avatars}</div><small class="slot-people">가능 · ${escapeHtml(available || "없음")}${unavailable ? `<br>조율 필요 · ${escapeHtml(unavailable)}` : ""}</small>${complete && slot.count === slot.total ? `<button class="choose-slot" data-slot="${index}" type="button">이 시간 선택</button>` : ""}</div><span>${slot.count}/${results.meeting.participantLimit}</span></article>`;
    }).join("");
    $("#moreSlots").hidden = visibleCount >= results.bestSlots.length;
    $("#moreSlots").textContent = `가능한 시간 더 보기 (${results.bestSlots.length - Math.min(visibleCount, results.bestSlots.length)}개 남음)`;
    list.querySelectorAll("[data-slot]").forEach((button) => button.addEventListener("click", () => selectFinalSlot(results.bestSlots[Number(button.dataset.slot)])));
    };
    $("#moreSlots").onclick = () => { visibleCount += 6; renderSlots(); };
    renderSlots();
    if (complete && !results.bestSlots.some((slot) => slot.count === slot.total)) $("#resultStatus").textContent = "모두 응답했지만 함께 가능한 시간이 없어요. 친구들에게 시간 수정을 부탁해주세요.";
  } catch {
    list.innerHTML = "<p>결과를 불러오지 못했어요. 다시 시도해주세요.</p>";
  }
}
function showFinal(finalization) {
  const weekday = weekdayLabels[new Date(state.year, state.month, finalization.day).getDay()];
  $("#finalMeetingName").textContent = $("#meetingName").value;
  $("#finalDate").textContent = `${state.month + 1}월 ${finalization.day}일 ${weekday}요일`;
  $("#finalTime").textContent = `${finalization.startTime} – ${finalization.endTime}`;
  $("#finalHostList").hidden = state.isSharedGuest || !state.hostToken;
  $("#finalBackup").hidden = state.isSharedGuest || !state.hostToken;
  showScreen("final");
}
function selectFinalSlot(slot) {
  state.selectedFinalSlot = slot;
  $("#finalPicker").hidden = false;
  $("#finalPickerDate").textContent = `${state.month + 1}월 ${slot.day}일 · ${slot.startTime}–${slot.endTime} 중에서 골라주세요`;
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const format = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const options = [];
  for (let m = minutes(slot.startTime); m <= minutes(slot.endTime); m += 30) options.push(format(m));
  $("#finalStart").innerHTML = options.slice(0, -1).map((time) => `<option>${time}</option>`).join("");
  $("#finalEnd").innerHTML = options.slice(1).map((time) => `<option>${time}</option>`).join("");
  $("#finalEnd").value = options[Math.min(2, options.length - 1)];
  $("#finalPicker").scrollIntoView({ behavior: "smooth", block: "center" });
}
$("#finalizeMeeting").addEventListener("click", async () => {
  const slot = state.selectedFinalSlot;
  const startTime = $("#finalStart").value, endTime = $("#finalEnd").value;
  if (!slot || endTime <= startTime) return toast("종료 시간을 시작 시간보다 늦게 선택해주세요.");
  if (!window.confirm(`${state.month + 1}월 ${slot.day}일 ${startTime}부터 ${endTime}까지로 확정할까요?`)) return;
  const button = $("#finalizeMeeting"); button.disabled = true;
  try {
    const { finalization } = await MeetPickApi.finalize(state.meetingCode, state.hostToken || localStorage.getItem(`meetpick:host:${state.meetingCode}`), { day: slot.day, startTime, endTime });
    showFinal(finalization);
  } catch (error) { toast(error.message === "NOT_ALL_AVAILABLE" ? "응답이 변경됐어요. 결과를 다시 확인해주세요." : "확정하지 못했어요. 결과를 다시 확인해주세요."); }
  finally { button.disabled = false; }
});
function selectHostDay(day) {
  if (state.rangeStart == null || state.rangeEnd != null) {
    state.rangeStart = day;
    state.rangeEnd = null;
  } else if (day < state.rangeStart) {
    state.rangeEnd = state.rangeStart;
    state.rangeStart = day;
  } else {
    state.rangeEnd = day;
  }
  renderHostCalendar();
}
function renderHostCalendar() {
  const firstDay = new Date(state.year, state.month, 1).getDay();
  const lastDate = new Date(state.year, state.month + 1, 0).getDate();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const latest = new Date(today); latest.setDate(latest.getDate() + 44);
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
    const candidate = new Date(state.year, state.month, day);
    button.disabled = candidate < today || candidate > latest;
    if (new Date(state.year, state.month, day).getDay() === 0) button.classList.add("sunday");
    if (state.rangeStart != null && state.rangeEnd != null && day > state.rangeStart && day < state.rangeEnd) button.classList.add("in-range");
    if (day === state.rangeStart) button.classList.add("range-start");
    if (day === state.rangeEnd) button.classList.add("range-end");
    button.textContent = day;
    button.addEventListener("click", () => selectHostDay(day));
    grid.append(button);
  }
  const summary = $("#rangeSummary strong");
  if (state.rangeStart == null) summary.textContent = "시작일을 선택해주세요";
  else if (state.rangeEnd == null) summary.textContent = `${state.month + 1}월 ${state.rangeStart}일 이후 종료일 선택`;
  else summary.textContent = `${state.month + 1}월 ${state.rangeStart}일 – ${state.rangeEnd}일 · ${rangeDays().length}일`;
  $("#availabilityNext").disabled = state.rangeStart == null || state.rangeEnd == null;
}
function selectedPeriods(day) {
  return state.availabilityByContext[state.availabilityContext][day] ?? new Set();
}
function selectedExactStart(day) {
  return state.exactStartByContext[state.availabilityContext][day] ?? "";
}
function isAllDay(periods, startTime, endTime) {
  const selected = new Set(periods);
  return ["morning", "afternoon", "evening"].every((period) => selected.has(period))
    && (!startTime || startTime <= "06:00")
    && (!endTime || endTime === "24:00");
}
function renderParticipantCalendar() {
  const firstDay = new Date(state.year, state.month, 1).getDay();
  const lastDate = new Date(state.year, state.month + 1, 0).getDate();
  $("#participantMonthLabel").textContent = `${state.year}년 ${state.month + 1}월`;
  $("#participantRangeLabel").textContent = `${state.month + 1}월 ${state.rangeStart}–${state.rangeEnd}일`;
  const grid = $("#participantCalendar");
  grid.innerHTML = "";
  for (let index = 0; index < firstDay; index += 1) {
    const blank = document.createElement("span");
    blank.className = "day blank";
    grid.append(blank);
  }
  for (let day = 1; day <= lastDate; day += 1) {
    const inRange = day >= state.rangeStart && day <= state.rangeEnd;
    const periods = selectedPeriods(day);
    const allDay = isAllDay(periods, selectedExactStart(day), state.exactEndByContext[state.availabilityContext][day]);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    if (!inRange) button.classList.add("outside-range"); else button.classList.add("candidate-day");
    if (day === state.participantActiveDay) button.classList.add("active");
    if (periods.size) button.classList.add("has-input");
    if (new Date(state.year, state.month, day).getDay() === 0) button.classList.add("sunday");
    button.disabled = !inRange;
    button.innerHTML = `<span class="day-number">${day}</span>${periods.size ? '<span class="day-check">✓</span>' : ""}${allDay ? '<span class="all-day-mark">다 돼요!</span>' : `<span class="availability-marks"><i class="m ${periods.has("morning") ? "on" : ""}"></i><i class="a ${periods.has("afternoon") ? "on" : ""}"></i><i class="e ${periods.has("evening") ? "on" : ""}"></i></span>`}`;
    button.setAttribute("aria-label", `${state.month + 1}월 ${day}일${allDay ? ", 하루 종일 가능 (오전 6시부터 자정까지)" : periods.size ? `, ${[...periods].map((period) => periodNames[period]).join(", ")} 가능` : ""}`);
    if (inRange) button.addEventListener("click", () => { state.participantActiveDay = day; renderParticipantScreen(); });
    grid.append(button);
  }
}
function renderParticipantPeriods() {
  const day = state.participantActiveDay;
  const weekday = weekdayLabels[new Date(state.year, state.month, day).getDay()];
  const periods = selectedPeriods(day);
  $("#participantActiveTitle").textContent = `${state.month + 1}월 ${day}일 ${weekday}요일`;
  const exactStart = selectedExactStart(day);
  const exactEnd = state.exactEndByContext[state.availabilityContext][day] || "";
  const allDay = isAllDay(periods, exactStart, exactEnd);
  $("#participantDayStatus").textContent = allDay ? "다 돼요!" : periods.size ? `${periods.size}개 선택` : "미입력";
  $("#participantDayStatus").classList.toggle("all-day-status", allDay);
  const exactNote = $("#exactAiNote");
  exactNote.hidden = !exactStart;
  exactNote.textContent = exactStart ? `✦ 선택한 시간: ${exactStart}${exactEnd ? `–${exactEnd}` : " 이후 (당일 24시까지). 종료 시간을 확인해 주세요."}` : "";
  $("#exactStart").value = exactStart;
  $("#exactEnd").value = exactEnd === "24:00" ? "" : exactEnd;
  $$("[data-participant-period]").forEach((button) => {
    const isSelected = periods.has(button.dataset.participantPeriod);
    button.classList.toggle("selected", isSelected);
    button.querySelector("b").textContent = isSelected ? "✓" : "";
  });
}
function renderParticipantScreen() {
  if (state.participantActiveDay < state.rangeStart || state.participantActiveDay > state.rangeEnd) state.participantActiveDay = state.rangeStart;
  $("#participantMeetingName").textContent = $("#meetingName").value.trim() || "친구들과 저녁 약속";
  $("#participantMeetingName").nextElementSibling.textContent = `주최자가 정한 기간 · ${state.month + 1}월 ${state.rangeStart}–${state.rangeEnd}일`;
  const isHost = state.availabilityContext === "host";
  $("#participantNameCard").hidden = isHost;
  $("#submitUnavailable").hidden = isHost;
  $("#participantRole").textContent = isHost ? "주최자" : "참여자";
  $("#participant-title").textContent = isHost ? "나는 언제 가능한가요?" : "언제 시간 괜찮아요?";
  $("#participantDescription").textContent = isHost
    ? "모임을 만들기 전에 내 세부 날짜와 시간을 먼저 골라주세요."
    : "한 문장으로 입력하거나, 날짜를 눌러 직접 골라주세요.";
  $("#submitAvailability").textContent = isHost ? "내 가능 시간 입력 완료" : "가능 시간 제출";
  renderParticipantCalendar();
  renderParticipantPeriods();
  renderAvailabilityMode();
}
function renderAvailabilityMode() {
  const natural = state.availabilityMode === "natural";
  $("#naturalModePanel").hidden = !natural;
  $("#manualModePanel").hidden = natural;
  $("#submitAvailability").hidden = natural;
  $("#modeNatural").setAttribute("aria-pressed", String(natural));
  $("#modeManual").setAttribute("aria-pressed", String(!natural));
  const selected = rangeDays().filter((day) => selectedPeriods(day).size).length;
  $("#manualSelectionSummary").textContent = selected ? `${selected}개 날짜 선택됨 · 날짜를 눌러 시간을 수정할 수 있어요.` : "달력에서 날짜를 누르고 가능한 시간을 선택해 주세요.";
}
function setAvailabilityMode(mode) {
  if (mode === "manual" && pendingNaturalInput) {
    pendingNaturalInput = null;
    $("#participantParseResult").hidden = true;
    toast("확인하지 않은 문장은 적용되지 않았어요.");
  }
  state.availabilityMode = mode;
  renderAvailabilityMode();
}
function formatSpokenTime(value) {
  if (value === "24:00") return "자정";
  const [hour, minute] = value.split(":").map(Number);
  const meridiem = hour < 12 ? "오전" : "오후";
  const displayHour = hour % 12 || 12;
  return `${meridiem} ${displayHour}시${minute ? ` ${minute}분` : ""}`;
}

function showNaturalPreview(parsed) {
  const result = $("#participantParseResult");
  pendingNaturalInput = {
    context: state.availabilityContext,
    entries: parsed.schedules.flatMap((schedule) => schedule.days.map((day) => ({ ...schedule, day, periods: [...schedule.periods] }))),
    ignoredDays: parsed.ignoredDays || [],
  };
  result.hidden = false;
  result.className = "parse-result natural-preview";
  result.replaceChildren();
  const kicker = document.createElement("span");
  kicker.className = "natural-preview-kicker";
  kicker.textContent = `✦ 입력 결과 · ${pendingNaturalInput.entries.length}개 날짜`;
  result.append(kicker);
  const heading = document.createElement("strong");
  heading.textContent = "일정을 확인해 주세요";
  result.append(heading);
  const description = document.createElement("p");
  description.textContent = "입력한 내용을 날짜별로 정리했어요. 다른 부분은 바로 수정해 주세요.";
  result.append(description);
  const list = document.createElement("div");
  list.className = "natural-preview-list";
  pendingNaturalInput.entries.forEach((entry) => {
    const row = document.createElement("div");
    row.className = "natural-preview-row";
    const date = document.createElement("span");
    date.className = "natural-date";
    const weekday = weekdayLabels[new Date(state.year, state.month, entry.day).getDay()];
    date.innerHTML = `<small>${state.month + 1}월</small><b>${entry.day}</b><small>${weekday}요일</small>`;
    const label = document.createElement("div");
    label.className = "natural-time";
    const dateForSearch = document.createElement("span");
    dateForSearch.className = "natural-date-label";
    dateForSearch.textContent = `${state.month + 1}월 ${entry.day}일`;
    const timeLabel = document.createElement("strong");
    const hint = document.createElement("small");
    hint.className = "natural-time-hint";
    const allDay = isAllDay(entry.periods, entry.startTime, entry.endTime);
    const detail = allDay ? "하루 종일 다 돼요!" : entry.startTime
      ? `${formatSpokenTime(entry.startTime)}${entry.endTime ? ` – ${formatSpokenTime(entry.endTime)}` : "부터 자정까지"}`
      : entry.periods.map((period) => periodNames[period]).join("·");
    timeLabel.textContent = detail;
    if (allDay) {
      hint.textContent = "오전 6시부터 자정까지";
      timeLabel.classList.add("natural-all-day");
    } else if (entry.startTime && !entry.endTime) {
      hint.textContent = "종료 시간을 확인해 주세요";
      hint.classList.add("needs-check");
    } else {
      hint.textContent = entry.startTime ? "정확한 시간" : "선택한 시간대";
    }
    label.append(dateForSearch, timeLabel, hint);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "natural-edit";
    edit.textContent = "시간 수정";
    edit.setAttribute("aria-label", `${state.month + 1}월 ${entry.day}일 시간 수정`);
    edit.setAttribute("aria-expanded", "false");
    const fields = document.createElement("div");
    fields.className = "natural-edit-fields";
    fields.hidden = true;
    const startLabel = document.createElement("label");
    startLabel.textContent = "시작";
    const start = document.createElement("input");
    start.type = "time";
    start.step = "1800";
    start.value = entry.startTime || ({ morning: "06:00", afternoon: "12:00", evening: "18:00" }[entry.periods[0]] || "");
    startLabel.append(start);
    const endLabel = document.createElement("label");
    endLabel.textContent = "종료 (빈칸은 자정)";
    const end = document.createElement("input");
    end.type = "time";
    end.step = "1800";
    end.value = entry.endTime && entry.endTime !== "24:00" ? entry.endTime
      : !entry.startTime && entry.periods.length === 1 ? ({ morning: "12:00", afternoon: "18:00", evening: "" }[entry.periods[0]]) : "";
    endLabel.append(end);
    fields.append(startLabel, endLabel);
    const updateLabel = () => {
      entry.edited = true;
      if (start.value) timeLabel.textContent = `${formatSpokenTime(start.value)} – ${end.value ? formatSpokenTime(end.value) : "자정"}`;
      timeLabel.classList.remove("natural-all-day");
      hint.textContent = end.value ? "직접 수정한 시간" : "자정까지로 선택";
      hint.classList.toggle("needs-check", !end.value);
    };
    start.addEventListener("input", updateLabel);
    end.addEventListener("input", updateLabel);
    edit.addEventListener("click", () => {
      fields.hidden = !fields.hidden;
      edit.textContent = fields.hidden ? "시간 수정" : "수정 접기";
      edit.setAttribute("aria-expanded", String(!fields.hidden));
    });
    entry.startInput = start;
    entry.endInput = end;
    row.append(date, label, edit, fields);
    list.append(row);
  });
  result.append(list);
  if (pendingNaturalInput.ignoredDays.length) {
    const warning = document.createElement("p");
    warning.className = "natural-warning";
    warning.textContent = `${pendingNaturalInput.ignoredDays.join(", ")}일은 후보 기간 밖이라 제외했어요.`;
    result.append(warning);
  }
  const error = document.createElement("p");
  error.className = "natural-warning";
  error.hidden = true;
  result.append(error);
  const actions = document.createElement("div");
  actions.className = "natural-preview-actions";
  const confirm = document.createElement("button");
  confirm.type = "button";
  confirm.id = "confirmNaturalInput";
  confirm.textContent = "맞아요, 달력에 표시";
  const revise = document.createElement("button");
  revise.type = "button";
  revise.className = "natural-revise";
  revise.textContent = "문장 다시 쓰기";
  revise.addEventListener("click", () => {
    pendingNaturalInput = null;
    result.hidden = true;
    $("#participantNaturalInput").focus();
  });
  confirm.addEventListener("click", () => {
    if (!pendingNaturalInput || pendingNaturalInput.context !== state.availabilityContext) return;
    const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const prepared = [];
    for (const entry of pendingNaturalInput.entries) {
      let { periods, startTime, endTime } = entry;
      if (entry.edited) {
        startTime = entry.startInput.value;
        endTime = entry.endInput.value || "24:00";
        if (!startTime || toMinutes(startTime) < 360 || toMinutes(endTime) <= toMinutes(startTime) || toMinutes(startTime) % 30 || toMinutes(endTime) % 30) {
          error.hidden = false;
          error.textContent = `${state.month + 1}월 ${entry.day}일: 오전 6시 이후의 시간을 30분 단위로 선택하고, 종료 시간이 시작 시간보다 늦은지 확인해 주세요.`;
          entry.startInput.focus();
          return;
        }
        periods = [["morning", 360, 720], ["afternoon", 720, 1080], ["evening", 1080, 1440]]
          .filter(([, from, until]) => toMinutes(startTime) < until && toMinutes(endTime) > from)
          .map(([period]) => period);
      }
      prepared.push({ day: entry.day, periods, startTime, endTime });
    }
    const availability = state.availabilityByContext[state.availabilityContext];
    const starts = state.exactStartByContext[state.availabilityContext];
    const ends = state.exactEndByContext[state.availabilityContext];
    for (const entry of prepared) {
      availability[entry.day] = new Set(entry.periods);
      if (entry.startTime) starts[entry.day] = entry.startTime; else delete starts[entry.day];
      if (entry.endTime) ends[entry.day] = entry.endTime; else delete ends[entry.day];
    }
    state.participantActiveDay = prepared[0].day;
    pendingNaturalInput = null;
    result.className = "parse-result";
    result.textContent = `${prepared.length}개 날짜를 달력에 표시했어요. 날짜를 누르면 시간을 다시 수정할 수 있어요.`;
    renderParticipantScreen();
    setAvailabilityMode("manual");
  });
  actions.append(confirm, revise);
  result.append(actions);
}

function applyParticipantNaturalInput(value, forcedMeridiem = null) {
  if (!rangeDays().length) return;
  const input = value.trim();
  if (!input) return toast("가능한 시간을 한 문장으로 적어주세요.");
  const result = $("#participantParseResult");
  pendingNaturalInput = null;
  const parsed = MeetPickParser.parseAvailability(input, {
    year: state.year,
    month: state.month,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
  }, { forcedMeridiem });

  result.classList.remove("ambiguity", "unsupported");
  if (parsed.status === "clarify") {
    const hour = parsed.hour;
    result.hidden = false;
    result.classList.add("ambiguity");
    result.innerHTML = `<strong>‘${hour}시’가 언제인지 확인해주세요.</strong><button type="button" data-confirm-time="morning">오전 ${hour}시</button><button type="button" data-confirm-time="afternoon">오후 ${hour}시</button><button type="button" data-confirm-time="night">밤 ${hour}시</button>`;
    result.querySelectorAll("[data-confirm-time]").forEach((button) => button.addEventListener("click", () => applyParticipantNaturalInput(input, button.dataset.confirmTime)));
    return;
  }
  if (parsed.status !== "applied") {
    result.hidden = false;
    result.classList.add("unsupported");
    result.textContent = "이 문장은 아직 안전하게 해석하기 어려워요. 날짜와 ‘오전·오후’를 구체적으로 적거나 아래 달력에서 날짜와 시간을 직접 선택해 주세요.";
    return;
  }
  const days = parsed.schedules.flatMap((schedule) => schedule.days);
  if (new Set(days).size !== days.length) {
    result.hidden = false;
    result.classList.add("unsupported");
    result.textContent = "같은 날짜에 여러 시간이 있어요. 해당 날짜를 달력에서 선택해 확인해 주세요.";
    return;
  }
  showNaturalPreview(parsed);
}

$("#startButton").addEventListener("click", () => {
  state.availabilityByContext.host = {};
  state.exactStartByContext.host = {};
  state.exactEndByContext.host = {};
  state.rangeStart = null;
  state.rangeEnd = null;
  const today = new Date(); state.year = today.getFullYear(); state.month = today.getMonth();
  $("#meetingName").value = "";
  validateDetails(); renderHostCalendar();
  showScreen("details");
});
$$('[data-back]').forEach((button) => button.addEventListener('click', () => showScreen(button.dataset.back)));
$("#meetingName").addEventListener("input", validateDetails);
$("#participantCount").addEventListener("input", validateDetails);
$$('[data-meeting-name]').forEach((button) => button.addEventListener('click', () => {
  $("#meetingName").value = button.dataset.meetingName;
  validateDetails();
}));
function setParticipantCount(value) {
  $("#participantCount").value = Math.min(30, Math.max(2, Number(value) || 2));
  $$("[data-count]").forEach((button) => button.classList.toggle("active", Number(button.dataset.count) === Number($("#participantCount").value)));
  validateDetails();
}
$("#decreaseCount").addEventListener("click", () => setParticipantCount(Number($("#participantCount").value) - 1));
$("#increaseCount").addEventListener("click", () => setParticipantCount(Number($("#participantCount").value) + 1));
$$('[data-count]').forEach((button) => button.addEventListener('click', () => setParticipantCount(button.dataset.count)));
$("#detailsNext").addEventListener("click", () => showScreen("availability"));
$("#resetRange").addEventListener("click", () => { state.rangeStart = null; state.rangeEnd = null; renderHostCalendar(); });
$("#prevMonth").addEventListener("click", () => { state.month -= 1; if (state.month < 0) { state.month = 11; state.year -= 1; } state.rangeStart = null; state.rangeEnd = null; renderHostCalendar(); });
$("#nextMonth").addEventListener("click", () => { state.month += 1; if (state.month > 11) { state.month = 0; state.year += 1; } state.rangeStart = null; state.rangeEnd = null; renderHostCalendar(); });
$("#availabilityNext").addEventListener("click", () => {
  state.availabilityContext = "host";
  state.availabilityMode = "natural";
  state.participantActiveDay = state.rangeStart;
  showScreen("participant");
});
$("#createMeeting").addEventListener("click", async () => {
  const button = $("#createMeeting");
  button.disabled = true;
  button.textContent = "참여 링크 만드는 중…";
  try {
    const { meeting, hostToken } = await MeetPickApi.createMeeting({
      name: $("#meetingName").value.trim(),
      participantLimit: Number($("#participantCount").value),
      year: state.year,
      month: state.month,
      rangeStart: state.rangeStart,
      rangeEnd: state.rangeEnd,
      hostAvailability: serializeAvailability("host"),
    });
    state.meetingCode = meeting.code;
    state.hostToken = hostToken;
    state.isSharedGuest = false;
    state.resultsReturn = "complete";
    state.selectedFinalSlot = null;
    $("#finalPicker").hidden = true;
    state.meetingUrl = `${window.location.origin}/join/${meeting.code}`;
    localStorage.setItem(`meetpick:host:${meeting.code}`, hostToken);
    localStorage.setItem("meetpick:last-host", meeting.code);
    $("#resumeHost").hidden = false;
    $("#meetingLink").textContent = state.meetingUrl.replace(/^https?:\/\//, "");
    $("#completeMeetingName").textContent = meeting.name;
    $("#completeMeetingRange").textContent = `${meeting.month + 1}월 ${meeting.rangeStart}–${meeting.rangeEnd}일`;
    showScreen("complete");
  } catch (error) {
    toast(error.message === "MEETING_FULL" ? "참여 인원을 다시 확인해주세요." : "모임 링크를 만들지 못했어요. 잠시 후 다시 시도해주세요.");
  } finally {
    button.disabled = false;
    button.textContent = "모임 페이지 생성";
  }
});
$("#previewParticipant").addEventListener("click", () => {
  state.availabilityContext = "guest";
  state.participantActiveDay = state.rangeStart;
  showScreen("participant");
});
$("#viewResults").addEventListener("click", () => { state.resultsReturn = "complete"; showScreen("results"); });
$("#resultsBack").addEventListener("click", () => showScreen(state.resultsReturn));
$("#finalHostList").addEventListener("click", () => showScreen("hostList"));
$("#refreshResults").addEventListener("click", renderResultsScreen);
$("#saveHostLimit").addEventListener("click", async () => {
  const limit = Number($("#hostLimit").value);
  const minimum = Number($("#hostLimit").min);
  if (!Number.isInteger(limit) || limit < minimum || limit > 30) return toast(`참여 인원은 ${minimum}명부터 30명까지 정할 수 있어요.`);
  if (!window.confirm(`참여 예정 인원을 ${limit}명으로 변경할까요?`)) return;
  const button = $("#saveHostLimit"); button.disabled = true;
  try {
    await MeetPickApi.updateLimit(state.meetingCode, state.hostToken || localStorage.getItem(`meetpick:host:${state.meetingCode}`), limit);
    toast("참여 예정 인원을 변경했어요."); await renderResultsScreen();
  } catch { toast("인원을 변경하지 못했어요. 응답 수를 확인해 주세요."); }
  finally { button.disabled = false; }
});
$$('[data-host-backup]').forEach((button) => button.addEventListener('click', async () => {
  const token = state.hostToken || localStorage.getItem(`meetpick:host:${state.meetingCode}`);
  if (!state.meetingCode || !token) return toast("주최자 권한을 찾을 수 없어요.");
  const url = new URL('/', window.location.origin);
  url.hash = `manage=${encodeURIComponent(state.meetingCode)}.${encodeURIComponent(token)}`;
  const box = button.nextElementSibling;
  const input = box.querySelector('input'); input.value = url.href; box.hidden = false;
  try { await navigator.clipboard.writeText(url.href); toast("비밀 링크를 복사했어요. 본인만 보관하세요."); }
  catch { input.focus(); input.select(); toast("선택된 비밀 링크를 복사해 보관해 주세요."); }
}));
async function enablePushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !globalThis.MEETPICK_VAPID_PUBLIC_KEY) return toast("이 브라우저에서는 알림을 사용할 수 없어요.");
  try {
    if (await Notification.requestPermission() !== 'granted') return toast("브라우저 설정에서 알림을 허용해주세요.");
    const registration = await navigator.serviceWorker.register('/sw.js');
    const encoded = globalThis.MEETPICK_VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
    const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    await MeetPickApi.registerPush(state.meetingCode, state.hostToken || localStorage.getItem(`meetpick:host:${state.meetingCode}`), subscription.toJSON());
    $("#pushStatus").textContent = "응답 완료 알림을 켰어요!";
    $("#enablePush").textContent = "✓ 응답 완료 알림 켜짐";
    $("#enablePushResults").textContent = "✓ 응답 완료 알림 켜짐";
    toast("응답 완료 알림을 켰어요!");
  } catch { toast("알림을 켜지 못했어요. 브라우저 설정을 확인하고 다시 시도해주세요."); }
}
$("#enablePush").addEventListener("click", enablePushNotifications);
$("#enablePushResults").addEventListener("click", enablePushNotifications);
$("#participantBack").addEventListener("click", () => showScreen(state.isSharedGuest ? (localStorage.getItem(`meetpick:response:${state.meetingCode}`) ? "waiting" : "invitation") : state.availabilityContext === "host" ? "availability" : "complete"));
$("#modeNatural").addEventListener("click", () => setAvailabilityMode("natural"));
$("#modeManual").addEventListener("click", () => setAvailabilityMode("manual"));
$("#invitationRespond").addEventListener("click", () => showScreen("participant"));
$("#invitationCreate").addEventListener("click", () => window.location.assign('/?create=1'));
$$('[data-participant-period]').forEach((button) => button.addEventListener('click', () => {
  const day = state.participantActiveDay;
  const availability = state.availabilityByContext[state.availabilityContext];
  const exactStarts = state.exactStartByContext[state.availabilityContext];
  const exactEnds = state.exactEndByContext[state.availabilityContext];
  availability[day] ??= new Set();
  const period = button.dataset.participantPeriod;
  if (availability[day].has(period)) availability[day].delete(period); else availability[day].add(period);
  delete exactStarts[day];
  delete exactEnds[day];
  renderParticipantScreen();
}));
$("#applyExactTime").addEventListener("click", () => {
  const start = $("#exactStart").value;
  const end = $("#exactEnd").value;
  const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  if (!start || !end || toMinutes(start) < 360 || toMinutes(end) <= toMinutes(start) || toMinutes(start) % 30 || toMinutes(end) % 30) {
    return toast("같은 날 오전 6시 이후의 시작·종료 시각을 30분 단위로 선택해주세요.");
  }
  const day = state.participantActiveDay;
  const periods = new Set();
  for (const [period, from, until] of [["morning", 360, 720], ["afternoon", 720, 1080], ["evening", 1080, 1440]]) {
    if (toMinutes(start) < until && toMinutes(end) > from) periods.add(period);
  }
  state.availabilityByContext[state.availabilityContext][day] = periods;
  state.exactStartByContext[state.availabilityContext][day] = start;
  state.exactEndByContext[state.availabilityContext][day] = end;
  renderParticipantScreen();
});
$("#participantParseButton").addEventListener("click", () => applyParticipantNaturalInput($("#participantNaturalInput").value));
$("#participantNaturalInput").addEventListener("input", () => {
  pendingNaturalInput = null;
  $("#participantParseResult").hidden = true;
});
$("#participantNaturalInput").addEventListener("keydown", (event) => { if (event.key === "Enter") applyParticipantNaturalInput(event.currentTarget.value); });
$$('.participant-suggestions button').forEach((button) => button.addEventListener('click', () => { $("#participantNaturalInput").value = button.textContent; applyParticipantNaturalInput(button.textContent); }));
$("#submitAvailability").addEventListener("click", () => submitParticipantAvailability(false));
$("#submitUnavailable").addEventListener("click", () => {
  if (window.confirm("이 기간에 가능한 시간이 없다고 주최자에게 알려드릴까요? 기존에 선택한 시간은 제출되지 않아요.")) submitParticipantAvailability(true);
});
async function submitParticipantAvailability(unavailable) {
  const completed = rangeDays().filter((day) => selectedPeriods(day).size).length;
  if (!completed && !unavailable) return toast("가능한 시간을 하나 이상 선택해주세요.");
  if (state.availabilityContext === "host") {
    $("#reviewName").textContent = $("#meetingName").value.trim();
    $("#reviewCount").textContent = `${$("#participantCount").value}명`;
    $("#reviewPeopleMore").textContent = `+${Math.max(0, Number($("#participantCount").value) - 3)}`;
    $("#reviewRange").textContent = `${state.month + 1}월 ${state.rangeStart}–${state.rangeEnd}일`;
    $("#reviewSchedule").textContent = `${completed}개 날짜 입력`;
    showScreen("review");
    return;
  }
  const button = $("#submitAvailability");
  button.disabled = true;
  $("#submitUnavailable").disabled = true;
  button.textContent = "가능 시간 보내는 중…";
  try {
    const saved = JSON.parse(localStorage.getItem(`meetpick:response:${state.meetingCode}`) || "null");
    const result = await MeetPickApi.submitAvailability(state.meetingCode, {
      availability: serializeAvailability("guest"),
      unavailable,
      displayName: $("#participantName").value.trim(),
      responseId: saved?.responseId,
      editToken: saved?.editToken,
    });
    localStorage.setItem(`meetpick:response:${state.meetingCode}`, JSON.stringify({ responseId: result.responseId, editToken: result.editToken }));
    if (unavailable) { state.availabilityByContext.guest = {}; state.exactStartByContext.guest = {}; state.exactEndByContext.guest = {}; }
    button.textContent = `${completed}일의 가능 시간을 제출했어요 ✓`;
    button.disabled = false;
    $("#submitUnavailable").disabled = false;
    $("#waitingCount").textContent = `${result.responseCount} / ${$("#participantCount").value}명 응답`;
    renderWaitingMessage(unavailable);
    showScreen("waiting");
  } catch (error) {
    button.disabled = false;
    $("#submitUnavailable").disabled = false;
    button.textContent = "가능 시간 다시 제출";
    if (error.message === "MEETING_FINALIZED") {
      try { const { finalization } = await MeetPickApi.getFinal(state.meetingCode); if (finalization) return showFinal(finalization); } catch { /* Show the standard retry message. */ }
    }
    toast(error.message === "MEETING_FULL" ? "참여 인원이 모두 찼어요." : "일정을 보내지 못했어요. 다시 시도해주세요.");
  }
}
async function copyMeetingLink() {
  const link = state.meetingUrl || `https://${$("#meetingLink").textContent}`;
  try { await navigator.clipboard.writeText(link); toast("참여 링크를 복사했어요."); } catch { toast("링크를 길게 눌러 복사해주세요."); }
}
$("#copyLink").addEventListener("click", copyMeetingLink);
$("#resultCopyLink").addEventListener("click", copyMeetingLink);
$("#finalCopyLink").addEventListener("click", copyMeetingLink);
$("#editGuest").addEventListener("click", () => { state.availabilityMode = "manual"; showScreen("participant"); });
$("#checkFinal").addEventListener("click", async () => {
  try {
    const { finalization } = await MeetPickApi.getFinal(state.meetingCode);
    if (finalization) showFinal(finalization); else toast("아직 확정 전이에요. 조금 뒤 다시 확인해주세요.");
  } catch { toast("결과를 확인하지 못했어요. 다시 시도해주세요."); }
});
$("#goHome").addEventListener("click", () => showScreen("home"));
function hostMeetingCodes() {
  return Object.keys(localStorage).filter((key) => /^meetpick:host:[A-Z0-9]+$/i.test(key) && localStorage.getItem(key))
    .map((key) => key.slice("meetpick:host:".length)).reverse();
}
function updateHostListButton() {
  const count = hostMeetingCodes().length;
  $("#resumeHost").hidden = count === 0;
  $("#resumeHost").textContent = count ? `내가 만든 모임 보기 · ${count}` : "내가 만든 모임 보기";
}
async function renderHostMeetings() {
  const list = $("#hostMeetingsList");
  const codes = hostMeetingCodes();
  list.replaceChildren();
  if (!codes.length) { list.textContent = "이 브라우저에서 만든 모임이 아직 없어요."; return; }
  list.textContent = "모임을 불러오는 중이에요.";
  const entries = await Promise.all(codes.map(async (code) => {
    const [meetingResult, finalResult] = await Promise.allSettled([MeetPickApi.getMeeting(code), MeetPickApi.getFinal(code)]);
    return { code, meetingResult, finalResult };
  }));
  if (!$('[data-screen="hostList"]').classList.contains('active')) return;
  list.replaceChildren();
  for (const { code, meetingResult, finalResult } of entries) {
    const meeting = meetingResult.status === "fulfilled" ? meetingResult.value.meeting : null;
    const finalization = finalResult.status === "fulfilled" ? finalResult.value.finalization : null;
    const card = document.createElement("article"); card.className = "host-meeting-card";
    if (meeting) localStorage.setItem(`meetpick:host-info:${code}`, JSON.stringify({name: meeting.name}));
    let cachedName = "";
    try { cachedName = JSON.parse(localStorage.getItem(`meetpick:host-info:${code}`) || "{}").name || ""; } catch { /* Keep the code visible if stored metadata is malformed. */ }
    const head = document.createElement("div"); head.className = "host-meeting-head";
    const icon = document.createElement("span"); icon.className = "host-meeting-icon"; icon.textContent = "✦"; icon.setAttribute("aria-hidden", "true");
    const title = document.createElement("strong"); title.textContent = meeting?.name || cachedName || `모임 ${code}`;
    const badge = document.createElement("span"); badge.className = "host-meeting-badge";
    const errorCode = meetingResult.status === "rejected" ? meetingResult.reason?.message : "";
    badge.textContent = !meeting ? (errorCode === "MEETING_EXPIRED" || errorCode === "MEETING_NOT_FOUND" ? "만료됨" : "확인 불가") : finalization ? "약속 확정" : meeting.responseCount >= meeting.participantLimit ? "응답 완료" : "응답 모으는 중";
    head.append(icon, title, badge); card.append(head);
    const detail = document.createElement("p");
    if (!meeting) detail.textContent = errorCode === "MEETING_EXPIRED" || errorCode === "MEETING_NOT_FOUND" ? "기간이 만료되었거나 찾을 수 없는 모임이에요." : "연결을 확인하고 목록을 새로고침해 주세요.";
    else {
      const range = `${meeting.year}년 ${meeting.month + 1}월 ${meeting.rangeStart}–${meeting.rangeEnd}일`;
      detail.textContent = finalization ? `${meeting.month + 1}월 ${finalization.day}일 · ${finalization.startTime}–${finalization.endTime}` : `${range} · ${meeting.responseCount}/${meeting.participantLimit}명 응답`;
      if (finalResult.status === "rejected") detail.textContent += " · 확정 상태 확인 실패";
    }
    card.append(detail);
    if (meeting) {
      const button = document.createElement("button"); button.type = "button"; button.className = "host-meeting-open";
      button.textContent = finalization ? "확정된 약속 보기 →" : "모임 결과 보기 →";
      button.addEventListener("click", () => openHostMeeting(code)); card.append(button);
    }
    list.append(card);
  }
}
async function openHostMeeting(code) {
  const token = localStorage.getItem(`meetpick:host:${code}`);
  if (!code || !token) return toast("이 기기에 저장된 모임이 없어요.");
  try {
    const { meeting } = await MeetPickApi.getMeeting(code);
    applyMeetingToState(meeting);
    state.hostToken = token;
    state.meetingUrl = `${window.location.origin}/join/${meeting.code}`;
    state.isSharedGuest = false;
    state.resultsReturn = "hostList";
    state.selectedFinalSlot = null;
    $("#finalPicker").hidden = true;
    localStorage.setItem("meetpick:last-host", code);
    $("#meetingLink").textContent = state.meetingUrl.replace(/^https?:\/\//, "");
    $("#completeMeetingName").textContent = meeting.name;
    $("#completeMeetingRange").textContent = `${meeting.month + 1}월 ${meeting.rangeStart}–${meeting.rangeEnd}일`;
    showScreen("results");
  } catch {
    toast("모임을 불러오지 못했어요. 만료되었는지 확인해주세요.");
  }
}
updateHostListButton();
$("#resumeHost").addEventListener("click", () => showScreen("hostList"));
$("#hostListRefresh").addEventListener("click", renderHostMeetings);
renderHostCalendar();
async function initializeSharedMeeting() {
  const match = window.location.pathname.match(/^\/join\/([A-Z0-9]+)\/?$/i);
  if (!match) return;
  showScreen("inviteLoading");
  try {
    const { meeting } = await MeetPickApi.getMeeting(match[1].toUpperCase());
    applyMeetingToState(meeting);
    const { finalization } = await MeetPickApi.getFinal(meeting.code);
    if (finalization) {
      state.meetingUrl = `${window.location.origin}/join/${meeting.code}`;
      state.isSharedGuest = true;
      showFinal(finalization);
      return;
    }
    state.availabilityContext = "guest";
    state.availabilityMode = "natural";
    $("#participantName").value = "";
    state.availabilityByContext.guest = {};
    state.exactStartByContext.guest = {};
    state.exactEndByContext.guest = {};
    const saved = JSON.parse(localStorage.getItem(`meetpick:response:${meeting.code}`) || "null");
    let savedUnavailable = false;
    if (saved?.responseId && saved?.editToken) {
      const { availability, displayName } = await MeetPickApi.getAvailability(meeting.code, saved.responseId, saved.editToken);
      savedUnavailable = !Object.keys(availability).length;
      $("#participantName").value = displayName || "";
      for (const [day, value] of Object.entries(availability)) {
        state.availabilityByContext.guest[day] = new Set(value.periods);
        if (value.startTime) state.exactStartByContext.guest[day] = value.startTime;
        if (value.endTime) state.exactEndByContext.guest[day] = value.endTime;
      }
    }
    state.meetingUrl = window.location.href;
    state.isSharedGuest = true;
    if (saved?.responseId && saved?.editToken) {
      $("#waitingCount").textContent = `${meeting.responseCount} / ${meeting.participantLimit}명 응답`;
      renderWaitingMessage(savedUnavailable);
      showScreen("waiting");
    } else {
      $("#invitationName").textContent = meeting.name;
      $("#invitationRange").textContent = `${meeting.year}년 ${meeting.month + 1}월 ${meeting.rangeStart}일–${meeting.rangeEnd}일`;
      $("#invitationCount").textContent = `${meeting.participantLimit}명`;
      showScreen("invitation");
    }
  } catch {
    toast("유효하지 않거나 만료된 모임 링크예요.");
    window.history.replaceState({}, "", "/");
    showScreen("home");
  }
}
async function restoreHostFromPrivateLink() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const value = params.get('manage');
  if (!value) return false;
  window.history.replaceState({}, '', window.location.pathname + window.location.search);
  const match = value.match(/^([A-Z0-9]+)\.([A-Za-z0-9_-]{20,200})$/i);
  if (!match) { toast("올바르지 않은 주최자 링크예요."); return true; }
  const [, code, token] = match;
  try {
    await MeetPickApi.getResults(code, token);
    localStorage.setItem(`meetpick:host:${code}`, token);
    updateHostListButton();
    await openHostMeeting(code);
  } catch { toast("주최자 링크를 확인하지 못했어요. 링크와 모임 만료 여부를 확인해주세요."); }
  return true;
}
restoreHostFromPrivateLink().then((restoring) => {
  if (!restoring) {
    if (window.location.pathname === '/' && new URLSearchParams(window.location.search).get('create') === '1') {
      window.history.replaceState({}, '', '/');
      $("#startButton").click();
    } else initializeSharedMeeting();
  }
});
const notificationHost = new URLSearchParams(window.location.search).get('host');
if (notificationHost && /^[A-Z0-9]+$/i.test(notificationHost) && localStorage.getItem(`meetpick:host:${notificationHost}`)) {
  openHostMeeting(notificationHost);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !state.meetingCode) return;
  if ($('[data-screen="results"]').classList.contains('active') && $("#finalPicker").hidden) renderResultsScreen();
  if ($('[data-screen="waiting"]').classList.contains('active')) $("#checkFinal").click();
});
