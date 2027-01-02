import type { ApprovalRequest } from "@linealabs/sdk/user"

// Characters that render as nothing or reorder their neighbours, bidi controls and the Braille blank included.
const HIDDEN = String.raw`[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}\uFFF9-\uFFFB\u2800]`

const JOINING_SCRIPTS = [
  "Arabic",
  "Syriac",
  "Nko",
  "Devanagari",
  "Bengali",
  "Gurmukhi",
  "Gujarati",
  "Oriya",
  "Tamil",
  "Telugu",
  "Kannada",
  "Malayalam",
  "Sinhala",
  "Myanmar",
  "Khmer",
]
  .map((script) => String.raw`\p{scx=${script}}`)
  .join("")

// Where one of those characters is part of ordinary text.
const ORDINARY = [
  String.raw`[\t\n]|\r(?=\n)`,
  // Joined emoji.
  String.raw`(?<=\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]*)\u200D(?=\p{Extended_Pictographic})`,
  // Emoji and text presentation, and ideograph variants.
  String.raw`(?<=\p{Emoji})[\uFE0E\uFE0F]|(?<=\p{Script=Han})[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`,
  // Letter shapes and the vowel separator in Mongolian.
  String.raw`(?<=(?=\p{L})\p{Script=Mongolian})[\u180B-\u180F]`,
  // The blanks next to Braille letters, a whole run at once so that a long one is not read again for each.
  String.raw`(?<=[\u2801-\u28FF])\u2800+|(?<!\u2800)\u2800+(?=[\u2801-\u28FF])`,
  // Joiners that shape Arabic-script and Indic words.
  String.raw`(?<=(?=[\p{L}\p{M}])[${JOINING_SCRIPTS}])[\u200C\u200D]`,
  // The England, Scotland and Wales flags, spelled with invisible tag characters.
  String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
].join("|")

const ORDINARY_OR_HIDDEN = new RegExp(`(${ORDINARY})|${HIDDEN}`, "gu")

/**
 * Writes control characters, characters that show nothing, and those that set the direction of text as their codes, such as `[U+202E]`. Use it where you draw an Approval Request's text yourself.
 * It helps people read the text and proves nothing about it: lookalike letters stay, and so do joiners and variation selectors where a script or an emoji uses them. A code that was typed out reads the same as one from a hidden character.
 * Call it in a Client Component, as everything in this package.
 *
 * @example
 * import { showHiddenCharacters, type ApprovalRequest } from "@linealabs/sdk-react"
 *
 * export function Title({ request }: { request: ApprovalRequest }) {
 *   return <h3>{showHiddenCharacters(request.display.title)}</h3>
 * }
 */
export function showHiddenCharacters(value: string): string {
  return value.replace(
    ORDINARY_OR_HIDDEN,
    (match, ordinary: string | undefined) =>
      ordinary ??
      `[U+${match.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`
  )
}

/** The text of an Approval Request, ready to draw: put through {@link showHiddenCharacters}. */
export type ApprovalDisplay = {
  title: string
  description: string | undefined
  /** In the order of the request. `key` is the label as the agent sent it, to look a detail up by or to use as React's `key`. */
  details: { key: string; label: string; value: string }[]
}

export function toDisplay({ display }: ApprovalRequest): ApprovalDisplay {
  // Each label that is taken, with the last number given to it.
  const taken = new Map<string, number>()
  return {
    title: showHiddenCharacters(display.title),
    description:
      display.description && showHiddenCharacters(display.description),
    details: Object.entries(display.details ?? {}).map(([key, value]) => {
      const text = showHiddenCharacters(key)
      // One label can spell out the code of another's hidden character, and they should not look the same.
      let label = text
      let number = taken.get(text) ?? 1
      while (taken.has(label)) {
        number += 1
        label = `${text} (${number})`
      }
      taken.set(label, 1).set(text, number)
      return {
        key,
        label,
        value: showHiddenCharacters(value),
      }
    }),
  }
}
