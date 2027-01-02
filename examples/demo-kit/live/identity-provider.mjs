// A throwaway OpenID Connect provider for the live demos: two people, no passwords, keys in memory, this machine only.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto"
import { createServer } from "node:http"

const port = 4124
export const issuer = `http://localhost:${port}`
export const clientId = "linea-demos"

const people = { nadia: "Nadia", sam: "Sam" }
// The demos' own ports, and 4121 to 4123 to run live ones beside demo data.
const redirectUris = [4111, 4112, 4113, 4121, 4122, 4123].map(
  (port) => `http://localhost:${port}/`
)
const codeLifetimeMs = 60_000
const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
})
const kid = randomUUID()
const grants = new Map()

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

function signToken(claims) {
  const content = `${encode({ alg: "ES256", typ: "JWT", kid })}.${encode(claims)}`
  const signature = sign("sha256", Buffer.from(content), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  })
  return `${content}.${signature.toString("base64url")}`
}

function json(response, status, body) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  })
  response.end(JSON.stringify(body))
}

const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.codePointAt(0)};`)

function signInPage(query) {
  const fields = [...query]
    .filter(([name]) => name !== "person")
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`
    )
  const buttons = Object.entries(people).map(
    ([id, name]) =>
      `<button name="person" value="${id}">Sign in as ${name}</button>`
  )
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Demo sign-in</title>
<style>body{font:1rem/1.5 system-ui;display:grid;place-content:center;min-height:90vh;color-scheme:light dark}button{font:inherit;padding:.6rem 1rem;margin-right:.5rem}</style>
<h1>Who is signing in?</h1><p>A stand-in for your identity provider. It runs on this machine only.</p>
<form>${fields.join("")}${buttons.join("")}</form></html>`
}

function authorize(query, response) {
  const target = redirectUris.find((uri) => uri === query.get("redirect_uri"))
  if (
    query.get("client_id") !== clientId ||
    !target ||
    query.get("code_challenge_method") !== "S256" ||
    !query.get("code_challenge")
  ) {
    return json(response, 400, { error: "invalid_request" })
  }
  const person = query.get("person") ?? ""
  if (!Object.hasOwn(people, person)) {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    return response.end(signInPage(query))
  }
  const code = randomBytes(32).toString("base64url")
  grants.set(code, {
    person,
    target,
    nonce: query.get("nonce"),
    challenge: query.get("code_challenge"),
    expiresAt: Date.now() + codeLifetimeMs,
  })
  const back = new URL(target)
  back.searchParams.set("code", code)
  back.searchParams.set("state", query.get("state") ?? "")
  response.writeHead(302, { location: back.href, "cache-control": "no-store" })
  return response.end()
}

async function exchange(request, response) {
  let body = ""
  for await (const chunk of request) {
    body += chunk
    if (body.length > 10_000)
      return json(response, 413, { error: "invalid_request" })
  }
  const form = new URLSearchParams(body)
  const grant = grants.get(form.get("code"))
  // A code works once, whether or not the rest is right.
  grants.delete(form.get("code"))
  const challenge = createHash("sha256")
    .update(form.get("code_verifier") ?? "")
    .digest("base64url")
  if (
    !grant ||
    grant.expiresAt < Date.now() ||
    form.get("client_id") !== clientId ||
    form.get("redirect_uri") !== grant.target ||
    challenge !== grant.challenge
  ) {
    return json(response, 400, { error: "invalid_grant" })
  }
  const now = Math.floor(Date.now() / 1000)
  return json(response, 200, {
    token_type: "Bearer",
    access_token: randomUUID(),
    expires_in: 300,
    id_token: signToken({
      iss: issuer,
      aud: clientId,
      sub: grant.person,
      nonce: grant.nonce,
      iat: now,
      exp: now + 300,
    }),
  })
}

export function serveIdentityProvider() {
  const server = createServer((request, response) => {
    // `//` is a path that the parser refuses, and an error here would stop the server.
    if (!URL.canParse(request.url ?? "/", issuer)) {
      return json(response, 400, { error: "invalid_request" })
    }
    const url = new URL(request.url ?? "/", issuer)
    switch (`${request.method} ${url.pathname}`) {
      case "GET /.well-known/openid-configuration":
        return json(response, 200, {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["ES256"],
          code_challenge_methods_supported: ["S256"],
        })
      case "GET /jwks":
        return json(response, 200, {
          keys: [
            {
              ...publicKey.export({ format: "jwk" }),
              kid,
              alg: "ES256",
              use: "sig",
            },
          ],
        })
      case "GET /authorize":
        return authorize(url.searchParams, response)
      case "POST /token":
        return exchange(request, response).catch(() => response.destroy())
      default:
        return json(response, 404, { error: "not_found" })
    }
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => resolve(server))
  })
}

export { port as identityProviderPort }
