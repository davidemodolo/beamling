import { z } from "zod";
import { BRAVE_PLANS, type CredentialKind } from "../contracts";
import { analytics } from "./analytics";
import { ApiError } from "./http";
import { credentialStatusFor } from "./providers/errors";

/** The limits a user may declare for a key, on the routes that save and change it. */
export const credentialLimits = {
  plan: z.enum(BRAVE_PLANS).optional(),
  expiresOn: z
    .string()
    .date()
    .refine((day) => new Date(`${day}T23:59:59Z`).getTime() > Date.now(), "The expiry date must be in the future.")
    .optional()
    .nullable(),
  budgetUsd: z.number().positive().max(1_000_000).optional().nullable(),
};

/** The status a failed check gives the key, reported to analytics. Null when the failure says nothing about it. */
export function failedValidation(error: unknown, userId: string, key: { kind: CredentialKind; provider: string }) {
  const status = credentialStatusFor(error);
  if (status && error instanceof ApiError) {
    analytics.capture(userId, "credential_validation_failed", { ...key, error_code: error.code });
  }
  return status;
}
