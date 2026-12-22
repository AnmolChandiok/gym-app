// Run: node --experimental-strip-types scripts/test-mail.ts
// Order emails: what each mail means, one order reported many times, and the Google script itself
// (run here against a pretend Gmail). All numbers and names are made up.
import vm from "node:vm";
import { addReport, countSince, type FoodOrder, type Report } from "../lib/food-list.ts";
import { readMail } from "../lib/mail-rules.ts";
import { SCRIPT_MANIFEST, mailScript } from "../lib/mail-script.ts";

let bad = 0, n = 0;
const check = (what: string, got: unknown, want: unknown) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${what}\n  wanted ${JSON.stringify(want)}\n  got    ${JSON.stringify(got)}`); }
};

// ---------- 1. What one mail means ----------
const KOTAK = "bankalerts@kotak.bank.in";
export const kotak = (amt: string, to: string, ref: string, footer = "") =>
  `Dear Customer,\n\nRs.${amt} has been successfully debited from your Kotak Bank Account ending 1234 on 22-12-26 to ${to} under UPI Reference Number (RRN) ${ref}.\n\nIf you have not done this, please call 1800 000 0000. T&C apply. Never share your OTP or PIN. ${footer}`;
export const zomato = (place: string, id: string, total: string, items = "2 X Test Thali") => `<html><head><style>td{color:red}</style></head><body><table><tr><td><b>Thank you for ordering from ${place}</b></td></tr><tr><td><b>ORDER ID: ${id} </b></td></tr><tr><td>Delivered</td></tr><tr><td>${place}</td></tr><tr><td>${items}</td></tr><tr><td><b>Total paid - &#8377;${total}</b></td></tr><tr><td>Employees will NEVER ask you for your password, PIN, CVV, OTP</td></tr></table></body></html>`;
const swiggy = (total: string) => `Hi,\nYour order was delivered.\nOrder No:\n123456789012345\nRestaurant\nTest Biryani House\nYour Order Summary:\n1 x Test Biryani\nOrder Total: ₹ ${total}\nTry Instamart for groceries`;
const strip = (h: string) => h.replace(/<head[\s\S]*?<\/head>/, "").replace(/<\/td>/g, "\n").replace(/<[^>]*>/g, " ");
const say = (from: string, subject: string, text: string) => {
  const v = readMail({ from, subject, text });
  return v.kind === "ignored" ? "no" : [v.kind === "order" ? "order" : "ask", v.app, v.amount, v.via].join(" ");
};
check("bank, Zomato", say(KOTAK, "Alert", kotak("197.00", "ZOMATO LIMITED", "635512340011")), "order Zomato 197 bank");
check("bank, McDonald's", say(`Kotak <${KOTAK}>`, "Alert", kotak("429.46", "MCDONALDS", "635512340012")), "order McDonald's 429.46 bank");
check("bank, petrol + food offer in the footer", say(KOTAK, "Alert", kotak("500.00", "INDIAN OIL", "635512340013", "Get 20% off up to Rs.100 on Swiggy with your account.")), "no");
check("a real payment mail counts as proof, an offer doesn't", [readMail({ from: KOTAK, subject: "", text: kotak("500.00", "INDIAN OIL", "635512340013") }).alert, readMail({ from: KOTAK, subject: "", text: "Get Rs.100 cashback when you have paid with your Kotak account on Swiggy." }).alert], [true, undefined]);
check("bank offer that names an app", say(KOTAK, "Dining offers", "Get Rs.100 cashback when you have paid with your Kotak account on Swiggy. Valid till 31 Dec 2026."), "no");
check("bank, card alert with Info", say("x@icici.bank.in", "Alert", "Your ICICI Bank Credit Card XX1234 has been used for a transaction of INR 340.00 on Dec 22, 2026 at 13:02. Info: SWIGGY. Available limit INR 50,000."), "order Swiggy 340 bank");
check("bank, no account number", say(KOTAK, "Alert", "Rs.340 debited to SWIGGY today."), "ask Swiggy 340 bank");
check("bank, failed", say(KOTAK, "Alert", "Your payment of Rs.340 from account ending 1234 to SWIGGY failed. Any amount debited will be reversed."), "no");
check("Zomato order", say("noreply@zomato.com", "Your Zomato order from Test Dhaba", strip(zomato("Test Dhaba", "7000000001", "434"))), "order Zomato 434 app");
const z = readMail({ from: "noreply@zomato.com", subject: "Your Zomato order from Test Dhaba", text: strip(zomato("Test Dhaba", "7000000001", "434")) });
check("…with restaurant and dishes", z.kind === "order" && [z.orderId, z.place, z.items], ["7000000001", "Test Dhaba", "2 X Test Thali"]);
check("Swiggy order, Instamart only in the footer", say("noreply@swiggy.in", "Your Swiggy order was successfully delivered!", swiggy("312")), "order Swiggy 312 app");
check("Swiggy, Instamart named above the order number", say("noreply@swiggy.in", "Your order was successfully delivered!", `Instamart\n${swiggy("312")}`), "ask Swiggy 312 app");
check("Swiggy Instamart", say("noreply@swiggy.in", "Your Instamart order was delivered", swiggy("312")), "no");
check("Zomato cancelled", say("noreply@zomato.com", "Your Zomato order from Test Dhaba has been cancelled", "ORDER ID: 7000000002 Total paid - ₹434"), "no");
check("Zomato offer", say("noreply@zomato.com", "Your order is waiting! Flat 50% off", "Order now and save"), "no");
check("fake sender", say("noreply@zomato.com.evil.example", "Your Zomato order from X", strip(zomato("X", "7000000003", "434"))), "no");
check("fake bank", say("alerts@notbank.in", "Alert", kotak("197.00", "ZOMATO", "635512340014")), "no");

// ---------- 2. One order, many reports ----------
const T0 = Date.parse("2026-12-22T07:30:00Z");
const run = (...reports: [number, Partial<Report>][]) => {
  let list: FoodOrder[] = [];
  const news: unknown[] = [];
  reports.forEach(([min, r], i) => {
    const res = addReport(list, { app: "Zomato", via: "bank", sure: true, ...r, at: T0 + min * 60_000 }, `id${i}`);
    list = res.list;
    news.push(res.news);
  });
  return { list, news, count: countSince(list, "2026-12-15") };
};
let r = run([0, { via: "sms", amount: 434, ref: "111111" }], [3, { amount: 434, ref: "111111" }], [45, { via: "app", amount: 434, orderId: "71", place: "Test Dhaba" }]);
check("SMS + bank mail + order mail = one order", [r.news, r.count, r.list[0].via, r.list[0].place], [["order", null, null], { orders: 1, total: 434 }, ["sms", "bank", "app"], "Test Dhaba"]);
r = run([45, { via: "app", amount: 434, orderId: "71" }], [0, { amount: 434, ref: "111111" }]);
check("order mail read before the bank mail = one, with the earlier time", [r.count.orders, r.list[0].at], [1, new Date(T0).toISOString()]);
r = run([0, { via: "app", amount: 434, orderId: "71" }], [10, { amount: 434, ref: "111111" }]);
check("paid at the door after the order mail = one", r.count.orders, 1);
r = run([0, { amount: 340, ref: "111111" }], [20, { amount: 340, ref: "222222" }], [40, { via: "app", amount: 340, orderId: "71" }], [60, { via: "app", amount: 340, orderId: "72" }]);
check("two orders of the same price = two", r.count, { orders: 2, total: 680 });
r = run([0, { via: "app", amount: 250, orderId: "71" }]);
check("cash order, only the order mail = one", r.count, { orders: 1, total: 250 });
r = run([0, { amount: 300, ref: "111111" }], [40, { via: "app", amount: 434, orderId: "71" }]);
check("part paid from wallet = one, full bill", r.count, { orders: 1, total: 434 });
r = run([0, { amount: 100, ref: "111111" }], [40, { via: "app", amount: 434, orderId: "71" }]);
check("very different amounts = two", r.count.orders, 2);
r = run([0, { amount: 434, ref: "111111" }], [420, { via: "app", amount: 434, orderId: "71" }]);
check("seven hours apart = two", r.count.orders, 2);
r = run([0, { via: "sms", sure: false, amount: 340 }], [5, { amount: 340, ref: "111111" }]);
check("open question + clear bank mail = settled", [r.news, r.count.orders], [["ask", "order"], 1]);
const said = (via: "bank" | "app") => {
  const first = addReport([], { at: T0, via: "sms", sure: false, app: "Zomato", amount: 340 }, "a");
  const no = first.list.map((o) => ({ ...o, ask: undefined, no: true }));
  const second = addReport(no, { at: T0 + 30 * 60_000, via, sure: true, app: "Zomato", amount: 340, ...(via === "app" ? { orderId: "71" } : { ref: "111111" }) }, "b");
  return [second.news, countSince(second.list, "2026-12-15").orders];
};
check("he said no, the bank repeats the payment = still no", said("bank"), [null, 0]);
check("he said no, then the delivery mail comes = caught", said("app"), ["caught", 1]);

// ---------- 3. The Google script, on a pretend Gmail ----------
interface Box { id: string; at: number; from: string; subject: string; html?: string; plain?: string; trash?: boolean }
export function google(box: Box[], post: (payload: string, key: string, url: string) => { orders: number }, now: () => number, allTicked = true) {
  const props = new Map<string, string>();
  const triggers: string[] = [];
  const log: string[] = [];
  const bytes = (s: string) => [...Buffer.from(s)].map((b) => (b > 127 ? b - 256 : b)); // Google hands bodies over as signed bytes
  const clock = class extends Date { static now() { return now(); } };
  const ctx = vm.createContext({
    Date: clock,
    console: { log: (s: string) => log.push(s) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => void props.set(k, v), deleteProperty: (k: string) => void props.delete(k) }) },
    ScriptApp: { AuthMode: { FULL: "FULL" }, requireAllScopes: () => { if (!allTicked) throw new Error("asks for permission again"); }, getProjectTriggers: () => [...triggers], deleteTrigger: (t: string) => triggers.splice(triggers.indexOf(t), 1), newTrigger: (f: string) => ({ timeBased: () => ({ everyMinutes: (m: number) => ({ create: () => triggers.push(`${f}/${m}`) }) }) }) },
    Utilities: { newBlob: (b: number[]) => ({ getDataAsString: () => Buffer.from(b.map((x) => x & 255)).toString("utf8") }), base64DecodeWebSafe: (s: string) => [...Buffer.from(s, "base64url")] },
    UrlFetchApp: { fetch: (url: string, o: { payload: string; headers: Record<string, string> }) => { const res = post(o.payload, o.headers["x-app-key"], url); return { getContentText: () => JSON.stringify(res) }; } },
    Gmail: { Users: { Messages: {
      list: (_: string, a: { q: string; includeSpamTrash?: boolean; maxResults: number; pageToken?: string }) => {
        const after = Number(a.q.match(/after:(\d+)/)![1]) * 1000;
        const hosts = a.q.match(/from:\((.+?)\)/)![1].split(" OR ");
        const hit = box.filter((m) => m.at >= after && hosts.some((h) => m.from.includes(h)) && (a.includeSpamTrash || !m.trash)).sort((x, y) => y.at - x.at);
        const from = Number(a.pageToken ?? 0);
        return hit.length ? { messages: hit.slice(from, from + a.maxResults).map(({ id }) => ({ id })), ...(from + a.maxResults < hit.length ? { nextPageToken: String(from + a.maxResults) } : {}) } : { resultSizeEstimate: 0 };
      },
      get: (_: string, id: string) => {
        const m = box.find((x) => x.id === id)!;
        const part = (mimeType: string, s: string) => ({ mimeType, body: { size: s.length, data: bytes(s) } });
        const parts = [...(m.plain ? [part("text/plain", m.plain)] : []), ...(m.html ? [part("text/html", m.html)] : [])];
        const headers = [{ name: "From", value: m.from }, { name: "Subject", value: m.subject }];
        return { id, internalDate: String(m.at), payload: parts.length === 1 ? { ...parts[0], headers } : { mimeType: "multipart/alternative", headers, body: { size: 0 }, parts } };
      },
    } } },
  });
  vm.runInContext(mailScript("https://app.example/api/mail", "test-key"), ctx);
  return { setup: () => vm.runInContext("setup()", ctx), check: () => vm.runInContext("check()", ctx), triggers, log, props };
}

let clock = T0;
const day = 86_400_000;
const box: Box[] = [
  { id: "old", at: T0 - 40 * day, from: KOTAK, subject: "Alert", plain: kotak("111.00", "ZOMATO LIMITED", "635512340020") },
  { id: "z1", at: T0 - 13 * day, from: "Zomato <noreply@zomato.com>", subject: "Your Zomato order from Test Dhaba", html: zomato("Test Dhaba", "7000000010", "434") },
  { id: "k1", at: T0 - 5 * day, from: KOTAK, subject: "Alert", html: `<p>${kotak("197.00", "ZOMATO LIMITED", "635512340021")}</p>` },
  { id: "bin", at: T0 - 2 * day, from: KOTAK, subject: "Alert", plain: kotak("260.00", "SWIGGY", "635512340022"), trash: true },
  { id: "mom", at: T0 - day, from: "someone@gmail.example", subject: "Hi", plain: "private" },
  ...Array.from({ length: 130 }, (_, i) => ({ id: `p${i}`, at: T0 - 20 * day + i * 60_000, from: KOTAK, subject: "Alert", plain: kotak("50.00", "INDIAN OIL", String(635512350000 + i)) })),
];
let down = false;
const got: { id: string; from: string; subject: string; text: string; at: number }[][] = [];
const g = google(box, (payload, key, url) => {
  if (down) throw new Error("503");
  check("script calls the app with its own key", [url, key], ["https://app.example/api/mail", "test-key"]);
  const { mails } = JSON.parse(payload);
  got.push(mails);
  return { orders: mails.filter((m: Box) => readMail({ from: m.from, subject: m.subject, text: (m as never as { text: string }).text }).kind === "order").length };
}, () => clock);
g.setup();
const all = got.flat();
check("first run: 30 days, oldest first, in batches of 10 at most", [all.length, all[0].id, all.at(-1)!.id, Math.max(...got.map((x) => x.length))], [133, "p0", "bin", 10]);
check("it says what it found", g.log, ["133 mail dekhe, 3 khaane ke mile"]);
check("other people's mail never leaves Gmail", all.some((m) => m.id === "mom"), false);
check("a deleted mail still counts", all.some((m) => m.id === "bin"), true);
check("html becomes readable text", say(all.find((m) => m.id === "z1")!.from, all.find((m) => m.id === "z1")!.subject, all.find((m) => m.id === "z1")!.text), "order Zomato 434 app");
check("one trigger, every 5 minutes", g.triggers, ["check/5"]);
got.length = 0; clock += 5 * 60_000; g.check();
check("nothing new: still reports in", got, [[]]);
down = true; clock += 5 * 60_000;
box.push({ id: "k2", at: clock - 60_000, from: KOTAK, subject: "Alert", plain: kotak("310.00", "SWIGGY", "635512340023") });
try { g.check(); } catch {}
down = false; clock += 5 * 3600_000; got.length = 0; g.check();
check("app was down for hours: the mail comes with the next run", got.flat().map((m) => m.id), ["k2"]);
g.setup();
check("setup run twice: still one trigger", g.triggers, ["check/5"]);
const missed = google(box, () => ({ orders: 0 }), () => clock, false);
let stopped = false;
try { missed.setup(); } catch { stopped = true; }
check("a permission left unticked: stops before setting anything up", [stopped, missed.triggers, missed.log], [true, [], []]);
check("asks only to read mail", JSON.parse(SCRIPT_MANIFEST).oauthScopes.filter((s: string) => /mail/.test(s)), ["https://www.googleapis.com/auth/gmail.readonly"]);

console.log(`${n - bad}/${n} right`);
process.exitCode = bad ? 1 : 0;
