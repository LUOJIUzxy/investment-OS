/**
 * lib/ui/formCard.ts — forms the coach can return instead of prose.
 *
 * The model does not write markup. It names a component from this registry and
 * supplies props; the server validates them and the chat renders the matching
 * React component (app/discuss/FormCard.tsx). A component the registry does not
 * have is refused with the list of ones it does, so the model can pick another
 * or fall back to text — it can never make the app render something unknown.
 *
 * A presented form travels inside the stored reply as a trailing ```ui block
 * (messages have a single text column). That keeps it across reloads, shows up
 * as a plain code block anywhere that does not know about forms, and replays to
 * the model as ordinary text.
 *
 * Shared by server and client: no server-only imports here.
 */
import { z } from "zod";

export const FORM_COMPONENTS = {
  /** A behavioural rule the investor stated, ready to save as a Skill. */
  skill_card: z
    .object({
      name: z.string().min(1),
      scenario: z.string().min(1),
      executionRule: z.string().min(1),
      riskWarning: z.string().min(1).optional(),
    })
    .strict(),
};

export type FormCard = {
  component: "skill_card";
  props: z.infer<(typeof FORM_COMPONENTS)["skill_card"]>;
};

export const PRESENT_FORM = {
  name: "present_form",
  description:
    "Show the user a form under your reply instead of describing it in text. " +
    "The only component is `skill_card`: a behavioural rule the user can edit and save as a Skill. " +
    "Its props are `name` (short title), `scenario` (when the rule applies), `executionRule` (what the user will do) and optionally `riskWarning`. " +
    "Use it when the user has stated a concrete rule in their own words; fill the props from what they said. One form per reply.",
  inputSchema: {
    type: "object" as const,
    properties: {
      component: {
        type: "string",
        description: "The component to show. Available: skill_card.",
      },
      props: {
        type: "object",
        description: "The component's props, as described above.",
      },
    },
    required: ["component", "props"],
    additionalProperties: false,
  },
};

export type ParsedForm =
  | { ok: true; card: FormCard }
  | { ok: false; error: string };

/** Validate a `{ component, props }` pair against the registry. */
export function parseFormCard(input: unknown): ParsedForm {
  const { component, props } =
    typeof input === "object" && input !== null
      ? (input as { component?: unknown; props?: unknown })
      : { component: undefined, props: undefined };
  if (typeof component !== "string" || !component) {
    return { ok: false, error: "`component` is required." };
  }
  if (!Object.hasOwn(FORM_COMPONENTS, component)) {
    return {
      ok: false,
      error: `This app has no "${component}" component. Available: ${Object.keys(FORM_COMPONENTS).join(", ")}. Use one of those, or reply in plain text.`,
    };
  }
  const name = component as keyof typeof FORM_COMPONENTS;
  const parsed = FORM_COMPONENTS[name].safeParse(props);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "props"} — ${i.message}`)
      .join("; ");
    return { ok: false, error: `Invalid props for ${name}: ${issues}` };
  }
  return { ok: true, card: { component: name, props: parsed.data } };
}

const UI_BLOCK = /\n*```ui\n([\s\S]*?)\n```\s*$/;

/** The stored form of a reply that presents a form. */
export function appendFormCard(text: string, card: FormCard): string {
  return `${text}\n\n\`\`\`ui\n${JSON.stringify(card)}\n\`\`\``;
}

/**
 * Split a stored reply into its prose and its form. `form` is returned
 * unvalidated — the renderer validates it and shows a fallback for anything
 * the registry does not have.
 */
export function splitFormCard(content: string): {
  text: string;
  form: { component: string; props: unknown } | null;
} {
  const match = UI_BLOCK.exec(content);
  if (!match) return { text: content, form: null };
  try {
    const form = JSON.parse(match[1]) as { component?: unknown; props?: unknown };
    if (typeof form?.component !== "string") return { text: content, form: null };
    return {
      text: content.slice(0, match.index),
      form: { component: form.component, props: form.props },
    };
  } catch {
    return { text: content, form: null };
  }
}
