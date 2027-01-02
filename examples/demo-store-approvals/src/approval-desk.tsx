import { ApprovalQueue } from "@linealabs/sdk-react/ui"
import { usePerson, useSignInAgain } from "linea-demo-kit"
import type { ReactNode } from "react"
import { Agents } from "./agents"
import { Brand } from "./brand"
import { customizations, type Look } from "./looks"
import { OwnQueue } from "./own-queue"

export function ApprovalDesk({
  look,
  children,
  live = false,
}: Readonly<{ look: Look; children?: ReactNode; live?: boolean }>) {
  const person = usePerson()
  const onError = useSignInAgain()
  return (
    <div className="desk" data-look={look}>
      <header>
        <h1>
          <Brand />
        </h1>
        <p>{person.name || "Signed in"}</p>
      </header>
      <div className="desk-body" data-live={live}>
        <main>
          {children}
          {look === "hooks" ? (
            <OwnQueue onError={onError} />
          ) : (
            <ApprovalQueue onError={onError} {...customizations[look]} />
          )}
        </main>
        {live ? null : <Agents />}
      </div>
    </div>
  )
}
