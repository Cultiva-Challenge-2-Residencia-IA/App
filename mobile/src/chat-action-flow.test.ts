import { describe, expect, it, vi } from "vitest"
import type { Message, Task } from "./backend"
import { actionPreview, createChatActionDecision, feedbackFor, pendingRequests } from "./chat-action-flow"
import { parseChatActions } from "./chat-actions"

const id = "10000000-0000-4000-8000-000000000001"
const task: Task = {
  id, label: "Revisar", category: "Estudos", due_date: "2026-12-12", due_time: null,
  done: false, created_at: "2026-12-10T09:00:00Z",
}
const repeatedText = "mensagem privada que não deve ir para o card"
const [edit, remove] = parseChatActions([
  { tipo: "tarefa.editar", argumentos: { id, label: "Revisar capítulo" }, texto: repeatedText },
  { tipo: "tarefa.remover", argumentos: { id }, texto: repeatedText },
], true)
const message: Message = {
  id: "message-id", role: "assistant", agent: "geral", content: repeatedText,
  actions: [edit, remove], action_response_id: "trace-123", created_at: "2026-12-10T09:00:00Z",
}

describe("decisões dos cards", () => {
  it("carrega propostas e compara os campos sem escrever nem copiar o texto da conversa", () => {
    const commit = vi.fn()
    expect(pendingRequests(message, { [id]: task })).toHaveLength(2)
    expect(actionPreview(edit, task)).toEqual([{ label: "Tarefa", before: "Revisar", after: "Revisar capítulo" }])
    expect(edit.texto).toBe("Editar tarefa")
    expect(commit).not.toHaveBeenCalled()
  })

  it("rejeita a exclusão e as outras ações do lote se a confirmação reforçada for cancelada", async () => {
    const commit = vi.fn()
    const confirmDeletion = vi.fn(async () => false)
    await createChatActionDecision()(pendingRequests(message, { [id]: task }), confirmDeletion, commit)
    expect(confirmDeletion).toHaveBeenCalledWith(1)
    expect(commit).not.toHaveBeenCalled()
  })

  it("bloqueia toques repetidos e só grava após a confirmação reforçada", async () => {
    const decide = createChatActionDecision()
    let confirm!: (value: boolean) => void
    const confirmDeletion = vi.fn(() => new Promise<boolean>(resolve => { confirm = resolve }))
    const commit = vi.fn()
    const deletion = [pendingRequests(message, { [id]: task })[1]]
    const first = decide(deletion, confirmDeletion, commit)
    await decide(deletion, confirmDeletion, commit)
    expect(confirmDeletion).toHaveBeenCalledTimes(1)
    expect(commit).not.toHaveBeenCalled()
    confirm(true)
    await first
    expect(commit).toHaveBeenCalledExactlyOnceWith(deletion[0], true)
  })

  it("omite decisões finais, bloqueia IDs ausentes e não cria ações para consultas", async () => {
    const commit = vi.fn()
    const confirmed = { ...edit, decisao: "confirmada" as const }
    const requests = pendingRequests({ ...message, actions: [confirmed, remove] }, {})
    expect(requests).toHaveLength(1)
    await expect(createChatActionDecision()(requests, vi.fn(), commit)).rejects.toThrow("não foi encontrado")
    expect(commit).not.toHaveBeenCalled()
    expect(parseChatActions([{ tipo: "agua.consultar", argumentos: {} }], true)).toEqual([])
    expect(parseChatActions(undefined, true)).toEqual([])
  })

  it("só envia metadados no feedback, incluindo a posição original da proposta", () => {
    const parsed = parseChatActions([
      { tipo: "agua.consultar" },
      { ...edit, decisao: "confirmada", feedback: "aceitou" },
    ], true)
    expect(parsed[0]).not.toHaveProperty("feedback")
    const stored = { ...parsed[0], feedback: "editou" as const }
    expect(feedbackFor(message, stored, 0)).toEqual({
      resposta_id: "trace-123", indice: 1, tipo: "tarefa.editar", decisao: "editou",
    })
    expect(feedbackFor(message, { ...stored, feedbackEnviado: true }, 0)).toBeUndefined()
  })

  it("salva as demais ações se uma delas falhar e devolve o erro para nova tentativa", async () => {
    const commit = vi.fn().mockRejectedValueOnce(new Error("Falha ao gravar")).mockResolvedValueOnce(undefined)
    const decision = createChatActionDecision()
    await expect(decision(pendingRequests(message, { [id]: task }), async () => true, commit))
      .rejects.toThrow("Falha ao gravar")
    expect(commit).toHaveBeenCalledTimes(2)
    await decision([pendingRequests(message, { [id]: task })[0]], async () => true, commit)
    expect(commit).toHaveBeenCalledTimes(3)
  })
})
