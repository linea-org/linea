import type {
  CreateEndUserConversation,
  CreateEnvironmentConversation,
  ProvisionExternalSubject,
} from "@linealabs/protocol/resources"
import { describe, expectTypeOf, it } from "vitest"

describe("SDK inputs with server defaults", () => {
  it("allows callers to omit conversation and subject metadata", () => {
    const environmentConversation = {
      workflowId: "00000000-0000-4000-8000-000000000001",
      externalSubjectId: "00000000-0000-4000-8000-000000000002",
    } satisfies CreateEnvironmentConversation

    const endUserConversation = {
      workflowId: "00000000-0000-4000-8000-000000000001",
    } satisfies CreateEndUserConversation

    const subject = {
      issuerSubject: "user-123",
    } satisfies ProvisionExternalSubject

    expectTypeOf(
      environmentConversation
    ).toMatchTypeOf<CreateEnvironmentConversation>()
    expectTypeOf(endUserConversation).toMatchTypeOf<CreateEndUserConversation>()
    expectTypeOf(subject).toMatchTypeOf<ProvisionExternalSubject>()
  })
})
