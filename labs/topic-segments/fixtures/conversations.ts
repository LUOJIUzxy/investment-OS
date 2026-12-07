/**
 * Three made-up coaching conversations, each covering several topics, with
 * the topic changes marked by hand and ten questions someone might later ask.
 *
 * The questions were written to include the case that matters: the word you
 * would search for is in one message and the answer is in another.
 */
import type { Turn } from "../segment";

export interface Conversation {
  id: string;
  title: string;
  turns: Turn[];
}

function talk(prefix: string, lines: [user: string, coach: string][]): Turn[] {
  return lines.flatMap(([user, coach], i) => [
    { id: `${prefix}-u${i + 1}`, role: "user" as const, content: user },
    { id: `${prefix}-a${i + 1}`, role: "assistant" as const, content: coach },
  ]);
}

export const CONVERSATIONS: Conversation[] = [
  {
    id: "A",
    title: "Position size, rent, trade notes",
    turns: talk("A", [
      [
        "NVDA is up 40% since I bought it in March and now it's 22% of my portfolio. I keep checking the price every hour.",
        "What was your plan for position size when you bought it?",
      ],
      [
        "I told myself no single stock above 15%. I just never acted on it because it kept going up.",
        "So the rule exists, and the question is whether you follow it now. What would following it look like?",
      ],
      [
        "I'd have to sell roughly a third of the shares. That feels like cutting a winner.",
        "It can be both: cutting a winner and keeping your own rule. Which matters more to you a year from now?",
      ],
      [
        "The rule. Okay, I'll trim a third on Monday and put it into the index fund.",
        "Good. Write down the date and the reason so you can check it later.",
      ],
      [
        "Different thing: my landlord is raising rent by 12% and I'm wondering if I should buy an apartment instead.",
        "What would the down payment do to your emergency fund?",
      ],
      [
        "It would take it from eight months of expenses down to two.",
        "Then the question is less rent versus buy and more how thin a cushion you can live with.",
      ],
      [
        "Two months is too thin. I'll renew the lease for one more year and revisit next autumn.",
        "That keeps the cushion. Put the revisit date in your calendar.",
      ],
      [
        "Last one. I want to start writing a short note every time I trade. What should go in it?",
        "Three lines are enough: what you did, why, and what would prove you wrong.",
      ],
      ["And when do I read them back?", "Once a quarter. Look for the reasons that repeat."],
      [
        "Fine, quarterly review, first one at the end of December.",
        "Good. Bring the notes to that review and we can go through them.",
      ],
    ]),
  },
  {
    id: "B",
    title: "A buy made on impulse, and a tax loss",
    turns: talk("B", [
      [
        "I bought DOGE last night after seeing it all over my feed. Already down 9%.",
        "What did you know about it before you bought?",
      ],
      [
        "Honestly nothing. Everyone was posting gains and I didn't want to miss out.",
        "That's FOMO doing the buying. Has this happened before?",
      ],
      [
        "Yes, twice this year, with a meme stock and with an AI penny stock.",
        "What would have stopped you those times?",
      ],
      [
        "A waiting period. If I had to wait 48 hours before any buy I found on social media, I'd skip most of them.",
        "Make that the rule then. Do you want to keep the DOGE or sell it?",
      ],
      ["Sell it. It's small and I don't want to stare at it.", "Then sell it and note what it cost you."],
      [
        "On taxes: I'm sitting on a loss in ARKK from 2021. Can I use it this year?",
        "Yes, selling realises the loss, which offsets gains. Do you have gains to offset?",
      ],
      [
        "About 4,000 from the NVDA shares I trimmed.",
        "Then the loss can absorb that. Watch the wash-sale rule if you want to buy it back.",
      ],
      [
        "I don't want it back. I'll sell ARKK before year end and not rebuy.",
        "That settles it. Keep the confirmation for your tax return.",
      ],
    ]),
  },
  {
    id: "C",
    title: "Bonds, a job offer, bonds again",
    turns: talk("C", [
      [
        "Rates are high. Should I move my cash into long-term bonds?",
        "What is the cash for, and when do you need it?",
      ],
      [
        "Half is for a house deposit in about two years, the rest has no purpose yet.",
        "Money needed in two years shouldn't sit in long-term bonds: the price can swing before you need it.",
      ],
      [
        "So short-term for the deposit. I'll put that half into a two-year treasury ladder.",
        "That matches the money to the date you need it.",
      ],
      [
        "Separately, I got a job offer from a startup. Lower salary, but 0.5% equity.",
        "How long could you live on the lower salary without touching savings?",
      ],
      [
        "Indefinitely, it still covers my costs. I just save less.",
        "Then the equity is a lottery ticket you can afford. What makes you hesitate?",
      ],
      [
        "The vesting is four years with a one-year cliff, and I'm not sure I'll last a year.",
        "That is something you can negotiate before you answer.",
      ],
      ["I'll ask for a six-month cliff before I answer them.", "Good. Ask in writing."],
      [
        "Back to the bonds. If I take the job, the house deposit moves out to four years, not two.",
        "Then the money can be tied up for longer.",
      ],
      ["Right, so I'll make it a four-year ladder instead.", "Update your note on the plan so the old one doesn't mislead you."],
    ]),
  },
];

/** The user turns that begin a new topic, marked by hand. The first turn is not listed. */
export const TOPIC_STARTS: Record<string, string[]> = {
  A: ["A-u5", "A-u8"],
  B: ["B-u6"],
  C: ["C-u4", "C-u8"],
};

export interface Question {
  ask: string;
  /** What someone would search for. */
  pattern: string;
  /** Text that has to be in what comes back for the question to be answerable. */
  answer: string;
}

export const QUESTIONS: Question[] = [
  { ask: "What did I decide to do about NVDA?", pattern: "NVDA", answer: "trim a third" },
  { ask: "What limit did I set for one stock?", pattern: "single stock", answer: "15%" },
  { ask: "What did I do about the landlord raising rent?", pattern: "landlord", answer: "renew the lease" },
  { ask: "How often do I read my trade notes back?", pattern: "note every time", answer: "Once a quarter" },
  { ask: "What rule did I make after the FOMO buy?", pattern: "FOMO", answer: "48 hours" },
  { ask: "What am I doing with ARKK?", pattern: "ARKK", answer: "before year end" },
  { ask: "Did I plan to buy back after the wash-sale warning?", pattern: "wash-sale", answer: "not rebuy" },
  { ask: "How long is my treasury ladder?", pattern: "treasury", answer: "four-year ladder" },
  { ask: "What cliff am I asking for?", pattern: "cliff", answer: "six-month cliff" },
  { ask: "What did I decide to ask the startup for?", pattern: "startup", answer: "six-month cliff" },
];
