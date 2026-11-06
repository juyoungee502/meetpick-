import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const VALID_PERIODS = new Set(["morning", "afternoon", "evening"]);
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 7) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

function randomToken() {
  return randomBytes(24).toString("base64url");
}

function cleanAvailability(input, rangeStart, rangeEnd) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const cleaned = {};
  for (const [rawDay, value] of Object.entries(input)) {
    const day = Number(rawDay);
    if (!Number.isInteger(day) || day < rangeStart || day > rangeEnd || !value || typeof value !== "object") continue;
    const periods = [...new Set(Array.isArray(value.periods) ? value.periods.filter((period) => VALID_PERIODS.has(period)) : [])];
    const startTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(value.startTime || "") ? value.startTime : null;
    const endTime = /^(?:([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(value.endTime || "") ? value.endTime : null;
    if (!periods.length) continue;
    if (endTime && (!startTime || endTime <= startTime)) continue;
    cleaned[day] = { periods, startTime, endTime };
  }
  return cleaned;
}

function publicMeeting(record) {
  return {
    code: record.code,
    name: record.name,
    participantLimit: record.participantLimit,
    year: record.year,
    month: record.month,
    rangeStart: record.rangeStart,
    rangeEnd: record.rangeEnd,
    responseCount: record.responses.length,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

function calculateResults(record) {
  const slotCounts = new Map();
  const bounds = { morning: [360, 720], afternoon: [720, 1080], evening: [1080, 1440] };
  const minutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const format = (value) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  for (const [participantIndex, response] of record.responses.entries()) {
    for (const [rawDay, value] of Object.entries(response.availability)) {
      const day = Number(rawDay);
      const responseSlots = new Set();
      for (const period of value.periods) {
        const [start, end] = bounds[period];
        const effectiveStart = value.startTime ? Math.max(start, minutes(value.startTime)) : start;
        const effectiveEnd = value.endTime ? Math.min(end, minutes(value.endTime)) : end;
        for (let minute = Math.ceil(effectiveStart / 30) * 30; minute + 30 <= effectiveEnd; minute += 30) {
          const key = `${day}:${period}:${minute}`;
          responseSlots.add(key);
        }
      }
      for (const key of responseSlots) {
          if (!slotCounts.has(key)) slotCounts.set(key, new Set());
          slotCounts.get(key).add(participantIndex);
      }
    }
  }
  const slots = [...slotCounts.entries()].map(([key, people]) => {
    const [day, period, minute] = key.split(":");
    return { day: Number(day), period, startTime: format(Number(minute)), endTime: format(Number(minute) + 30), count: people.size, participantIndexes: [...people], total: record.responses.length };
  }).sort((a, b) => b.count - a.count || a.day - b.day || a.startTime.localeCompare(b.startTime));
  const merged = [];
  for (const slot of slots) {
    const previous = merged[merged.length - 1];
    if (previous && previous.day === slot.day && previous.count === slot.count && previous.endTime === slot.startTime && previous.participantIndexes.join(',') === slot.participantIndexes.join(',')) previous.endTime = slot.endTime;
    else merged.push({ ...slot });
  }
  return {
    meeting: publicMeeting(record),
    totalResponses: record.responses.length,
    participants: record.responses.map((response, index) => ({
      label: response.isHost || index === 0 ? "주최자" : (response.displayName || `참여자 ${index}`),
      isHost: Boolean(response.isHost || index === 0),
      availability: response.availability,
    })),
    slots,
    bestSlots: merged.filter((slot) => slot.count === (slots[0]?.count || 0)),
  };
}

export class MeetingsStore {
  constructor({ filePath = null } = {}) {
    this.filePath = filePath;
    this.records = new Map();
    this.writeQueue = Promise.resolve();
  }

  async load() {
    if (!this.filePath) return;
    try {
      const data = JSON.parse(await readFile(this.filePath, "utf8"));
      this.records = new Map(Object.entries(data.meetings || {}));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  async persist() {
    if (!this.filePath) return;
    const payload = JSON.stringify({ meetings: Object.fromEntries(this.records) }, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const temporaryPath = `${this.filePath}.tmp`;
      await writeFile(temporaryPath, payload, "utf8");
      await rename(temporaryPath, this.filePath);
    });
    await this.writeQueue;
  }

  async createMeeting(input) {
    const name = String(input.name || "").trim().slice(0, 30);
    const participantLimit = Number(input.participantLimit);
    const year = Number(input.year);
    const month = Number(input.month);
    const rangeStart = Number(input.rangeStart);
    const rangeEnd = Number(input.rangeEnd);
    if (name.length < 2) throw new Error("INVALID_NAME");
    if (!Number.isInteger(participantLimit) || participantLimit < 2 || participantLimit > 30) throw new Error("INVALID_PARTICIPANT_LIMIT");
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 0 || month > 11) throw new Error("INVALID_MONTH");
    if (!Number.isInteger(rangeStart) || !Number.isInteger(rangeEnd) || rangeStart < 1 || rangeEnd < rangeStart || rangeEnd > new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) throw new Error("INVALID_RANGE");

    let code = randomCode();
    while (this.records.has(code)) code = randomCode();
    const hostToken = randomToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000).toISOString();
    const hostAvailability = cleanAvailability(input.hostAvailability, rangeStart, rangeEnd);
    const record = {
      code,
      name,
      participantLimit,
      year,
      month,
      rangeStart,
      rangeEnd,
      hostToken,
      createdAt: now.toISOString(),
      expiresAt,
      responses: [{
        id: `host_${randomCode(5)}`,
        editToken: hostToken,
        displayName: "주최자",
        availability: hostAvailability,
        isHost: true,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }],
    };
    this.records.set(code, record);
    await this.persist();
    return { meeting: publicMeeting(record), hostToken };
  }

  getMeeting(code) {
    const record = this.records.get(String(code || "").toUpperCase());
    return record && new Date(record.expiresAt).getTime() >= Date.now() ? publicMeeting(record) : null;
  }

  getAvailability(code, responseId, editToken) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    const response = record.responses.find((item) => item.id === responseId && item.editToken === editToken && !item.isHost);
    if (!response) throw new Error("INVALID_EDIT_TOKEN");
    return { availability: response.availability, displayName: response.displayName || null };
  }

  async submitAvailability(code, input) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    if (record.finalization) throw new Error("MEETING_FINALIZED");
    const availability = input.unavailable === true ? {} : cleanAvailability(input.availability, record.rangeStart, record.rangeEnd);
    if (!Object.keys(availability).length && input.unavailable !== true) throw new Error("EMPTY_AVAILABILITY");
    const displayName = String(input.displayName || "").trim();
    if (displayName.length > 20 || /[\x00-\x1f\x7f]/.test(displayName)) throw new Error("INVALID_DISPLAY_NAME");

    const responseId = String(input.responseId || "");
    const editToken = String(input.editToken || "");
    let response = responseId ? record.responses.find((item) => item.id === responseId && item.editToken === editToken && !item.isHost) : null;
    if (responseId && !response) throw new Error("INVALID_EDIT_TOKEN");
    const now = new Date().toISOString();
    if (response) {
      response.availability = availability;
      if (Object.hasOwn(input, "displayName")) response.displayName = displayName || null;
      response.updatedAt = now;
    } else {
      if (record.responses.length >= record.participantLimit) throw new Error("MEETING_FULL");
      response = {
        id: `guest_${randomCode(7)}`,
        editToken: randomToken(),
        displayName: displayName || null,
        availability,
        isHost: false,
        createdAt: now,
        updatedAt: now,
      };
      record.responses.push(response);
    }
    await this.persist();
    return { responseId: response.id, editToken: response.editToken, responseCount: record.responses.length };
  }

  getResults(code, hostToken) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    if (!hostToken || hostToken !== record.hostToken) throw new Error("INVALID_HOST_TOKEN");
    return calculateResults(record);
  }

  getFinal(code) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    return { finalization: record.finalization || null };
  }

  async updateLimit(code, hostToken, limit) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    if (!hostToken || hostToken !== record.hostToken) throw new Error("INVALID_HOST_TOKEN");
    if (record.finalization) throw new Error("MEETING_FINALIZED");
    if (!Number.isInteger(limit) || limit < 2 || limit > 30 || limit < record.responses.length) throw new Error("INVALID_PARTICIPANT_LIMIT");
    record.participantLimit = limit;
    await this.persist();
    return {meeting: publicMeeting(record)};
  }

  async finalize(code, hostToken, input) {
    const record = this.records.get(String(code || "").toUpperCase());
    if (!record) throw new Error("MEETING_NOT_FOUND");
    if (new Date(record.expiresAt).getTime() < Date.now()) throw new Error("MEETING_EXPIRED");
    if (!hostToken || hostToken !== record.hostToken) throw new Error("INVALID_HOST_TOKEN");
    if (record.finalization) throw new Error("MEETING_FINALIZED");
    if (record.responses.length < record.participantLimit) throw new Error("RESPONSES_INCOMPLETE");
    const { day, startTime, endTime } = input;
    if (!Number.isInteger(day) || day < record.rangeStart || day > record.rangeEnd || !/^([01]\d|2[0-3]):(00|30)$/.test(startTime || "") || !/^(?:([01]\d|2[0-3]):(00|30)|24:00)$/.test(endTime || "") || startTime < "06:00" || endTime <= startTime) throw new Error("INVALID_FINAL_TIME");
    const min = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    const format = (value) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
    const slots = calculateResults(record).slots;
    for (let minute = min(startTime); minute < min(endTime); minute += 30) {
      if (!slots.some((slot) => slot.day === day && slot.startTime === format(minute) && slot.count === record.participantLimit)) throw new Error("NOT_ALL_AVAILABLE");
    }
    record.finalization = { day, startTime, endTime, finalizedAt: new Date().toISOString() };
    await this.persist();
    return { finalization: record.finalization };
  }
}

export { calculateResults, cleanAvailability };
