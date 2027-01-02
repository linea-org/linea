#!/usr/bin/env node
import { connect } from "node:net"
import { homedir } from "node:os"
import { createInterface } from "node:readline/promises"
import { setTimeout as sleep } from "node:timers/promises"
import { systemDocker } from "./docker.js"
import { main } from "./main.js"

function listening(port: number, host: string) {
  return new Promise<boolean>((resolve) => {
    const socket = connect({ port, host })
    socket.once("connect", () => {
      socket.destroy()
      resolve(true)
    })
    socket.once("error", () => resolve(false))
  })
}

async function confirm(question: string) {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const answer = await prompt.question(`${question} [y/N] `)
  prompt.close()
  return /^y(es)?$/i.test(answer.trim())
}

process.exitCode = await main(
  {
    env: process.env,
    home: homedir(),
    cwd: process.cwd(),
    fetch,
    docker: systemDocker,
    listening,
    confirm: process.stdin.isTTY ? confirm : undefined,
    sleep: (ms, signal) => sleep(ms, undefined, { signal }),
    interrupt: () => {
      const controller = new AbortController()
      process.once("SIGINT", () => controller.abort())
      return controller.signal
    },
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  },
  process.argv.slice(2)
)
