import "server-only";
import { claimReminder, kvGet, kvSet, releaseReminder } from "./db";
import { addDays, todayIST } from "./dates";
import { sendToAll } from "./push";
import { readSms } from "./sms-rules";

/** One paid food order. The SMS text itself (balance, account number) is never stored. */
export interface FoodOrder {
  id: string;
  at: string;
  date: string;
  app: string;
  amount?: number;
  ref?: string; // last 6 digits of the UPI reference
  ask?: boolean; // the rules weren't sure; waiting for his yes or no
}

const KEY = "gym:sms:food";
const SAME_ORDER_MS = 90 * 60_000; // bank, UPI app and "order delivered" texts about one payment

const load = async () => (await kvGet<FoodOrder[]>(KEY)) ?? [];
/** The last 7 days. Unanswered questions don't count as orders. */
function week(list: FoodOrder[]) {
  const w = list.filter((o) => !o.ask && o.date > addDays(todayIST(), -7));
  return { orders: w.length, total: Math.round(w.reduce((n, o) => n + (o.amount ?? 0), 0)) };
}

/** Two texts can land in the same second; the list is read and written by one at a time. */
async function locked<T>(fn: () => Promise<T>): Promise<T> {
  const date = todayIST();
  const id = `sms-lock-${Math.floor(Date.now() / 60_000)}`; // a crashed holder blocks for a minute at most
  for (let i = 0; i < 12 && !(await claimReminder(date, id)); i++) await new Promise((r) => setTimeout(r, 250));
  try {
    return await fn();
  } finally {
    await releaseReminder(date, id);
  }
}

export async function handleSms(text: string) {
  const v = readSms(text);
  if (v.kind === "ignored") return { logged: false, reason: v.reason };
  const now = Date.now();
  const r = await locked(async () => {
    const list = await load();
    const twin = list.some((o) => {
      if (o.app !== v.app) return false;
      if (o.ref && v.ref) return o.ref === v.ref; // same payment however late the text is; different = a new order
      return now - Date.parse(o.at) < SAME_ORDER_MS && (o.amount === v.amount || !o.amount || !v.amount);
    });
    if (twin) return null;
    const order: FoodOrder = { id: crypto.randomUUID().slice(0, 8), at: new Date(now).toISOString(), date: todayIST(), app: v.app, amount: v.amount, ref: v.ref, ...(v.kind === "unsure" ? { ask: true } : {}) };
    const next = [...list, order].slice(-200);
    await kvSet(KEY, next);
    return { order, ...week(next) };
  });
  if (!r) return { logged: false, reason: "duplicate" };

  const rupees = v.amount ? ` ₹${Math.round(v.amount)}` : "";
  const push = await sendToAll(
    v.kind === "unsure"
      ? { title: `${v.app}${rupees}: khaana mangwaya kya? 🤨`, body: "SMS saaf nahi tha. App khol ke haan ya na bata, sach bolna.", url: "/dashboard", tag: "food-order" }
      : {
          title: `${v.app} pe${rupees}? Pakda gaya 👀`,
          body: r.orders > 1 ? `7 din mein ${r.orders} order, ₹${r.total} bahar ke khane pe. Gym ki mehnat plate mein mat baha.` : "Is hafte ka pehla order. Protein pehle kha, aur yahin rok de.",
          url: "/dashboard",
          tag: "food-order",
        },
  );
  return { logged: v.kind === "order", asked: v.kind === "unsure", app: v.app, amount: v.amount, week: r.orders, total: r.total, sent: push.sent };
}

export async function foodOrders() {
  const list = await load();
  return { ...week(list), list: list.slice(-20).reverse() };
}

/** His answer to an unsure one. Only those can be answered; a sure order can't be removed. */
export async function answerOrder(id: string, yes: boolean) {
  return locked(async () => {
    const list = await load();
    const o = list.find((x) => x.id === id && x.ask);
    if (!o) return false;
    await kvSet(KEY, yes ? list.map((x) => (x === o ? { ...x, ask: undefined } : x)) : list.filter((x) => x !== o));
    return true;
  });
}
