# Prototype: an agent in one file

> [!WARNING]
> This is a prototype with a simulated model and a simulated Linea API. The API it
> proposes is not part of the Linea SDK, may change completely and may never ship.
> Do not build on it. Everything proposed is in [`proposed/`](proposed).

You write one agent file, run one command and get a chat. The agent looks up an
order, and a person has to approve before it refunds one.

**The model is scripted. There is no AI behind it.** Fixed rules pick the next step.
The Linea API is simulated too. Your tools are real code and change real files here.
It needs no account, key or network once installed.

## Run it

Needs Node.js from [`.nvmrc`](../../.nvmrc) and pnpm 10.

```sh
pnpm install
pnpm --filter linea-prototype-agent-first start
```

- Chat: http://localhost:4114, as the demo person Nadia
- Team page: http://localhost:4114/team, as the demo person Sam

There is no sign-in: each page is always that person. Set `PORT` to use another port.

## Try

1. Ask **Where is order 4821?**, then type **Refund it**. The chat waits for the team.
   Approve it on the team page.
2. Ask for another refund and reject it with a comment, or reload while it waits.
3. Press **Lose next approved result**, then refund £20 of order 4790 and approve. The
   refund happens, but the agent never hears so. Ask for the same again.
4. **Order data** shows what your tools changed. **Reset** puts it back.

The orders are 4821, 4790 and 4835.

## Who approves

Every tool asks before it runs, unless you say that it only reads:

| In the tool        | What happens                                   |
| ------------------ | ---------------------------------------------- |
| `readOnly: true`   | Runs without asking                            |
| `approver: "user"` | The person chatting approves, in the chat      |
| `approver: "team"` | Someone on the team approves, on the team page |
| None of these      | The same as `approver: "team"`                 |

- **Why `readOnly`:** it states a fact about your code that you can check, and it is the
  word MCP uses for the same hint. A name like `skipApproval` would ask what you want
  instead. Linea cannot check it: a tool that is marked `readOnly` and changes something
  runs unasked.
- **Why the team by default:** the person chatting may be anyone who can open your app,
  such as a customer asking for their own refund. If the default is wrong, a request
  waits for the team, and no money has moved.

`question` is what the approver is asked. Without it they see `Allow "Refund"?`. Either
way they see the description and the exact input, under the names your tool gets. A text
that could be misread, such as `"true"`, is in quotes. A tool that asks can only
take plain JSON: with a `Map`, a `Date` or `Infinity` in its input, the run fails and
nobody is asked. The number 4821 and the text "4821" still look the same to the approver.

The server enforces this. A request to the team does not exist for the person chatting:
reading or answering it directly gives 404.

## When a tool runs

- Each approval runs it once at most. A rejection, or an hour without an answer, runs
  nothing.
- Return `{ error: "..." }` when you know that nothing happened. `error: null` is no error.
- If a tool that is not `readOnly` throws, returns an `error` that is not a text, does not
  answer in 30 seconds, or its result is lost, the outcome is **unknown, check before
  retrying**. The same tool is then not run again with the same input, until you press
  **Reset** or restart.
- Returning an `Error` or a fetch `Response` itself is unknown too, so check the response
  in your tool and return what it says.
- While a tool runs, the same call waits, even when it is approved. It runs only if the
  first one's outcome becomes known.
- Two agents that each have a tool of the same name share these rules, so an unknown
  outcome in one also holds back the same call in the other.
- **Reset** waits up to 30 seconds for a running tool, and a tool that goes on for longer
  can still make its change after the reset.
- Pass `callId` on as your payment provider's idempotency key.

`pnpm test` in this directory checks these rules.

## Change it

Edit [`agents/support.ts`](agents/support.ts), then reload the page and ask again:

- Change `approver: "team"` to `"user"`, and approve refunds in the chat.
- Return one more field from `findOrder`, such as `courier`. It shows in the
  order card.
- Put other words in `End every reply with "Anything else?"`. The scripted model
  follows only that sentence and `Start every reply with "..."`; a real model would
  read all of the instructions.

For a second agent, add a file to `agents/` with another `name`, and put that name in
`<LineaChat agent="..." />` or `linea.agent("...")`. A name that does not exist is refused.

A mistake in a file is shown in the page. The scripted model uses three tools, by name:
`findOrder`, `refund` and, if you add it, `cancelOrder`.

## Start it from a server

With the prototype running, in this directory:

```sh
pnpm ask "Where is order 4790?"
pnpm ask "Refund £20 of order 4790"
```

The code is in [`scripts/ask.ts`](scripts/ask.ts). The second one stops at
`needs_approval` and prints where to answer: a server cannot approve. Reload the chat to
see the conversation.

## What is in here

| Path                                       | What it is                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| [`agents/support.ts`](agents/support.ts)   | The agent: what the developer writes                                                   |
| [`app/chat-page.tsx`](app/chat-page.tsx)   | The chat page: one component                                                           |
| [`app/order-card.tsx`](app/order-card.tsx) | The shop's own drawing of what its tools return, passed as `results`                   |
| [`app/shop-page.tsx`](app/shop-page.tsx)   | The shop's page around both: its header and its orders. Its look is in `app/theme.css` |
| [`app/team-page.tsx`](app/team-page.tsx)   | The team page: one component, around `ApprovalQueue`                                   |
| [`scripts/ask.ts`](scripts/ask.ts)         | The call from a server                                                                 |
| [`shop/orders.ts`](shop/orders.ts)         | The shop's own code. The live data is in `dist/orders.json`                            |
| [`proposed/`](proposed)                    | The proposed `defineAgent`, `LineaChat`, `LineaApprovals` and `linea.agent()`          |
| [`proposed/dev/`](proposed/dev)            | The simulated API from [`demo-kit`](../demo-kit) and the scripted model                |

## What is not real

- **The model.** Fixed rules answer, in the same order every time.
- **The Linea API.** It runs in memory in the same local process, and it does more than the
  SDK offers: agents from a file, started by name, that call your own code and report
  each step. Steps travel in a run's `output`, only to show them here.
- **Sign-in.** The local server trusts whoever opens a page, so anyone who can open the
  team page is Sam.
- **Storage.** A restart loses conversations and waiting approvals, but not the order data.

A reply arrives whole, not word by word.

The fonts in `app/fonts`, Figtree and Young Serif, are under the SIL Open Font License,
with their licenses next to them. The products were drawn for the demos.
