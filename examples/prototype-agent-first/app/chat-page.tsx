import { LineaChat } from "#proposed/react"

export default function ChatPage() {
  return (
    <LineaChat
      agent="support"
      suggestions={[
        "Where is order 4821?",
        "Refund order 4821",
        "Refund £20 of order 4790",
        "Where is order 9999?",
      ]}
    />
  )
}
