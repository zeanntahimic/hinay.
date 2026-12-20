// "Did the student's text really say that?" Simple word checks, no AI involved.
// They decide whether an exam may move, and catch dates and times the AI made up.
// Understands English and common Filipino day words.

import type { Item } from "../state";
import { diff, parse, today } from "../utils";

const DAYS = [
  "sun|sunday|linggo", "mon|monday|lunes", "tue|tues|tuesday|martes", "wed|weds|wednesday|miyerkules|miyerkoles",
  "thu|thur|thurs|thursday|huwebes", "fri|friday|biyernes", "sat|saturday|sabado",
];
const MONTHS = [
  "jan|january|enero", "feb|february|pebrero", "mar|march|marso", "apr|april|abril", "may|mayo", "jun|june|hunyo",
  "jul|july|hulyo", "aug|august|agosto", "sep|sept|september|setyembre", "oct|october|oktubre", "nov|november|nobyembre", "dec|december|disyembre",
];
const has = (text: string, pattern: string) => new RegExp(`(?<![\\w])(?:${pattern})(?![\\w])`, "i").test(text);

export function mentionsDate(text: string, date: string) {
  const d = parse(date), day = `0?${d.getDate()}(?:st|nd|rd|th)?`, m = d.getMonth() + 1, away = diff(today(), date);
  const month = `(?:${MONTHS[m - 1]})\\.?`;
  if (text.includes(date)) return true;
  // "Dec 21", and lists and ranges like "Dec 21, 23 and 28" or "Dec 21-23"
  if (has(text, `${month}\\s*(?:\\d{1,2}(?:st|nd|rd|th)?\\s*(?:,|-|–|&|/|and|to|at)\\s*)*${day}`)) return true;
  if (has(text, `${day}\\s+(?:of\\s+|ng\\s+)?${month}`)) return true;
  if (has(text, `0?${m}[/-]0?${d.getDate()}(?:[/-]\\d{2,4})?|0?${d.getDate()}[/-]0?${m}(?:[/-]\\d{2,4})?`)) return true;
  if (has(text, `${d.getDate()}(?:st|nd|rd|th)`)) return true;
  // A day name alone means one of the next two weeks.
  if (away >= 0 && away <= 13 && has(text, DAYS[d.getDay()])) return true;
  if (away === 0) return has(text, "today|tonight|ngayon|mamaya");
  if (away === 1) return has(text, "tomorrow|tmrw|tmr|bukas");
  return away === 2 && has(text, "day after tomorrow|samakalawa");
}

export function mentionsTime(text: string, time: string) {
  const [h, min] = time.split(":").map(Number), h12 = h % 12 || 12, mm = String(min).padStart(2, "0");
  const ap = h >= 12 ? "p" : "a", meridiem = "[ap]\\.?\\s?m\\.?|nn";
  const clock = min ? `0?${h12}[:.]${mm}` : `0?${h12}(?:[:.]00)?`;
  if (has(text, `${clock}\\s*(?:${ap}\\.?\\s?m\\.?${h === 12 ? "|nn|noon" : ""})`)) return true;
  if (h === 12 && !min && has(text, "noon|tanghali")) return true;
  if (has(text, `${clock}\\s*(?:ng|sa)\\s*(?:${ap === "a" ? "umaga" : "hapon|gabi|tanghali"})`)) return true;
  // "9-11 am" and "1:00 to 2:30 PM": the first time has no am or pm of its own
  if (has(text, `${clock}\\s*(?:-|–|to)\\s*\\d{1,2}(?:[:.]\\d{2})?\\s*(?:${meridiem})`)) return true;
  // "13:00", "1300H", or "1:00" with no am or pm
  if (has(text, `0?${h}:${mm}(?!\\s*(?:${meridiem}))|${String(h).padStart(2, "0")}${mm}\\s?h(?:rs)?`)) return true;
  return has(text, `0?${h12}[:.]${mm}(?!\\s*(?:${meridiem}))`);
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const GENERIC = /^(exam|exams|final|finals|midterm|midterms|long|test|quiz|deadline|report|project|paper|submission|the|and|for|with)$/;

/** Is this text about this item? Checks the course ("CMSC 142" or just "142") and unusual title words. */
export function mentionsItem(text: string, item: Pick<Item, "title" | "course">) {
  if (item.course && squash(text).includes(squash(item.course))) return true;
  const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/));
  const numbers = `${item.course} ${item.title}`.match(/\d{2,}/g) ?? [];
  if (numbers.some((n) => words.has(n))) return true;
  return item.title.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 4 && !GENERIC.test(w) && words.has(w));
}
