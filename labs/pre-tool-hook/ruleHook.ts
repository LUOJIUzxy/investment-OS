/**
 * Pre-tool hook: rules live in a file, not in the system prompt. Just before a
 * tool runs, the hook checks the pending call against them. The first time a
 * rule matches in a run, the call is held and the rule's text is what the
 * model gets back, so the rule arrives in the context at the moment it applies
 * rather than thousands of tokens earlier.
 *
 * The hook informs; it does not forbid. Once the model has read a rule, a call
 * that matches it runs. Put a hard block in the tool itself.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Hooks } from "../shared/agent";

const RuleSchema = z.object({
  id: z.string().min(1),
  /** The tool this rule watches. */
  tool: z.string().min(1),
  /** Which argument of the call to test. */
  arg: z.string().min(1),
  /** Regular expression tested against that argument. */
  pattern: z.string().min(1),
  flags: z.string().optional(),
  /** What the model is shown. */
  text: z.string().min(1),
});

export type StoredRule = z.infer<typeof RuleSchema>;

export function loadRules(file: string): StoredRule[] {
  const rules = z.array(RuleSchema).parse(JSON.parse(readFileSync(file, "utf8")));
  for (const rule of rules) {
    try {
      new RegExp(rule.pattern, rule.flags);
    } catch (e) {
      throw new Error(`Rule "${rule.id}" has an invalid pattern: ${(e as Error).message}`);
    }
  }
  return rules;
}

const HELD = "Not run yet. ";
const marker = (rule: StoredRule) => `Stored rule "${rule.id}" applies to this call:`;

export function ruleHook(rules: StoredRule[]): NonNullable<Hooks["beforeTool"]> {
  return (call, history) => {
    const fresh = rules.filter(
      (rule) =>
        rule.tool === call.name &&
        new RegExp(rule.pattern, rule.flags).test(String(call.input[rule.arg] ?? "")) &&
        // Shown already in this run? The history is the only memory the hook has.
        !history.some((m) => m.role === "tool" && m.content.startsWith(HELD) && m.content.includes(marker(rule))),
    );
    if (fresh.length === 0) return undefined;
    return {
      hold:
        HELD +
        fresh.map((rule) => `${marker(rule)}\n${rule.text}`).join("\n") +
        "\nIf the call still fits, send it again unchanged. Otherwise change it or drop it.",
    };
  };
}
