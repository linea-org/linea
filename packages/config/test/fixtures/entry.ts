export {
  seatLimit,
  undocumented,
  type Short,
  type Restated,
  seatSchema,
  seatCount,
} from "./declarations"
export * from "./more"
export { Linter, type Rule } from "eslint"

/** Seats a team may hold at once, summed over all of its accounts. */
export const teamLimit = 50

export const directlyUndocumented = 1
