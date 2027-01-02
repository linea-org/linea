---
"@linealabs/sdk-react": minor
---

- An approval card of your own is as safe as the designed one. Your own parts of `ApprovalCard`, and `useApprovalCard`, receive a `request` whose title, description and details show hidden characters as codes such as `[U+202E]`. The `request` you pass in is unchanged.
- `showHiddenCharacters`, in the main entry, does the same for text you draw elsewhere.
- `useApprovalCard` also returns `pressGuardProps` and `isReady`. Spread the props on the element around your buttons, and a mouse or touch press counts only once they have been in the same place for a second. Without them nothing changes.
- The arrow of `ApprovalQueue` and the dot of `RunStatus` no longer move when the user asks for reduced motion.
- Text for screen readers in the designed components no longer makes the page longer when they are in a scrolling container, which could make the whole page scroll.
