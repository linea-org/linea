// The page the browser tests open. `cards.browser.ts` bundles it and calls `mount`.
import { LineaUser, type ApprovalRequest } from "@linealabs/sdk/user"
import { useState, type CSSProperties, type ReactNode, type Ref } from "react"
import { createPortal } from "react-dom"
import { createRoot } from "react-dom/client"
import { LineaUserProvider } from "../../src/index.js"
import {
  ApprovalCard,
  ApprovalQueue,
  ConversationView,
  RunStatus,
  useApprovalCard,
  type ApprovalButtonProps,
  type ApprovalCardActionsProps,
  type ApprovalCardPartProps,
  type ApprovalCardState,
} from "../../src/ui.js"

type Ids = {
  environmentId: string
  conversationId: string
  executionId: string
  authorizationState: string
}
declare global {
  interface Window {
    mount: (scene: string, request: ApprovalRequest, ids: Ids) => Promise<void>
    sent: string[]
    headerRenders: number
    failNext: boolean
    change: () => void
  }
}
window.sent = []
window.headerRenders = 0
window.failNext = false

const size = { width: 200, height: 40 }

function onDecide({ decision }: { decision: string }): Promise<void> {
  window.sent.push(decision)
  return window.failNext
    ? Promise.reject(new Error("Offline"))
    : Promise.resolve()
}
function useCard(request: ApprovalRequest): ApprovalCardState {
  return useApprovalCard({ request, onDecide })
}
/** Something the test changes with `window.change()`. */
function useChange(): boolean {
  const [isChanged, setIsChanged] = useState(false)
  window.change = () => setIsChanged(true)
  return isChanged
}

type Scene = (props: { request: ApprovalRequest }) => ReactNode

const Plain: Scene = ({ request }) => {
  const card = useCard(request)
  return <button {...card.approveButtonProps} style={size} id="approve" />
}

const Swap: Scene = ({ request }) => {
  const card = useCard(request)
  const flexDirection = useChange() ? "row-reverse" : "row"
  return (
    <div style={{ display: "flex", width: 400, flexDirection }}>
      <button {...card.rejectButtonProps} style={size} id="reject" />
      <button {...card.approveButtonProps} style={size} id="approve" />
    </div>
  )
}

// The same two elements stay, and only what they do changes.
const SwapAnswers: Scene = ({ request }) => {
  const { approveButtonProps, rejectButtonProps } = useCard(request)
  const isSwapped = useChange()
  return (
    <>
      <button
        {...(isSwapped ? approveButtonProps : rejectButtonProps)}
        style={size}
        id="reject"
      />
      <button
        {...(isSwapped ? rejectButtonProps : approveButtonProps)}
        style={size}
        id="approve"
      />
    </>
  )
}

const LateSibling: Scene = ({ request }) => {
  const card = useCard(request)
  return (
    <div style={{ height: 200, width: 400 }}>
      {useChange() ? <div style={{ height: 60 }}>Loaded</div> : null}
      <button {...card.approveButtonProps} style={size} id="approve" />
    </div>
  )
}

function SwappedActions({ decide, isReady }: ApprovalCardActionsProps) {
  const flexDirection = useChange() ? "row-reverse" : "row"
  return (
    <div style={{ display: "flex", width: 400, flexDirection }}>
      <button
        style={size}
        id="reject"
        aria-disabled={!isReady}
        onClick={() => void decide("rejected")}
      />
      <button
        style={size}
        id="approve"
        aria-disabled={!isReady}
        onClick={() => void decide("approved")}
      />
    </div>
  )
}

const Submit: Scene = ({ request }) => {
  const card = useCard(request)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void card.decide("approved")
      }}
    >
      <input
        {...card.approveButtonProps}
        type="submit"
        onClick={undefined}
        style={size}
        id="approve"
      />
    </form>
  )
}

const SubmitWithoutMark: Scene = ({ request }) => {
  const card = useCard(request)
  const { "data-linea-answer": _mark, ...props } = card.approveButtonProps
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void card.decide("approved")
      }}
    >
      <button
        {...props}
        type="submit"
        onClick={undefined}
        style={size}
        id="approve"
      />
    </form>
  )
}

function SubmitActions({ decide, isReady }: ApprovalCardActionsProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void decide("approved")
      }}
    >
      <input type="submit" aria-disabled={!isReady} style={size} id="approve" />
    </form>
  )
}

function Dialog({ children }: Readonly<{ children: ReactNode }>) {
  return createPortal(
    <div style={{ position: "fixed", inset: 0, background: "white" }}>
      {children}
    </div>,
    document.body
  )
}

const Confirm: Scene = ({ request }) => {
  const card = useCard(request)
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button style={size} id="ask" onClick={() => setIsOpen(true)} />
      {isOpen ? (
        <Dialog>
          <button {...card.approveButtonProps} style={size} id="approve" />
        </Dialog>
      ) : null}
    </>
  )
}

function ConfirmActions({ decide }: ApprovalCardActionsProps) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button style={size} id="ask" onClick={() => setIsOpen(true)} />
      {isOpen ? (
        <Dialog>
          <button
            style={{ width: "100%", height: "100%" }}
            id="approve"
            onClick={() => void decide("approved")}
          />
        </Dialog>
      ) : null}
    </>
  )
}

function ButtonWithoutRef({
  ref: _ref,
  ...props
}: ApprovalButtonProps & { ref?: Ref<HTMLElement> }) {
  return <button {...props} style={size} id="approve" />
}
const NoRef: Scene = ({ request }) => {
  const card = useCard(request)
  return <ButtonWithoutRef {...card.approveButtonProps} />
}

/** A dialog that stays on the page while it does not show. */
function shownBy(hidden: CSSProperties): Scene {
  return function Hidden({ request }) {
    const card = useCard(request)
    return (
      <div style={useChange() ? undefined : hidden}>
        <button {...card.approveButtonProps} style={size} id="approve" />
      </div>
    )
  }
}

// React keeps the element of Approve for Done.
const Done: Scene = ({ request }) => {
  const card = useCard(request)
  const paddingTop = useChange() ? 100 : 0
  return (
    <div style={{ paddingTop }}>
      {card.status === "approved" ? (
        <button
          style={size}
          id="approve"
          onClick={() => window.sent.push("done")}
        >
          Done
        </button>
      ) : (
        <button {...card.approveButtonProps} style={size} id="approve" />
      )}
    </div>
  )
}

const TwoSteps: Scene = ({ request }) => {
  const card = useCard(request)
  const [isAsked, setIsAsked] = useState(false)
  return (
    <>
      <button
        {...(isAsked
          ? card.approveButtonProps
          : { onClick: () => setIsAsked(true) })}
        style={size}
        id="approve"
      >
        {isAsked ? "Confirm" : "Ask"}
      </button>
      <button style={size} id="cancel" onClick={() => setIsAsked(false)} />
    </>
  )
}

const FastPress: Scene = ({ request }) => {
  const { onClick, ...props } = useCard(request).approveButtonProps
  return <button {...props} onPointerUp={onClick} style={size} id="approve" />
}

const Twice: Scene = ({ request }) => {
  const card = useCard(request)
  return (
    <>
      <button {...card.approveButtonProps} style={size} id="approve" />
      {useChange() ? null : (
        <button {...card.approveButtonProps} style={size} id="second" />
      )}
    </>
  )
}

// The failure pushes Reject to where Approve was.
const Stacked: Scene = ({ request }) => {
  const card = useCard(request)
  const block = { ...size, display: "block" }
  return (
    <>
      {card.status === "failed" ? <div style={{ height: 40 }}>!</div> : null}
      <button {...card.rejectButtonProps} style={block} id="reject" />
      <button {...card.approveButtonProps} style={block} id="approve" />
    </>
  )
}

function Header() {
  window.headerRenders += 1
  return <h3>Header</h3>
}

function inPart(Actions: (props: ApprovalCardActionsProps) => ReactNode) {
  const components = { Actions, Header }
  const InPart: Scene = ({ request }) => (
    <ApprovalCard
      request={request}
      onDecide={onDecide}
      components={components}
    />
  )
  return InPart
}

const Designed: Scene = ({ request }) => (
  <ApprovalCard request={request} onDecide={onDecide} components={{ Header }} />
)

function Scroller({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div id="scroller" style={{ height: "100%", overflow: "auto" }}>
      <div style={{ height: 3000 }} />
      {children}
    </div>
  )
}

function OwnHeader({ display }: Readonly<ApprovalCardPartProps>) {
  return <h3 style={{ margin: 0, padding: 20 }}>{display.title}</h3>
}

// The name of the picture is text that is not drawn.
function PictureHeader({ display }: Readonly<ApprovalCardPartProps>) {
  return (
    <h3 style={{ margin: 0, padding: 20 }}>
      <svg width="16" height="16">
        <title>Refund</title>
      </svg>
      <span style={{ display: "none" }}>New</span>
      {display.title}
    </h3>
  )
}

/** A box that scrolls, lower on the page. */
function Box({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div id="box" style={{ height: 350, marginTop: 100, overflow: "auto" }}>
      {children}
      <div style={{ height: 600 }} />
    </div>
  )
}

/** As an app that is put into a page of someone else. */
function Shadow({ children }: Readonly<{ children: ReactNode }>) {
  const [root, setRoot] = useState<ShadowRoot | null>(null)
  const styles = [...document.querySelectorAll("style")]
    .map(({ textContent }) => textContent)
    .join("\n")
  return (
    <div
      ref={(host) => {
        if (host)
          setRoot(host.shadowRoot ?? host.attachShadow({ mode: "open" }))
      }}
    >
      {root
        ? createPortal(
            <>
              <style>{styles}</style>
              {children}
            </>,
            root
          )
        : null}
    </div>
  )
}

function Page({ children }: Readonly<{ children: ReactNode }>) {
  return (
    // An app often hides what sticks out sideways, which also stops `position: sticky` in it.
    <main style={{ overflowX: "hidden", padding: "300px 12px 1200px" }}>
      {children}
    </main>
  )
}

const scenes: Record<string, Scene> = {
  Plain,
  Swap,
  SwapAnswers,
  LateSibling,
  Submit,
  SubmitWithoutMark,
  Confirm,
  NoRef,
  Invisible: shownBy({ visibility: "hidden" }),
  Transparent: shownBy({ opacity: 0 }),
  Done,
  TwoSteps,
  FastPress,
  Twice,
  Stacked,
  Designed,
  SwappedActions: inPart(SwappedActions),
  SubmitActions: inPart(SubmitActions),
  ConfirmActions: inPart(ConfirmActions),
  CardInScroller: (props) => (
    <Scroller>
      <Designed {...props} />
    </Scroller>
  ),
  QueueInScroller: () => (
    <Scroller>
      <ApprovalQueue />
    </Scroller>
  ),
  Queue: () => <ApprovalQueue classNames={{ root: "spaced" }} />,
  // Above and below are other things on the page, so that the card scrolls past.
  CardOnPage: ({ request }) => (
    <Page>
      <ApprovalCard request={request} onDecide={onDecide} />
    </Page>
  ),
  OwnHeaderOnPage: ({ request }) => (
    <Page>
      <ApprovalCard
        request={request}
        onDecide={onDecide}
        components={{ Header: OwnHeader }}
      />
    </Page>
  ),
  PictureHeaderOnPage: ({ request }) => (
    <Page>
      <ApprovalCard
        request={request}
        onDecide={onDecide}
        components={{ Header: PictureHeader }}
      />
    </Page>
  ),
  CardInBox: ({ request }) => (
    <Box>
      <ApprovalCard request={request} onDecide={onDecide} />
    </Box>
  ),
  ShadowInBox: ({ request }) => (
    <Box>
      <Shadow>
        <ApprovalCard request={request} onDecide={onDecide} />
      </Shadow>
    </Box>
  ),
  BoxInShadow: ({ request }) => (
    <Shadow>
      <Box>
        <ApprovalCard request={request} onDecide={onDecide} />
      </Box>
    </Shadow>
  ),
  LongWordsOnPage: ({ request }) => (
    <Page>
      <ApprovalCard
        request={request}
        onDecide={onDecide}
        labels={{ scrollForMore: "Прокрутите, чтобы увидеть всё" }}
      />
    </Page>
  ),
  // What is around a dialog in the page does not cut it off.
  CardInDialog: ({ request }) => (
    <div style={{ overflow: "hidden", height: 100, marginTop: 200 }}>
      <div style={{ position: "fixed", inset: 20, overflow: "auto" }}>
        <ApprovalCard request={request} onDecide={onDecide} />
      </div>
    </div>
  ),
  QueueOnPage: () => (
    <Page>
      <ApprovalQueue />
    </Page>
  ),
}

window.mount = async (name, request, ids) => {
  const { environmentId, conversationId, executionId } = ids
  const client = new LineaUser({ environmentId, baseUrl: location.origin })
  await client.session.startAuthorization({
    redirectUri: `${location.origin}/callback`,
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state: ids.authorizationState,
  })
  scenes["Run"] = () => <RunStatus executionId={executionId} />
  scenes["ConversationInScroller"] = () => (
    <Scroller>
      <div style={{ height: 600 }}>
        <ConversationView conversationId={conversationId} />
      </div>
    </Scroller>
  )
  scenes["Conversation"] = () => (
    <ConversationView conversationId={conversationId} />
  )
  scenes["Translated"] = () => (
    <ConversationView
      conversationId={conversationId}
      approval={{ labels: { scrollForMore: "Nach unten scrollen" } }}
    />
  )
  const SceneView = scenes[name]
  const root = document.getElementById("root")
  if (!SceneView || !root) throw new Error(`There is no scene ${name}`)
  createRoot(root).render(
    <LineaUserProvider client={client}>
      <SceneView request={request} />
    </LineaUserProvider>
  )
}
