import type { ReactNode } from "react"

const paths = {
  check: "M3.5 8.5l3 3 6-7",
  cross: "M4 4l8 8M12 4l-8 8",
  dash: "M4 8h8",
  retry: "M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3",
  spinner: "M8 2.5A5.5 5.5 0 1 1 2.5 8",
  chevron: "M6 4l4 4-4 4",
  send: "M8 13V3.5M4 7.5l4-4 4 4",
}

export function Icon({
  name,
}: Readonly<{ name: keyof typeof paths }>): ReactNode {
  return (
    <svg
      className={`linea-icon linea-icon-${name}`}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
