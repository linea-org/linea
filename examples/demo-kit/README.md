# Demo kit

Shared by the three `demo-*` apps. It is not an SDK package and is not published.

- `DemoApi` answers the end-user `/v1` API in memory. Its `fetch` goes into a real
  `LineaUser`, so sign-in, DPoP proofs, retries, response validation and the event
  stream all run in the SDK. It allows 3 event streams at once, as the real API does,
  and has two people, each with their own data.
- `DemoApp` signs the user in, provides the client and draws the demo bar. While nobody
  is signed in it hides the app and does not remove it, so that a leak would show.
- `theme.css` has the shared colours and controls.

The identity provider is skipped: `DemoApp` completes the sign-in itself instead of
sending the browser to a sign-in page and back.

`DemoApi` is smaller than the real API. It has no rate limits, connections or
`POST /v1/user/executions`, and its replies need no model. After a reload it does not
send the events of finished requests again, which a real Linea does.

## Run the demos on a local Linea

`start:live` runs the same pages on a real Linea on your machine: real sign-in,
conversations, runs, live updates and approvals. `start` keeps using demo data. When live
mode is not set up, `start:live` stops and says so.

| Demo   | Real                                                         | Made up                                      | Who decides                      |
| ------ | ------------------------------------------------------------ | -------------------------------------------- | -------------------------------- |
| Travel | Trips, messages, runs, approvals, and AI answers if you want | The booking. Nothing is booked               | Your team, in the dashboard      |
| Orders | The refund's run and approval                                | The orders and the chat. No money moves      | Your team, in the dashboard      |
| Store  | The report's run and approval, and the GitHub issue it opens | The stock counts. The steps are fixed, no AI | The reviewer your admin assigned |

An end user can decide only what is done in a connected account. Everything else is for
your team, so in the first two demos you answer in the dashboard.

### 1. Start Linea

[Start a local Linea](../../packages/cli/README.md#start-a-local-linea) with `linea dev`. It needs
a clone of the platform, which is not public yet. Then open the dashboard on
http://localhost:4101 with the sign-in it printed.

### 2. Trust the demo sign-in

In the **Local dev** Application, open **Environments**, **Development**, then the
**User identity** tab. Save:

| Field                                                | Value                                                                 |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| Allowed browser origins and Allowed redirect origins | `http://localhost:4111, http://localhost:4112, http://localhost:4113` |
| Identity provider issuer                             | `http://localhost:4124`                                               |
| Identity provider client ID and Token audience       | `linea-demos`                                                         |
| Identity provider JWKS URL                           | `http://localhost:4124/jwks`                                          |
| Subject claim                                        | `sub`                                                                 |

Use it for this local Linea only: the demo identity provider has no passwords. Saving these
settings again signs every user out.

Copy the Environment ID from the **Settings** tab.

### 3. Save the Workflows

```sh
pnpm build
LINEA_ENVIRONMENT_ID=... pnpm --filter linea-demo-kit live:setup
```

It saves drafts through the public API, with the key `linea dev` keeps, and writes
`live.local.json`, which has no secrets and is not committed.

Then, in the dashboard, for each Workflow it names:

1. Open it in the builder and choose **Publish**, then **Deploy to Dev**.
2. In the Development Environment's **Deployments** tab, go to the form at the end, select the
   Workflow, tick **Allow verified user starts** and choose **Save deployment**.

Until then a demo cannot start a run.

**AI answers** are optional. In the Environment's **Secrets** tab, add the key of a
model provider, then run the setup with `LINEA_DEMO_MODEL` set to one of its models, every
time: a setup without it goes back to fixed answers. With a model, each message is a paid
call.

### 4. Start the sign-in and a demo

```sh
pnpm --filter linea-demo-kit live:sign-in
pnpm --filter linea-demo-travel-chat start:live
```

`live:sign-in` is a throwaway identity provider with two people, Nadia and Sam. It also runs
a small container, so that Linea can reach it, and it needs the Docker context that runs
your local Linea. Leave it running, and start it again after Linea restarts. It needs Docker
Desktop, Colima or similar: with plain Docker Engine on Linux, a container cannot reach the
provider on your machine, so signing in does not work.

Ctrl-C stops each one, and `linea dev stop` stops Linea.

### The store demo needs GitHub

Do steps 1 to 4 first. You also need a private test repository, and a GitHub App of your own
that is installed on that repository only, with **Issues: Read and write**. Approved reports
open real issues there.

1. Start the store demo and sign in as Nadia. Until GitHub is set up, the page shows her
   Subject ID. Copy it.
2. In the Development Environment's **Connections** tab, under **GitHub repository policy**,
   enter the repository as `owner/name`, set **Issues** to **Read and write** and choose
   **Save GitHub policy**. Connecting is refused without this.
3. Under **Connect a company GitHub App**, enter the App ID, the Installation ID and the
   private key, set **Issues permission** to **Read and write** and choose **Connect
   installation**. Enter the key nowhere else.
4. On the new Connection, assign Nadia's Subject ID twice: as **Requester**, so that her
   reports may use it, and as **Reviewer**. Only an admin can do this, and without a reviewer
   nobody can approve a report. Sam has neither role, so a report from Sam fails.
5. Run the setup again. It finds the Connection itself:

   ```sh
   LINEA_ENVIRONMENT_ID=... \
   LINEA_DEMO_STOCK_REPOSITORY=owner/name \
   pnpm --filter linea-demo-kit live:setup
   ```

   Add `LINEA_DEMO_MODEL` again if you use AI answers.

6. Publish and deploy **Demo: report a stock discrepancy**, and let users start it, as in
   step 3 above. Then start the store demo again.
