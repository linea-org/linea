import { useEffect } from "react"

// Less than this is only the space around the text.
const slackPx = 4

/** True when the title stays at the top and what comes after it has gone under it. */
function covers(title: Element): boolean {
  const next = title.nextElementSibling
  if (!next) return false
  const { bottom } = title.getBoundingClientRect()
  return next.getBoundingClientRect().top < bottom - slackPx
}

/** Marks the title of a request while part of the request is out of sight above its buttons, for store.css to say so. */
export function useScrollNote(): void {
  useEffect(() => {
    const mark = () => {
      for (const title of document.querySelectorAll(".sticky-title")) {
        title.toggleAttribute("data-covers", covers(title))
      }
    }
    mark()
    // A request can also open or grow without a scroll.
    const observer = new MutationObserver(mark)
    observer.observe(document.body, { childList: true, subtree: true })
    const options = { capture: true, passive: true }
    addEventListener("scroll", mark, options)
    addEventListener("resize", mark)
    return () => {
      observer.disconnect()
      removeEventListener("scroll", mark, options)
      removeEventListener("resize", mark)
    }
  }, [])
}
