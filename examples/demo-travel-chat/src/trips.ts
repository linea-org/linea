import { useSyncExternalStore } from "react"
import type { Place } from "./posters"

type Flight = { leaves: string; lands: string; route: string }

/** What the travel service has booked for one Conversation. */
export type Trip = {
  place: Place
  name: string
  when: string
  travellers: string
  stay: { name: string; note: string }
  out: Flight
  back: Flight
}

const trips = new Map<string, Trip>()
const listeners = new Set<() => void>()

export function saveTrip(conversationId: string, trip: Trip): void {
  trips.set(conversationId, trip)
  for (const listener of listeners) listener()
}

export function moveFlight(conversationId: string, out: Flight): void {
  const trip = trips.get(conversationId)
  if (trip) saveTrip(conversationId, { ...trip, out })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A Conversation that started just now has no trip yet. */
export function useTrip(conversationId: string): Trip | undefined {
  return useSyncExternalStore(subscribe, () => trips.get(conversationId))
}

export function placeOf(conversationId: string): Place | undefined {
  return trips.get(conversationId)?.place
}
