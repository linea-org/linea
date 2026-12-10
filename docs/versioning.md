# Versioning and deprecation policy

This page says what a version number of the Linea SDK packages promises, how a
feature is retired, and how the `/v1` HTTP API changes. The mechanics of cutting
a release are in [releasing.md](releasing.md).

## Status: 0.x preview

`@linealabs/sdk` and `@linealabs/sdk-react` are published as **0.x** previews.

- A **patch** release (`0.1.0` to `0.1.1`) fixes bugs and adds nothing that can
  break your code.
- A **minor** release (`0.1.x` to `0.2.0`) may contain breaking changes. Every
  one is listed in the release notes and the package changelog.
- Until 1.0 there is no stability promise beyond the rules on this page. Pin an
  exact version, or `~0.1.0` to take patches only. `^0.1.0` already means
  "`0.1.x` only" for a 0.x package, so it is safe too.

1.0 is declared when the `/v1` API has been live and stable long enough that we
are willing to keep the SDK's public surface compatible within a major version.
From then on, breaking changes need a new major version.

## API availability

The SDKs call the Linea public API at `https://api.getlinea.app`. That API is
**not live yet**: it is expected to open between 20 December 2026 and
4 January 2027, and that window can move. Until it opens the packages install
and import, but there is nothing hosted for them to call. Pass `baseUrl` to
point a client at a different API.

## One version for every package

`@linealabs/protocol` (the schemas and types of the public protocol),
`@linealabs/sdk` and `@linealabs/sdk-react` always carry the **same version
number**. They are released together, so an SDK version identifies exactly one
revision of the protocol.

Only `@linealabs/sdk` and `@linealabs/sdk-react` are published. The protocol
package is bundled into the SDK instead of being a second dependency, so you
never install two copies of the schemas and error classes, and the protocol
surface is not a separate API for us to keep stable. Its version still moves in
lockstep, and it can be published as its own package later without changing
version numbers.

`@linealabs/sdk-react` depends on `@linealabs/sdk` at the same version
(`^0.x.y`), which for a 0.x package means the same minor.

## What counts as a breaking change

**In the SDK packages:**

- removing, renaming or moving an export or an entry point;
- changing a signature, a default, or a return or error type in a way existing
  code can fail to compile or behave differently;
- raising a peer dependency range, or dropping a supported Node.js version
  (`engines.node` is the contract);
- changing a retry, timeout or idempotency default.

Not breaking: a new export, a new optional parameter, a new optional field on a
result, a new error subclass, a bug fix that makes behaviour match the docs.

**In the `/v1` HTTP API** (the [OpenAPI description](openapi.json)):

- removing or renaming a path, method, field, header or enum value;
- making an optional request field required, or narrowing what is accepted;
- a new required request field;
- a **new value in a response enum**. An installed SDK validates enums strictly
  and refuses a value it does not know, so this breaks clients that have already
  shipped.

Not breaking: a new endpoint, a new optional request field, and a **new optional
field in a response**. The SDK ignores response fields it does not know, so
additive fields are safe, and an unknown webhook event type is returned with no
envelope instead of throwing.

The `Public API` check on every pull request compares `docs/openapi.json` with
`main` using `oasdiff` and fails on errors and warnings. That matches the cases
above: `oasdiff` reports a new response enum value as an error, so it needs the
`breaking` label, and it reports a new optional or required response property as
information only, so it passes. The label is how a change that has to break
clients is allowed through, and it is the signal to write a changelog entry for
it.

## Deprecation

A feature is not removed without notice. To deprecate something:

1. Mark it `@deprecated` in the TypeScript doc comment. Say what replaces it and
   the version that deprecates it, for example
   `@deprecated Since 0.4.0. Use executions.start instead.`
2. For an HTTP API field or operation, set `deprecated: true` in the OpenAPI
   description and start its description with `Deprecated.`
3. Add a changeset that says so, which puts it in the changelog.

A deprecated feature keeps working for **at least one full minor release**. If
it is deprecated in `0.4.0`, `0.4.x` still has it, and `0.5.0` is the earliest
release that may remove it. After 1.0 the removal waits for the next major
version.

The exception is a feature that cannot be kept without putting users at risk.
That can be removed or changed in a patch release, and the release notes say so.

## How `/v1` changes

`/v1` is the major version of the HTTP API.

- Within `/v1`, once the API is live, changes are additive. The breaking changes
  listed above do not ship under `/v1`.
- A change that has to break clients ships as `/v2`. `/v1` keeps working while it
  is deprecated, and its end date is announced in the changelog and the docs
  before it is removed.
- Before the API is live, a breaking change to `/v1` is still possible. It
  carries the `breaking` label on its pull request and is listed in the
  changelog of the next SDK minor release.
- Each SDK release targets one API major version. The `0.x` SDKs target `/v1`.

## Supported versions

Security fixes go into a new patch release of the latest minor version, and into
`main`. Older minor versions of a 0.x package are not maintained. See
[SECURITY.md](../.github/SECURITY.md) for how to report a vulnerability.
