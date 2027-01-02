import { ApprovalQueue } from "@linealabs/sdk-react/ui"
import { usePerson, useSignInAgain } from "linea-demo-kit"
import { Agents } from "./agents"
import { Brand } from "./brand"
import { customizations, type Look } from "./looks"
import { OwnQueue } from "./own-queue"

export function ApprovalDesk({ look }: Readonly<{ look: Look }>) {
  const person = usePerson()
  const onError = useSignInAgain()
  return (
    <div className="desk" data-look={look}>
      <header>
        <h1>
          <Brand />
        </h1>
        <p>{person.name}</p>
      </header>
      <div className="desk-body">
        <main>
          {look === "hooks" ? (
            <OwnQueue onError={onError} />
          ) : (
            <ApprovalQueue onError={onError} {...customizations[look]} />
          )}
        </main>
        <Agents />
      </div>
    </div>
  )
}
