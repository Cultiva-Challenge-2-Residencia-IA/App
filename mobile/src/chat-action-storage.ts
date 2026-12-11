import { client, fail, type Event, type Message, type Task } from "./backend"
import { chatActionFeedbackPath } from "./chat-action-contract"
import { feedbackFor, type ChatActionRequest, type ChatActionTarget } from "./chat-action-flow"
import { isPending, parseChatActions } from "./chat-actions"
import { chamarIA } from "./ia"
import { readPlan } from "./nutrition-data"

export type UndoReceipt = {
  id: string
  until: string
  before: ChatActionTarget | null
  after: ChatActionTarget | null
}

export type ChatUndo = { messageId: string; index: number; receipt: UndoReceipt; label: string; hadReminder?: boolean }

export async function loadActionTargets(messages: Message[]) {
  const tasks = new Set<string>()
  const events = new Set<string>()
  for (const message of messages) {
    for (const action of message.actions ?? []) {
      if (!isPending(action) || !("id" in action.argumentos)) continue
      const ids = action.tipo.startsWith("tarefa.") ? tasks : events
      ids.add(action.argumentos.id)
    }
  }

  async function read(table: "tasks" | "events", ids: Set<string>) {
    const rows: ChatActionTarget[] = []
    const list = [...ids]
    for (let start = 0; start < list.length; start += 50) {
      const { data, error } = await client().from(table).select("*").in("id", list.slice(start, start + 50))
      fail(error)
      rows.push(...(data ?? []))
    }
    return rows
  }
  const [taskRows, eventRows] = await Promise.all([read("tasks", tasks), read("events", events)])
  return Object.fromEntries([...taskRows, ...eventRows].map(row => [row.id, row]))
}

async function decide(messageId: string, index: number, decision: "confirm" | "ignore" | "undo" | "feedback",
  fields: Record<string, unknown> = {}) {
  const { data, error } = await client().rpc("decide_chat_action", {
    message_id: messageId, action_index: index, decision, ...fields,
  })
  fail(error)
  return { actions: parseChatActions(data?.actions), receipt: (data?.undo ?? undefined) as UndoReceipt | undefined }
}

export async function saveChatDecision(messageId: string, request: ChatActionRequest, destructiveConfirmed: boolean,
  today: string, values: Record<string, unknown>, nutritionConsent: boolean) {
  if (request.decision === "ignore") return decide(messageId, request.index, "ignore")

  let meal: { planId: string; mealId: string; mealName: string } | undefined
  if (request.proposal.tipo === "refeicao.registrar") {
    if (!nutritionConsent) throw new Error("O consentimento de Nutrição foi revogado.")
    const plan = readPlan(values.nutrition_plan)
    const { mealId } = request.proposal.argumentos
    const item = plan?.meals.find(candidate => candidate.id === mealId)
    if (!plan || !item) throw new Error("A refeição não está no plano ativo. Atualize a conversa.")
    meal = { planId: plan.id, mealId: item.id, mealName: item.name }
  }

  return decide(messageId, request.index, "confirm", {
    arguments: request.proposal.argumentos, expected: request.expected ?? null,
    local_day: today, meal, destructive_confirmed: destructiveConfirmed,
  })
}

export function undoChatDecision(item: ChatUndo) {
  return decide(item.messageId, item.index, "undo", { receipt: item.receipt })
}

export async function sendActionFeedback(message: Message, index: number) {
  const action = message.actions?.[index]
  const body = action && feedbackFor(message, action, index)
  if (!body) return
  await chamarIA(chatActionFeedbackPath, body, { timeoutMs: 8_000 })
  await decide(message.id, index, "feedback")
}
