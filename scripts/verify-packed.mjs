// Proves the packed packages install, import and type-check the way a user gets them.
//
//   node scripts/verify-packed.mjs                  pack the built packages, then verify
//   node scripts/verify-packed.mjs --tarballs <dir> verify tarballs that were packed elsewhere
//   node scripts/verify-packed.mjs --pack-only <dir> pack into <dir> and stop
//   node scripts/verify-packed.mjs --tag v0.1.0     also require every version to match the tag
//   node scripts/verify-packed.mjs --tarballs <dir> --imports-only  only install and import, with no checkout or dependencies (run on each Node version)
import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, posix, resolve } from "node:path"
import { gunzipSync } from "node:zlib"

const repository = resolve(import.meta.dirname, "..")
// Dependency order: sdk-react depends on sdk.
const packages = [
  {
    name: "@linealabs/sdk",
    directory: "packages/sdk",
    entries: {
      ".": ["Linea", "LineaEnvironment", "environmentKey"],
      "./user": ["LineaUser"],
      "./webhooks": [
        "verifyWebhook",
        "verifyWebhookSignature",
        "verifyWebhookRequest",
        "signTestWebhook",
        "routeWebhookEvent",
      ],
      "./server": ["LineaOperator", "LineaEnvironment"],
      "./testing": ["createFakeEnvironment"],
    },
  },
  {
    name: "@linealabs/sdk-react",
    directory: "packages/sdk-react",
    entries: {
      ".": [
        "LineaUserProvider",
        "useDecision",
        "ApprovalRequestCard",
        "showHiddenCharacters",
      ],
      "./ui": [
        "ApprovalCard",
        "ApprovalQueue",
        "ConversationView",
        "useApprovalCard",
      ],
      "./copilotkit": ["CopilotKitApprovalAction", "CopilotKitApprovalCard"],
    },
  },
]
// Imports a stylesheet only a bundler can load, so it is type-checked here and not imported by Node.
const bundlerOnly = new Set(["@linealabs/sdk-react/copilotkit"])
// Packages that must never be referenced by a published package, because they are not published.
const unpublished = new Set(["@linealabs/protocol", "@linealabs/config"])

const options = new Map()
const arguments_ = process.argv.slice(2)
for (let index = 0; index < arguments_.length; index += 1) {
  const flag = arguments_[index]
  if (flag === "--imports-only") options.set(flag, true)
  else if (["--tarballs", "--pack-only", "--tag"].includes(flag)) {
    index += 1
    if (!arguments_[index]) throw new Error(`${flag} needs a value`)
    options.set(flag, arguments_[index])
  } else throw new Error(`Unknown argument: ${flag}`)
}
const importsOnly = options.has("--imports-only")
if (importsOnly && !options.has("--tarballs")) {
  throw new Error("--imports-only needs --tarballs")
}

const run = (command, commandArguments, extra = {}) =>
  execFileSync(command, commandArguments, { stdio: "inherit", ...extra })
const fail = (message) => {
  throw new Error(message)
}

function pnpm(commandArguments, extra) {
  // Run pnpm through the same executable that started this script when there is one.
  const cli = process.env.npm_execpath
  if (cli && /\.[cm]?js$/.test(cli)) {
    return run(process.execPath, [cli, ...commandArguments], extra)
  }
  return run(cli ?? "pnpm", commandArguments, extra)
}

function packInto(destination) {
  mkdirSync(destination, { recursive: true })
  for (const { name } of packages) {
    pnpm(["--filter", name, "pack", "--pack-destination", destination], {
      cwd: repository,
    })
  }
}

function tarballFor(directory, name) {
  const prefix = `${name.replace("@", "").replace("/", "-")}-`
  const matches = readdirSync(directory).filter(
    (file) =>
      file.endsWith(".tgz") &&
      file.startsWith(prefix) &&
      "0123456789".includes(file.charAt(prefix.length))
  )
  if (matches.length !== 1) {
    fail(`Expected one tarball for ${name} in ${directory}, found ${matches}`)
  }
  return join(directory, matches[0])
}

// Reading the tarball here keeps the check independent of any tar program.
function readTarball(tarball) {
  const data = gunzipSync(readFileSync(tarball))
  const files = new Map()
  const text = (header, from, length) => {
    const field = header.toString("utf8", from, from + length)
    const end = field.indexOf("\0")
    return end === -1 ? field : field.slice(0, end)
  }
  let offset = 0
  while (offset + 512 <= data.length) {
    const header = data.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const size = Number.parseInt(text(header, 124, 12).trim() || "0", 8)
    const kind = text(header, 156, 1)
    if (kind === "" || kind === "0") {
      const prefix = text(header, 345, 155)
      const name = text(header, 0, 100)
      files.set(
        prefix ? `${prefix}/${name}` : name,
        data.subarray(offset + 512, offset + 512 + size)
      )
    }
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

const shipped = new Set([
  "package/package.json",
  "package/LICENSE",
  "package/README.md",
  "package/CHANGELOG.md",
  "package/styles.css",
])

function checkLayout(files, name) {
  for (const required of ["package.json", "LICENSE", "README.md"]) {
    if (!files.has(`package/${required}`))
      fail(`${name}: ${required} is missing`)
  }
  const stray = [...files.keys()].filter(
    (file) => !shipped.has(file) && !file.startsWith("package/dist/")
  )
  if (stray.length > 0)
    fail(`${name}: unexpected files in the tarball: ${stray}`)
  const license = files.get("package/LICENSE").toString("utf8")
  if (license !== readFileSync(join(repository, "LICENSE"), "utf8")) {
    fail(`${name}: LICENSE differs from the repository's`)
  }
}

function checkDependencies(manifest, name) {
  const fields = ["dependencies", "peerDependencies", "optionalDependencies"]
  for (const field of fields) {
    for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
      if (String(range).startsWith("workspace:")) {
        fail(`${name}: ${field}.${dependency} is still ${range}`)
      }
      if (unpublished.has(dependency)) {
        fail(`${name}: ${field} references unpublished ${dependency}`)
      }
    }
  }
}

// Bundled code and declarations must not import a package that is not on npm.
function checkBundledImports(files, name) {
  for (const [file, contents] of files) {
    const isCode = [".js", ".cjs", ".d.ts", ".d.cts"].some((ending) =>
      file.endsWith(ending)
    )
    if (!isCode) continue
    const source = contents.toString("utf8")
    for (const dependency of unpublished) {
      if (
        source.includes(`"${dependency}`) ||
        source.includes(`'${dependency}`)
      ) {
        fail(`${name}: ${file} imports ${dependency}`)
      }
    }
  }
}

// A stylesheet is never imported here, so a missing one would go unnoticed.
function checkExports(files, manifest, name) {
  const targets = (value) =>
    typeof value === "string" ? [value] : Object.values(value).flatMap(targets)
  for (const target of targets(manifest.exports ?? {})) {
    if (!files.has(`package/${target.slice(2)}`)) {
      fail(`${name}: exports names ${target}, which is not in the tarball`)
    }
  }
}

function checkStylesheetImports(files, name) {
  for (const [file, data] of files) {
    if (!file.endsWith(".css")) continue
    for (const [, target] of data
      .toString("utf8")
      .matchAll(/@import\s+"(\.[^"]+)"/g)) {
      if (!files.has(posix.join(posix.dirname(file), target))) {
        fail(`${name}: ${file} imports ${target}, which is not in the tarball`)
      }
    }
  }
}

function checkTarball(tarball, { name }) {
  const files = readTarball(tarball)
  checkLayout(files, name)
  const manifest = JSON.parse(
    files.get("package/package.json").toString("utf8")
  )
  if (manifest.private) fail(`${name}: package.json is still private`)
  if (manifest.license !== "Apache-2.0")
    fail(`${name}: licence is not Apache-2.0`)
  checkDependencies(manifest, name)
  checkBundledImports(files, name)
  checkExports(files, manifest, name)
  checkStylesheetImports(files, name)
  return manifest
}

function checkVersions(manifests) {
  const versions = new Set(manifests.map((manifest) => manifest.version))
  if (versions.size !== 1) {
    fail(`Versions are not in lockstep: ${[...versions].join(", ")}`)
  }
  const [version] = versions
  const protocol = JSON.parse(
    readFileSync(join(repository, "packages/protocol/package.json"), "utf8")
  )
  if (protocol.version !== version) {
    fail(`@linealabs/protocol is ${protocol.version}, the SDKs are ${version}`)
  }
  const react = manifests.find(
    (manifest) => manifest.name === "@linealabs/sdk-react"
  )
  if (react.dependencies["@linealabs/sdk"] !== `^${version}`) {
    fail(
      `sdk-react depends on @linealabs/sdk ${react.dependencies["@linealabs/sdk"]}, expected ^${version}`
    )
  }
  const tag = options.get("--tag")
  if (tag && tag !== `v${version}`)
    fail(`Tag ${tag} does not match version ${version}`)
  return version
}

const binary = (name) => join(repository, "node_modules/.bin", name)

const work = mkdtempSync(join(tmpdir(), "linealabs-verify-"))
try {
  let tarballDirectory = options.get("--tarballs")
  if (options.has("--pack-only")) {
    packInto(resolve(options.get("--pack-only")))
    process.exit(0)
  }
  if (tarballDirectory) tarballDirectory = resolve(tarballDirectory)
  else {
    tarballDirectory = join(work, "tarballs")
    packInto(tarballDirectory)
  }

  const tarballs = packages.map((entry) => ({
    ...entry,
    tarball: tarballFor(tarballDirectory, entry.name),
  }))
  if (!importsOnly) {
    const manifests = tarballs.map(({ tarball, ...entry }) =>
      checkTarball(tarball, entry)
    )
    const version = checkVersions(manifests)
    console.log(`Lockstep version ${version}; tarballs look right.`)

    for (const { tarball } of tarballs) {
      run(binary("publint"), ["--strict", tarball])
      // node10 resolution is not supported: every entry point is an exports-map subpath.
      // A stylesheet is not a module, so its module format means nothing.
      run(binary("attw"), [
        tarball,
        "--profile",
        "node16",
        "--exclude-entrypoints",
        "./styles.css",
      ])
    }
  }

  // A clean project that knows nothing about the repository.
  const consumer = join(work, "consumer")
  mkdirSync(consumer)
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "consumer", private: true, type: "module" })
  )
  const peers = ["react@^19", "react-dom@^19", "@types/react@^19", "zod@^4"]
  const copilotkit = "@copilotkit/react-core@^1.91.0"
  run(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      ...tarballs.map(({ tarball }) => tarball),
      ...peers,
      copilotkit,
    ],
    { cwd: consumer }
  )

  const imports = []
  for (const { name, entries } of packages) {
    for (const [subpath, names] of Object.entries(entries)) {
      imports.push({ specifier: name + subpath.slice(1), names })
    }
  }
  const importable = imports.filter(
    ({ specifier }) => !bundlerOnly.has(specifier)
  )
  const check = (kind) => `
const imports = ${JSON.stringify(importable)}
for (const { specifier, names } of imports) {
  const module = ${kind === "esm" ? "await import(specifier)" : "require(specifier)"}
  for (const name of names) {
    if (module[name] === undefined) throw new Error(specifier + " does not export " + name)
  }
}
console.log("${kind}: imported " + imports.length + " entry points")
`
  writeFileSync(join(consumer, "check.mjs"), check("esm"))
  writeFileSync(join(consumer, "check.cjs"), check("cjs"))
  run(process.execPath, ["check.mjs"], { cwd: consumer })
  run(process.execPath, ["check.cjs"], { cwd: consumer })

  if (importsOnly) {
    console.log(
      `Packed packages install and import on Node ${process.version}.`
    )
    process.exit(0)
  }

  const typed = imports
    .map(
      ({ specifier }, index) => `import * as entry${index} from "${specifier}"`
    )
    .join("\n")
  const touched = imports.map((_, index) => `entry${index}`).join(", ")
  writeFileSync(
    join(consumer, "typed.mts"),
    `${typed}\nexport const all = [${touched}]\n`
  )
  writeFileSync(
    join(consumer, "typed.cts"),
    imports
      .map(
        ({ specifier }, index) =>
          `import entry${index} = require("${specifier}")`
      )
      .join("\n") + `\nexport const all = [${touched}]\n`
  )
  writeFileSync(
    join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        skipLibCheck: false,
      },
      include: ["typed.mts", "typed.cts"],
    })
  )
  run(
    process.execPath,
    [
      join(repository, "node_modules/typescript/bin/tsc"),
      "--project",
      "tsconfig.json",
    ],
    {
      cwd: consumer,
    }
  )
  console.log(
    "Packed packages install, import and type-check from a clean project."
  )
} finally {
  rmSync(work, { recursive: true, force: true })
}
