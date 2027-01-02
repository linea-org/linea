"use client"

import { useEffect, useState, type CSSProperties, type RefObject } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

const detailRem = 2.5
// A longer description than this has to be scrolled to get to the details.
const descriptionRem = 6
const noteRem = 1.75

function partsOf(dock: HTMLElement | null) {
  const request = dock?.querySelector<HTMLElement>(".linea-dock-approval")
  const body = request?.querySelector<HTMLElement>(".linea-approval-body")
  const answer = request?.querySelector<HTMLElement>(".linea-approval-answer")
  const card = answer?.parentElement
  return request && card && body && answer
    ? { request, card, body, answer }
    : undefined
}

/** The least height in which the request on the message box shows its title, some of what follows and its buttons. */
function leastHeight(dock: HTMLElement | null): number | undefined {
  const parts = partsOf(dock)
  if (!parts) return undefined
  const { request, card, body, answer } = parts
  const rem = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize
  )
  const box = body.getBoundingClientRect()
  const endOf = (part: Element | null) =>
    part ? part.getBoundingClientRect().bottom - box.top + body.scrollTop : 0
  const header = endOf(body.firstElementChild)
  const title = body.querySelector(".linea-approval-title")
  const start = title
    ? Math.min(header, endOf(title) + descriptionRem * rem)
    : header
  const note = body.querySelector<HTMLElement>(":scope > .linea-approval-more")
  const all = body.scrollHeight - (note?.offsetHeight ?? 0)
  const above = box.top - request.getBoundingClientRect().top
  const below = answer.getBoundingClientRect().bottom - box.bottom
  // Not more than the card needs, or it would come away from the message box.
  return Math.floor(
    above +
      Math.min(all, start + (detailRem + noteRem) * rem) +
      below +
      Number.parseFloat(getComputedStyle(card).borderBottomWidth) +
      Number.parseFloat(getComputedStyle(request).paddingBottom)
  )
}

/** Gives the request on the message box its room before the messages get any. The title, its font and the parts in the card are the app's, so the room is measured. */
export function useRequestRoom(
  dock: RefObject<HTMLElement | null>,
  requestId: string | undefined
): CSSProperties | undefined {
  const [room, setRoom] = useState<number>()
  const measure = () => setRoom(leastHeight(dock.current))
  useIsomorphicLayoutEffect(measure)
  useEffect(() => {
    const parts = partsOf(dock.current)
    if (!parts || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    for (const part of [parts.body, ...parts.body.children, parts.answer])
      observer.observe(part)
    return () => observer.disconnect()
  }, [dock, requestId])
  return room === undefined
    ? undefined
    : ({ "--_request-room": `${room}px` } as CSSProperties)
}
