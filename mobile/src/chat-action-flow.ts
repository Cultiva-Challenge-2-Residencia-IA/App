import type { Event, Message, Task } from "./backend"
import { isDestructive, isPending, parseChatAction, type ChatAction } from "./chat-actions"
import type { ChatActionFeedback } from "./chat-action-contract"
import { activityDay } from "./local-date"
import { mealStatus } from "./nutrition-data"

export type ChatActionTarget = Task | Event
export type ChatActionRequest = {
  index: number
  proposal: ChatAction
  expected?: ChatActionTarget
  decision: "confirm" | "ignore"
}

export const targetError = "O registro não foi encontrado. Atualize a conversa."

export function pendingRequests(message: Message, records: Record<string, ChatActionTarget>): ChatActionRequest[] {
  return (message.actions ?? []).flatMap((proposal, index) => isPending(proposal)
    ? [{ index, proposal, decision: "confirm", expected: targetOf(proposal, records) }]
    : [])
}

export function targetOf(proposal: ChatAction, records: Record<string, ChatActionTarget>) {
  if (!("id" in proposal.argumentos)) return
  const record = records[proposal.argumentos.id]
  if (!record) return
  if (proposal.tipo.startsWith("tarefa.")) return "label" in record ? record : undefined
  const type = proposal.tipo.startsWith("agua.") ? "water.logged" : "nutrition.meal.logged"
  return "type" in record && record.type === type ? record : undefined
}

export function actionPreview(proposal: ChatAction, target?: ChatActionTarget) {
  const fields: { label: string; before?: string; after: string }[] = []
  const args = proposal.argumentos
  const add = (label: string, before: unknown, after: unknown) => {
    const format = (value: unknown) => typeof value === "string" && value ? value : "Sem valor"
    if (before !== after) fields.push({ label, before: target ? format(before) : undefined, after: format(after) })
  }
  if (proposal.tipo === "tarefa.criar" || proposal.tipo === "tarefa.editar") {
    const before = target && "label" in target ? target : undefined
    const args = proposal.argumentos
    if (args.label !== undefined) add("Tarefa", before?.label, args.label)
    if (args.due_date !== undefined) add("Data", before?.due_date, args.due_date)
    if (args.due_time !== undefined) add("Horário", before?.due_time?.slice(0, 5) ?? null, args.due_time)
    if (args.category !== undefined) add("Categoria", before?.category, args.category)
  } else if (proposal.tipo === "tarefa.concluir") {
    add("Situação", target && "done" in target && target.done ? "Concluída" : "Pendente", "Concluída")
  } else if ("amount" in args) {
    const oldAmount = target && "payload" in target ? target.payload.amount : undefined
    add("Copos de 250 ml", typeof oldAmount === "number" ? String(oldAmount) : undefined, String(args.amount))
  } else if ("status" in args) {
    const oldStatus = target && "payload" in target ? target.payload.status : undefined
    const before = typeof oldStatus === "string" && Object.hasOwn(mealStatus, oldStatus)
      ? mealStatus[oldStatus as keyof typeof mealStatus] : undefined
    add("Situação", before, mealStatus[args.status])
  }
  return fields
}

export function targetLabel(target: ChatActionTarget) {
  if ("label" in target) return target.label + " · " + target.due_date
  const day = activityDay(target.payload.day, target.created_at)
  if (target.type === "water.logged") return String(target.payload.amount) + " copo(s) de 250 ml · " + day
  return (typeof target.payload.mealName === "string" ? target.payload.mealName : "Refeição") + " · " + day
}

export function feedbackFor(message: Message, action: ChatAction, index: number): ChatActionFeedback | undefined {
  if (!message.action_response_id || !action.feedback || action.feedbackEnviado) return
  return {
    resposta_id: message.action_response_id, indice: action.indice ?? index,
    tipo: action.tipo, decisao: action.feedback,
  }
}

// Shared by single-card and batch confirmations. The lock covers the second
// confirmation dialog as well as the write, including rapid taps before render.
export function createChatActionDecision() {
  let running = false
  return async (
    requests: ChatActionRequest[],
    confirmDeletion: (count: number) => Promise<boolean>,
    commit: (request: ChatActionRequest, destructiveConfirmed: boolean) => Promise<void>,
    onError?: (request: ChatActionRequest, cause: unknown) => void,
  ) => {
    if (running || !requests.length) return
    running = true
    try {
      const deletions = requests.filter(item => item.decision === "confirm" && isDestructive(item.proposal) && item.expected)
      if (deletions.length && !await confirmDeletion(deletions.length)) return
      let failure: unknown
      for (const request of requests) {
        try {
          const proposal = parseChatAction(request.proposal)
          if (!proposal) throw new Error("Revise os dados da ação antes de confirmar.")
          if (request.decision === "confirm" && "id" in proposal.argumentos && !request.expected)
            throw new Error(targetError)
          await commit({ ...request, proposal }, deletions.includes(request))
        } catch (cause) {
          onError?.(request, cause)
          failure ??= cause
        }
      }
      if (failure) throw failure
    } finally {
      running = false
    }
  }
}
