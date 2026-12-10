import { describe, expect, it } from "vitest"
import { parseChatActions, parseNewChatActions } from "./chat-actions"

describe("parseChatActions", () => {
  it("só mostra propostas de refeição que existem no plano enviado com consentimento", () => {
    const proposals = ["fora-do-plano", "jantar"].map(mealId => ({
      tipo: "refeicao.registrar", argumentos: { mealId, status: "completed" },
    }))
    expect(parseNewChatActions(proposals)).toEqual([])
    expect(parseNewChatActions(proposals, ["jantar"])).toMatchObject([
      { indice: 1, argumentos: { mealId: "jantar" } },
    ])
  })
  it("normalizes valid actions and drops invalid arguments", () => {
    const actions = parseChatActions([
      {
        tipo: "agua.registrar",
        texto: "Registrar 3 copos de água",
        argumentos: { amount: 3 },
      },
      {
        tipo: "agua.registrar",
        texto: "Registrar água inválida",
        argumentos: { amount: 11 },
      },
      {
        tipo: "tarefa.criar",
        texto: "Criar tarefa",
        argumentos: { label: "Estudar", due_date: "2026-12-11", due_time: "19:00", category: "Estudos" },
      },
    ])

    expect(actions).toHaveLength(2)
    expect(actions[0].tipo).toBe("agua.registrar")
    expect(actions[1]).toMatchObject({
      tipo: "tarefa.criar",
      argumentos: { label: "Estudar", due_date: "2026-12-11", due_time: "19:00", category: "Estudos" },
    })
  })

  it("rejects malformed meals and preserves persisted decision state", () => {
    const actions = parseChatActions([
      {
        tipo: "refeicao.registrar",
        texto: "Registrar refeição",
        argumentos: { mealId: "meal-1", status: "completed" },
        decisao: "processando",
        operationId: "idempotency-key",
      },
      {
        tipo: "refeicao.registrar",
        texto: "Status inválido",
        argumentos: { mealId: "meal-2", status: "prescribed" },
      },
    ])

    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({ decisao: "processando", operationId: "idempotency-key" })
  })
})
