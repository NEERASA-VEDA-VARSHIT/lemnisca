export interface ParsedSuggestion {
  sample_label: string | null;
  sampled_at: string | null;
  measurement: string;
  raw_value: number | null;
  value_text?: string | null;
  dilution: number | null;
  unit: string | null;
  confidence: number;
  note: string | null;
}

export interface FileParser {
  canRead(filename: string, mime?: string | null): boolean;
  parse(content: string | Uint8Array): ParsedSuggestion[];
}

export function findParser(_filename: string, _mime?: string | null): FileParser | null {
  // Parsers are wired up in Phase 4.
  return null;
}
