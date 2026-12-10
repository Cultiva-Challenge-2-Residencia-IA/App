import { validDay, validOptionalTime } from "./local-date"

type Decisao = "processando" | "confirmada" | "ignorada"
type MealActionStatus = "completed" | "partial" | "substituted" | "skipped"
type Base = { texto: string; decisao?: Decisao; operationId?: string }

function isDecisao(value: unknown): value is Decisao {
  return value === "processando" || value === "confirmada" || value === "ignorada"
}

function isMealStatus(value: unknown): value is MealActionStatus {
  return value === "completed" || value === "partial" || value === "substituted" || value === "skipped"
}

export type ChatAction =
  | (Base & {
      tipo: "tarefa.criar"
      argumentos: { label: string; due_date: string; due_time?: string; category: string }
    })
  | (Base & { tipo: "agua.registrar"; argumentos: { amount: number } })
  | (Base & {
      tipo: "refeicao.registrar"
      argumentos: { mealId: string; status: MealActionStatus }
    })

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {}
}

function parseAction(value: unknown): ChatAction | undefined {
  const raw = object(value)
  const args = object(raw.argumentos)
  const texto = typeof raw.texto === "string" ? raw.texto.trim().slice(0, 500) : ""
  const decisao = isDecisao(raw.decisao) ? raw.decisao : undefined
  const operationId = typeof raw.operationId === "string" && raw.operationId.length <= 100
    ? raw.operationId
    : undefined
  if (!texto) return

  if (raw.tipo === "tarefa.criar") {
    const label = typeof args.label === "string" ? args.label.trim() : ""
    const due_date = typeof args.due_date === "string" ? args.due_date : ""
    const due_time = typeof args.due_time === "string" ? args.due_time : ""
    const category = typeof args.category === "string" ? args.category.trim() : ""
    if (!label || label.length > 200 || !validDay(due_date) || !validOptionalTime(due_time) ||
      !category || category.length > 80) return
    return {
      tipo: raw.tipo,
      texto,
      argumentos: { label, due_date, ...(due_time ? { due_time } : {}), category },
      ...(decisao ? { decisao } : {}),
      ...(operationId ? { operationId } : {}),
    }
  }

  if (raw.tipo === "agua.registrar") {
    const amount = args.amount
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 10) return
    return {
      tipo: raw.tipo,
      texto,
      argumentos: { amount },
      ...(decisao ? { decisao } : {}),
      ...(operationId ? { operationId } : {}),
    }
  }

  if (raw.tipo === "refeicao.registrar") {
    const mealId = typeof args.mealId === "string" ? args.mealId.trim() : ""
    const status = args.status
    if (!mealId || mealId.length > 100 || !isMealStatus(status)) return
    return {
      tipo: raw.tipo,
      texto,
      argumentos: { mealId, status },
      ...(decisao ? { decisao } : {}),
      ...(operationId ? { operationId } : {}),
    }
  }
}

export function parseChatActions(value: unknown): ChatAction[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 10).flatMap(item => {
    const action = parseAction(item)
    return action ? [action] : []
  })
}
