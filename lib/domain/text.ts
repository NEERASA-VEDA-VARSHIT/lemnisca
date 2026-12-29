const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function stripUuidsFromText(text: string): string {
  return text
    .replace(UUID_REGEX, "")
    .replace(/\(\s*(?:id\s*:?\s*)?\)/gi, "")
    .replace(/\[\s*(?:id\s*:?\s*)?\]/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}
