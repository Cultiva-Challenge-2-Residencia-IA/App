import type { CheckIn, Event, Task } from "./backend"
import type { ConsentimentosIA } from "./consentimentos"
import { hydrationOn } from "./hydration"
import { activityDay } from "./local-date"
import { latestMealLogs, mealStatus, readPlan } from "./nutrition-data"

export const CONTEXTO_MAX_TEXTO = 200
export const CONTEXTO_MAX_ITENS = 20

export type ContextoDoAppIA = {
  checkin?: {
    humor?: string
    energia?: string
    estresse?: string
    agua?: string
    atividade?: string
    prioridade?: string
  }
  nutricao?: {
    refeicoes: { id: string; nome: string }[]
    registros: string[]
  }
  treino?: {
    treino_ativo?: string
    progresso?: string
  }
  estudos?: {
    materias: string[]
    tarefas_proximas: string[]
  }
  data_local?: string
  tom?: "acolhedor" | "direto"
}

export type EntradaContextoIA = {
  consentimentos: ConsentimentosIA
  checkins: CheckIn[]
  values: Record<string, unknown>
  events: Event[]
  tasks: Task[]
  today: string
  tomPreferido?: string
}

function cortar(valor: unknown, max = CONTEXTO_MAX_TEXTO): string | undefined {
  if (valor === null || valor === undefined) return undefined
  const texto = String(valor).trim()
  return texto ? texto.slice(0, max) : undefined
}

function cortarLista(itens: string[], maxItens = CONTEXTO_MAX_ITENS): string[] {
  const saida: string[] = []
  for (const item of itens) {
    const limpo = cortar(item)
    if (limpo && !saida.includes(limpo)) {
      saida.push(limpo)
      if (saida.length >= maxItens) break
    }
  }
  return saida
}

export function mapearTom(tomPreferido?: string): "acolhedor" | "direto" | undefined {
  if (tomPreferido === "Objetivo") return "direto"
  if (tomPreferido === "Acolhedor e direto") return "acolhedor"
  return undefined
}

export function montarContextoIA(entrada: EntradaContextoIA): ContextoDoAppIA | undefined {
  const { consentimentos, checkins, values, events, tasks, today, tomPreferido } = entrada
  const contexto: ContextoDoAppIA = {}
  let temBloco = false

  if (consentimentos.checkin.aceito) {
    // Só o dia de hoje: um check-in antigo não descreve como a pessoa está agora.
    const checkin = checkins.find(item => activityDay(item.activity_date, item.created_at) === today)
    const copos = hydrationOn(today, checkins, events).cups
    const bloco: NonNullable<ContextoDoAppIA["checkin"]> = {}
    if (copos > 0) bloco.agua = cortar(`${copos} copos`)
    if (checkin) {
      if (Number.isFinite(checkin.mood)) bloco.humor = cortar(`${checkin.mood}/5`)
      if (Number.isFinite(checkin.energy)) bloco.energia = cortar(`${checkin.energy}/5`)
      if (Number.isFinite(checkin.stress)) bloco.estresse = cortar(`${checkin.stress}/5`)
      const atividade = cortar(checkin.activity)
      const prioridade = cortar(checkin.priority)
      if (atividade) bloco.atividade = atividade
      if (prioridade) bloco.prioridade = prioridade
    }
    if (Object.keys(bloco).length) {
      contexto.checkin = bloco
      temBloco = true
    }
  }

  if (consentimentos.nutricao.aceito) {
    const plano = readPlan(values.nutrition_plan)
    const refeicoes = (plano?.meals ?? [])
      .slice(0, CONTEXTO_MAX_ITENS)
      .map(meal => ({ id: cortar(meal.id) ?? "", nome: cortar(meal.name) ?? "" }))
      .filter(meal => meal.id && meal.nome)
    const registros = cortarLista(latestMealLogs(events)
      .filter(log => log.day === today)
      .map(log => `${log.mealName}: ${mealStatus[log.status] ?? log.status}`))
    if (refeicoes.length || registros.length) {
      contexto.nutricao = { refeicoes, registros }
      temBloco = true
    }
  }

  if (consentimentos.saude_fisica.aceito) {
    const stored = values.physical_workouts as
      | { active?: string; workouts?: { id: string; name: string }[] }
      | undefined
    const workouts = Array.isArray(stored?.workouts) ? stored.workouts : []
    const active = workouts.find(workout => workout.id === stored?.active)
    const progress = events.find(event =>
      event.type === "workout.progress" && event.payload.day === today &&
      (!active || event.payload.workoutId === active.id))
    const name = cortar(active?.name ?? progress?.payload.workoutName)
    const completed = Array.isArray(progress?.payload.completed) ? progress.payload.completed.length : undefined
    const total = typeof progress?.payload.total === "number" ? progress.payload.total : undefined
    const progresso = completed !== undefined && total !== undefined
      ? cortar(`${completed}/${total} concluídos`)
      : undefined
    if (name || progresso) {
      contexto.treino = {
        ...(name ? { treino_ativo: name } : {}),
        ...(progresso ? { progresso } : {}),
      }
      temBloco = true
    }
  }

  if (consentimentos.estudos.aceito) {
    const materias = cortarLista(events
      .filter(event => ["study.subject.created", "flashcard.created", "study.focus.completed"].includes(event.type))
      .map(event => String(event.payload.topic ?? "").trim())
      .filter(Boolean))
    const tarefas = cortarLista(tasks
      .filter(task => !task.done && task.due_date >= today && task.category === "Estudos")
      .map(task => `${task.label} (${task.due_date})`))
    if (materias.length || tarefas.length) {
      contexto.estudos = { materias, tarefas_proximas: tarefas }
      temBloco = true
    }
  }

  const tom = mapearTom(tomPreferido)
  if (tom) contexto.tom = tom
  const data = cortar(today)
  if (data && (temBloco || tom)) contexto.data_local = data

  return temBloco || tom ? contexto : undefined
}
