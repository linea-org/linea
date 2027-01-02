import type { ReactNode } from "react"

const light = "var(--art-light, #f3d9a4)"
const main = "var(--art-main, #c9835b)"
const deep = "var(--art-deep, #7d4a36)"

// Drawn for these demos.
const drawings = {
  vase: (
    <>
      <path fill={deep} d="M26 10h12v4H26z" />
      <path
        fill={main}
        d="M27 14h10c0 7 11 11 11 24 0 9-6 16-16 16s-16-7-16-16c0-13 11-17 11-24z"
      />
      <path fill={light} d="M17 34c9 3 21 3 30 0l1 6c-10 3-22 3-32 0z" />
    </>
  ),
  shade: (
    <>
      <path fill={deep} d="M30 42h4v10h-4zM22 52h20v3H22z" />
      <path fill={light} d="M22 12h20l10 30H12z" />
      <path fill={main} d="M22 12h20l1 4H21zM13 38h38l1 4H12z" />
    </>
  ),
  gift: (
    <>
      <path fill={main} d="M13 28h38v26H13z" />
      <path fill={light} d="M10 20h44v9H10z" />
      <path fill={deep} d="M29 20h6v34h-6z" />
      <path
        fill="none"
        stroke={deep}
        strokeWidth="3.5"
        d="M32 20c-4-10-14-10-13-4 1 4 9 4 13 4zm0 0c4-10 14-10 13-4-1 4-9 4-13 4z"
      />
    </>
  ),
  lamp: (
    <>
      <path
        fill="none"
        stroke={main}
        strokeWidth="3"
        d="M18 53V29C18 9 46 7 46 23"
      />
      <path fill={deep} d="M10 52h17v3H10z" />
      <path fill={main} d="M35 32c0-7 5-10 11-10s11 3 11 10z" />
      <path fill={light} d="M41 32h10c0 7-10 7-10 0z" />
    </>
  ),
  bulb: (
    <>
      <path
        fill={light}
        d="M32 9c10 0 16 7 16 15 0 9-8 11-9 20H25c-1-9-9-11-9-20 0-8 6-15 16-15z"
      />
      <path
        fill="none"
        stroke={main}
        strokeWidth="2.5"
        d="M29 43V30l-4-5m10 18V30l4-5m-10 5h6"
      />
      <path fill={deep} d="M25 46h14v4H25zM27 52h10v3H27z" />
    </>
  ),
  throw: (
    <>
      <path fill={main} d="M11 20h42v26H11z" />
      <path fill={light} d="M11 20h42v6H11zM11 32h42v3H11zM11 39h42v3H11z" />
      <path
        stroke={deep}
        strokeWidth="2"
        d="M13 46v7m6-7v7m6-7v7m6-7v7m6-7v7m6-7v7m6-7v7"
      />
    </>
  ),
} satisfies Record<string, ReactNode>

export type ProductArtName = keyof typeof drawings

/** A small picture of a product. It says nothing that the name next to it does not. */
export function ProductArt({
  name,
}: Readonly<{ name: ProductArtName }>): ReactNode {
  return (
    <svg className="product-art" viewBox="0 0 64 64" aria-hidden="true">
      {drawings[name]}
    </svg>
  )
}
