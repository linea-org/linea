import type { ReactNode } from "react"

/** Says a change to screen readers only. */
export function Announcement({
  children,
}: Readonly<{ children: ReactNode }>): ReactNode {
  return (
    <div className="linea-visually-hidden-box">
      <output className="linea-visually-hidden">{children}</output>
    </div>
  )
}
