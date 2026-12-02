/**
 * Cryptographic helpers: random tokens, hashing, HMAC, AES-256-GCM,
 * constant-time comparison and salted IP hashing.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { getEncryptionKey, getIpSalt } from "@/lib/env";

/** Cryptographically secure random token (url-safe base64). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 hex digest. */
export function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** HMAC-SHA256 hex signature. */
export function hmacSha256(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

/** Salted one-way hash of an IP address (privacy-preserving logging). */
export function hashIp(ip: string): string {
  return createHmac("sha256", getIpSalt()).update(ip).digest("hex").slice(0, 32);
}

/**
 * AES-256-GCM encryption of a short secret (e.g. device HMAC secrets)
 * at rest. Output format: base64(iv[12] | tag[16] | ciphertext).
 */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

/** AES-256-GCM decryption; returns null when the payload is invalid. */
export function decryptSecret(payload: string): string | null {
  try {
    const key = getEncryptionKey();
    const raw = Buffer.from(payload, "base64");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Generate a device HMAC secret: 32 random bytes, url-safe base64.
 */
export function generateDeviceSecret(): string {
  return randomToken(32);
}
