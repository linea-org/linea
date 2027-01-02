import { describe, expect, it } from "vitest"
import { showHiddenCharacters } from "../src/index.js"

describe("showHiddenCharacters", () => {
  it.each([
    [
      "the England flag",
      "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
    ],
    ["a keycap", "1\ufe0f\u20e3"],
    ["a Han variation selector", "\u845b\ufe00"],
    ["a CRLF line break", "one\r\ntwo"],
    ["braille with its blank cell", "\u2813\u280a\u2800\u2801"],
    ["a Mongolian letter shape", "\u182e\u180b"],
    ["a Mongolian vowel separator", "\u182a\u180e\u1820"],
    ["Persian with a joiner", "\u0645\u06cc\u200c\u0631\u0648\u0645"],
    ["Sinhala with a joiner", "\u0dc1\u0dca\u200d\u0dbb\u0dd3"],
    ["a family with a skin tone", "\u{1f469}\u{1f3fd}\u200d\u{1f467}"],
    ["no-break and ideographic spaces", "1\u00a0000\u3000yen"],
  ])("leaves %s as written", (_name, text) => {
    expect(showHiddenCharacters(text)).toBe(text)
  })

  it.each([
    ["a Mongolian letter shape after another script", "a\u180b", "a[U+180B]"],
    ["a joiner between Latin letters", "a\u200db", "a[U+200D]b"],
    ["a Braille blank among letters", "pay\u2800me", "pay[U+2800]me"],
  ])("shows %s as its code", (_name, text, shown) => {
    expect(showHiddenCharacters(text)).toBe(shown)
    expect(showHiddenCharacters(shown)).toBe(shown)
  })

  it("shows a bare carriage return as its code", () => {
    expect(showHiddenCharacters("one\rtwo")).toBe("one[U+000D]two")
  })

  it("shows tag characters that do not spell one of the three flags", () => {
    expect(showHiddenCharacters("\u{1f3f4}\u{e0068}\u{e007f}")).toBe(
      "\u{1f3f4}[U+E0068][U+E007F]"
    )
  })
})
