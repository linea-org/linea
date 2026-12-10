/** Seats that are held by one account and that count towards its limit. */
export type Seat = { id: string }

export function bare(): number {
  return 1
}

/**
 * Reads the account behind a seat. Use it before you change a seat.
 */
export function describeSeat(seat: Seat): string {
  return seat.id
}
