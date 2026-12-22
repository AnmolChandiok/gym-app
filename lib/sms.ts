import "server-only";
import { claimReminder, kvGet, kvSet, releaseReminder } from "./db";
import { addDays, todayIST } from "./dates";
import { addReport, countSince, type FoodOrder, type News, type Report } from "./food-list";
import { readMail, type Mail } from "./mail-rules";
import { sendToAll } from "./push";
import { readSms } from "./sms-rules";

const KEY = "gym:sms:food";
const WATCH = "gym:mail";
const HOUR = 3600_000;

const load = async () => (await kvGet<FoodOrder[]>(KEY)) ?? [];
const week = (list: FoodOrder[]) => countSince(list, addDays(todayIST(), -7));
const newId = () => crypto.randomUUID().slice(0, 8);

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
  const r = await locked(async () => {
    const res = addReport(await load(), { ...v, at: Date.now(), via: "sms", sure: v.kind === "order" }, newId());
    await kvSet(KEY, res.list);
    return res;
  });
  if (!r.news) return { logged: false, reason: "duplicate" };
  const push = await announce(r.order, r.news, r.list, "SMS");
  const w = week(r.list);
  return { logged: r.news !== "ask", asked: r.news === "ask", app: v.app, amount: v.amount, week: w.orders, total: w.total, sent: push.sent };
}

function announce(o: FoodOrder, news: News, list: FoodOrder[], source: string) {
  const w = week(list);
  const what = `${o.app}${o.amount ? ` ₹${Math.round(o.amount)}` : ""}`;
  const dish = [o.place, o.items].filter(Boolean).join(": ");
  const m =
    news === "ask"
      ? { title: `${what}: khaana mangwaya kya? 🤨`, body: `${source} saaf nahi tha. App khol ke haan ya na bata, sach bolna.` }
      : {
          title: news === "caught" ? `${what}: delivery ho gayi, aur tune mana kiya tha 👀` : `${o.app} pe${o.amount ? ` ₹${Math.round(o.amount)}` : ""}? Pakda gaya 👀`,
          body: `${dish ? `${dish}. ` : ""}${w.orders > 1 ? `7 din mein ${w.orders} order, ₹${w.total} bahar ke khane pe. Gym ki mehnat plate mein mat baha.` : "Is hafte ka pehla order. Protein pehle kha, aur yahin rok de."}`,
        };
  return sendToAll({ ...m, url: "/dashboard", tag: "food-order" });
}

export async function foodOrders() {
  const list = (await load()).filter((o) => !o.no);
  const w = await kvGet<Watch>(WATCH);
  return { ...week(list), list: list.slice(-20).reverse(), mail: w && { last: w.last, bank: w.bank } };
}

/** His answer to an unsure one. Only those can be answered; a sure order can't be removed. */
export async function answerOrder(id: string, yes: boolean) {
  return locked(async () => {
    const list = await load();
    const o = list.find((x) => x.id === id && x.ask);
    if (!o) return false;
    await kvSet(KEY, list.map((x) => (x === o ? { ...x, ask: undefined, ...(yes ? {} : { no: true }) } : x)));
    return true;
  });
}

// ---------- Email (a Google script on his own Gmail, see mail-script.ts) ----------

interface Watch {
  last: number; // the script's last call, even with nothing new
  bank?: number; // the newest bank mail about a payment: proof that the bank still writes to this Gmail
  ids: string[]; // mails already read; the script sends the last minutes again on purpose
}
export type SentMail = Mail & { id: string; at: number };

export async function handleMails(mails: SentMail[]) {
  const now = Date.now();
  const news: { order: FoodOrder; news: News; at: number }[] = [];
  const r = await locked(async () => {
    const w = (await kvGet<Watch>(WATCH)) ?? { last: 0, ids: [] };
    const fresh = mails.filter((m) => !w.ids.includes(m.id)).sort((a, b) => a.at - b.at);
    let list = await load();
    let found = 0;
    let bank = w.bank ?? 0;
    for (const m of fresh) {
      const v = readMail(m);
      if (v.alert) bank = Math.max(bank, Math.min(m.at, now));
      if (v.kind === "ignored") continue;
      const report: Report = { ...v, at: Math.min(m.at, now), via: v.via ?? "bank", sure: v.kind === "order" };
      const res = addReport(list, report, newId());
      list = res.list;
      found++;
      if (res.news) news.push({ order: res.order, news: res.news, at: m.at });
    }
    if (found) await kvSet(KEY, list);
    await kvSet(WATCH, { last: now, bank: bank || undefined, ids: [...w.ids, ...fresh.map((m) => m.id)].slice(-500) } satisfies Watch);
    return { list, read: fresh.length, found };
  });
  // The first run brings a month of old mail: those are listed, not shouted about.
  for (const n of news) if (now - n.at < 6 * HOUR) await announce(n.order, n.news, r.list, "Email");
  return { ok: true, read: r.read, orders: r.found, new: news.length };
}

/**
 * The script calls every 5 minutes. Hours of silence: it broke, or he switched it off.
 * A week without a bank mail: the bank has another email address now, or stopped writing.
 */
export async function mailWatchdog() {
  const w = await kvGet<Watch>(WATCH);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const quiet = w ? (Date.now() - w.last) / HOUR : 0;
  const noBank = w?.bank ? Math.floor((Date.now() - w.bank) / (24 * HOUR)) : 0;
  if ((quiet < 3 && !(noBank && noBank % 7 === 0)) || hour < 9 || hour > 21) return false;
  const date = todayIST();
  if (!(await claimReminder(date, "mail-quiet"))) return false;
  const long = quiet < 48 ? `${Math.floor(quiet)} ghante` : `${Math.floor(quiet / 24)} din`;
  const m =
    quiet >= 3
      ? { title: "Email ka pehra band pada hai 👀", body: `${long} se Google script chup hai. Dashboard khol ke dobara chalu kar, warna order chhup jayenge.` }
      : { title: "Bank ke mail aana band? 👀", body: `${noBank} din se bank ka ek bhi payment mail nahi aaya. Bank mein apna email check kar, warna order chhup jayenge.` };
  const r = await sendToAll({ ...m, url: "/dashboard", tag: "mail-quiet" });
  if (!r.sent) await releaseReminder(date, "mail-quiet");
  return !!r.sent;
}
