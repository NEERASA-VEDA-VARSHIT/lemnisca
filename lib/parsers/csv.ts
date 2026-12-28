import type { FileParser } from "./index";

export const csvParser: FileParser = {
  canRead(filename, mime) {
    return filename.toLowerCase().endsWith(".csv") || mime === "text/csv";
  },
  parse() {
    throw new Error("CSV parser is implemented in Phase 4.");
  },
};
