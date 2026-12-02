/**
 * Event details for guest SMS (date/time and venue, like the invitation
 * email), kept short and in the plain GSM character set: one curly quote,
 * "…" or em dash switches the whole SMS to Unicode, which allows only 70
 * characters per segment instead of 160 and roughly doubles the cost.
 */

const SMART_TO_PLAIN: Array<[RegExp, string]> = [
  [/[‘’‚′]/g, "'"],
  [/[“”„″]/g, '"'],
  [/[–—−]/g, "-"],
  [/…/g, "..."],
  [/[   ]/g, " "],
];

/** Normalise smart punctuation and whitespace so text stays GSM-7. */
export const toSmsText = (value: unknown): string => {
  let text = String(value ?? "");
  for (const [pattern, plain] of SMART_TO_PLAIN) text = text.replace(pattern, plain);
  return text.replace(/\s+/g, " ").trim();
};

/** Shorten to `max` characters, ending in "..." (GSM-safe). */
export const clipSms = (value: unknown, max: number): string => {
  const text = toSmsText(value);
  return text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text;
};

const MONTHS =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i;

/**
 * The event "date" field is free text. Only show it when it reads like a date
 * or time; some events hold a tagline there instead.
 */
const looksLikeDate = (text: string) =>
  MONTHS.test(text) ||
  /\b(19|20)\d{2}\b/.test(text) ||
  /\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/.test(text) ||
  /\b\d{1,2}(:\d{2})?\s?(am|pm)\b/i.test(text);

/** Lines such as "Date: Saturday, 9th January 2027", "Time: 6:00 PM" and "Venue: Eko Hotels". */
export const eventDetailLines = (
  event: { date?: unknown; time?: unknown; location?: unknown } | null | undefined,
) => {
  const lines: string[] = [];
  const date = clipSms(event?.date, 60);
  if (date && looksLikeDate(date)) lines.push(`Date: ${date}`);
  const time = clipSms(event?.time, 30);
  if (time) lines.push(`Time: ${time}`);
  const venue = clipSms(event?.location, 80);
  if (venue) lines.push(`Venue: ${venue}`);
  return lines;
};
