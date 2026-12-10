// Proves that the packages install and import the way a user will get them.
//
//   node scripts/verify-packed.mjs                  pack the built packages, then verify
//   node scripts/verify-packed.mjs --tarballs <dir> verify tarballs that were packed elsewhere
//   node scripts/verify-packed.mjs --pack-only <dir> pack into <dir> and stop
//   node scripts/verify-packed.mjs --tag v0.1.0     also require every version to match the tag
//   node scripts/verify-packed.mjs --tarballs <dir> --imports-only
//                                                   only install and import, with no repository
//                                                   checkout or dependencies (run on each Node version)
//
// It checks the tarballs (what ships, no workspace specifiers, no unpublished
// package referenced), runs publint and "are the types wrong", installs the
// tarballs with npm into an empty project, then imports every entry point as
// ESM and as CJS and type-checks both from a NodeNext project.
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
import { join, resolve } from "node:path"

const repository = resolve(import.meta.dirname, "..")
// Dependency order: sdk-react depends on sdk.
const packages = [
  {
    name: "@linealabs/sdk",
    directory: "packages/sdk",
    entries: {
      ".": ["Linea", "LineaEnvironmentClient", "environmentKey"],
      "./user": ["LineaUserClient"],
      "./webhooks": ["verifyWebhook", "verifyWebhookSignature"],
      "./server": ["LineaConnectionAdminClient", "LineaEnvironmentClient"],
    },
  },
  {
    name: "@linealabs/sdk-react",
    directory: "packages/sdk-react",
    entries: {
      ".": ["LineaUserProvider", "useDecision", "ApprovalRequest"],
      "./copilotkit": ["CopilotKitApprovalAction"],
    },
  },
]
// Imports a stylesheet that only a bundler can load, so Node cannot import it. The pack tests
// bundle it in an example app; here it is only type-checked.
const bundlerOnly = new Set(["@linealabs/sdk-react/copilotkit"])
// Packages that must never be referenced by a published package, because they are not published.
const unpublished = ["@linealabs/protocol", "@linealabs/config"]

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
  if (cli && /\.(?:c|m)?js$/.test(cli)) {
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
      /^\d/.test(file.slice(prefix.length))
  )
  if (matches.length !== 1) {
    fail(`Expected one tarball for ${name} in ${directory}, found ${matches}`)
  }
  return join(directory, matches[0])
}

function listTarball(tarball) {
  return execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
}

function readFromTarball(tarball, file) {
  return execFileSync("tar", ["-xzOf", tarball, `package/${file}`], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
}

function checkTarball(tarball, { name }) {
  const files = listTarball(tarball)
  for (const required of [
    "package/package.json",
    "package/LICENSE",
    "package/README.md",
  ]) {
    if (!files.includes(required)) fail(`${name}: ${required} is missing`)
  }
  const stray = files.filter(
    (file) =>
      !(
        file === "package/package.json" ||
        file === "package/LICENSE" ||
        file === "package/README.md" ||
        file === "package/CHANGELOG.md" ||
        file.startsWith("package/dist/")
      )
  )
  if (stray.length > 0)
    fail(`${name}: unexpected files in the tarball: ${stray}`)

  const manifest = JSON.parse(readFromTarball(tarball, "package.json"))
  if (manifest.private) fail(`${name}: package.json is still private`)
  if (manifest.license !== "Apache-2.0")
    fail(`${name}: licence is not Apache-2.0`)
  if (
    readFromTarball(tarball, "LICENSE") !==
    readFileSync(join(repository, "LICENSE"), "utf8")
  ) {
    fail(`${name}: LICENSE differs from the repository's`)
  }
  for (const field of [
    "dependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
      if (String(range).startsWith("workspace:")) {
        fail(`${name}: ${field}.${dependency} is still ${range}`)
      }
      if (unpublished.includes(dependency)) {
        fail(`${name}: ${field} references unpublished ${dependency}`)
      }
    }
  }
  // Bundled code and declarations must not import a package that is not on npm.
  for (const file of files.filter((entry) =>
    /\.(?:c?js|d\.c?ts)$/.test(entry)
  )) {
    const source = readFromTarball(tarball, file.slice("package/".length))
    for (const dependency of unpublished) {
      if (
        new RegExp(`(?:from|require\\()\\s*["']${dependency}[/"']`).test(source)
      ) {
        fail(`${name}: ${file} imports ${dependency}`)
      }
    }
  }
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
      run(binary("attw"), [tarball, "--profile", "node16"])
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

  // The same entry points from type-checked ESM and CJS files.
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
