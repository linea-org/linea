/** A request that cannot be answered, with the HTTP status that says why. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}
