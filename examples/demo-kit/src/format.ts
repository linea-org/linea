const sterling = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
})

/** 184 reads "£184.00". */
export function money(pounds: number): string {
  return sterling.format(pounds)
}

// Joiners shape words in these scripts.
const joiningScripts =
  "Arab Syrc Nkoo Deva Beng Guru Gujr Orya Taml Telu Knda Mlym Sinh Mymr Khmr"
    .split(" ")
    .map((script) => String.raw`\p{scx=${script}}`)
    .join("")

// Characters from the hidden ones that belong in ordinary text, and then every other hidden one.
const ordinary = {
  lines: String.raw`[\t\n]|\r(?=\n)`,
  joinedEmoji: String.raw`(?<=\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]*)\u200D(?=\p{Extended_Pictographic})`,
  emojiStyle: String.raw`(?<=\p{Emoji})[\uFE0E\uFE0F]`,
  hanVariants: String.raw`(?<=\p{Script=Han})[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`,
  joiners: String.raw`(?<=(?=[\p{L}\p{M}])[${joiningScripts}])[\u200C\u200D]`,
  // England, Scotland and Wales.
  flags: String.raw`(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
}
const hidden = String.raw`[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}\uFFF9-\uFFFB]`
const ordinaryOrHidden = new RegExp(
  `(?<ordinary>${Object.values(ordinary).join("|")})|${hidden}`,
  "gu"
)

/**
 * Writes characters that show nothing or turn text around as their code, such as [U+202E]. Use it where your own part draws a request.
 * This is the rule of the SDK's own card, which the SDK does not export. Keep the two the same.
 */
export function visibleText(text: string): string {
  return text.replaceAll(ordinaryOrHidden, (match, kept?: string) => {
    if (kept !== undefined) return kept
    const code = (match.codePointAt(0) ?? 0).toString(16).toUpperCase()
    return `[U+${code.padStart(4, "0")}]`
  })
}
