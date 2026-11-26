/**
 * Deleting a conversation removes its whole transcript and cannot be undone,
 * so the request has to carry something only a person looking at the right
 * conversation would send: the start of its title, typed back. The server
 * enforces this (the DELETE route refuses without it); the UI only collects it.
 *
 * Titles are sentences cut from the first message, so the phrase is the first
 * three words — enough to make someone read what they are deleting without
 * making them retype sixty characters.
 */
const PHRASE_WORDS = 3;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

export function deleteConfirmationPhrase(title: string | null): string {
  const phrase = words(title ?? "")
    .slice(0, PHRASE_WORDS)
    .join(" ")
    .replace(/…$/, "");
  return phrase || "delete";
}

export function matchesDeleteConfirmation(
  typed: unknown,
  title: string | null,
): boolean {
  if (typeof typed !== "string") return false;
  const normalize = (text: string) => words(text).join(" ").toLowerCase();
  return normalize(typed) === normalize(deleteConfirmationPhrase(title));
}
