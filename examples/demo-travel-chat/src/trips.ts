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

export const lisbonTrip: Trip = {
  place: "lisbon",
  name: "Lisbon",
  when: "Thursday to Monday",
  travellers: "1 traveller",
  out: {
    leaves: "Thu 09:40",
    lands: "12:25",
    route: "London Heathrow to Lisbon",
  },
  stay: { name: "Casa do Terraço", note: "Breakfast included" },
  back: {
    leaves: "Mon 18:30",
    lands: "21:15",
    route: "Lisbon to London Heathrow",
  },
  other: {
    out: {
      leaves: "Fri 11:15",
      lands: "14:00",
      route: "London Heathrow to Lisbon",
    },
    when: "Friday to Monday",
    fare: "£42.00",
    payment: "Visa ending 4417",
    seat: "14A",
  },
}

const trips = new Map<string, Trip>()
let sampleTrip: Trip | undefined
const listeners = new Set<() => void>()

export function saveTrip(conversationId: string, trip: Trip): void {
  trips.set(conversationId, trip)
  for (const listener of listeners) listener()
}

/** Shows this booking for every Conversation without one of its own. */
export function setSampleTrip(trip: Trip): void {
  sampleTrip = trip
}

export function tripOf(conversationId: string): Trip | undefined {
  return trips.get(conversationId) ?? sampleTrip
}

/** Books the other flight, and with it the day that the trip starts. */
export function moveFlight(conversationId: string): void {
  const trip = tripOf(conversationId)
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
  return useSyncExternalStore(subscribe, () => tripOf(conversationId))
}
