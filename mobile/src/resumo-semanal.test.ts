import { describe, expect, it } from "vitest"
import { atualizarConsentimento, lerConsentimentos } from "./consentimentos"
import { lerResumoSemanal, montarResumoSemanal, rascunhoSemanal } from "./resumo-semanal"
import type { CheckIn, Event, Task } from "./backend"

const now = "2026-12-14"
const checkin: CheckIn = {
  id: "checkin", activity: "", food: "", water: 3, mood: 4, energy: 3, stress: 2,
  priority: "texto privado", note: "nota privada", activity_date: "2026-12-13", water_mode: "additional",
  created_at: "2026-12-13T12:00:00Z",
}
const task: Task = { id: "task", label: "título privado", category: "Estudos", due_date: "2026-12-12",
  due_time: null, done: true, created_at: "2026-12-10T12:00:00Z" }
const event = (id: string, type: string, payload: Event["payload"], created_at = "2026-12-13T12:00:00Z"): Event =>
  ({ id, type, payload, created_at })
const events = [
  event("study", "study.focus.completed", { seconds: 150, topic: "matéria privada" }),
  event("done", "task.completed", { taskId: task.id, label: task.label }),
  event("water", "water.logged", { amount: 2, day: "2026-12-13" }),
  event("today", "water.logged", { amount: 9, day: now }),
  event("old", "study.focus.completed", { seconds: 1800 }, "2026-12-06T12:00:00Z"),
  event("workout", "workout.progress", { workoutId: "treino", day: "2026-12-13", completed: ["1"], total: 1 }),
  event("workout-before", "workout.progress", { workoutId: "treino", day: "2026-12-13", completed: [], total: 1 }, "2026-12-13T11:00:00Z"),
]

describe("resumo dos sete dias encerrados", () => {
  it("envia só os agregados das áreas consentidas, sem texto ou identificadores de registros", () => {
    const consent = atualizarConsentimento(lerConsentimentos({}), "estudos", true)
    expect(montarResumoSemanal(now, consent, [checkin], events, [task], 8)).toEqual({
      periodo: { inicio: "2026-12-07", fim: "2026-12-13" },
      areas: { estudos: { minutos_foco: 2, tarefas_concluidas: 1 } },
    })
  })

  it("não soma água de um check-in sem consentimento e exclui registros de hoje", () => {
    const consent = atualizarConsentimento(lerConsentimentos({}), "nutricao", true)
    const result = montarResumoSemanal(now, consent, [checkin], events, [task], 8)
    expect(result?.areas.nutricao?.agua).toHaveLength(7)
    expect(result?.areas.nutricao?.agua.at(-1)).toEqual({ data: "2026-12-13", copos: 2, meta_copos: 8 })
    expect(montarResumoSemanal(now, lerConsentimentos({}), [checkin], events, [task], 8)).toBeUndefined()
  })

  it("conta a versão mais recente do progresso de cada treino", () => {
    const consent = atualizarConsentimento(lerConsentimentos({}), "saude_fisica", true)
    expect(montarResumoSemanal(now, consent, [], events, [], undefined)?.areas.saude_fisica?.treinos_concluidos).toBe(1)
  })

  it("recusa resumo vazio, mostra até três sugestões e prepara apenas rascunhos", () => {
    expect(lerResumoSemanal({ texto: " " }, [])).toBeUndefined()
    const result = lerResumoSemanal({ texto: "Semana", por_area: { estudos: "Foco", nutricao: "Privado" },
      sugestoes: Array.from({ length: 5 }, (_, index) => ({ titulo: "Sugestão " + index, data: "2026-12-01" })) }, ["estudos"])
    expect(result?.por_area).toEqual({ estudos: "Foco" })
    expect(result?.sugestoes).toHaveLength(3)
    expect(rascunhoSemanal(result!.sugestoes[0], now)).toEqual({ label: "Sugestão 0", day: now, time: "", category: "Pessoal" })
  })
})
