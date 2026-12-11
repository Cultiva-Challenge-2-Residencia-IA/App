import { describe, expect, it } from "vitest"
import { atualizarConsentimento, lerConsentimentos } from "./consentimentos"
import { CONTEXTO_MAX_AGENDA, CONTEXTO_MAX_ITENS, CONTEXTO_MAX_TEXTO, montarContextoIA } from "./contexto-ia"

const checkin = {
  id: "checkin-1",
  activity: "caminhada",
  food: "",
  water: 2,
  mood: 4,
  energy: 3,
  stress: 2,
  priority: "descansar",
  note: "",
  created_at: "2026-12-10T08:00:00Z",
}

describe("montarContextoIA", () => {
  it("omite áreas sem consentimento", () => {
    const consentimentos = atualizarConsentimento(lerConsentimentos({}), "nutricao", true)
    const contexto = montarContextoIA({
      consentimentos,
      checkins: [checkin],
      values: {
        nutrition_plan: {
          id: "plano",
          name: "Plano",
          notes: "",
          meals: [{
            id: "meal-1", name: "Jantar", time: "20:00", notes: "",
            foods: [{ name: "Sopa", portion: "1 prato", alternatives: "" }],
          }],
        },
        physical_workouts: { active: "workout-1", workouts: [{ id: "workout-1", name: "Força" }] },
      },
      events: [{
        id: "meal-log-1",
        type: "nutrition.meal.logged",
        payload: { planId: "plano", mealId: "meal-1", mealName: "Jantar", day: "2026-12-10", status: "completed" },
        created_at: "2026-12-10T08:00:00Z",
      }],
      tasks: [{
        id: "task-1",
        label: "Estudar",
        category: "Estudos",
        due_date: "2026-12-11",
        due_time: null,
        done: false,
        created_at: "2026-12-10T08:00:00Z",
      }],
      today: "2026-12-10",
      tomPreferido: "Objetivo",
    })

    expect(contexto?.nutricao?.refeicoes).toEqual([{ id: "meal-1", nome: "Jantar" }])
    expect(contexto?.nutricao?.registros).toEqual(["Jantar: Realizada"])
    expect(contexto?.nutricao?.registros_itens).toEqual([
      { id: "meal-log-1", texto: "Jantar: Realizada", data: "2026-12-10" },
    ])
    expect(contexto?.checkin).toBeUndefined()
    expect(contexto?.treino).toBeUndefined()
    expect(contexto?.estudos).toBeUndefined()
  })

  it("envia apenas tarefas de Estudos e lê o tópico da matéria", () => {
    const consentimentos = atualizarConsentimento(lerConsentimentos({}), "estudos", true)
    const contexto = montarContextoIA({
      checkins: [],
      consentimentos,
      values: {},
      events: [{
        id: "subject-1",
        type: "study.subject.created",
        payload: { topic: "Cálculo" },
        created_at: "2026-12-10T08:00:00Z",
      }],
      tasks: ["Estudos", "Pessoal", "Nutrição"].map((category, index) => ({
        id: `task-${index}`,
        label: category,
        category,
        due_date: "2026-12-11",
        due_time: null,
        done: false,
        created_at: "2026-12-10T08:00:00Z",
      })),
      today: "2026-12-10",
    })

    expect(contexto?.estudos).toEqual({
      materias: ["Cálculo"],
      tarefas_proximas: ["Estudos (2026-12-11)"],
      materias_itens: [{ id: "subject-1", texto: "Cálculo", data: "2026-12-10" }],
      tarefas_itens: [{ id: "task-0", texto: "Estudos", data: "2026-12-11" }],
    })
  })

  it("respeita os limites da API", () => {
    const consentimentos = atualizarConsentimento(lerConsentimentos({}), "checkin", true)
    const estudos = atualizarConsentimento(consentimentos, "estudos", true)
    const tarefas = Array.from({ length: 30 }, (_, index) => ({
      id: `task-${index}`,
      label: `Tarefa ${index} ${"x".repeat(220)}`,
      category: "Estudos",
      due_date: "2026-12-11",
      due_time: null,
      done: false,
      created_at: "2026-12-10T08:00:00Z",
    }))
    const contexto = montarContextoIA({
      consentimentos: estudos,
      checkins: [{ ...checkin, priority: "x".repeat(250) }],
      values: {},
      events: [],
      tasks: tarefas,
      today: "2026-12-10",
    })

    expect(contexto?.checkin?.prioridade).toHaveLength(CONTEXTO_MAX_TEXTO)
    expect(contexto?.estudos?.tarefas_proximas).toHaveLength(CONTEXTO_MAX_ITENS)
    expect(contexto?.estudos?.tarefas_proximas[0].length).toBeLessThanOrEqual(CONTEXTO_MAX_TEXTO)
    expect(contexto?.estudos?.tarefas_itens).toHaveLength(CONTEXTO_MAX_ITENS)
    expect(contexto?.estudos?.tarefas_itens?.[0].texto).toHaveLength(CONTEXTO_MAX_TEXTO)
  })

  it("envia registros de água e só soma o check-in se ele também tiver consentimento", () => {
    const nutricao = atualizarConsentimento(lerConsentimentos({}), "nutricao", true)
    const entrada = {
      checkins: [{ ...checkin, water_mode: "additional" as const, activity_date: "2026-12-10" }],
      values: {},
      events: [{
        id: "registro-agua", type: "water.logged",
        payload: { amount: 3, day: "2026-12-10" }, created_at: "2026-12-10T13:00:00Z",
      }],
      tasks: [],
      today: "2026-12-10",
    }
    const contexto = montarContextoIA({ ...entrada, consentimentos: nutricao })
    expect(contexto?.nutricao?.agua_hoje).toBe("3 copo(s) de 250 ml")
    expect(contexto?.nutricao?.agua_itens).toEqual([{ id: "registro-agua", texto: "3 copo(s) de 250 ml", data: "2026-12-10" }])
    const consentimentos = atualizarConsentimento(nutricao, "checkin", true)
    expect(montarContextoIA({ ...entrada, consentimentos })?.nutricao?.agua_hoje).toBe("5 copo(s) de 250 ml")
    expect(montarContextoIA({ ...entrada, consentimentos: lerConsentimentos({}) })).toBeUndefined()
  })

  it("soma minutos recentes de foco só com consentimento de Estudos", () => {
    const entrada = {
      values: {}, tasks: [], today: "2026-12-10",
      events: ["2026-12-09", "2026-12-01"].map(day => ({
        id: day, type: "study.focus.completed", payload: { day, seconds: 1500 }, created_at: day + "T12:00:00Z",
      })),
    }
    const consentimentos = lerConsentimentos({})
    expect(montarContextoIA({ ...entrada, consentimentos })?.estudos).toBeUndefined()
    expect(montarContextoIA({ ...entrada, consentimentos: atualizarConsentimento(consentimentos, "estudos", true) })
      ?.estudos?.minutos_foco).toBe(25)
  })
})

describe("check-in no contexto", () => {
  const consentimentos = atualizarConsentimento(lerConsentimentos({}), "checkin", true)
  const montar = (checkins: (typeof checkin)[]) => montarContextoIA({
    consentimentos, checkin: checkins[0], checkins, values: {}, events: [], tasks: [], today: "2026-12-10",
  })

  it("não envia o de outro dia", () => {
    expect(montar([{ ...checkin, created_at: "2026-12-08T12:00:00Z" }])?.checkin).toBeUndefined()
  })

  it("envia o de hoje mesmo com um antigo antes na lista", () => {
    const antigo = { ...checkin, id: "antigo", mood: 1, created_at: "2026-12-08T12:00:00Z" }
    expect(montar([antigo, checkin])?.checkin).toMatchObject({ humor: "4/5" })
  })
})

describe("check-in no contexto", () => {
  const consentimentos = atualizarConsentimento(lerConsentimentos({}), "checkin", true)
  const montar = (checkins: (typeof checkin)[]) =>
    montarContextoIA({ consentimentos, checkins, values: {}, events: [], tasks: [], today: "2026-12-10" })

  it("não envia o de outro dia", () => {
    expect(montar([{ ...checkin, created_at: "2026-12-08T12:00:00Z" }])?.checkin).toBeUndefined()
  })

  it("envia o de hoje mesmo com um antigo na lista", () => {
    const antigo = { ...checkin, id: "antigo", mood: 1, created_at: "2026-12-08T12:00:00Z" }
    expect(montar([antigo, checkin])?.checkin).toMatchObject({ humor: "4/5", agua: "2 copos" })
  })
})

describe("agenda de hoje no check-in", () => {
  const tarefa = (id: string, label: string, due_date: string, due_time: string | null, done = false) => ({
    id, label, category: "Pessoal", due_date, due_time, done, created_at: "2026-12-10T08:00:00Z",
  })

  it("envia só os compromissos pendentes de hoje, em ordem de horário, no consentimento do check-in", () => {
    const consentimentos = atualizarConsentimento(lerConsentimentos({}), "checkin", true)
    const contexto = montarContextoIA({
      consentimentos,
      checkins: [],
      values: {},
      events: [],
      tasks: [
        tarefa("t1", "Aula de inglês", "2026-12-11", "18:30:00"),
        tarefa("t2", "Reunião", "2026-12-11", "14:00"),
        tarefa("t3", "Comprar pão", "2026-12-11", null),
        tarefa("t4", "Já feito", "2026-12-11", "09:00", true),
        tarefa("t5", "Amanhã", "2026-12-12", "10:00"),
      ],
      today: "2026-12-11",
    })
    expect(contexto?.checkin?.agenda).toEqual(["14:00 Reunião", "18:30 Aula de inglês", "Comprar pão"])
  })

  it("não envia a agenda sem o consentimento do check-in", () => {
    const contexto = montarContextoIA({
      consentimentos: lerConsentimentos({}),
      checkins: [],
      values: {},
      events: [],
      tasks: [tarefa("t1", "Reunião", "2026-12-11", "14:00")],
      today: "2026-12-11",
      tomPreferido: "Objetivo",
    })
    expect(contexto?.checkin).toBeUndefined()
  })
})

describe("hora local no contexto", () => {
  it("envia a hora do aparelho junto da data, para a API não propor horário que já passou", () => {
    const contexto = montarContextoIA({
      consentimentos: lerConsentimentos({}),
      checkins: [], values: {}, events: [], tasks: [],
      today: "2026-12-11", tomPreferido: "Objetivo",
      agora: new Date(2026, 11, 11, 7, 5),
    })
    expect(contexto?.data_local).toBe("2026-12-11")
    expect(contexto?.hora_local).toBe("07:05")
  })
})

describe("agenda do mês no check-in", () => {
  const tarefa = (id: string, label: string, due_date: string, due_time: string | null, done = false) => ({
    id, label, category: "Pessoal", due_date, due_time, done, created_at: "2026-12-10T08:00:00Z",
  })

  it("envia de amanhã até 30 dias, em ordem, sem tarefa feita nem fora do prazo", () => {
    const contexto = montarContextoIA({
      consentimentos: atualizarConsentimento(lerConsentimentos({}), "checkin", true),
      checkins: [], values: {}, events: [],
      tasks: [
        tarefa("t1", "Dentista", "2027-01-05", "18:00:00"),
        tarefa("t2", "Entrega do artigo", "2026-12-14", null),
        tarefa("t3", "Aula", "2026-12-12", "09:00"),
        tarefa("t4", "Hoje fica na agenda", "2026-12-11", "10:00"),
        tarefa("t5", "Feita", "2026-12-13", "10:00", true),
        tarefa("t6", "Longe demais", "2027-02-01", null),
      ],
      today: "2026-12-11",
    })
    expect(contexto?.checkin?.agenda).toEqual(["10:00 Hoje fica na agenda"])
    expect(contexto?.checkin?.agenda_mes).toEqual([
      "2026-12-12 09:00 Aula", "2026-12-14 Entrega do artigo", "2027-01-05 18:00 Dentista"])
  })

  it("limita a 60 compromissos", () => {
    const tasks = Array.from({ length: 70 }, (_, i) => tarefa(`t${i}`, `Tarefa ${i}`, "2026-12-20", null))
    const contexto = montarContextoIA({
      consentimentos: atualizarConsentimento(lerConsentimentos({}), "checkin", true),
      checkins: [], values: {}, events: [], tasks, today: "2026-12-11",
    })
    expect(contexto?.checkin?.agenda_mes?.length).toBe(CONTEXTO_MAX_AGENDA)
  })
})
