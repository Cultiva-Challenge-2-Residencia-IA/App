import type { CheckIn, Event, Task } from "./backend"
import type { ConsentimentosIA } from "./consentimentos"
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
  checkin?: CheckIn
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
  const { consentimentos, checkin, values, events, tasks, today, tomPreferido } = entrada
  const contexto: ContextoDoAppIA = {}
  let temBloco = false

  if (consentimentos.checkin.aceito && checkin) {
    const blocoCheckin: NonNullable<ContextoDoAppIA["checkin"]> = {}
    if (Number.isFinite(checkin.mood)) blocoCheckin.humor = cortar(`${checkin.mood}/5`)
    if (Number.isFinite(checkin.energy)) blocoCheckin.energia = cortar(`${checkin.energy}/5`)
    if (Number.isFinite(checkin.stress)) blocoCheckin.estresse = cortar(`${checkin.stress}/5`)
    if (Number.isFinite(checkin.water) && checkin.water > 0) blocoCheckin.agua = cortar(`${checkin.water} ml`)
    const ativ = cortar(checkin.activity)
    if (ativ) blocoCheckin.atividade = ativ
    const prio = cortar(checkin.priority)
    if (prio) blocoCheckin.prioridade = prio
    if (Object.keys(blocoCheckin).length > 0) {
      contexto.checkin = blocoCheckin
      temBloco = true
    }
  }

  if (consentimentos.nutricao.aceito) {
    const plano = readPlan(values.nutrition_plan)
    const refeicoes = (plano?.meals ?? [])
      .slice(0, CONTEXTO_MAX_ITENS)
      .map(m => ({ id: cortar(m.id) ?? "m", nome: cortar(m.name) ?? "Refeição" }))
      .filter(m => m.id && m.nome)
    const logsHoje = Array.from(latestMealLogs(events).values())
      .filter(log => log.day === today)
      .map(log => `${log.mealName}: ${mealStatus[log.status] ?? log.status}`)
    const registros = cortarLista(logsHoje)
    if (refeicoes.length > 0 || registros.length > 0) {
      contexto.nutricao = { refeicoes, registros }
      temBloco = true
    }
  }

  if (consentimentos.saude_fisica.aceito) {
    const stored = values.physical_workouts as
      | { active?: string; workouts?: { id: string; name: string; exercises?: unknown[] }[] }
      | undefined
    const workouts = Array.isArray(stored?.workouts) ? stored.workouts : []
    const ativo = workouts.find(w => w.id === stored?.active)
    const eventoProgresso = events.find(
      e => e.type === "workout.progress" && e.payload?.day === today &&
        (!ativo || e.payload?.workoutId === ativo.id),
    )
    const nomeTreino = cortar(ativo?.name ?? eventoProgresso?.payload?.workoutName)
    let progresso: string | undefined
    if (eventoProgresso && Array.isArray(eventoProgresso.payload?.completed) &&
      typeof eventoProgresso.payload?.total === "number") {
      progresso = cortar(`${eventoProgresso.payload.completed.length}/${eventoProgresso.payload.total} concluídos`)
    }
    if (nomeTreino || progresso) {
      contexto.treino = {
        ...(nomeTreino ? { treino_ativo: nomeTreino } : {}),
        ...(progresso ? { progresso } : {}),
      }
      temBloco = true
    }
  }

  if (consentimentos.estudos.aceito) {
    const materias = cortarLista(
      events
        .filter(e => ["study.subject.created", "flashcard.created", "study.focus.completed"].includes(e.type))
        .map(e => String(e.payload?.subject ?? "").trim())
        .filter(Boolean),
    )
    const tarefasProximas = cortarLista(
      tasks
        .filter(t => !t.done && t.due_date >= today)
        .map(t => `${t.label} (${t.due_date})`),
    )
    if (materias.length > 0 || tarefasProximas.length > 0) {
      contexto.estudos = { materias, tarefas_proximas: tarefasProximas }
      temBloco = true
    }
  }

  const tom = mapearTom(tomPreferido)
  if (tom) contexto.tom = tom
  const dataLimpa = cortar(today)
  if (dataLimpa && (temBloco || tom)) contexto.data_local = dataLimpa

  return temBloco || tom ? contexto : undefined
}
