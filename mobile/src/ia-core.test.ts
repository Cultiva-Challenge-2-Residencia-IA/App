import { describe, expect, it, vi } from "vitest"
import { comFontes, conversaId, separarFontes, erroDaResposta, formatarRotulo, IaErro, IaLocalIndisponivel, requisitar } from "./ia-core"

const resposta = (status: number, corpo: unknown) =>
  ({ ok: status < 400, status, json: async () => corpo }) as Response

const pedido = (fetcher: typeof fetch, corpo: object = { a: 1 }) =>
  ({ baseUrl: "https://api.exemplo/", token: "t", caminho: "/chat/nutricao", corpo, timeoutMs: 1000, fetcher })

describe("requisitar", () => {
  it("manda o token e o corpo em JSON e devolve a resposta", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(200, { texto: "oi" }))
    expect(await requisitar<{ texto: string }>(pedido(fetcher))).toEqual({ texto: "oi" })
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe("https://api.exemplo/chat/nutricao")
    expect(init.headers.Authorization).toBe("Bearer t")
    expect(init.body).toBe('{"a":1}')
  })

  it("DELETE vai sem corpo e sem Content-Type", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(200, { apagadas: 2 }))
    const dados = await requisitar<{ apagadas: number }>({ ...pedido(fetcher), corpo: undefined, metodo: "DELETE", caminho: "/chat/usuarios/u" })
    expect(dados.apagadas).toBe(2)
    const [, init] = fetcher.mock.calls[0]
    expect(init.method).toBe("DELETE")
    expect(init.body).toBeUndefined()
    expect(init.headers["Content-Type"]).toBeUndefined()
  })

  it("mapeia 401, 429 e 5xx para mensagens amigáveis", async () => {
    for (const [status, trecho] of [[401, "sessão expirou"], [429, "Muitos pedidos"], [502, "falhou"]] as const) {
      const fetcher = vi.fn().mockResolvedValue(resposta(status, { detail: "interno" }))
      await expect(requisitar(pedido(fetcher))).rejects.toThrow(trecho)
    }
  })

  it("503 com codigo vira IaLocalIndisponivel e informa se o externo existe", async () => {
    const corpo = { detail: "x", codigo: "ia_local_indisponivel", externo_disponivel: true }
    const erro = (await requisitar(pedido(vi.fn().mockResolvedValue(resposta(503, corpo)))).catch(e => e)) as IaLocalIndisponivel
    expect(erro).toBeInstanceOf(IaLocalIndisponivel)
    expect(erro.externoDisponivel).toBe(true)
    expect(erroDaResposta(503, null)).not.toBeInstanceOf(IaLocalIndisponivel)
  })

  it("usa o detalhe do servidor em erros 4xx", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(422, { detail: "PDF sem texto." }))
    await expect(requisitar(pedido(fetcher))).rejects.toThrow("PDF sem texto.")
  })

  it("converte falha de rede e tempo esgotado", async () => {
    await expect(requisitar(pedido(vi.fn().mockRejectedValue(new TypeError("net"))))).rejects.toThrow("conexão")
    const abortado = Object.assign(new Error("a"), { name: "AbortError" })
    const erro = (await requisitar(pedido(vi.fn().mockRejectedValue(abortado))).catch(e => e)) as IaErro
    expect(erro).toBeInstanceOf(IaErro)
    expect(erro.message).toContain("demorou")
  })
})

describe("formatarRotulo", () => {
  it("lista só valores confirmados, o selo, as fontes e os avisos", () => {
    const texto = formatarRotulo({
      porcao: "30 g",
      nutrientes: [
        { nutriente: "Sódio", unidade: "mg", por_100: "380", por_porcao: "114" },
        { nutriente: "Proteínas", unidade: "g", por_100: null, por_porcao: null },
      ],
      nao_confirmados: ["Proteínas"],
      alto_em: ["sodio"],
      avisos: ["Confira na embalagem."],
    })
    expect(texto).toContain("Sódio: 380 mg por 100 g; 114 mg por porção")
    expect(texto).not.toContain("Proteínas: ")
    expect(texto).toContain("Sem número confirmado (confira na embalagem): Proteínas")
    expect(texto).toContain("Selo ALTO EM: sódio")
    expect(texto).not.toContain("O que as fontes dizem")
    expect(texto).toContain("Confira na embalagem.")
  })

  it("devolve a resposta fixa quando não há tabela", () => {
    expect(formatarRotulo({ resposta_fixa: "Sem tabela." })).toBe("Sem tabela.")
  })
})

describe("conversaId", () => {
  it("é uma conversa contínua por usuário e agente", () => {
    expect(conversaId("u", "nutrition")).toBe("u:nutrition")
  })
})

describe("fontes da mensagem", () => {
  it("guarda as fontes no fim e separa de volta", () => {
    const salvo = comFontes("Resposta. ¹ ²", ["¹ Guia, p. 59 | Link: https://x.gov.br/a.pdf", "² Guia, p. 73"])
    expect(separarFontes(salvo)).toEqual({
      texto: "Resposta. ¹ ²",
      fontes: ["¹ Guia, p. 59 | Link: https://x.gov.br/a.pdf", "² Guia, p. 73"],
    })
  })
  it("sem fontes, devolve o texto como está", () => {
    expect(comFontes("Oi", [])).toBe("Oi")
    expect(separarFontes("Oi")).toEqual({ texto: "Oi", fontes: [] })
  })
})
