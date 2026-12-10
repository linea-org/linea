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

/**
 * Zod enum for which runtime a Conversation belongs to: `dev` or `production`.
 */
export const conversationEnvironmentSchema = z.enum(["dev", "production"])
/** Zod enum of Conversation states: `active` or `closed`. */
export const conversationStatusSchema = z.enum(["active", "closed"])
/**
 * Zod schema for ids of runtime resources such as Conversations and
 * Executions; they are UUID strings.
 */
export const publicRuntimeIdSchema = z.string().uuid()
/**
 * Zod schema for caller-defined Conversation metadata: string keys of up to 64
 * characters mapped to JSON values, at most 8 KiB serialised.
 */
export const conversationMetadataSchema = z
  .record(z.string().trim().min(1).max(64), jsonValueSchema)
  .refine((value) => utf8ByteLength(JSON.stringify(value)) <= 8192, {
    message: "Conversation metadata cannot exceed 8 KiB",
  })

/**
 * Zod schema for creating a Conversation from a backend: Workflow, External
 * Subject, and optional thread key, title and metadata.
 */
export const createEnvironmentConversationSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  externalSubjectId: publicRuntimeIdSchema,
  externalThreadKey: z.string().trim().min(1).max(256).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  metadata: conversationMetadataSchema.default({}),
})

/**
 * Zod schema for creating a Conversation as the signed-in end user: a Workflow
 * plus optional title and metadata.
 */
export const createEndUserConversationSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  title: z.string().trim().min(1).max(200).optional(),
  metadata: conversationMetadataSchema.default({}),
})

/**
 * Zod schema for a Conversation, a thread between one External Subject and one
 * Workflow.
 */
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

/** Zod schema for a new Message: its text content, up to 16 KiB. */
export const createMessageSchema = z.strictObject({
  content: z
    .string()
    .min(1)
    .refine((value) => utf8ByteLength(value) <= 16 * 1024, {
      message: "Message content cannot exceed 16 KiB",
    }),
})

/**
 * Zod schema for a Message in a Conversation, with its sequence number and
 * role.
 */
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
 * Body for creating a Conversation with an Environment key. Names the Workflow
 * and External Subject.
 */
export type CreateEnvironmentConversation = z.input<
  typeof createEnvironmentConversationSchema
>
/**
 * Body for creating a Conversation with an end-user session. Names only the
 * Workflow; the subject is the signed-in user.
 */
export type CreateEndUserConversation = z.input<
  typeof createEndUserConversationSchema
>
/**
 * A thread between one External Subject and one Workflow, holding Messages and
 * Executions.
 */
export type Conversation = z.infer<typeof conversationSchema>
/** Body for adding a Message to a Conversation. */
export type CreateMessage = z.infer<typeof createMessageSchema>
/**
 * One turn in a Conversation, from the `user` or the `assistant`. Order by
 * `sequence`.
 */
export type Message = z.infer<typeof messageSchema>
