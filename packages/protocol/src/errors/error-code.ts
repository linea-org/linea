import { z } from "zod"

/** Every {@link PublicErrorCode}, in documentation order. */
export const publicErrorCodes = [
  "validation_failed",
  "service_unavailable",
  "authentication_failed",
  "scope_denied",
  "resource_not_found",
  "external_subject_disabled",
  "identity_exchange_failed",
  "identity_provider_unavailable",
  "session_expired",
  "session_revoked",
  "session_rotated",
  "session_refresh_limit_reached",
  "proof_invalid",
  "approval_request_expired",
  "approval_request_already_decided",
  "approval_request_wrong_subject",
  "approval_request_cancelled",
  "decision_conflict",
  "idempotency_conflict",
  "conversation_identity_conflict",
  "connection_reauthorization_required",
  "connection_scope_insufficient",
  "event_cursor_expired",
  "execution_not_cancellable",
  "workflow_binding_not_found",
  "workflow_binding_disabled",
  "workflow_start_not_allowed",
  "workflow_binding_incompatible",
  "action_intent_stale",
  "rate_limited",
  "conflict",
  "unprocessable",
  "payload_too_large",
  "internal_error",
  "recent_authentication_required",
] as const

/** Validates a {@link PublicErrorCode}. */
export const publicErrorCodeSchema = z.enum(publicErrorCodes)

/**
 * Machine-readable reason a call failed, such as `rate_limited`. Branch on it,
 * never on the message text.
 */
export type PublicErrorCode = z.infer<typeof publicErrorCodeSchema>

/**
 * Maps each {@link PublicErrorCode} to its HTTP status; `rate_limited` is 429.
 */
export const publicErrorStatuses = {
  validation_failed: 400,
  service_unavailable: 503,
  authentication_failed: 401,
  scope_denied: 403,
  resource_not_found: 404,
  external_subject_disabled: 409,
  identity_exchange_failed: 401,
  identity_provider_unavailable: 503,
  session_expired: 401,
  session_revoked: 401,
  session_rotated: 401,
  session_refresh_limit_reached: 401,
  proof_invalid: 401,
  approval_request_expired: 409,
  approval_request_already_decided: 409,
  approval_request_wrong_subject: 404,
  approval_request_cancelled: 409,
  decision_conflict: 409,
  idempotency_conflict: 409,
  conversation_identity_conflict: 409,
  connection_reauthorization_required: 409,
  connection_scope_insufficient: 403,
  event_cursor_expired: 410,
  execution_not_cancellable: 409,
  workflow_binding_not_found: 404,
  workflow_binding_disabled: 409,
  workflow_start_not_allowed: 403,
  workflow_binding_incompatible: 409,
  action_intent_stale: 409,
  rate_limited: 429,
  conflict: 409,
  unprocessable: 422,
  payload_too_large: 413,
  internal_error: 500,
  recent_authentication_required: 403,
} as const satisfies Record<PublicErrorCode, number>
