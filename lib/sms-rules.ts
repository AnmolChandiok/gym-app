/**
 * What one bank SMS means. Pure rules, no AI and no network.
 * A text that names a food app is never dropped in silence: if the rules can't tell, it is "unsure"
 * and he gets asked.
 */
export type Verdict =
  | { kind: "order"; app: string; amount?: number; ref?: string }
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
/** Zomato (Eternal), Swiggy and Domino's are listed companies: buying their shares is not dinner. */
const STOCKS = /\b(ipo|demat|folio|nav|sip|dividend|nse|bse|nsdl|cdsl|mutual fund|shares|stocks|equity)\b/i;

const RS = "(?:rs\\.?|inr|₹)";
const any = (...parts: string[]) => new RegExp(parts.join("|"), "i");

const OTP = /\botp\b|one[- ]?time (password|pass|pin)|verification code|passcode/i;
/** Money has left his account. */
const MONEY_OUT = any(
  "(?<![a-z])(debited|spent|deducted|withdrawn|charged|paid)\\b", // some banks write "Rs.98debited"
  "\\bdebit\\s*:", // "DEBIT:Rs.98", "UPI debit:INR"
  `\\bdr\\b\\.?\\s*(${RS}|from\\b)`, // "Acct XX123 Dr. INR 260", "Rs.90 Dr. from A/c"
  `\\bsent\\s+${RS}`,
  "\\b(sent|transferred) from\\b",
  "\\bfrom your (a\\/?c|acct|account)\\b", // "SHOP has received Rs 21 from your A/c"
  "\\bused (on|at|for)\\b|\\bthank you for using\\b", // card alerts
  "\\bpayment\\b.{0,40}\\bconfirmed\\b",
);
/** Probably left, unless the text also says money came in. */
const PAYMENT = /\b(payment|purchase|txn|transaction) of\b|\bpayment (is |was )?successful/i;
const MONEY_IN = any("(?<![a-z])(credited|received|deposited)\\b", "\\bcredit\\s*:|\\bhas credit for\\b", `\\bcr\\b\\.?\\s*(${RS}|to\\b)`, "you.ve got");
const NOT_YET = /(will|would|to) be (auto[- ]?)?(debited|charged|deducted)|has requested|requested money|collect request|\bis due\b|due on/i;
const CAME_BACK = /refund(ed)?\b|revers(ed|al)\b|\bfailed\b|declined|cancell?ed|unsuccessful|not (been )?(successful|processed|completed)|could ?n.t be/i;
const PROMO = /%|\boff\b|coupon|promo|use code|\bcode\b|\bfree\b|\bdeal|discount|order now|craving|\bflat\b|t&c|voucher/i;
/** A subscription or its set-up (Swiggy One, Zomato Gold): his money, maybe not his dinner. */
const AUTOPAY = /auto ?-?pay|e-?mandate|standing instruction|subscription|membership/i;
/** The app's own text about an order; the only trace of one paid in cash. */
const ORDER_STATUS = /\byour (\w+ ){0,3}order\b.{0,80}\b(is|has been|was|got)\b.{0,20}\b(confirmed|placed|accepted|prepared|picked up|on (the|its) way|out for delivery|delivered|arriving)\b|\bthank you for ordering\b/i;

/** Offers never name an account or card number, or a payment of his that went through. */
const ACCOUNT = /\ba\/?c\b|\bacct\b|account|card (no\.? ?)?(ending )?[x*\d]|[x*]{1,}\d{3,4}\b|\byour (txn|transaction|purchase|payment|spend) of .{0,90}\b(successful|earned|completed|approved)\b/i;

const NUM = "(\\d[\\d,]*(?:\\.\\d{1,2})?)";
const MONEY = `${RS}\\s*:?\\s*${RS}?\\s*${NUM}`;
const BALANCE = new RegExp(`(?:bal(?:ance)?|limit|lmt|lim|amt)\\b[^\\d₹]{0,25}${NUM}`, "gi");

/** The amount nearest to the word that says money left: "Rs 340 spent… you earned Rs 10". */
function amountOf(text: string): number | undefined {
  const rest = text.replace(BALANCE, " ");
  const word = rest.search(MONEY_OUT);
  let best: { n: number; gap: number } | undefined;
  for (const m of rest.matchAll(new RegExp(MONEY, "gi"))) {
    const n = Number(m[1].replace(/,/g, ""));
    const gap = word < 0 ? m.index : m.index > word ? m.index - word : word - m.index - m[0].length;
    if (n > 0 && (!best || gap < best.gap)) best = { n, gap };
  }
  if (best) return best.n;
  // SBI writes no currency at all: "debited by 150.0 on date…".
  const m = rest.match(new RegExp(`(?:debited|deducted|charged|spent)\\s+(?:by|for|with|of)?\\s*${NUM}(?!\\d)`, "i"));
  const n = m ? Number(m[1].replace(/,/g, "")) : 0;
  return n > 0 ? n : undefined;
}

/** Same letters in fancy fonts, hidden characters and line breaks must not hide a name. */
export const clean = (raw: string) => raw.normalize("NFKC").replace(/[\u034f\u200b-\u200f\u2060\ufeff\u00ad]/g, "").replace(/\s+/g, " ").trim();

export const appIn = (text: string) => APPS.find(([re]) => re.test(text))?.[1];
export const isGrocery = (text: string) => GROCERY.test(text);

export function readSms(raw: string): Verdict {
  const text = clean(raw);
  // "Never share your OTP" at the end of a real debit alert doesn't make it an OTP text.
  const noWarning = text.replace(/(never|do not|don.?t)[^.!]{0,40}\b(otp|pin|cvv|password)\b[^.!]*/gi, " ");
  const moved = /\bdebited\b|\bspent\b|\bdeducted\b/i.test(text) && !NOT_YET.test(text);
  if (OTP.test(noWarning) || (OTP.test(text) && !moved)) return { kind: "ignored", reason: "otp" };

  const app = GROCERY.test(text) || STOCKS.test(text) ? undefined : appIn(text);
  if (!app) return { kind: "ignored", reason: "not-food" };
  if (CAME_BACK.test(text) || NOT_YET.test(text)) return { kind: "ignored", reason: "not-paid" };

  const amount = amountOf(text);
  // UPI reference: 12 digits. Only its last 6 are kept, to tell two orders of the same price apart.
  const ref = text.match(/(?<!\d)\d{12}(?!\d)/)?.[0].slice(-6);
  const found = { app, amount, ...(ref ? { ref } : {}) };
  const promo = PROMO.test(text);
  const fromBank = !!ref || ACCOUNT.test(text);
  const out = MONEY_OUT.test(text);
  const paid = PAYMENT.test(text);

  if (MONEY_IN.test(text) && !out) return paid && !promo ? { kind: "unsure", ...found } : { kind: "ignored", reason: "not-paid" };
  // Under ₹50 is a membership or a ₹1 check, not a meal.
  if ((out || paid) && (fromBank || !promo)) return { kind: amount && amount >= 50 && !AUTOPAY.test(text) ? "order" : "unsure", ...found };
  if (ORDER_STATUS.test(text) && !promo) return { kind: "order", ...found };
  if (promo && !moved) return { kind: "ignored", reason: "promo" };
  return amount ? { kind: "unsure", ...found } : { kind: "ignored", reason: "not-paid" };
}
