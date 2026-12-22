/**
 * The list of food orders. One order can be reported up to four times (bank SMS, UPI app SMS, bank
 * mail, the food app's own mail at delivery), so every report is first matched to what's there.
 * Pure: no storage, no network.
 */
import { isoDate } from "./dates.ts";

/** Who reported it: an SMS, the bank's mail, or the food app's own order mail. */
export type Via = "sms" | "bank" | "app";

/** One paid food order. The SMS or mail text itself (balance, account number) is never stored. */
export interface FoodOrder {
  id: string;
  at: string;
  date: string;
  app: string;
  amount?: number;
  ref?: string; // last 6 digits of the UPI reference
  orderId?: string; // the food app's own order number
  place?: string; // restaurant and dishes, only from the food app's mail
  items?: string;
  via?: Via[];
  ask?: boolean; // the rules weren't sure; waiting for his yes or no
  no?: boolean; // he said no; kept hidden so the same payment doesn't ask again
}

export interface Report {
  at: number;
  via: Via;
  sure: boolean;
  app: string;
  amount?: number;
  ref?: string;
  orderId?: string;
  place?: string;
  items?: string;
}

/** What this report changed: a new order, a new question, a "no" that turned out untrue, or nothing. */
export type News = "order" | "ask" | "caught" | null;

const MIN = 60_000;

function isSame(o: FoodOrder, r: Report, partly: boolean): boolean {
  if (o.app !== r.app) return false;
  if (o.ref && r.ref) return o.ref === r.ref; // same payment however late the text is; different = a new order
  if (o.orderId && r.orderId) return o.orderId === r.orderId;
  // Payment texts land together. The food app's mail comes at delivery: hours after the payment,
  // or just before it when he pays at the door.
  const later = (r.at - Date.parse(o.at)) / MIN;
  const [rMail, oMail] = [r.via === "app", !!o.via?.includes("app")];
  const [before, after] = rMail ? [90, 240] : oMail ? [240, 90] : [90, 90];
  if (later < -before || later > after) return false;
  if (!o.amount || !r.amount || Math.abs(o.amount - r.amount) <= 1) return true;
  // Payment and bill can differ: wallet credits, a tip. Only when nothing matched exactly.
  return partly && rMail !== oMail && Math.abs(later) <= 150 && Math.min(o.amount, r.amount) / Math.max(o.amount, r.amount) >= 0.5;
}

export function addReport(list: FoodOrder[], r: Report, id: string): { list: FoodOrder[]; order: FoodOrder; news: News } {
  const o = list.findLast((x) => isSame(x, r, false)) ?? list.findLast((x) => isSame(x, r, true));
  const at = new Date(Math.min(r.at, o ? Date.parse(o.at) : r.at));
  const base = { at: at.toISOString(), date: isoDate(at, "Asia/Kolkata") };
  if (!o) {
    const order: FoodOrder = { id, ...base, app: r.app, amount: r.amount, ref: r.ref, orderId: r.orderId, place: r.place, items: r.items, via: [r.via], ...(r.sure ? {} : { ask: true }) };
    return { list: sorted([...list, order]), order, news: r.sure ? "order" : "ask" };
  }
  // A bank alert only repeats what he already answered; the food app's own mail settles it.
  const caught = !!o.no && r.sure && r.via === "app";
  const settled = !!o.ask && r.sure;
  const order: FoodOrder = {
    ...o,
    ...base,
    amount: Math.max(o.amount ?? 0, r.amount ?? 0) || undefined,
    ref: o.ref ?? r.ref,
    orderId: o.orderId ?? r.orderId,
    place: o.place ?? r.place,
    items: o.items ?? r.items,
    via: [...new Set([...(o.via ?? []), r.via])],
    ask: o.ask && !r.sure ? true : undefined,
    no: o.no && !caught ? true : undefined,
  };
  return { list: sorted(list.map((x) => (x === o ? order : x))), order, news: caught ? "caught" : settled ? "order" : null };
}

const sorted = (l: FoodOrder[]) => l.sort((a, b) => a.at.localeCompare(b.at)).slice(-200);

/** Orders since a date. Open questions and his "no"s don't count. */
export function countSince(list: FoodOrder[], date: string) {
  const w = list.filter((o) => !o.ask && !o.no && o.date > date);
  return { orders: w.length, total: Math.round(w.reduce((n, o) => n + (o.amount ?? 0), 0)) };
}
