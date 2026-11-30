const DAY = 86_400_000;

/** YYYY-MM-DD for a Date in the given time zone (defaults to the device's zone). */
export function isoDate(d: Date = new Date(), timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Today in India — used on the server, where the clock is UTC. */
export function todayIST(): string {
  return isoDate(new Date(), "Asia/Kolkata");
}

function toUTC(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY);
}

export function addDays(iso: string, n: number): string {
  return new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);
}

/** Monday of the week containing iso. */
export function weekStart(iso: string): string {
  const dow = new Date(toUTC(iso)).getUTCDay(); // 0 = Sun
  return addDays(iso, -((dow + 6) % 7));
}

export function isMonday(iso: string): boolean {
  return new Date(toUTC(iso)).getUTCDay() === 1;
}

export function prettyDate(iso: string): string {
  return new Date(toUTC(iso)).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
