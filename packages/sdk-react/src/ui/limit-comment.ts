// What the API accepts, in bytes and not in characters.
const maxCommentBytes = 2_048

/** The part of `comment` the API accepts, without cutting a character in two. */
export function limitComment(comment: string): string {
  const { read } = new TextEncoder().encodeInto(
    comment,
    new Uint8Array(maxCommentBytes)
  )
  return comment.slice(0, read)
}
