import { useState } from "react"
import { Poster } from "./posters"
import { useTrip, type Trip } from "./trips"

type LegProps = { label: string; flight: Trip["out"] }

function Leg({ label, flight }: Readonly<LegProps>) {
  return (
    <li className="leg">
      <span>{label}</span>
      <b>{flight.leaves}</b>
      <span>
        {flight.route}, lands {flight.lands}
      </span>
    </li>
  )
}

/** The booking next to the chat. It changes when the assistant changes it. */
export function TripPanel({
  conversationId,
}: Readonly<{ conversationId: string }>) {
  const trip = useTrip(conversationId)
  const [isOpen, setIsOpen] = useState(false)
  if (!trip) return null
  return (
    <aside className="trip" aria-label="Your booking" data-open={isOpen}>
      <button
        className="trip-toggle"
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span>{trip.out.leaves}</span>
        <span>{isOpen ? "Hide booking" : "Show booking"}</span>
      </button>
      <div className="trip-details">
        <Poster place={trip.place} />
        <h2>{trip.name}</h2>
        <p>
          {trip.when}, {trip.travellers}
        </p>
        <ol>
          {/* The key draws a changed flight again, so that the change is seen. */}
          <Leg key={trip.out.leaves} label="Out" flight={trip.out} />
          <li>
            <span>Stay</span>
            <b>{trip.stay.name}</b>
            <span>{trip.stay.note}</span>
          </li>
          <Leg label="Back" flight={trip.back} />
        </ol>
      </div>
    </aside>
  )
}
