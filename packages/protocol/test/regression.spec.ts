import { describe, expect, it } from "vitest"
import {
  regressionResultSchema,
  regressionRunSchema,
} from "../src/resources/regression"

const result = {
  id: "result-1",
  runId: "run-1",
  caseId: "case-1",
  status: "no_assertions",
  score: null,
  assertions: [],
  output: null,
  costMicros: "0",
  createdAt: "2026-12-29T00:00:00.000Z",
}

describe("regression resources", () => {
  it("has a result status for a case that checked nothing", () => {
    expect(regressionResultSchema.parse(result).status).toBe("no_assertions")
  })

  it("keeps the judge model and rubric hash of each assertion", () => {
    const assertion = {
      type: "llm_judge",
      status: "failed",
      score: 0.2,
      detail: null,
      judgeModel: "judge-model",
      rubricHash: "0".repeat(64),
    }

    expect(
      regressionResultSchema.parse({
        ...result,
        status: "failed",
        assertions: [assertion],
      }).assertions
    ).toEqual([assertion])
  })

  it("counts errored cases and cases with no assertions apart", () => {
    const run = {
      id: "run-1",
      workflowId: "workflow-1",
      workflowVersionId: "version-1",
      trigger: "manual",
      startedAt: "2026-12-29T00:00:00.000Z",
      completedAt: null,
      passed: 1,
      failed: 1,
      total: 4,
      costMicros: "0",
    }

    expect(regressionRunSchema.safeParse(run).success).toBe(false)
    expect(
      regressionRunSchema.parse({ ...run, errored: 1, noAssertions: 1 })
    ).toMatchObject({ errored: 1, noAssertions: 1 })
  })
})
