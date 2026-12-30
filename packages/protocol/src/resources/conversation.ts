import { z } from "zod"
import { jsonValueSchema } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"

function utf8ByteLength(value: string): number {
  let length = 0
  for (let index = 0; index < value.length; index += 1) {
    const point = value.codePointAt(index)
    if (point === undefined) throw new Error("Invalid string index")
    if (point <= 0x7f) length += 1
    else if (point <= 0x7ff) length += 2
    else if (point <= 0xffff) length += 3
    else {
      length += 4
      index += 1
    }
  }
  return length
}

/** Validates which runtime a Conversation belongs to: `dev` or `production`. */
export const conversationEnvironmentSchema = z.enum(["dev", "production"])
/** Validates a Conversation state: `active` or `closed`. */
export const conversationStatusSchema = z.enum(["active", "closed"])
/**
 * Validates the id of a runtime resource. These ids are UUIDs; any other
 * string fails with `validation_failed`.
 */
export const publicRuntimeIdSchema = z.string().uuid()
/**
 * Validates caller-defined Conversation metadata: keys of up to 64 characters,
 * JSON values, 8 KiB in total.
 */
export const conversationMetadataSchema = z
  .record(z.string().trim().min(1).max(64), jsonValueSchema)
  .refine((value) => utf8ByteLength(JSON.stringify(value)) <= 8192, {
    message: "Conversation metadata cannot exceed 8 KiB",
  })

/** Validates a {@link CreateEnvironmentConversation}. */
export const createEnvironmentConversationSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  externalSubjectId: publicRuntimeIdSchema,
  externalThreadKey: z.string().trim().min(1).max(256).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  metadata: conversationMetadataSchema.default({}),
})

/** Validates a {@link CreateEndUserConversation}. */
export const createEndUserConversationSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  title: z.string().trim().min(1).max(200).optional(),
  metadata: conversationMetadataSchema.default({}),
})

/** Validates a {@link Conversation}. */
export const conversationSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  environmentId: publicRuntimeIdSchema,
  workflowId: publicRuntimeIdSchema,
  externalSubjectId: publicRuntimeIdSchema,
  externalThreadKey: z.string().nullable(),
  title: z.string().nullable(),
  metadata: conversationMetadataSchema,
  environment: conversationEnvironmentSchema,
  status: conversationStatusSchema,
  lastActivityAt: timestampSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

/** Validates a {@link CreateMessage}. */
export const createMessageSchema = z.strictObject({
  content: z
    .string()
    .min(1)
    .refine((value) => utf8ByteLength(value) <= 16 * 1024, {
      message: "Message content cannot exceed 16 KiB",
    }),
})

/** Validates a {@link Message}. */
export const messageSchema = z.strictObject({
  id: z.string().uuid(),
  conversationId: publicRuntimeIdSchema,
  clientMessageId: z.string().nullable(),
  executionId: z.string().uuid().nullable(),
  respondsToMessageId: z.string().uuid().nullable(),
  sequence: z.number().int().positive(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  createdAt: timestampSchema,
})

/**
 * Opens a Conversation from your backend. Names the Workflow and the External
 * Subject, with an optional thread key, title and metadata.
 */
export type CreateEnvironmentConversation = z.input<
  typeof createEnvironmentConversationSchema
>
/**
 * Opens a Conversation as the signed-in end user. Names only the Workflow; the
 * subject is the user.
 */
export type CreateEndUserConversation = z.input<
  typeof createEndUserConversationSchema
>
/**
 * A thread between one External Subject and one Workflow that holds Messages
 * and Executions. `externalThreadKey` links it to a thread in your own system.
 */
export type Conversation = z.infer<typeof conversationSchema>
/** The text of a new Message, up to 16 KiB. */
export type CreateMessage = z.infer<typeof createMessageSchema>
/**
 * One turn in a Conversation, from the `user` or the `assistant`. Sort by
 * `sequence`, not by time. `executionId` is the Execution a `user` Message
 * started, or the one that wrote an `assistant` Message, whose
 * `respondsToMessageId` is the Message it answers. It is `null` only on a
 * Message stored before sending one started a run.
 */
export type Message = z.infer<typeof messageSchema>
