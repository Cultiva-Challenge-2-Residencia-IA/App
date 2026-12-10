import type { CheckIn, Event, Task } from "./backend"
import type { ConsentimentosIA } from "./consentimentos"
import { hydrationOn, waterGoal } from "./hydration"
import { activityDay, stepDay, validDay, validOptionalTime } from "./local-date"
import { latestMealLogs } from "./nutrition-data"
import type { TaskDraft } from "./agenda-suggestions"

export const areasResumo = {
  checkin: "Check-ins",
  nutricao: "Nutrição",
  saude_fisica: "Saúde Física",
  estudos: "Estudos",
}
type Area = keyof typeof areasResumo
export type ResumoSemanal = {
  texto: string
  por_area: Partial<Record<Area, string>>
  sugestoes: { titulo: string; descricao?: string; data?: string; horario?: string; categoria?: string }[]
}

export function periodoSemanal(hoje: string) {
  return { inicio: stepDay(hoje, -7), fim: stepDay(hoje, -1) }
}

export function montarResumoSemanal(hoje: string, consentimentos: ConsentimentosIA,
  checkins: CheckIn[], eventos: Event[], tarefas: Task[], meta: unknown) {
  const periodo = periodoSemanal(hoje)
  const dentro = (day: string) => day >= periodo.inicio && day <= periodo.fim
  const checkinsSemana = consentimentos.checkin.aceito
    ? checkins.filter(item => dentro(activityDay(item.activity_date, item.created_at))) : []
  const eventosSemana = eventos.filter(item => dentro(activityDay(item.payload.day, item.created_at)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const areas = {
    checkin: undefined as undefined | { dias_registrados: number; humor_medio: number; energia_media: number; estresse_medio: number },
    nutricao: undefined as undefined | {
      agua: { data: string; copos: number; meta_copos?: number }[]
      refeicoes: { registradas: number; parciais: number; puladas: number; substituidas: number }
    },
    saude_fisica: undefined as undefined | { treinos_concluidos: number },
    estudos: undefined as undefined | { minutos_foco: number; tarefas_concluidas: number },
  }
  if (checkinsSemana.length) {
    const media = (campo: "mood" | "energy" | "stress") =>
      Math.round(checkinsSemana.reduce((soma, item) => soma + item[campo], 0) * 10 / checkinsSemana.length) / 10
    areas.checkin = {
      dias_registrados: new Set(checkinsSemana.map(item => activityDay(item.activity_date, item.created_at))).size,
      humor_medio: media("mood"), energia_media: media("energy"), estresse_medio: media("stress"),
    }
  }
  if (consentimentos.nutricao.aceito) {
    const refeicoes = latestMealLogs(eventosSemana)
    const metaCopos = waterGoal(meta)
    const agua = Array.from({ length: 7 }, (_, offset) => {
      const data = stepDay(periodo.inicio, offset)
      return { data, copos: hydrationOn(data, checkinsSemana, eventosSemana).cups, meta_copos: metaCopos }
    })
    if (refeicoes.length || agua.some(day => day.copos > 0)) areas.nutricao = {
      agua,
      refeicoes: {
        registradas: refeicoes.length,
        parciais: refeicoes.filter(log => log.status === "partial").length,
        puladas: refeicoes.filter(log => log.status === "skipped").length,
        substituidas: refeicoes.filter(log => log.status === "substituted").length,
      },
    }
  }
  if (consentimentos.saude_fisica.aceito) {
    const treinos = new Map<string, boolean>()
    for (const item of eventosSemana) {
      const { workoutId, exercise, completed, total } = item.payload
      const progresso = item.type === "workout.progress" && typeof workoutId === "string"
      const exercicio = (item.type === "exercise.completed" || item.type === "exercise.uncompleted") && typeof exercise === "string"
      if (!progresso && !exercicio) continue
      const chave = JSON.stringify([activityDay(item.payload.day, item.created_at), progresso ? workoutId : exercise])
      if (!treinos.has(chave)) treinos.set(chave, progresso
        ? Array.isArray(completed) && typeof total === "number" && total > 0 && completed.length >= total
        : item.type === "exercise.completed")
    }
    if (treinos.size) areas.saude_fisica = { treinos_concluidos: [...treinos.values()].filter(Boolean).length }
  }
  if (consentimentos.estudos.aceito) {
    const ids = new Set(tarefas.filter(task => task.category === "Estudos").map(task => task.id))
    const concluidas = new Set(eventosSemana.flatMap(item => item.type === "task.completed" &&
      typeof item.payload.taskId === "string" && ids.has(item.payload.taskId) ? [item.payload.taskId] : []))
    const segundos = eventosSemana.reduce((total, item) => {
      const value = item.payload.seconds
      return item.type === "study.focus.completed" && typeof value === "number" && Number.isFinite(value) && value > 0
        ? total + value : total
    }, 0)
    if (segundos || concluidas.size)
      areas.estudos = { minutos_foco: Math.floor(segundos / 60), tarefas_concluidas: concluidas.size }
  }
  const consented = Object.fromEntries(Object.entries(areas).filter(([, value]) => value !== undefined))
  return Object.keys(consented).length ? { periodo, areas: consented as Partial<typeof areas> } : undefined
}

function texto(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

export function lerResumoSemanal(value: unknown, areasPermitidas: readonly string[]): ResumoSemanal | undefined {
  if (!value || typeof value !== "object") return
  const result = value as { texto?: unknown; por_area?: unknown; sugestoes?: unknown }
  const corpo = texto(result.texto, 2400)
  if (!corpo) return
  const por_area: ResumoSemanal["por_area"] = {}
  if (result.por_area && typeof result.por_area === "object") {
    for (const [key, value] of Object.entries(result.por_area)) {
      const secao = texto(value, 320)
      if (secao && Object.hasOwn(areasResumo, key) && areasPermitidas.includes(key)) por_area[key as Area] = secao
    }
  }
  const sugestoes = Array.isArray(result.sugestoes) ? result.sugestoes.slice(0, 3).flatMap(item => {
    if (!item || typeof item !== "object") return []
    const titulo = texto(item.titulo, 180)
    return titulo ? [{
      titulo, descricao: texto(item.descricao, 160) || undefined,
      data: typeof item.data === "string" && validDay(item.data) ? item.data : undefined,
      horario: typeof item.horario === "string" && validOptionalTime(item.horario) ? item.horario : undefined,
      categoria: texto(item.categoria, 80) || undefined,
    }] : []
  }) : []
  return { texto: corpo, por_area, sugestoes }
}

export function rascunhoSemanal(sugestao: ResumoSemanal["sugestoes"][number], hoje: string): TaskDraft {
  return { label: sugestao.titulo, day: sugestao.data && sugestao.data >= hoje ? sugestao.data : hoje,
    time: sugestao.horario ?? "", category: sugestao.categoria ?? "Pessoal" }
}
