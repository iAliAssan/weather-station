/**
 * Environment variable access with validation.
 * Secrets are ONLY read from environment variables — never from code.
 */
import { createHash } from "node:crypto";

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.trim() === "") {
    throw new Error(
      `Missing required environment variable: ${name}. Copy .env.example to .env and fill it in.`
    );
  }
  return v;
}

let cachedDerivedKey: Buffer | null = null;

/** 32-byte key derived from ENCRYPTION_KEY (used for AES-256-GCM at rest). */
export function getEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || raw.length < 32) {
    throw new Error(
      "ENCRYPTION_KEY must be set to a random string of at least 32 characters (see .env.example)."
    );
  }
  if (!cachedDerivedKey) {
    cachedDerivedKey = createHash("sha256").update(raw).digest();
  }
  return cachedDerivedKey;
}

export function hasEncryptionKey(): boolean {
  const raw = process.env.ENCRYPTION_KEY;
  return Boolean(raw && raw.length >= 32);
}

/**
 * Secret used to derive the IP hashing salt. Falls back to the encryption
 * key material so that no additional secret is strictly required, while
 * still avoiding storage of raw IP addresses.
 */
export function getIpSalt(): string {
  return process.env.IP_HASH_SALT ?? process.env.ENCRYPTION_KEY ?? "mws-dev-ip-salt";
}

/** Random secret used for the first-run setup flow. */
export function getSetupSecret(): string {
  // Optional in development; required in production for /admin/setup.
  return process.env.SETUP_SECRET_KEY ?? "";
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export { requireEnv };
