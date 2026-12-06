import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

export const INITIAL_PASSWORD = "0000";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash || password.length > 128) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function usesInitialPassword(passwordHash: string) {
  return verifyPassword(INITIAL_PASSWORD, passwordHash);
}
