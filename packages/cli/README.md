# @linealabs/cli

The `linea` command. It is not published: `package.json` keeps it private until the images
`linea dev` starts are.

```sh
pnpm install
pnpm build
alias linea="node $PWD/packages/cli/dist/bin.js"
```

## Start a local Linea

You need Docker with Compose v2, Node.js 20 or later and a clone of the Linea platform, which is
not public yet.

```sh
linea dev --platform ../platform
linea run hello-world --input '{"hello":"world"}'
```

`linea dev` builds the images from that clone, starts them, and prints the dashboard sign-in, the
API address and a key. The first build takes several minutes. Running it again keeps the data, and
keeps the key while it still works.

- The dashboard is on <http://localhost:4101> and the API on <http://localhost:4100>, both on your
  machine only. It uses the same ports as the platform's `pnpm local`, so stop one before the other,
  and keeps its own data.
- `linea dev stop` keeps the data. `linea dev reset` deletes it after asking (`--yes` skips the
  question).
- The secrets and the key are kept in `~/.config/linea/dev.json`, readable only by you. The stored
  data cannot be read without that file.
- Workflows with AI steps need a model key, added in the dashboard.

## Run a Workflow

```sh
linea run <workflow slug or id> [--input <json>] [--json]
```

It starts the version published to the `dev` Environment and prints each step until the run
finishes. Ctrl-C stops following, not the run.

| Setting         | Used for                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `LINEA_API_KEY` | A workspace key. Without it, the key `linea dev` saved is used.                                              |
| `LINEA_API_URL` | The API for that key, `https://api.getlinea.app` if unset. The saved key is only ever sent to the local API. |

Exit codes: 0 succeeded, 1 failed or cancelled, 2 wrong usage or no API, 130 stopped with Ctrl-C.
With `--json`, standard output is the finished run as JSON and progress goes to standard error.
