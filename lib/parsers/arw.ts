import type { FileParser } from "./index";

export const arwParser: FileParser = {
  canRead(filename) {
    return filename.toLowerCase().endsWith(".arw");
  },
  parse() {
    throw new Error("ARW parser is implemented in Phase 4.");
  },
};
