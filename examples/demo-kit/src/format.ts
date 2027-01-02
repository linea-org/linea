const sterling = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
})

/** 184 reads "£184.00". */
export function money(pounds: number): string {
  return sterling.format(pounds)
}
