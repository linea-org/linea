import type { ApprovalRequest } from "@linealabs/sdk/user"

// Characters that render as nothing or reorder their neighbours, bidi controls included.
const HIDDEN = String.raw`[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}\uFFF9-\uFFFB]`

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
  // Joiners that shape Arabic-script and Indic words.
  String.raw`(?<=(?=[\p{L}\p{M}])[${JOINING_SCRIPTS}])[\u200C\u200D]`,
  // The England, Scotland and Wales flags, spelled with invisible tag characters.
  String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
].join("|")

const ORDINARY_OR_HIDDEN = new RegExp(`(${ORDINARY})|${HIDDEN}`, "gu")

/**
 * Writes each character that shows nothing, or that reverses the text around it, as its code, such as `[U+202E]`. Ordinary text in any language, and emoji, stay as they are.
 * Use it where you draw text from an agent yourself, so that the text cannot mislead the reader. Text that went through it before does not change again.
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

function showHiddenCharactersInDetails(
  details: Record<string, string>
): Record<string, string> {
  const shown = new Map<string, string>()
  for (const [label, value] of Object.entries(details)) {
    const text = showHiddenCharacters(label)
    // A label can spell out the code of another's hidden character. Neither may take the other's place.
    let unique = text
    let count = 1
    while (shown.has(unique)) {
      count += 1
      unique = `${text} (${count})`
    }
    shown.set(unique, showHiddenCharacters(value))
  }
  return Object.fromEntries(shown)
}

/** The request with everything in its `display` put through {@link showHiddenCharacters}. */
export function showHiddenCharactersIn(
  request: ApprovalRequest
): ApprovalRequest {
  const { title, description, details } = request.display
  return {
    ...request,
    display: {
      title: showHiddenCharacters(title),
      ...(description !== undefined && {
        description: showHiddenCharacters(description),
      }),
      ...(details && { details: showHiddenCharactersInDetails(details) }),
    },
  }
}
