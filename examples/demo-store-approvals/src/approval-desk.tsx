import {
  ApprovalQueue,
  type ApprovalCardPartProps,
  type ApprovalQueueItemCustomization,
} from "@linealabs/sdk-react/ui"
import { useSignInAgain } from "linea-demo-kit"
import { useState } from "react"
import { OwnQueue } from "./own-queue"

/** The four ways to change the SDK's look, each from the same data. */
const designs = [
  { name: "default", label: "Default" },
  { name: "theme", label: "Theme" },
  { name: "classes", label: "Classes" },
  { name: "parts", label: "Parts" },
  { name: "hooks", label: "Hooks" },
] as const
type Design = (typeof designs)[number]["name"]

function MoneyFirst({ request, classNames }: Readonly<ApprovalCardPartProps>) {
  const details = Object.entries(request.display.details ?? {})
  const money = details.find(([, value]) => value.startsWith("£"))
  return (
    <div className={classNames.details}>
      {money ? (
        <p className="store-money">
          {money[1]} <span>{money[0]}</span>
        </p>
      ) : null}
      <p className="store-rest">
        {details
          .filter((detail) => detail !== money)
          .map(([label, value]) => `${label}: ${value}`)
          .join(" · ")}
      </p>
    </div>
  )
}

const customizations: Partial<Record<Design, ApprovalQueueItemCustomization>> =
  {
    classes: {
      classNames: {
        actions: "store-actions",
        approve: "store-approve",
        reject: "store-reject",
      },
    },
    parts: {
      components: { Details: MoneyFirst },
      labels: { approve: "Go ahead", reject: "Not now" },
    },
  }

function askedFor(): Design {
  const asked = new URLSearchParams(location.search).get("design")
  return designs.find(({ name }) => name === asked)?.name ?? "default"
}

export function ApprovalDesk() {
  const [design, setDesign] = useState(askedFor)
  const onError = useSignInAgain()
  return (
    <div className="desk" data-design={design}>
      <header>
        <h1>Harbour Goods</h1>
        <fieldset aria-label="Design">
          {designs.map(({ name, label }) => (
            <button
              key={name}
              type="button"
              aria-pressed={design === name}
              onClick={() => setDesign(name)}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </header>
      <main>
        {design === "hooks" ? (
          <OwnQueue onError={onError} />
        ) : (
          <ApprovalQueue onError={onError} approval={customizations[design]} />
        )}
      </main>
    </div>
  )
}
