/** The Dockett mark: a docket torn off at the bottom. */
export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 24 28" aria-hidden="true">
        <path d="M0 0h24v28l-4-4-4 4-4-4-4 4-4-4-4 4z" />
        <path className="brand-lines" d="M6 8h12M6 14h7" />
      </svg>
      Dockett
    </span>
  )
}
