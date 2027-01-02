import {
  DemoApi,
  minutesAgo,
  people,
  wait,
  type DemoTurn,
} from "linea-demo-kit"
import { moveFlight, saveTrip } from "./trips"

async function changeFlight(turn: DemoTurn, requestedAt?: string) {
  const { settled } = api.requestApproval(
    turn.executionId,
    {
      title: "Change your outbound flight",
      description: "Your current seat is released as soon as you confirm.",
      details: {
        From: "Thu 09:40, London Heathrow to Lisbon",
        To: "Fri 11:15, London Heathrow to Lisbon",
        "Fare difference": "£42.00",
        "Paid with": "Visa ending 4417",
      },
    },
    { requestedAt, expiresInMinutes: 30 }
  )
  const request = await settled
  await wait(1_800)
  if (request.decision?.outcome === "approved") {
    moveFlight(turn.message.conversationId, {
      leaves: "Fri 11:15",
      lands: "14:00",
      route: "London Heathrow to Lisbon",
    })
  }
  api.reply(
    turn,
    request.decision?.outcome === "approved"
      ? "Done. You now fly on Friday at 11:15 and land in Lisbon at 14:00. Your seat is 14A, and the new boarding pass is in your email."
      : "No problem, I left your booking as it was. You still fly on Thursday at 09:40."
  )
}

/** The Workflow behind the chat: a fixed script instead of a model. */
async function answer(turn: DemoTurn): Promise<void> {
  const text = turn.message.content.toLowerCase()
  await wait(700)
  api.setRunning(turn.executionId)
  await wait(1_300)
  if (/flight|friday/.test(text)) return changeFlight(turn)
  if (/transfer|taxi|car/.test(text)) {
    return api.fail(turn.executionId, {
      code: "action_failed",
      message: "The transfer company did not confirm the booking",
    })
  }
  if (/bag|luggage/.test(text)) {
    return api.reply(
      turn,
      "Your fare includes one cabin bag up to 8 kg and one checked bag up to 23 kg. A second checked bag costs £45 each way."
    )
  }
  api.reply(
    turn,
    "I can change flights, check baggage rules and book transfers for this trip. Which would you like?"
  )
}

export const api = new DemoApi({ onMessage: answer })

function seed(): void {
  const lisbon = api.addConversation("Long weekend in Lisbon", minutesAgo(60))
  const say = (
    conversationId: string,
    role: "user" | "assistant",
    content: string,
    minutes: number
  ) => api.addMessage({ conversationId, role, content }, minutesAgo(minutes))

  say(lisbon.id, "user", "Is breakfast included at the hotel?", 58)
  say(
    lisbon.id,
    "assistant",
    "Yes. Breakfast is served on the roof terrace from 07:30 to 10:30, and it is already part of your rate.",
    57
  )
  saveTrip(lisbon.id, {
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
  })
  const executionId = api.startRun(lisbon.id, minutesAgo(3))
  const message = api.addMessage(
    {
      conversationId: lisbon.id,
      role: "user",
      content:
        "My Thursday meeting moved. Can you put me on a Friday flight instead?",
      executionId,
    },
    minutesAgo(3)
  )
  void changeFlight({ message, executionId }, minutesAgo(2))

  const kyoto = api.addConversation("Kyoto in April", minutesAgo(1_500))
  say(kyoto.id, "user", "When do the cherry trees usually bloom?", 1_502)
  say(
    kyoto.id,
    "assistant",
    "Usually from the last days of March until about 10 April. Your dates, 2 to 9 April, are a good bet.",
    1_500
  )
  saveTrip(kyoto.id, {
    place: "kyoto",
    name: "Kyoto",
    when: "2 to 9 April",
    travellers: "2 travellers",
    out: {
      leaves: "2 Apr, 09:20",
      lands: "3 Apr, 06:55",
      route: "London Heathrow to Osaka",
    },
    stay: { name: "Hanamachi House", note: "Room with a garden view" },
    back: {
      leaves: "9 Apr, 11:30",
      lands: "9 Apr, 18:10",
      route: "Osaka to London Heathrow",
    },
  })

  const porto = api.addConversation("Team offsite, Porto", minutesAgo(8_640))
  say(porto.id, "user", "How many rooms do we have?", 8_642)
  say(porto.id, "assistant", "Eleven rooms, all at the same hotel.", 8_640)
  saveTrip(porto.id, {
    place: "porto",
    name: "Porto",
    when: "14 to 17 May",
    travellers: "11 travellers",
    out: {
      leaves: "14 May, 08:05",
      lands: "10:25",
      route: "London Gatwick to Porto",
    },
    stay: { name: "Ribeira Rooms", note: "11 rooms" },
    back: {
      leaves: "17 May, 19:40",
      lands: "21:55",
      route: "Porto to London Gatwick",
    },
  })

  const madeira = api.addConversation(
    "Hiking in Madeira",
    minutesAgo(30),
    people[1].id
  )
  saveTrip(madeira.id, {
    place: "madeira",
    name: "Madeira",
    when: "6 to 12 May",
    travellers: "2 travellers",
    out: {
      leaves: "6 May, 07:15",
      lands: "11:05",
      route: "London Gatwick to Funchal",
    },
    stay: { name: "Levada Lodge", note: "Breakfast from 06:30" },
    back: {
      leaves: "12 May, 12:00",
      lands: "15:45",
      route: "Funchal to London Gatwick",
    },
  })
  say(madeira.id, "user", "Is the Pico Ruivo path open in May?", 31)
  say(
    madeira.id,
    "assistant",
    "Yes. It opens all year, except in high wind. Start before 09:00 to have the view without cloud.",
    30
  )
}

seed()
