/**
 * What one bank SMS means. Pure rules, no AI and no network.
 * A text that names a food app is never dropped in silence: if the rules can't tell, it is "unsure"
 * and he gets asked.
 */
export type Verdict =
  | { kind: "order"; app: string; amount: number; ref?: string }
  | { kind: "unsure"; app: string; amount?: number; ref?: string }
  | { kind: "ignored"; reason: "otp" | "not-food" | "not-paid" | "promo" };

// Company names and cut-off card names count too: "BUNDL TECH", "ETERNAL LTD", "SWIGG*".
const APPS: [RegExp, string][] = [
  [/s\W?w\W?i\W?g\W?g|\bbundl\b/i, "Swiggy"],
  [/z\W?o\W?m\W?a\W?t|\beternal (ltd|limited|l)\b/i, "Zomato"],
  [/eatsure|faasos|behrouz|oven ?story|rebel ?foods/i, "EatSure"],
  [/domino|jubilant ?food/i, "Domino's"],
  [/mc ?donald|\bmcd\b|hardcastle/i, "McDonald's"],
  [/\bkfc\b/i, "KFC"],
  [/burger ?king/i, "Burger King"],
  [/pizza ?hut/i, "Pizza Hut"],
  [/burger ?singh/i, "Burger Singh"],
  [/wow ?momo/i, "Wow! Momo"],
  [/haldiram/i, "Haldiram's"],
  [/\bsubway\b/i, "Subway"],
  [/starbucks/i, "Starbucks"],
  [/magicpin/i, "magicpin"],
  [/zepto ?cafe/i, "Zepto Cafe"],
];
const GROCERY = /insta ?mart/i;

const OTP = /\botp\b|one[- ]?time (password|pass|pin)|verification code|passcode/i;
/** Money has already moved. */
const DEBITED = /\bdebited\b|\bspent\b|\bdeducted\b|\bwithdrawn\b|\bcharged\b|\bsent (rs|inr|₹)|\b(paid|payment of|purchase of|txn of|transaction of)\b/i;
const NOT_YET = /(will|would|to) be (auto[- ]?)?(debited|charged|deducted)|has requested|requested money|collect request|\bis due\b|due on/i;
const CAME_BACK = /refund(ed)?\b|revers(ed|al)\b|\bfailed\b|declined|unsuccessful|not (been )?(processed|completed)|could ?n.t be/i;
const PROMO = /%|\boff\b|coupon|promo|use code|\bcode\b|\bfree\b|\bdeal|discount|order now|craving|\bflat\b|t&c|voucher/i;

/** Offers never name an account or card number. */
const ACCOUNT = /\ba\/?c\b|\bacct\b|account|card (no\.? ?)?(ending )?[x*\d]|[x*]{1,}\d{3,4}\b/i;

const NUM = "(\\d[\\d,]*(?:\\.\\d{1,2})?)";
const MONEY = `(?:rs\\.?|inr|₹)\\s*:?\\s*${NUM}`;
const BALANCE = new RegExp(`(?:bal(?:ance)?|limit|lmt|lim)\\b[^\\d₹]{0,25}${NUM}`, "gi");

function amountOf(text: string): number | undefined {
  const rest = text.replace(BALANCE, " ");
  // SBI writes no currency at all: "debited by 150.0 on date…".
  const m = rest.match(new RegExp(MONEY, "i")) ?? rest.match(new RegExp(`(?:debited|deducted|charged|spent)\\s+(?:by|for|with|of)?\\s*${NUM}(?!\\d)`, "i"));
  const n = m ? Number(m[1].replace(/,/g, "")) : 0;
  return n > 0 ? n : undefined;
}

export function readSms(raw: string): Verdict {
  // Same letters in fancy fonts, hidden characters and line breaks must not hide a name.
  const text = raw.normalize("NFKC").replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "").replace(/\s+/g, " ");
  // "Never share your OTP" at the end of a real debit alert doesn't make it an OTP text.
  const noWarning = text.replace(/(never|do not|don.?t)[^.!]{0,40}\b(otp|pin|cvv|password)\b[^.!]*/gi, " ");
  const moved = /\bdebited\b|\bspent\b|\bdeducted\b/i.test(text) && !NOT_YET.test(text);
  if (OTP.test(noWarning) || (OTP.test(text) && !moved)) return { kind: "ignored", reason: "otp" };

  const app = GROCERY.test(text) ? undefined : APPS.find(([re]) => re.test(text))?.[1];
  if (!app) return { kind: "ignored", reason: "not-food" };
  if (CAME_BACK.test(text) || NOT_YET.test(text)) return { kind: "ignored", reason: "not-paid" };

  const amount = amountOf(text);
  // UPI reference: 12 digits. Only its last 6 are kept, to tell two orders of the same price apart.
  const ref = text.match(/(?<!\d)\d{12}(?!\d)/)?.[0].slice(-6);
  const extra = ref ? { ref } : {};
  const promo = PROMO.test(text);
  const fromBank = !!ref || ACCOUNT.test(text);
  if (DEBITED.test(text) && (fromBank || !promo)) return amount ? { kind: "order", app, amount, ...extra } : { kind: "unsure", app, ...extra };
  if (promo && !moved) return { kind: "ignored", reason: "promo" };
  return amount ? { kind: "unsure", app, amount, ...extra } : { kind: "ignored", reason: "not-paid" };
}
