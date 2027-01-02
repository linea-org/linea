---
"@linealabs/sdk-react": minor
---

- `useApprovalCard` and your own parts of `ApprovalCard` also give you `display`: the title, description and details to draw, with hidden characters as codes such as `[U+202E]`. Each detail keeps its original label as `key`. `request` is unchanged, so draw `display` where you drew `request.display`.
- `useApprovalCard` and your own `Actions` also give you `approveButtonProps` and `rejectButtonProps`. Spread them on your buttons, and a mouse or touch press counts only once the buttons have shown in the same place for a second. `decide` still answers at once.
- In `ApprovalCard`, a press no longer counts just after the buttons inside your own `Actions` changed places, on an `<input type="submit">` that is not ready, or as the second click on a dialog that `Actions` opened.
- `showHiddenCharacters`, in the main entry, writes hidden characters as codes in text you draw elsewhere. It now leaves Mongolian letter shapes alone, and shows a Braille blank outside Braille.
- `ApprovalRequestCard` shows such characters as codes in its error message too, and tells apart two details whose labels read the same. `ConversationView` does so in its name for screen readers.
- The arrow of `ApprovalQueue` and the dot of `RunStatus` no longer move when the user asks for reduced motion.
- Text for screen readers in the designed components no longer makes the page longer when they are in a scrolling container, which could make the whole page scroll.
