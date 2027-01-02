---
"@linealabs/sdk-react": minor
---

- On a small or low screen, a waiting request in `ApprovalCard`, `ApprovalQueue` and `ConversationView` no longer goes out of view while its buttons can be pressed. Its title stays in view, also a long one, and `ConversationView` gives it room for a detail before the messages get any. Where that does not fit, the whole card scrolls with its buttons.
- While part of a request is out of view, the card says "Scroll to see it all". Change the text with the new `scrollForMore` label.
- Set the new `--linea-sticky-top` theme value to the height of a fixed header of your own, so that the title stays below it.
- With very large text on a phone, a detail's value goes below its label, where it used to get one letter a line.
