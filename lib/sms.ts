import "server-only";
import { claimReminder, kvGet, kvSet } from "./db";
import { addDays, todayIST } from "./dates";
import { sendToAll } from "./push";

/** One paid food order. The SMS text itself (balance, account number) is never stored. */
export interface FoodOrder {
  at: string;
  date: string;
  app: string;
  amount: number;
}

const KEY = "gym:sms:food";
const SAME_ORDER_MS = 10 * 60_000; // the bank and the UPI app often both text about one payment

const APPS: [RegExp, string][] = [
  [/swiggy/i, "Swiggy"],
  [/zomato/i, "Zomato"],
  [/eatsure|faasos/i, "EatSure"],
  [/domino/i, "Domino's"],
  [/mcdonald/i, "McDonald's"],
  [/\bkfc\b/i, "KFC"],
  [/burger ?king/i, "Burger King"],
  [/pizza ?hut/i, "Pizza Hut"],
];
const OTP = /\botp\b|one[- ]?time (password|pass|pin)|verification code|passcode|\bcvv\b/i;
const NOT_PAID = /refund|revers(ed|al)|fail(ed|ure)|declin|unsuccessful|cashback|will be debited|requested|autopay|mandate/i;
const PAID = /debited|spent|\bpaid\b|\bsent\b|purchase|charged|\btxn\b|transaction|payment of/i;
const GROCERY = /instamart/i;

export type Parsed = { ok: true; app: string; amount: number } | { ok: false; reason: "otp" | "not-food" | "not-paid" | "no-amount" };

export function parseSms(text: string): Parsed {
  if (OTP.test(text)) return { ok: false, reason: "otp" };
  const app = GROCERY.test(text) ? undefined : APPS.find(([re]) => re.test(text))?.[1];
  if (!app) return { ok: false, reason: "not-food" };
  if (NOT_PAID.test(text) || !PAID.test(text)) return { ok: false, reason: "not-paid" };
  // Drop "Avl Bal Rs 12,340" style amounts, then take the first one left.
  const money = "(?:rs\\.?|inr|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)";
  const rest = text.replace(new RegExp(`(?:bal(?:ance)?|limit|lmt)\\b[^\\d₹]{0,20}?${money}`, "gi"), " ");
  const amount = Number(rest.match(new RegExp(money, "i"))?.[1].replace(/,/g, ""));
  return amount > 0 ? { ok: true, app, amount } : { ok: false, reason: "no-amount" };
}

export async function handleSms(text: string, now = Date.now()) {
  const p = parseSms(text);
  if (!p.ok) return { logged: false, reason: p.reason };
  const date = todayIST();
  const list = (await kvGet<FoodOrder[]>(KEY)) ?? [];
  const twin = list.some((o) => o.app === p.app && o.amount === p.amount && now - Date.parse(o.at) < SAME_ORDER_MS);
  // The claim covers two texts landing at the same moment.
  if (twin || !(await claimReminder(date, `sms-${p.app}-${p.amount}-${Math.floor(now / SAME_ORDER_MS)}`))) return { logged: false, reason: "duplicate" };

  const next = [...list, { at: new Date(now).toISOString(), date, app: p.app, amount: p.amount }].slice(-100);
  await kvSet(KEY, next);
  const week = next.filter((o) => o.date > addDays(date, -7));
  const total = Math.round(week.reduce((n, o) => n + o.amount, 0));
  const push = await sendToAll({
    title: `${p.app} pe ₹${Math.round(p.amount)}? Pakda gaya 👀`,
    body:
      week.length > 1
        ? `7 din mein ${week.length} order, ₹${total} bahar ke khane pe. Gym ki mehnat plate mein mat baha.`
        : "Is hafte ka pehla order. Protein pehle kha, aur yahin rok de.",
    url: "/",
    tag: "food-order",
  });
  return { logged: true, app: p.app, amount: p.amount, week: week.length, total, sent: push.sent };
}
