/** Every word an approval card shows. Pass some of them as `labels` to reword or translate it. */
export type ApprovalCardLabels = {
  approve: string
  reject: string
  approving: string
  rejecting: string
  tryAgain: string
  comment: string
  approvalFailed: string
  rejectionFailed: string
  approvedByYou: string
  rejectedByYou: string
  approved: string
  rejected: string
  timeoutApproved: string
  timeoutRejected: string
  cancelled: string
  reconnecting: string
  askedAt: (time: string) => string
  timeLeft: (minutes: number) => string
  /** Shown while part of a waiting request is out of view. */
  scrollForMore: string
}

function timeLeft(minutes: number): string {
  if (minutes <= 0) return "Time is up"
  if (minutes < 60) return `${minutes} min left`
  const hours = Math.round(minutes / 60)
  return hours < 48
    ? `${hours} h left`
    : `${Math.round(minutes / 1_440)} days left`
}

export const defaultApprovalCardLabels: ApprovalCardLabels = {
  approve: "Approve",
  reject: "Reject",
  approving: "Approving",
  rejecting: "Rejecting",
  tryAgain: "Try again",
  comment: "Add a comment",
  approvalFailed: "Your approval was not sent",
  rejectionFailed: "Your rejection was not sent",
  approvedByYou: "Approved by you",
  rejectedByYou: "Rejected by you",
  approved: "Approved",
  rejected: "Rejected",
  timeoutApproved: "Approved after time ran out",
  timeoutRejected: "Expired without an answer",
  cancelled: "No longer needed",
  reconnecting: "Reconnecting",
  askedAt: (time) => `Asked ${time}`,
  timeLeft,
  scrollForMore: "Scroll to see it all",
}
