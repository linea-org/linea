import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { format, resolveConfig } from "prettier"
// TypeScript 7 ships no compiler API. Parsing the SDK source stays on the 6.0 API.
import ts from "@typescript/typescript6"
import { z } from "zod"
import { publicErrorStatuses } from "../dist/errors.js"
import { operationImpacts, operationRegistry } from "../dist/operations.js"

const repository = resolve(import.meta.dirname, "../../..")
const openapiPath = resolve(repository, "docs/openapi.json")
const routesPath = resolve(repository, "docs/route-reference.md")
const checking = process.argv.includes("--check")
// The hosted API is not live yet; this is where it will be served from.
const apiOrigin = "https://api.getlinea.app"

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered)
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, ordered(entry)])
  )
}

// A builder route sends columns its schema does not list, so only a strict object stays closed there.
function allowUnlistedFields({ zodSchema, jsonSchema }) {
  const definition = zodSchema._zod.def
  if (definition.type === "object" && !definition.catchall) {
    delete jsonSchema.additionalProperties
  }
}

function jsonSchema(schema, io = "output", open = false) {
  const result = z.toJSONSchema(schema, {
    unrepresentable: "any",
    io,
    ...(open ? { override: allowUnlistedFields } : {}),
  })
  delete result.$schema
  return ordered(result)
}

function rewriteDefinitionReferences(value, names) {
  if (Array.isArray(value)) {
    return value.map((entry) => rewriteDefinitionReferences(entry, names))
  }
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (key !== "$ref" || typeof entry !== "string") {
        return [key, rewriteDefinitionReferences(entry, names)]
      }
      const localName = entry.match(/^#\/\$defs\/(.+)$/)?.[1]
      return [key, localName && names[localName] ? names[localName] : entry]
    })
  )
}

function openapiSchema(schema, definitions, prefix, io, open) {
  const document = jsonSchema(schema, io, open)
  const localDefinitions = document.$defs ?? {}
  delete document.$defs
  const names = Object.fromEntries(
    Object.keys(localDefinitions).map((name) => [
      name,
      `#/components/schemas/${prefix}_${name}`,
    ])
  )
  for (const [name, definition] of Object.entries(localDefinitions)) {
    definitions[`${prefix}_${name}`] = rewriteDefinitionReferences(
      definition,
      names
    )
  }
  return rewriteDefinitionReferences(document, names)
}

function acceptsUndefined(schema) {
  return schema.safeParse(undefined).success
}

function parameters(schema, location, definitions, prefix) {
  const document = openapiSchema(schema, definitions, prefix, "input")
  const required = new Set(document.required ?? [])
  return Object.entries(document.properties ?? {})
    .filter(([name]) => name !== "authorization")
    .map(([name, property]) => ({
      name,
      in: location,
      required: location === "path" || required.has(name),
      schema: property,
    }))
}

function security(operation) {
  if (operation.auth.kind === "none") return []
  const scheme = {
    workspace_session: "workspaceSession",
    workspace_key: "workspaceKey",
    environment_key: "environmentKey",
    end_user_session: "endUserSession",
  }[operation.auth.kind]
  const accepted = [{ [scheme]: operation.auth.scopes }]
  if (operation.alsoAcceptsWorkspaceSession)
    accepted.push({ workspaceSession: [] })
  return accepted
}

const frameworkErrorNote =
  "Builder routes usually answer with `{ statusCode, message, error }` and no code; the SDK derives the code from the status."

// What the server framework sends; `message` is a list of issues when request validation fails.
const frameworkErrorSchema = {
  type: "object",
  required: ["statusCode", "message"],
  properties: {
    statusCode: { type: "integer" },
    message: {
      anyOf: [{ type: "string" }, { type: "array", items: { type: "object" } }],
    },
    error: { type: "string" },
  },
}

const issuesSchema = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["path", "message"],
    properties: {
      path: { type: "string" },
      message: { type: "string", minLength: 1 },
    },
  },
}

function errorResponse(operation, status) {
  const codes = operation.errors.filter(
    (code) => publicErrorStatuses[code] === status
  )
  const publicBody = {
    type: "object",
    additionalProperties: false,
    required: ["error"],
    properties: {
      error: {
        type: "object",
        additionalProperties: false,
        required: ["code", "message"],
        properties: {
          code: { type: "string", enum: codes },
          message: { type: "string", minLength: 1 },
          ...(codes.includes("validation_failed") && { issues: issuesSchema }),
        },
      },
    },
  }
  const builder = operation.surface === "builder"
  const note = builder ? `. ${frameworkErrorNote}` : ""
  return {
    description: `Stable errors: ${codes.join(", ")}${note}`,
    content: {
      "application/json": {
        schema: builder
          ? { anyOf: [publicBody, frameworkErrorSchema] }
          : publicBody,
      },
    },
  }
}

function openapiOperation(operation, definitions) {
  const response = { description: "Success" }
  if (!acceptsUndefined(operation.response.body)) {
    response.content = {
      [operation.response.contentType ?? "application/json"]: {
        schema: openapiSchema(
          operation.response.body,
          definitions,
          `${operation.operationId}_response`,
          "output",
          operation.surface === "builder"
        ),
      },
    }
  }
  const responses = { [operation.response.status]: response }
  for (const status of [
    ...new Set(operation.errors.map((code) => publicErrorStatuses[code])),
  ].sort((left, right) => left - right)) {
    responses[status] = errorResponse(operation, status)
  }
  const result = {
    operationId: operation.operationId,
    summary: operation.purpose,
    description: operation.caller,
    tags: [operation.plane],
    security: security(operation),
    parameters: [
      ...parameters(
        operation.request.path,
        "path",
        definitions,
        `${operation.operationId}_path`
      ),
      ...parameters(
        operation.request.query,
        "query",
        definitions,
        `${operation.operationId}_query`
      ),
      ...parameters(
        operation.request.headers,
        "header",
        definitions,
        `${operation.operationId}_headers`
      ),
    ],
    responses,
    "x-linea-impact": operation.impact,
    "x-linea-idempotency": operation.idempotency,
    "x-linea-rate-limit": operation.rateLimit,
    "x-linea-sdk": operation.sdk,
  }
  if (!acceptsUndefined(operation.request.body)) {
    result.requestBody = {
      required: true,
      content: {
        "application/json": {
          schema: openapiSchema(
            operation.request.body,
            definitions,
            `${operation.operationId}_body`,
            "input"
          ),
        },
      },
    }
  }
  return result
}

function generateOpenapi(operations) {
  const paths = {}
  const schemas = {}
  for (const operation of operations) {
    paths[operation.path] ??= {}
    paths[operation.path][operation.method.toLowerCase()] = openapiOperation(
      operation,
      schemas
    )
  }
  return `${JSON.stringify(
    ordered({
      openapi: "3.1.0",
      info: {
        title: "Linea Public API",
        version: "1.0.0",
        description: `The public /v1 API of Linea, generated from @linealabs/protocol's operation registry. Early access: the hosted API at ${apiOrigin} is not generally available yet.`,
      },
      servers: [{ url: apiOrigin }],
      tags: [
        { name: "control", description: "Trusted Operator control plane" },
        { name: "end_user", description: "Proof-bound End-User plane" },
      ],
      paths,
      components: {
        schemas,
        securitySchemes: {
          environmentKey: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "Environment key",
          },
          endUserSession: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "DPoP-bound session",
          },
          workspaceKey: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "Workspace API key",
          },
          workspaceSession: {
            type: "apiKey",
            in: "cookie",
            name: "linea.session",
          },
        },
      },
    }),
    null,
    2
  )}\n`
}

function authentication(operation) {
  const scopes = operation.auth.scopes.length
    ? `; scopes: ${operation.auth.scopes.join(", ")}`
    : ""
  const session = operation.alsoAcceptsWorkspaceSession
    ? "; also accepts workspace_session"
    : ""
  return `${operation.auth.kind}${scopes}${session}`
}

function sdkMethod(operation) {
  if ("reason" in operation.sdk) return `No SDK method: ${operation.sdk.reason}`
  return `\`${operation.sdk.client}.${operation.sdk.method}\` from \`${operation.sdk.importPath}\``
}

function schemaBlock(schema, io, open) {
  if (acceptsUndefined(schema)) return "None."
  return `\`\`\`json\n${JSON.stringify(jsonSchema(schema, io, open), null, 2)}\n\`\`\``
}

function retryability(code) {
  return code === "rate_limited" || code === "service_unavailable"
    ? "retryable"
    : "not automatically retryable"
}

function environmentName(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .toUpperCase()
}

function requiredNames(schema) {
  const document = jsonSchema(schema, "input")
  return (document.required ?? []).filter((name) => name !== "authorization")
}

function curlExample(operation) {
  if (operation.auth.kind === "workspace_session")
    return "Requires an authenticated workspace administrator session with recent authentication."
  if (operation.plane !== "control")
    return "Not shown for browser/native credentials."
  const credential =
    operation.auth.kind === "environment_key"
      ? "$LINEA_ENVIRONMENT_KEY"
      : "$LINEA_WORKSPACE_KEY"
  const path = operation.path.replace(
    /\{([^}]+)\}/g,
    (_, name) => `$${environmentName(name)}`
  )
  const query = requiredNames(operation.request.query)
    .map((name) => `${name}=$${environmentName(name)}`)
    .join("&")
  const queryString = query ? "?" + query : ""
  const url = `${apiOrigin}${path}${queryString}`
  const lines = [
    `curl --request ${operation.method} \"${url}\"`,
    `--header \"Authorization: Bearer ${credential}\"`,
    ...requiredNames(operation.request.headers).map(
      (name) => `--header \"${name}: $${environmentName(name)}\"`
    ),
  ]
  if (!acceptsUndefined(operation.request.body)) {
    lines.push(
      "--header 'Content-Type: application/json'",
      '--data "$REQUEST_JSON"'
    )
  }
  return `\`\`\`sh\n${lines.join(" \\\n  ")}\n\`\`\``
}

function routeEntry(operation) {
  const errors = operation.errors
    .map(
      (code) =>
        `| \`${code}\` | ${publicErrorStatuses[code]} | ${retryability(code)} |`
    )
    .join("\n")
  const typescript =
    "reason" in operation.sdk
      ? `No example: ${operation.sdk.reason}`
      : `\`\`\`ts\nimport { ${operation.sdk.client} } from "${operation.sdk.importPath}"\n\nawait client.${operation.sdk.method}(/* typed arguments */)\n\`\`\``
  return `<!-- operation:${operation.operationId} -->
## ${operation.operationId}

${operation.purpose}

- Caller plane: \`${operation.plane}\`
- Intended caller: ${operation.caller}
- Authentication: ${authentication(operation)}
- Impact: \`${operation.impact}\`
- Method and path: \`${operation.method} ${operation.path}\`
- Idempotency: ${operation.idempotency}
- Rate limits: ${operation.rateLimit}
- Pagination or event resumption: ${operation.pagination}
- Emitted events/webhooks: ${operation.events}
- SDK method: ${sdkMethod(operation)}

### Request

Path parameters:

${schemaBlock(operation.request.path, "input")}

Query parameters:

${schemaBlock(operation.request.query, "input")}

Header parameters:

${schemaBlock(operation.request.headers, "input")}

Body:

${schemaBlock(operation.request.body, "input")}

### Response

Status: \`${operation.response.status}\`

${schemaBlock(operation.response.body, "output", operation.surface === "builder")}

### Stable errors

${operation.surface === "builder" ? `${frameworkErrorNote}\n\n` : ""}| Code | Status | Retryability |
| --- | ---: | --- |
${errors}

### TypeScript

${typescript}

### cURL

${curlExample(operation)}
`
}

function generateRoutes(operations) {
  const entries = operations.map(routeEntry).join("\n")
  return `# Public route reference

Generated from \`@linealabs/protocol\`. Do not edit this file directly.

${entries}`
}

// A resource is a class named after it (`executions` is `Executions`), declared next to the
// client that holds it; the method must be declared on that class, not just somewhere in the file.
function hasMethodDeclaration(source, filename, className, methodName) {
  const sourceFile = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  )
  let found = false
  function visit(node) {
    if (
      ts.isClassDeclaration(node) &&
      node.name?.text === className &&
      node.members.some(
        (member) =>
          ts.isMethodDeclaration(member) &&
          (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)) &&
          member.name.text === methodName
      )
    ) {
      found = true
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return found
}

function assertDocumentation(operation, documented, routes) {
  if (!documented.has(operation.operationId)) {
    throw new Error(`${operation.operationId} lacks an OpenAPI entry`)
  }
  if (!operationImpacts.includes(operation.impact)) {
    throw new Error(`${operation.operationId} lacks a valid impact class`)
  }
  if (documented.get(operation.operationId) !== operation.impact) {
    throw new Error(`${operation.operationId} has a stale OpenAPI impact`)
  }
  if (!routes.includes(`<!-- operation:${operation.operationId} -->`)) {
    throw new Error(`${operation.operationId} lacks a route-reference entry`)
  }
}

const sdkSources = {
  LineaEnvironment: ["packages/sdk/src/server/environment.ts"],
  LineaOperator: ["packages/sdk/src/server/operator.ts"],
  LineaUser: [
    "packages/sdk/src/user/user.ts",
    "packages/sdk/src/user/resources.ts",
  ],
}

// Every client groups its methods by resource: "regressions.listCases" is `listCases` on the
// `Regressions` class, which `Linea` keeps in workspace/regressions.ts.
function sdkSource(sdk) {
  const [resource, method] = sdk.method.split(".")
  const className = resource.replace(/^./, (letter) => letter.toUpperCase())
  if (sdk.client !== "Linea") {
    return { files: sdkSources[sdk.client], className, method }
  }
  const file = resource.replace(
    /[A-Z]/g,
    (letter) => `-${letter.toLowerCase()}`
  )
  return { files: [`packages/sdk/src/workspace/${file}.ts`], className, method }
}

function assertSdk(operation) {
  if ("reason" in operation.sdk) {
    if (!operation.sdk.reason.trim()) {
      throw new Error(`${operation.operationId} has an empty no-SDK reason`)
    }
    return
  }
  const { files, className, method } = sdkSource(operation.sdk)
  const declared = files.some((file) =>
    hasMethodDeclaration(
      readFileSync(resolve(repository, file), "utf8"),
      file,
      className,
      method
    )
  )
  if (!declared) {
    throw new Error(`${operation.operationId} lacks its registered SDK method`)
  }
}

function assertCoverage(openapi, routes) {
  const openapiDocument = JSON.parse(openapi)
  const documented = new Map(
    Object.values(openapiDocument.paths).flatMap((path) =>
      Object.values(path).map((operation) => [
        operation.operationId,
        operation["x-linea-impact"],
      ])
    )
  )
  for (const operation of operationRegistry) {
    assertDocumentation(operation, documented, routes)
    assertSdk(operation)
  }
  assertReferences(openapiDocument)
  // Builder records carry their workspace ID; no other operation may.
  const others = operationRegistry.filter(
    (operation) => operation.surface !== "builder"
  )
  if (
    [generateOpenapi(others), generateRoutes(others)].some((document) =>
      document.includes("workspaceId")
    )
  ) {
    throw new Error(
      "Generated public contracts expose forbidden internal data: workspaceId"
    )
  }
  for (const forbidden of [
    "sessionId",
    "secretHash",
    "tokenHash",
    "/v1/internal",
  ]) {
    if (openapi.includes(forbidden) || routes.includes(forbidden)) {
      throw new Error(
        `Generated public contracts expose forbidden internal data: ${forbidden}`
      )
    }
  }
}

function assertReferences(document) {
  function resolveReference(reference) {
    return reference
      .slice(2)
      .split("/")
      .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
      .reduce((value, part) => value?.[part], document)
  }
  function visit(value) {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!value || typeof value !== "object") return
    if (
      typeof value.$ref === "string" &&
      value.$ref.startsWith("#/") &&
      !resolveReference(value.$ref)
    ) {
      throw new Error(`Generated OpenAPI has a dangling $ref: ${value.$ref}`)
    }
    Object.values(value).forEach(visit)
  }
  visit(document)
}

function checkFile(path, expected) {
  if (readFileSync(path, "utf8") !== expected) {
    throw new Error(`${path} is stale; run pnpm generate:contracts`)
  }
}

const prettierOptions = await resolveConfig(routesPath)
if (!prettierOptions) throw new Error("Prettier configuration is unavailable")
const openapi = await format(generateOpenapi(operationRegistry), {
  ...prettierOptions,
  filepath: openapiPath,
})
const routes = await format(generateRoutes(operationRegistry), {
  ...prettierOptions,
  filepath: routesPath,
})
assertCoverage(openapi, routes)
if (checking) {
  checkFile(openapiPath, openapi)
  checkFile(routesPath, routes)
} else {
  writeFileSync(openapiPath, openapi)
  writeFileSync(routesPath, routes)
}
