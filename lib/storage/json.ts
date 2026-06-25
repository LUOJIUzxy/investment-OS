export function parseIds(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function stringifyIds(a: string[]): string {
  return JSON.stringify(a ?? []);
}
