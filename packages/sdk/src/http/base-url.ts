const defaultBaseUrl = "https://api.getlinea.app"
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"])
let defaultWarned = false

/** Resolves the API origin. Keys and session proofs only travel over HTTPS, except to a loopback
 * development server. Logs once per process when the hosted default is used. */
export function resolveBaseUrl(baseUrl: string | undefined): string {
  if (baseUrl === undefined && !defaultWarned) {
    defaultWarned = true
    console.warn(
      `No baseUrl was given, so the SDK calls the hosted Linea API at ${defaultBaseUrl}. Pass baseUrl to choose the API origin explicitly.`
    )
  }
  const url = new URL(baseUrl ?? defaultBaseUrl)
  const loopbackHttp =
    url.protocol === "http:" && loopbackHosts.has(url.hostname)
  if (url.protocol !== "https:" && !loopbackHttp) {
    throw new TypeError(
      `baseUrl must use https: ${url.origin} (plain http is allowed only for localhost)`
    )
  }
  return url.href.replace(/\/$/, "")
}
