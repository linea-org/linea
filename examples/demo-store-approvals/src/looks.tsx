import type {
  ApprovalQueueClassNames,
  ApprovalQueueItemCustomization,
} from "@linealabs/sdk-react/ui"
import { FigureFirst } from "./figure-first"

/** The shop's own look, and each way to change the SDK's by itself. All show the same data. */
export const looks = [
  {
    name: "finished",
    label: "Finished",
    how: "Theme, classes and parts together",
  },
  { name: "default", label: "Default", how: "ApprovalQueue as it comes" },
  { name: "theme", label: "Theme", how: "Only --linea-* values" },
  { name: "classes", label: "Classes", how: "Only classNames" },
  { name: "parts", label: "Parts", how: "Only components and labels" },
  { name: "hooks", label: "Hooks", how: "Only hooks, with the shop's markup" },
] as const
export type Look = (typeof looks)[number]["name"]

export function askedFor(): Look {
  const asked = new URLSearchParams(location.search).get("design")
  return looks.find(({ name }) => name === asked)?.name ?? "finished"
}

type Customization = {
  classNames?: ApprovalQueueClassNames
  approval?: ApprovalQueueItemCustomization
}

const buttonClasses = {
  actions: "store-actions",
  approve: "store-approve",
  reject: "store-reject",
}

export const customizations: Partial<Record<Look, Customization>> = {
  finished: {
    classNames: {
      heading: "store-heading",
      item: "store-item",
      row: "store-row",
      answered: "store-answered",
    },
    approval: {
      classNames: { ...buttonClasses, comment: "store-comment" },
      components: { Details: FigureFirst },
    },
  },
  classes: {
    classNames: { heading: "store-heading", item: "store-item" },
    approval: { classNames: buttonClasses },
  },
  parts: {
    approval: {
      components: { Details: FigureFirst },
      labels: { approve: "Go ahead", reject: "Not now" },
    },
  },
}

type LookSwitchProps = { look: Look; onChange: (look: Look) => void }

export function LookSwitch({ look, onChange }: Readonly<LookSwitchProps>) {
  return (
    <fieldset className="look-switch" aria-label="Look">
      {looks.map(({ name, label }) => (
        <button
          key={name}
          type="button"
          aria-pressed={look === name}
          onClick={() => onChange(name)}
        >
          {label}
        </button>
      ))}
      <span>{looks.find(({ name }) => name === look)?.how}</span>
    </fieldset>
  )
}
