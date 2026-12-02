/**
 * Three canned reviewer answers and one canned aggregator answer for the
 * offline tests. They are written by hand, in the three shapes a model tends
 * to answer in (fenced JSON, JSON inside prose, bare JSON). They are not
 * recordings of any model.
 */

/** Model A, first run. */
export const A1 = `Here is my review.

\`\`\`json
[
  { "line": 8, "title": "Exact-balance transfer is rejected", "detail": "Uses > where >= is needed." },
  { "line": 6, "title": "Zero-amount transfers are rejected", "detail": "A zero transfer may be a valid no-op." },
  { "line": 11, "title": "Debit and credit are not atomic" },
  { "line": 25, "title": "Loop runs one past the end of entries" }
]
\`\`\`
`;

/** Model A, second run. Repeats A1's doubtful finding about line 6. */
export const A2 = `I found four issues: [
  { "line": 8, "title": "Off-by-one in the balance check" },
  { "line": 12, "title": "No transaction around the two saves" },
  { "line": 6, "title": "Rejecting amount 0 is too strict" },
  { "line": 17, "title": "getDay() returns the weekday, not the day of the month" }
] Let me know if you want patches.`;

/** Model B, single run. The only one to see the self-transfer bug. */
export const B1 = `[
  {"line": 8, "title": "Balance comparison should be >="},
  {"line": 25, "title": "<= entries.length reads undefined"},
  {"line": 4, "title": "Self-transfer loads the same account twice and creates money"},
  {"line": 19, "title": "Return value omits the new balance"}
]`;

/** What the stand-in aggregator answers. Written by hand; see the README. */
export const AGGREGATED = `[
  {"line": 8, "title": "Exact-balance transfer is rejected (> should be >=)"},
  {"line": 11, "title": "Debit and credit are saved separately, not atomically"},
  {"line": 17, "title": "getDay() stores the weekday as dayOfMonth"},
  {"line": 25, "title": "Loop reads one past the end of entries"},
  {"line": 4, "title": "Self-transfer creates money"},
  {"line": 6, "title": "Zero-amount transfers are rejected"}
]`;

/** What the stand-in grouper answers: which findings are about the same thing. */
export const GROUPS = `[["1.1","2.1","3.1"],["1.2","2.3"],["1.3","2.2"],["1.4","3.2"],["2.4"],["3.3"],["3.4"]]`;
