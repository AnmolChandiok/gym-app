/**
 * What one email means: a bank's debit alert, or Zomato's/Swiggy's own order mail.
 * Pure rules, no AI and no network. Only these senders count; anything else is ignored.
 */
import { clean, isGrocery, readSms, type Verdict } from "./sms-rules.ts";

export interface Mail {
  from: string;
  subject: string;
  text: string;
}
/** An order mail also says what came and from where. alert: a bank mail about a real payment, food or not. */
export type MailVerdict = Verdict & { via?: "bank" | "app"; alert?: boolean; orderId?: string; place?: string; items?: string };

const BANK = /(^|\.)bank\.in$/; // every Indian bank's own address ends in .bank.in
const FOOD: [RegExp, string][] = [
  [/(^|\.)zomato\.com$/, "Zomato"],
  [/(^|\.)swiggy\.(in|com)$/, "Swiggy"],
];

/** His own account, card or payment number. Bank offers name food apps and amounts, but never this. */
const HIS = /(?<!\d)\d{12}(?!\d)|(?:a\/?c|acct|account|card)(?:\s*(?:no\.?|number|ending(?: with| in)?))*[\s:x*-]*\d{3,4}\b/i;

const ENTITIES: Record<string, string> = { nbsp: " ", zwnj: "", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", ndash: "-", mdash: "-" };
const decode = (s: string) =>
  s
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, n) => { try { return String.fromCodePoint(parseInt(n, hex ? 16 : 10)); } catch { return " "; } })
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all);

/** Just the payment sentence: a bank mail's footer has offers that name food apps too. */
function paymentLine(text: string): string {
  const at = text.search(/(?<![a-z])(debited|spent|deducted|charged|paid|used (on|at|for))\b/i);
  if (at < 0) return "";
  const rest = text.slice(at, at + 400);
  // "A/c No. XX12", "Ref. No" and "Info: SWIGGY" are not the end of the sentence.
  const end = rest.search(/(?<!\b(no|ref|rs|inr|ltd|pvt))[.!]\s+(?!info\b|ref\b|upi\b|at\b)(?=[A-Z][a-z])/i);
  const line = text.slice(Math.max(0, at - 160), at) + (end < 0 ? rest.slice(0, 260) : rest.slice(0, end));
  const ref = rest.match(/(?<!\d)\d{12}(?!\d)/)?.[0] ?? "";
  return line.includes(ref) ? line : `${line} ${ref}`;
}

const TOTAL = /(?:total paid|order total|grand total|total payable|total amount|amount paid|bill total|paid via)[^\d₹]{0,40}(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i;

export function readMail(m: Mail): MailVerdict {
  const host = m.from.toLowerCase().match(/@([a-z0-9.-]+)>?\s*$/)?.[1] ?? "";
  if (BANK.test(host)) {
    const line = paymentLine(clean(decode(m.text)));
    const v = line ? readSms(line) : ({ kind: "ignored", reason: "not-paid" } as const);
    const alert = HIS.test(line);
    if (v.kind !== "order" || alert) return { ...v, via: "bank", alert };
    return /debited|spent|deducted/i.test(line) ? { ...v, kind: "unsure", via: "bank" } : { kind: "ignored", reason: "promo" };
  }
  const app = FOOD.find(([re]) => re.test(host))?.[1];
  if (!app) return { kind: "ignored", reason: "not-food" };

  const subject = clean(decode(m.subject));
  const lines = decode(m.text).split(/\n+/).map((l) => clean(l).replace(/^[\s|*]+|[\s|*]+$/g, "")).filter(Boolean);
  const text = lines.join(" ");
  const no = text.match(/order (?:id|no\.?|number|#)\s*[:#-]*\s*(\d{6,20})/i);
  const orderId = no?.[1];
  // What the mail is about stands above the order number; footers name other services and policies.
  const top = `${subject} ${text.slice(0, Math.min(no?.index ?? 300, 600))}`;
  const isOrder = /\byour (zomato |swiggy )?order\b|thank you for ordering|order (was |has been |is )?(successfully )?(delivered|placed|confirmed)/i.test(top) && (!!orderId || TOTAL.test(text));
  if (!isOrder) return { kind: "ignored", reason: "promo" };
  if (/cancell?ed|refund/i.test(top)) return { kind: "ignored", reason: "not-paid" };
  const OTHER = /\bgenie\b|gift card|membership|subscription/i;
  if (isGrocery(subject) || OTHER.test(subject)) return { kind: "ignored", reason: "not-food" };

  const total = Number(text.match(TOTAL)?.[1].replace(/,/g, "") ?? 0);
  const place = (subject.match(/\border from (.{2,60})$/i) ?? text.match(/thank you for ordering from (.{2,60}?)(?= order id| delivered|[!.]|$)/i))?.[1].trim() ?? after(lines, /^(restaurant|ordered from):?$/i);
  const items = [...new Set(lines.flatMap((l) => l.match(/^\d{1,2}\s*[x×]\s*[a-z].{2,60}/i)?.[0] ?? []))].slice(0, 5).join(", ").slice(0, 140);
  return { kind: isGrocery(top) || OTHER.test(top) ? "unsure" : "order", app, via: "app", ...(total > 0 ? { amount: total } : {}), ...(orderId ? { orderId } : {}), ...(place ? { place } : {}), ...(items ? { items } : {}) };
}

/** The line that follows a label standing alone. */
const after = (lines: string[], label: RegExp) => {
  const i = lines.findIndex((l) => label.test(l));
  return i < 0 ? undefined : lines[i + 1]?.slice(0, 60);
};
