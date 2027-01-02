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
  /** The other flight out that can still be had. It is gone once it is booked. */
  other?: {
    out: Flight
    when: string
    fare: string
    payment: string
    seat: string
  }
}

const trips = new Map<string, Trip>()
const listeners = new Set<() => void>()

export function saveTrip(conversationId: string, trip: Trip): void {
  trips.set(conversationId, trip)
  for (const listener of listeners) listener()
}

/** Books the other flight, and with it the day that the trip starts. */
export function moveFlight(conversationId: string): void {
  const trip = trips.get(conversationId)
  if (!trip) return
  const { other, ...booked } = trip
  if (!other) return
  saveTrip(conversationId, { ...booked, out: other.out, when: other.when })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A Conversation that started just now has no trip yet. */
export function useTrip(conversationId: string): Trip | undefined {
  return useSyncExternalStore(subscribe, () => trips.get(conversationId))
}

export function tripOf(conversationId: string): Trip | undefined {
  return trips.get(conversationId)
}
