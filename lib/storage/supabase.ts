import type { StorageProvider } from "./storage";

// Implemented in Phase 4 with Supabase Storage signed URLs.
export const supabaseStorage: StorageProvider = {
  async signedUpload() {
    throw new Error("Storage signedUpload is implemented in Phase 4.");
  },
  async signedRead() {
    throw new Error("Storage signedRead is implemented in Phase 4.");
  },
};
