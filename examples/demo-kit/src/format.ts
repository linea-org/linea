const sterling = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
})

/** 184 reads "£184.00". */
export function money(pounds: number): string {
  return sterling.format(pounds)
}

/** Writes characters that show nothing or turn text around as their code. Use it where your own part draws a request. */
export function visibleText(text: string): string {
  return text.replaceAll(
    /(?!\n)[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}]/gu,
    (character) =>
      `[U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}]`
  )
}
