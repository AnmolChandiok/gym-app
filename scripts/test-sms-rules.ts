// Run: node --experimental-strip-types scripts/test-sms-rules.ts
// Bank SMS wordings the rules must read right. Add a line whenever a real SMS is misread (change the numbers first).
import { readSms } from "../lib/sms-rules.ts";

export const CASES: [string, string, string][] = [
  // [what, SMS, "order App amount" | "ask App" | "no"]
  ["HDFC UPI", "Sent Rs.340.00 From HDFC Bank A/C *1234 To SWIGGY On 22/12/26 Ref 635512345678 Not You? Call 18002586161", "order Swiggy 340"],
  ["SBI, no Rs", "Dear UPI user A/C X1234 debited by 150.0 on date 05Mar26 trf to SWIGGY Refno 406512345678. If not u? call 1800111109. -SBI", "order Swiggy 150"],
  ["ICICI UPI", "ICICI Bank Acct XX123 debited for Rs 1,249.50 on 22-Dec-26; ZOMATO LTD credited. UPI:635598765432.", "order Zomato 1249.5"],
  ["Axis card, limit first", "Avl Limit: INR 1,00,000. INR 499 spent on Axis Card XX99 at DOMINOS PIZZA", "order Domino's 499"],
  ["Kotak", "Sent Rs.215.00 from Kotak Bank AC X9876 to zomato@hdfcbank on 22-12-26.UPI Ref 635511112222. Not you, kotak.com/fraud", "order Zomato 215"],
  ["Zomato's legal name", "INR 389.00 debited from A/c no. XX4321 to ETERNAL LIMITED UPI/635500001111", "order Zomato 389"],
  ["Swiggy's legal name", "Rs.540 spent on your SBI Credit Card ending 1234 at BUNDL TECHNOLOGIES on 22/12/26", "order Swiggy 540"],
  ["cut-off name", "Rs.275.00 spent on Card x1917 at PYU*SWIGG on 2026-12-22", "order Swiggy 275"],
  ["real debit + OTP warning", "Rs 340 debited from A/c XX12 at SWIGGY. Never share OTP or PIN with anyone.", "order Swiggy 340"],
  ["real debit + cashback line", "Rs 340 spent on Card XX12 at ZOMATO. You earned Rs 10 cashback. T&C apply", "order Zomato 340"],
  ["real debit + toll free", "Paid Rs 340 to Swiggy from A/c XX12. Toll free 1800123456", "order Swiggy 340"],
  ["line breaks", "Rs.340\nspent\nat Swig\u200bgy\nCard XX12", "order Swiggy 340"],
  ["friend's test", "Rs 340 paid to Swiggy", "order Swiggy 340"],
  ["amount unreadable", "Your A/c XX12 is debited for a payment to SWIGGY", "ask Swiggy"],
  ["new wording", "Swiggy: Rs 340 UPI txn ho gaya", "ask Swiggy"],
  ["offer that says spent", "Users who spent Rs 500 on Zomato got 50% off!", "ask Zomato"],
  ["OTP", "482913 is the OTP for Rs 340 at SWIGGY. Do not share it with anyone.", "no"],
  ["OTP, warning style", "Do not share OTP 482913 for txn of Rs 340 at SWIGGY with anyone", "no"],
  ["refund", "Refund of Rs 340 from SWIGGY credited to card XX99", "no"],
  ["failed", "Your transaction of Rs 340 at ZOMATO has failed", "no"],
  ["not yet", "Rs 199 will be debited from A/c XX12 for SWIGGY ONE autopay", "no"],
  ["request", "SWIGGY has requested Rs 340 from you on UPI", "no"],
  ["offer", "Flat Rs 120 OFF on Zomato! Order now, use code YUM", "no"],
  ["offer with paid", "Get Rs 100 off on orders paid via UPI on Swiggy", "no"],
  ["Instamart", "Rs 210 debited from A/c XX12 for SWIGGY INSTAMART", "no"],
  ["Canara Dr.", "Dear Customer, Acct XX123 Dr. INR 260.00 on 22/12/26 to ZOMATO LIMITED; UPI: 635512340001; Bal INR 9,345.67", "order Zomato 260"],
  ["South Indian DEBIT:", "A/c X7477 DEBIT:Rs.383.75 SWIGGY Bal:Rs.1234.67 Block A/c? call 18004251809", "order Swiggy 383.75"],
  ["Baroda transferred", "Rs.290 transferred from A/c ...5494 to:SWIGGY. Total Bal:Rs.4898.57CR. Avlbl Amt:Rs.4898.57", "order Swiggy 290"],
  ["card used on", "Rs 368.00 used on HDFC Bank Card at ZOMATO LIMITED on 22/12/26 13:03", "order Zomato 368"],
  ["thank you for using", "Thank you for using HSBC Debit Card XXXXX71xx at SWIGGY for INR 249.00 on 22-12-26.", "order Swiggy 249"],
  ["real txn + rewards line", "Your txn of ₹382.00 at ZOMATO on your credit card was successful. And you've earned 10% rewards!", "order Zomato 382"],
  ["amount nearest to debit", "You have Rs 5,000 pre-approved. Rs 340 debited from A/c XX12 at SWIGGY", "order Swiggy 340"],
  ["app's own text, cash order", "Your Zomato order from Test Dhaba has been delivered. Enjoy!", "order Zomato undefined"],
  ["membership autopay", "Your account has been debited with Rs 199.00 towards SWIGGY for AutoPay", "ask Swiggy"],
  ["tiny amount", "Rs 1 debited from A/c XX12 to ZOMATO UPI Ref 635512340002", "ask Zomato"],
  ["money in", "A/c XX123 credited by Rs 300.00 from ZOMATO LIMITED. RRN:635512340003. Avl Bal:5000.00", "no"],
  ["money in, Cr", "A/c XX123 Cr INR 300.00 on 22/12/26 from SWIGGY; IMPS: 635512340004; Bal INR 5,000.00", "no"],
  ["cancelled", "Your Swiggy order has been cancelled. Rs 340 will be returned", "no"],
  ["shares", "BUY order executed: Rs 4,100 debited for 10 shares of SWIGGY on NSE", "no"],
  ["offer, no code", "Order your favourites on Swiggy, delivered in 20 minutes", "no"],
  ["petrol", "Rs 500 debited from A/c XX12 at INDIAN OIL", "no"],
  ["salary", "Rs 50,000 credited to A/c XX123. Avl Bal Rs 62,000", "no"],
];
const say = (v: ReturnType<typeof readSms>) => (v.kind === "order" ? `order ${v.app} ${v.amount}` : v.kind === "unsure" ? `ask ${v.app}` : "no");
let bad = 0;
for (const [what, sms, want] of CASES) {
  const got = say(readSms(sms));
  if (got !== want) { bad++; console.log(`FAIL ${what}: wanted "${want}", got "${got}"`); }
}
console.log(`${CASES.length - bad}/${CASES.length} right`);
process.exitCode = bad ? 1 : 0;
