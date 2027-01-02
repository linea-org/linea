import { useState, type ReactNode } from "react"

/** The demo's own controls, above the product. On a narrow screen they wait behind a button. */
export function DemoBar({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>): ReactNode {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div className="demo-bar" role="toolbar" aria-label="Demo controls">
      <span>{label}</span>
      <button
        className="demo-bar-toggle"
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? "Hide controls" : "Show controls"}
      </button>
      <div className="demo-bar-controls" data-open={isOpen}>
        {children}
      </div>
    </div>
  )
}
