/** The Fernway mark: a road that is also a fern. */
export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="16" />
        <path d="M16 27V6M16 11l5-4M16 11l-5-4M16 17l7-5M16 17l-7-5M16 23l8-6M16 23l-8-6" />
      </svg>
      Fernway
    </span>
  )
}
