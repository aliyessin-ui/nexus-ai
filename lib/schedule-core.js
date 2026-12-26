"use strict";
// Scheduled-task timezone math (pure). Extracted verbatim from the
// SCHEDULE_PURE block in server.js; normalizeSchedules /
// validateSchedule / scheduleSubstitute stay in server.js (outside the
// markers, they touch store/workflow state).

function validTimeZone(tz) {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
function tzOffsetMs(timeZone, date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const p = {};
  for (const part of parts) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}
function zonedWallToUtc(timeZone, y, mo, d, h, mi) {
  let guess = Date.UTC(y, mo - 1, d, h, mi, 0);
  for (let i = 0; i < 3; i++) {
    const next = Date.UTC(y, mo - 1, d, h, mi, 0) - tzOffsetMs(timeZone, new Date(guess));
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}
function zonedParts(timeZone, date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
  }).formatToParts(date);
  const p = {};
  for (const part of parts) p[part.type] = part.value;
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { year: +p.year, month: +p.month, day: +p.day, weekday: days[p.weekday] };
}
// Next run strictly after `from` for daily, or weekly on `weekday` (0=Sun).
function computeNextRun({ frequency, weekday, time, timezone }, from = new Date()) {
  const [h, mi] = String(time).split(":").map(Number);
  const start = zonedParts(timezone, from);
  for (let add = 0; add < 9; add++) {
    const base = new Date(Date.UTC(start.year, start.month - 1, start.day + add));
    const y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
    if (frequency === "weekly" && base.getUTCDay() !== weekday) continue;
    const candidate = zonedWallToUtc(timezone, y, mo, d, h, mi);
    if (candidate.getTime() > from.getTime()) return candidate;
  }
  return new Date(from.getTime() + 24 * 3600 * 1000);
}

module.exports = { validTimeZone, tzOffsetMs, zonedWallToUtc, zonedParts, computeNextRun };
