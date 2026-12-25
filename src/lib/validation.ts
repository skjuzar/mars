import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please enter a valid email address");

/**
 * Validates US & international phone numbers (10 to 15 digits).
 */
export const phoneSchema = z
  .string()
  .trim()
  .refine((val) => {
    const digits = val.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15;
  }, "Phone number must contain 10 to 15 digits");

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return `+${digits}`;
}

export function calculateAgeFromYob(yob: number): number {
  const currentYear = new Date().getFullYear();
  return Math.max(0, currentYear - yob);
}

export function isAdultMember(yob: number): boolean {
  return calculateAgeFromYob(yob) >= 14;
}
