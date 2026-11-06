(function initMeetPickParser(root, factory) {
  const parser = factory();
  if (typeof module === "object" && module.exports) module.exports = parser;
  root.MeetPickParser = parser;
}(typeof globalThis !== "undefined" ? globalThis : this, function createMeetPickParser() {
  "use strict";

  const PERIOD_NAMES = { morning: "오전", afternoon: "오후", evening: "저녁" };
  const WEEKDAY_INDEX = { 일요일: 0, 월요일: 1, 화요일: 2, 수요일: 3, 목요일: 4, 금요일: 5, 토요일: 6 };

  function unique(values) {
    return [...new Set(values)];
  }

  function candidateDays(context) {
    if (!context || !Number.isInteger(context.rangeStart) || !Number.isInteger(context.rangeEnd)) return [];
    return Array.from({ length: context.rangeEnd - context.rangeStart + 1 }, (_, index) => context.rangeStart + index);
  }

  function normalize(text) {
    return String(text || "")
      .replace(/[，、]/g, ",")
      .replace(/(\d{1,2})\s*일\s*(?:과|와|이랑|하고|,|\s+)\s*(?=\d{1,2}\s*일)/g, "$1,")
      .replace(/\s+/g, " ")
      .trim();
  }

  function meridiemMarkers(text) {
    const markers = [];
    if (/새벽|아침|오전/.test(text)) markers.push("morning");
    if (/낮|오후/.test(text)) markers.push("afternoon");
    if (/저녁|밤/.test(text)) markers.push("night");
    return unique(markers);
  }

  function to24Hour(hour, meridiem) {
    if (hour < 0 || hour > 23) return null;
    if (hour >= 13 || hour === 0) return hour;
    if (meridiem === "morning") return hour === 12 ? 0 : hour;
    if (meridiem === "afternoon") return hour === 12 ? 12 : hour + 12;
    if (meridiem === "night") return hour === 12 ? 0 : hour + 12;
    return null;
  }

  function periodForHour(hour24) {
    if (hour24 < 12) return "morning";
    if (hour24 < 18) return "afternoon";
    return "evening";
  }

  function formatHour(hour24) {
    return `${String(hour24).padStart(2, "0")}:00`;
  }

  function parseTime(text, forcedMeridiem = null) {
    const normalized = text.replace(/자정/g, "밤 12시").replace(/정오/g, "오후 12시");
    const markers = meridiemMarkers(normalized);
    if (markers.length > 1 && !/부터|~|〜|–|-/.test(normalized)) {
      if (!/다|모두|전부/.test(normalized)) return { status: "unsupported", reason: "conflicting_time_periods" };
      return {
        status: "applied",
        periods: markers.map((marker) => marker === "night" ? "evening" : marker),
        startTime: null,
        endTime: null,
      };
    }

    const ownMeridiem = markers[0] || null;
    const meridiem = ownMeridiem || forcedMeridiem;
    const rangeMatch = normalized.match(/(\d{1,2})\s*시\s*(?:부터|~|〜|–|-)\s*(\d{1,2})\s*시(?:까지)?/);
    const hourMatch = normalized.match(/(\d{1,2})\s*시/);

    if (!hourMatch) {
      if (/하루\s*종일|종일|언제든/.test(normalized)) {
        return { status: "applied", periods: ["morning", "afternoon", "evening"], startTime: null, endTime: null };
      }
      if (!meridiem) return { status: "unsupported", reason: "missing_time" };
      const period = meridiem === "night" ? "evening" : meridiem;
      return { status: "applied", periods: [period], startTime: null, endTime: null };
    }

    const spokenHour = Number(hourMatch[1]);
    if (spokenHour > 23) return { status: "unsupported", reason: "invalid_hour" };
    if (spokenHour <= 12 && !meridiem) return { status: "clarify", reason: "meridiem", hour: spokenHour };

    const startHour = spokenHour >= 13 || spokenHour === 0 ? spokenHour : to24Hour(spokenHour, meridiem);
    if (startHour == null) return { status: "unsupported", reason: "invalid_hour" };
    let endTime = null;
    if (rangeMatch) {
      const spokenEnd = Number(rangeMatch[2]);
      if (spokenEnd > 23) return { status: "unsupported", reason: "invalid_hour" };
      let endHour = spokenEnd >= 13 || spokenEnd === 0 ? spokenEnd : to24Hour(spokenEnd, meridiem);
      if (endHour != null && endHour <= startHour && meridiem === "night") endHour += 24;
      if (endHour == null || endHour === startHour || endHour > 24) return { status: "unsupported", reason: "invalid_time_range" };
      endTime = endHour === 24 ? "24:00" : formatHour(endHour);
    }
    const period = periodForHour(startHour);
    const orderedPeriods = ["morning", "afternoon", "evening"];
    const endHourValue = endTime ? Number(endTime.slice(0, 2)) || 24 : null;
    const periods = endHourValue
      ? orderedPeriods.filter((name) => {
        const [from, to] = { morning: [6, 12], afternoon: [12, 18], evening: [18, 24] }[name];
        return startHour < to && endHourValue > from;
      })
      : /\d{1,2}\s*시\s*(?:이후|부터)/.test(normalized)
        ? orderedPeriods.slice(orderedPeriods.indexOf(period))
        : [period];
    if (!periods.length) return { status: "unsupported", reason: "outside_day_hours" };
    return {
      status: "applied",
      periods,
      startTime: formatHour(startHour),
      endTime,
      ownMeridiem,
    };
  }

  function extractExclusions(text) {
    const days = [];
    const spans = [];
    const pattern = /((?:\d{1,2}\s*,\s*)*\d{1,2})\s*일(?:은|는|을|를)?\s*(?:빼고|제외(?:하고|하면)?|말고)/g;
    for (const match of text.matchAll(pattern)) {
      days.push(...match[1].match(/\d{1,2}/g).map(Number));
      spans.push([match.index, match.index + match[0].length]);
    }
    return { days: unique(days), spans };
  }

  function overlaps(spans, start, end) {
    return spans.some(([spanStart, spanEnd]) => start < spanEnd && end > spanStart);
  }

  function daysForSelector(selector, context) {
    const days = candidateDays(context);
    if (["매일", "모두", "전부"].includes(selector)) return days;
    if (selector === "평일") return days.filter((day) => ![0, 6].includes(new Date(context.year, context.month, day).getDay()));
    if (selector === "주말") return days.filter((day) => [0, 6].includes(new Date(context.year, context.month, day).getDay()));
    if (Object.hasOwn(WEEKDAY_INDEX, selector)) {
      return days.filter((day) => new Date(context.year, context.month, day).getDay() === WEEKDAY_INDEX[selector]);
    }
    return [];
  }

  function extractAnchors(text, context, exclusionSpans) {
    const anchors = [];
    const occupied = [...exclusionSpans];
    const rangePattern = /(\d{1,2})\s*일?\s*(?:부터|~|〜|–|-)\s*(\d{1,2})\s*일(?:까지)?(?:에는|엔|은|는|에)?/g;
    for (const match of text.matchAll(rangePattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (overlaps(exclusionSpans, start, end)) continue;
      const first = Math.min(Number(match[1]), Number(match[2]));
      const last = Math.max(Number(match[1]), Number(match[2]));
      anchors.push({ start, end, days: Array.from({ length: last - first + 1 }, (_, index) => first + index), source: "date_range" });
      occupied.push([start, end]);
    }

    const listPattern = /((?:\d{1,2}\s*,\s*)*\d{1,2})\s*일(?:에는|엔|은|는|에)?/g;
    for (const match of text.matchAll(listPattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (overlaps(occupied, start, end)) continue;
      anchors.push({ start, end, days: unique(match[1].match(/\d{1,2}/g).map(Number)), source: "date_list" });
      occupied.push([start, end]);
    }

    const groupPattern = /(평일|주말|매일|모두|전부|월요일|화요일|수요일|목요일|금요일|토요일|일요일)(?:에는|엔|은|는|에)?/g;
    for (const match of text.matchAll(groupPattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (overlaps(occupied, start, end)) continue;
      anchors.push({ start, end, days: daysForSelector(match[1], context), source: "group" });
      occupied.push([start, end]);
    }
    return anchors.sort((a, b) => a.start - b.start);
  }

  function parseAvailability(rawText, context, options = {}) {
    const text = normalize(rawText);
    const candidates = candidateDays(context);
    if (!text) return { status: "unsupported", reason: "empty_input", schedules: [] };
    if (!candidates.length) return { status: "unsupported", reason: "missing_candidate_range", schedules: [] };
    // The current availability model stores a start but not an end; never silently discard an end time.
    const remainingConstraints = text.replace(/(?:아침|오전|낮|오후|저녁|밤)\s*\d{1,2}\s*시\s*(?:부터|~|〜|–|-)\s*\d{1,2}\s*시\s*까지/g, "");
    if (/\d\s*시\s*(?:까지|전|이전|부터\s*\d|[~〜–-]\s*\d)/.test(remainingConstraints) || /\d\s*시간|\d\s*시\s*\d+\s*분|\d\s*시\s*반|불가|안\s*(?:돼|되|됨|가능)|못\s*(?:해|가|함)|시간(?:이|은)?\s*없|(?:이후|부터|시)\s*말고|아니(?:고|라)/.test(text)) {
      return { status: "unsupported", reason: "unsupported_time_constraint", schedules: [] };
    }
    if (/내일|모레|글피|다음\s*주|다다음|이번\s*주|(?:첫째|둘째|셋째|넷째|마지막)\s*주|공휴일|휴일|매주\s*[월화수목금토일]{2,}|또는|혹은/.test(text)) {
      return { status: "unsupported", reason: "relative_date", schedules: [] };
    }
    const statedMonth = text.match(/(\d{1,2})\s*월/);
    if (statedMonth && Number(statedMonth[1]) !== context.month + 1) {
      return { status: "unsupported", reason: "different_month", schedules: [] };
    }
    if (/(평일|주말|월요일|화요일|수요일|목요일|금요일|토요일|일요일)(?:은|는|을|를)?\s*(?:빼고|제외|말고)/.test(text)) {
      return { status: "unsupported", reason: "group_exclusion", schedules: [] };
    }

    const exclusions = extractExclusions(text);
    const candidateSet = new Set(candidates);
    const excludedSet = new Set(exclusions.days);
    const anchors = extractAnchors(text, context, exclusions.spans);
    // Adjacent weekday selectors share the following time, e.g. "토요일 일요일 저녁".
    for (let index = 0; index + 1 < anchors.length;) {
      const current = anchors[index], next = anchors[index + 1];
      const between = text.slice(current.end, next.start);
      if (current.source === "group" && next.source === "group" && /^(?:\s|,|과|와|이랑|하고)*$/.test(between)) {
        current.days = unique([...current.days, ...next.days]);
        current.end = next.end;
        anchors.splice(index + 1, 1);
      } else index += 1;
    }
    if (!anchors.length) anchors.push({ start: 0, end: 0, days: candidates, source: "candidate_range" });

    const schedules = [];
    const ignoredDays = [];
    const ambiguousCount = anchors.filter((anchor, index) => {
      const clause = text.slice(anchor.start, anchors[index + 1]?.start ?? text.length);
      const match = clause.match(/(\d{1,2})\s*시/);
      return match && Number(match[1]) <= 12 && !meridiemMarkers(clause).length;
    }).length;
    if (ambiguousCount > 1) return { status: "unsupported", reason: "multiple_ambiguous_times", schedules: [] };
    for (let index = 0; index < anchors.length; index += 1) {
      const anchor = anchors[index];
      const clauseEnd = anchors[index + 1]?.start ?? text.length;
      const clauseText = text.slice(anchor.start, clauseEnd);
      const ownMarkers = meridiemMarkers(clauseText);
      const clauseMeridiem = ownMarkers[0] || options.forcedMeridiem || null;
      const time = parseTime(clauseText, clauseMeridiem);
      if (time.status === "clarify") {
        return { status: "clarify", reason: time.reason, hour: time.hour, schedules: [] };
      }
      if (time.status !== "applied") {
        return { status: "unsupported", reason: time.reason, schedules: [] };
      }
      const validDays = unique(anchor.days).filter((day) => {
        const valid = candidateSet.has(day) && !excludedSet.has(day);
        if (!valid && !excludedSet.has(day)) ignoredDays.push(day);
        return valid;
      });
      if (!validDays.length) continue;
      schedules.push({
        days: validDays,
        periods: time.periods,
        startTime: time.startTime,
        endTime: time.endTime,
        source: anchor.source,
      });
    }

    if (!schedules.length) return { status: "unsupported", reason: "no_matching_dates", schedules: [], ignoredDays: unique(ignoredDays) };
    return {
      status: "applied",
      schedules,
      ignoredDays: unique(ignoredDays),
      excludedDays: exclusions.days.filter((day) => candidateSet.has(day)),
      engine: "rules-v1",
    };
  }

  return { parseAvailability, parseTime, PERIOD_NAMES };
}));
