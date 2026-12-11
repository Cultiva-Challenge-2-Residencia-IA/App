import type { CheckIn, Event, Task } from "./backend"
import type { ConsentimentosIA } from "./consentimentos"
import { latestMealLogs, mealStatus, readPlan } from "./nutrition-data"
import type { ItemContextoChat } from "./chat-action-contract"
import { activityDay, stepDay, validDay } from "./local-date"
import { hydrationOn } from "./hydration"

export const CONTEXTO_MAX_TEXTO = 200
export const CONTEXTO_MAX_ITENS = 20
export const CONTEXTO_MAX_AGENDA = 60
export const DIAS_DA_AGENDA = 30

export type ContextoDoAppIA = {
  checkin?: {
    humor?: string
    energia?: string
    estresse?: string
    agua?: string
    atividade?: string
    prioridade?: string
    agenda?: string[]
    agenda_mes?: string[]
  }
  nutricao?: {
    refeicoes: { id: string; nome: string }[]
    registros: string[]
    registros_itens?: ItemContextoChat[]
    agua_itens?: ItemContextoChat[]
    agua_hoje?: string
    tarefas_itens?: ItemContextoChat[]
  }
  treino?: {
    treino_ativo?: string
    progresso?: string
    tarefas_itens?: ItemContextoChat[]
  }
  estudos?: {
    materias: string[]
    tarefas_proximas: string[]
    materias_itens?: ItemContextoChat[]
    tarefas_itens?: ItemContextoChat[]
    minutos_foco?: number
  }
  data_local?: string
  hora_local?: string
  tom?: "acolhedor" | "direto"
}

export type EntradaContextoIA = {
  consentimentos: ConsentimentosIA
  checkin?: CheckIn
  checkins?: CheckIn[]
  values: Record<string, unknown>
  events: Event[]
  tasks: Task[]
  today: string
  /** Hora local do aparelho (HH:MM); sem ela, a API não sabe o que já passou hoje. */
  agora?: Date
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

function itemContexto(id: string, texto: string, data: string): ItemContextoChat[] {
  const limpo = cortar(texto)
  return limpo && id.length > 0 && id.length <= CONTEXTO_MAX_TEXTO && validDay(data)
    ? [{ id, texto: limpo, data }]
    : []
}

export function mapearTom(tomPreferido?: string): "acolhedor" | "direto" | undefined {
  if (tomPreferido === "Objetivo") return "direto"
  if (tomPreferido === "Acolhedor e direto") return "acolhedor"
  return undefined
}

export function montarContextoIA(entrada: EntradaContextoIA): ContextoDoAppIA | undefined {
  const { consentimentos, values, events, tasks, today, tomPreferido } = entrada
  const checkins = entrada.checkins ?? (entrada.checkin ? [entrada.checkin] : [])
  const contexto: ContextoDoAppIA = {}
  let temBloco = false
  const tarefasItens = (categories: string[]) => tasks
    .filter(task => !task.done && task.due_date >= today && categories.includes(task.category))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .flatMap(task => itemContexto(task.id, task.label, task.due_date))
    .slice(0, CONTEXTO_MAX_ITENS)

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
    // Compromissos de hoje da Agenda (tarefas com data de hoje), no consentimento do check-in.
    const agenda = cortarLista(tasks
      .filter(task => !task.done && task.due_date === today)
      .sort((a, b) => (a.due_time ?? "99:99").localeCompare(b.due_time ?? "99:99"))
      .map(task => task.due_time ? `${task.due_time.slice(0, 5)} ${task.label}` : task.label))
    if (agenda.length) bloco.agenda = agenda
    // Planejamento: compromissos de amanhã até 30 dias à frente, no mesmo consentimento do check-in.
    const limite = stepDay(today, DIAS_DA_AGENDA)
    const agendaMes = cortarLista(tasks
      .filter(task => !task.done && task.due_date > today && task.due_date <= limite)
      .sort((a, b) => a.due_date.localeCompare(b.due_date) || (a.due_time ?? "99:99").localeCompare(b.due_time ?? "99:99"))
      .map(task => [task.due_date, task.due_time?.slice(0, 5), task.label].filter(Boolean).join(" ")),
      CONTEXTO_MAX_AGENDA)
    if (agendaMes.length) bloco.agenda_mes = agendaMes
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
    const registrosItens = latestMealLogs(events).filter(log => log.day === today)
      .flatMap(log => itemContexto(log.id, `${log.mealName}: ${mealStatus[log.status]}`, log.day))
      .slice(0, CONTEXTO_MAX_ITENS)
    const agua = hydrationOn(today, consentimentos.checkin.aceito ? checkins : [], events)
    const aguaItens = agua.additions
      .flatMap(event => itemContexto(event.id, `${event.payload.amount} copo(s) de 250 ml`, today))
      .slice(0, CONTEXTO_MAX_ITENS)
    const tarefas = tarefasItens(["Nutrição"])
    contexto.nutricao = {
      refeicoes, registros: cortarLista(registrosItens.map(item => item.texto)),
      registros_itens: registrosItens, agua_itens: aguaItens, agua_hoje: `${agua.cups} copo(s) de 250 ml`,
      tarefas_itens: tarefas,
    }
    temBloco = true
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
    const tarefas = tarefasItens(["Saúde física", "Saúde Física", "Atividades"])
    if (name || progresso || tarefas.length) {
      contexto.treino = {
        ...(name ? { treino_ativo: name } : {}),
        ...(progresso ? { progresso } : {}),
        tarefas_itens: tarefas,
      }
      temBloco = true
    }
  }

  if (consentimentos.estudos.aceito) {
    const assuntos = events.filter(event =>
      ["study.subject.created", "flashcard.created", "study.focus.completed"].includes(event.type))
    const materias = cortarLista(assuntos.map(event => String(event.payload.topic ?? "").trim()))
    const materiasItens = assuntos.filter(event => event.type === "study.subject.created")
      .flatMap(event => itemContexto(event.id, String(event.payload.topic ?? ""), activityDay(undefined, event.created_at)))
      .slice(0, CONTEXTO_MAX_ITENS)
    const tarefas = cortarLista(tasks
      .filter(task => !task.done && task.due_date >= today && task.category === "Estudos")
      .map(task => `${task.label} (${task.due_date})`))
    const focusFrom = stepDay(today, -6)
    const focusSeconds = events.reduce((total, event) => {
      const day = activityDay(event.payload.day, event.created_at)
      const seconds = event.payload.seconds
      return event.type === "study.focus.completed" && day >= focusFrom && day <= today &&
        typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? total + seconds : total
    }, 0)
    const minutos = Math.floor(focusSeconds / 60)
    if (materias.length || tarefas.length || minutos) {
      contexto.estudos = { materias, tarefas_proximas: tarefas,
        materias_itens: materiasItens, tarefas_itens: tarefasItens(["Estudos"]),
        ...(minutos ? { minutos_foco: minutos } : {}) }
      temBloco = true
    }
  }

  const tom = mapearTom(tomPreferido)
  if (tom) contexto.tom = tom
  const data = cortar(today)
  if (data && (temBloco || tom)) {
    contexto.data_local = data
    const agora = entrada.agora ?? new Date()
    contexto.hora_local = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`
  }

  return temBloco || tom ? contexto : undefined
}
