/**
 * Password hashing with Argon2id (@node-rs/argon2).
 * Parameters follow OWASP recommendations for interactive logins.
 */
import { hash, verify } from "@node-rs/argon2";

const ARGON2_OPTS = {
  algorithm: 2, // argon2id
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON2_OPTS);
}

export async function verifyPassword(
  hashValue: string,
  plain: string
): Promise<boolean> {
  try {
    return await verify(hashValue, plain);
  } catch {
    return false;
  }
}

/** Minimum password policy for admin accounts. */
export function validatePasswordStrength(pw: string): string | null {
  if (pw.length < 10) return "رمز عبور باید حداقل ۱۰ نویسه باشد.";
  if (!/[a-zA-Z]/.test(pw)) return "رمز عبور باید حداقل یک حرف انگلیسی داشته باشد.";
  if (!/[0-9]/.test(pw)) return "رمز عبور باید حداقل یک رقم داشته باشد.";
  if (/^(?:password|12345|qwerty|admin)/i.test(pw))
    return "رمز عبور خیلی رایج و قابل حدس است.";
  return null;
}
