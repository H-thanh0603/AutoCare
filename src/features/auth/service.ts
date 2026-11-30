/**
 * Registration business logic.
 *
 * Kept out of the server action so it can be unit/integration tested without a
 * request context, and so the action stays a thin boundary.
 */

import { createCustomerUser, findUserByEmail } from "@/data/users";
import { ValidationError } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export interface RegisterCustomerInput {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export interface RegisterCustomerResult {
  userId: string;
  /** Always 0 at registration: linking requires the OTP-verified claim flow. */
  linkedCustomerRecords: number;
}

/**
 * Creates a portal account for a customer.
 *
 * The duplicate-email check is a friendly pre-check only; the unique index on
 * `users.email` is what actually guarantees uniqueness under concurrency, and a
 * violation there surfaces as a conflict rather than a silent second account.
 */
export async function registerCustomer(
  input: RegisterCustomerInput,
): Promise<RegisterCustomerResult> {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ValidationError("Email này đã được sử dụng.", {
      email: ["Email này đã được sử dụng."],
    });
  }

  const passwordHash = await hashPassword(input.password);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await createCustomerUser(
        {
          email: input.email,
          name: input.name,
          phone: input.phone,
          passwordHash,
        },
        tx,
      );

      // Customer records are NEVER linked at registration: an unverified
      // phone number must not grant access to vehicles/invoices. Linking only
      // happens through the OTP-verified flow in `phone-claim.ts`.
      return { userId: user.id, linkedCustomerRecords: 0 };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ValidationError("Email này đã được sử dụng.", {
        email: ["Email này đã được sử dụng."],
      });
    }
    throw error;
  }
}

/** Prisma reports a unique-constraint breach as error code P2002. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "P2002"
  );
}
