export interface StorageProvider {
  signedUpload(path: string): Promise<{ url: string; token?: string }>;
  signedRead(path: string, expiresInSeconds?: number): Promise<string>;
}
