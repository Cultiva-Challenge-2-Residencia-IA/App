import { describe, expect, it } from "vitest"
import { atualizarConsentimento, lerConsentimentos } from "./consentimentos"
import { CONTEXTO_MAX_ITENS, CONTEXTO_MAX_TEXTO, montarContextoIA } from "./contexto-ia"

const checkinBase = {
  id: "ck1",
  activity: "caminhada",
  food: "arroz e feijão",
  water: 1500,
  mood: 4,
  energy: 3,
  stress: 2,
  priority: "dormir cedo",
  note: "",
  created_at: "2026-12-08T10:00:00Z",
}

describe("montarContextoIA (#8)", () => {
  it("nunca inclui área sem consentimento", () => {
    let consentimentos = lerConsentimentos({})
    consentimentos = atualizarConsentimento(consentimentos, "nutricao", true)

    const ctx = montarContextoIA({
      consentimentos,
      checkin: checkinBase,
      values: {
        nutrition_plan: {
          id: "p1", name: "Plano", notes: "",
          meals: [{ id: "m1", name: "Jantar", time: "20:00", notes: "", foods: [{ name: "Sopa", portion: "1 prato", alternatives: "" }] }],
        },
        physical_workouts: { active: "w1", workouts: [{ id: "w1", name: "Força A" }] },
      },
      events: [
        { id: "e1", type: "study.subject.created", payload: { subject: "Cálculo" }, created_at: "2026-12-08T08:00:00Z" },
      ],
      tasks: [{ id: "t1", label: "Lista 1", category: "Estudos", due_date: "2026-12-09", due_time: null, done: false, created_at: "2026-12-08T00:00:00Z" }],
      today: "2026-12-08",
      tomPreferido: "Objetivo",
    })

    expect(ctx?.nutricao?.refeicoes).toEqual([{ id: "m1", nome: "Jantar" }])
    expect(ctx?.checkin).toBeUndefined()
    expect(ctx?.treino).toBeUndefined()
    expect(ctx?.estudos).toBeUndefined()
    expect(ctx?.tom).toBe("direto")
    expect(ctx?.data_local).toBe("2026-12-08")
  })

  it("respeita os limites de tamanho da API (200 chars e 20 itens)", () => {
    let consentimentos = lerConsentimentos({})
    consentimentos = atualizarConsentimento(consentimentos, "checkin", true)
    consentimentos = atualizarConsentimento(consentimentos, "estudos", true)

    const muitasTarefas = Array.from({ length: 30 }, (_, i) => ({
      id: `t${i}`,
      label: `Tarefa ${i} ` + "x".repeat(250),
      category: "Estudos",
      due_date: "2026-12-09",
      due_time: null,
      done: false,
      created_at: "2026-12-08T00:00:00Z",
    }))

    const ctx = montarContextoIA({
      consentimentos,
      checkin: { ...checkinBase, priority: "p".repeat(260) },
      values: {},
      events: [],
      tasks: muitasTarefas,
      today: "2026-12-08",
    })

    expect(ctx?.checkin?.prioridade?.length).toBe(CONTEXTO_MAX_TEXTO)
    expect(ctx?.estudos?.tarefas_proximas.length).toBe(CONTEXTO_MAX_ITENS)
    expect(ctx?.estudos?.tarefas_proximas[0].length).toBeLessThanOrEqual(CONTEXTO_MAX_TEXTO)
  })
})
