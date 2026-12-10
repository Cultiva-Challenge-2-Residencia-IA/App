import { validDay, validOptionalTime } from "./local-date"
import type { DecisaoChat } from "./chat-action-contract"

type Decisao = "processando" | "confirmada" | "ignorada" | "desfeita"
export type MealActionStatus = "completed" | "partial" | "substituted" | "skipped"
type Base = {
  texto: string
  decisao?: Decisao
  operationId?: string
  indice?: number
  feedback?: DecisaoChat
  feedbackEnviado?: boolean
}
export type TaskFields = { label: string; due_date: string; due_time?: string | null; category: string }
export const chatRetryWindowMs = 30_000

export const chatActionTitles = {
  "tarefa.criar": "Criar tarefa",
  "tarefa.editar": "Editar tarefa",
  "tarefa.concluir": "Concluir tarefa",
  "tarefa.remover": "Excluir tarefa",
  "agua.registrar": "Registrar água",
  "agua.ajustar": "Ajustar água registrada",
  "agua.remover": "Excluir registro de água",
  "refeicao.registrar": "Registrar refeição",
  "refeicao.atualizar": "Atualizar refeição",
  "refeicao.remover": "Excluir registro de refeição",
} as const

type Proposal =
  | { tipo: "tarefa.criar"; argumentos: TaskFields }
  | { tipo: "tarefa.editar"; argumentos: { id: string } & Partial<TaskFields> }
  | { tipo: "tarefa.concluir" | "tarefa.remover" | "agua.remover" | "refeicao.remover"; argumentos: { id: string } }
  | { tipo: "agua.registrar"; argumentos: { amount: number } }
  | { tipo: "agua.ajustar"; argumentos: { id: string; amount: number } }
  | { tipo: "refeicao.registrar"; argumentos: { mealId: string; status: MealActionStatus } }
  | { tipo: "refeicao.atualizar"; argumentos: { id: string; status: MealActionStatus } }

export type ChatAction = Base & Proposal

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function text(value: unknown, max: number) {
  return typeof value === "string" && value.trim() && value.trim().length <= max ? value.trim() : undefined
}

export function validRecordId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
}

function mealStatus(value: unknown): value is MealActionStatus {
  return value === "completed" || value === "partial" || value === "substituted" || value === "skipped"
}

function taskFields(args: Record<string, unknown>): Partial<TaskFields> | undefined {
  const label = text(args.label, 200)
  const category = text(args.category, 80)
  const day = typeof args.due_date === "string" && validDay(args.due_date) ? args.due_date : undefined
  const time = typeof args.due_time === "string" && validOptionalTime(args.due_time) ? args.due_time : undefined
  if (("label" in args && !label) || ("category" in args && !category) || ("due_date" in args && !day) ||
    ("due_time" in args && args.due_time !== null && time === undefined)) return

  return {
    ...(label ? { label } : {}),
    ...(day ? { due_date: day } : {}),
    ...(time ? { due_time: time } : "due_time" in args ? { due_time: null } : {}),
    ...(category ? { category } : {}),
  }
}

function parseProposal(tipo: unknown, args: Record<string, unknown>): Proposal | undefined {
  const id = validRecordId(args.id) ? args.id.toLowerCase() : undefined
  switch (tipo) {
    case "tarefa.criar": {
      const fields = taskFields(args)
      if (fields?.label && fields.due_date && fields.category)
        return { tipo, argumentos: { ...fields, label: fields.label, due_date: fields.due_date, category: fields.category } }
      return
    }
    case "tarefa.editar": {
      const fields = taskFields(args)
      if (id && fields && Object.keys(fields).length) return { tipo, argumentos: { id, ...fields } }
      return
    }
    case "tarefa.concluir":
    case "tarefa.remover":
    case "agua.remover":
    case "refeicao.remover":
      if (id) return { tipo, argumentos: { id } }
      return
    case "agua.registrar":
    case "agua.ajustar": {
      const amount = args.amount
      if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 10) return
      if (tipo === "agua.registrar") return { tipo, argumentos: { amount } }
      if (id) return { tipo, argumentos: { id, amount } }
      return
    }
    case "refeicao.registrar": {
      const mealId = text(args.mealId, 100)
      if (mealId && mealStatus(args.status)) return { tipo, argumentos: { mealId, status: args.status } }
      return
    }
    case "refeicao.atualizar":
      if (id && mealStatus(args.status)) return { tipo, argumentos: { id, status: args.status } }
  }
}

export function parseChatAction(value: unknown, freshIndex?: number): ChatAction | undefined {
  const raw = object(value)
  const proposal = parseProposal(raw.tipo, object(raw.argumentos))
  if (!proposal) return
  const action: ChatAction = { ...proposal, texto: chatActionTitles[proposal.tipo] }
  if (freshIndex !== undefined) return { ...action, indice: freshIndex }

  const { decisao, indice, feedback } = raw
  if (decisao === "processando" || decisao === "confirmada" || decisao === "ignorada" || decisao === "desfeita")
    action.decisao = decisao
  if (typeof raw.operationId === "string" && raw.operationId.length <= 100) action.operationId = raw.operationId
  if (typeof indice === "number" && Number.isInteger(indice) && indice >= 0 && indice < 10) action.indice = indice
  if (feedback === "aceitou" || feedback === "editou" || feedback === "ignorou") action.feedback = feedback
  if (raw.feedbackEnviado === true) action.feedbackEnviado = true
  return action
}

export function parseChatActions(value: unknown, fresh = false): ChatAction[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.slice(0, 10).flatMap((item, index) => {
    const action = parseChatAction(item, fresh ? index : undefined)
    if (!action) return []
    const key = action.tipo + JSON.stringify(action.argumentos)
    if (fresh && seen.has(key)) return []
    seen.add(key)
    return [action]
  })
}

export function isPending(action: ChatAction) {
  return !action.decisao || action.decisao === "processando"
}

export function parseNewChatActions(value: unknown, activeMealIds: Iterable<string> = []) {
  const meals = new Set(activeMealIds)
  return parseChatActions(value, true)
    .filter(proposal => proposal.tipo !== "refeicao.registrar" || meals.has(proposal.argumentos.mealId))
}

export function isDestructive(action: ChatAction) {
  return action.tipo.endsWith(".remover")
}
