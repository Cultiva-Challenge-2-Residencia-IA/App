import { describe, expect, it, vi } from "vitest"
import { comFontes, reiniciarConsentimento, conversaId, separarFontes, erroDaResposta, formatarRotulo, IaErro, IaLocalIndisponivel, MemoriaNaoConsentida, requisitar, comDeepseekNoDocumento } from "./ia-core"

const resposta = (status: number, corpo: unknown) =>
  ({ ok: status < 400, status, json: async () => corpo }) as Response

const pedido = (fetcher: typeof fetch, corpo: object = { a: 1 }) =>
  ({ baseUrl: "https://api.exemplo/", token: "t", caminho: "/chat/nutricao", corpo, timeoutMs: 1000, connectionClose: true, fetcher })

describe("requisitar", () => {
  it("manda o token e o corpo em JSON e devolve a resposta", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(200, { texto: "oi" }))
    expect(await requisitar<{ texto: string }>(pedido(fetcher))).toEqual({ texto: "oi" })
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe("https://api.exemplo/chat/nutricao")
    expect(init.headers.Authorization).toBe("Bearer t")
    expect(init.headers.Connection).toBe("close")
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

  it("GET envia o token sem corpo nem Content-Type", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(200, { ia_local: false }))
    const dados = await requisitar<{ ia_local: boolean }>({
      ...pedido(fetcher),
      caminho: "/chat/status",
      corpo: undefined,
      metodo: "GET",
    })
    expect(dados).toEqual({ ia_local: false })
    const [, init] = fetcher.mock.calls[0]
    expect(init.method).toBe("GET")
    expect(init.headers.Authorization).toBe("Bearer t")
    expect(init.body).toBeUndefined()
    expect(init.headers["Content-Type"]).toBeUndefined()
  })

  it("PUT envia corpo em JSON com Content-Type e mapeia 409 memoria_nao_consentida", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(200, { memoria: true, saude: false }))
    const dados = await requisitar<{ memoria: boolean; saude: boolean }>({
      ...pedido(fetcher),
      metodo: "PUT",
      caminho: "/chat/usuarios/u/memoria",
      corpo: { memoria: true, saude: false },
    })
    expect(dados.memoria).toBe(true)
    const [, init] = fetcher.mock.calls[0]
    expect(init.method).toBe("PUT")
    expect(init.headers["Content-Type"]).toBe("application/json")
    expect(init.body).toBe('{"memoria":true,"saude":false}')

    const err409 = await requisitar({
      ...pedido(vi.fn().mockResolvedValue(resposta(409, { codigo: "memoria_nao_consentida", detail: "Sem aceite." }))),
      metodo: "PUT",
      caminho: "/chat/usuarios/u/perfil",
    }).catch(e => e)
    expect(err409).toBeInstanceOf(MemoriaNaoConsentida)
  })

  it("mapeia 401, 429 e 5xx para mensagens amigáveis", async () => {
    for (const [status, trecho] of [[401, "sessão expirou"], [429, "Muitos pedidos"], [502, "falhou"]] as const) {
      const fetcher = vi.fn().mockResolvedValue(resposta(status, { detail: "interno" }))
      await expect(requisitar(pedido(fetcher))).rejects.toThrow(trecho)
    }
  })

  it("503 com codigo vira IaLocalIndisponivel e informa se o DeepSeek pode ler o documento", async () => {
    const corpo = { detail: "x", codigo: "ia_local_indisponivel", deepseek_disponivel: true }
    const erro = (await requisitar(pedido(vi.fn().mockResolvedValue(resposta(503, corpo)))).catch(e => e)) as IaLocalIndisponivel
    expect(erro).toBeInstanceOf(IaLocalIndisponivel)
    expect(erro.deepseekDisponivel).toBe(true)
    expect(erroDaResposta(503, null)).not.toBeInstanceOf(IaLocalIndisponivel)
  })

  it("usa o detalhe do servidor em erros 4xx", async () => {
    const fetcher = vi.fn().mockResolvedValue(resposta(422, { detail: "PDF sem texto." }))
    await expect(requisitar(pedido(fetcher))).rejects.toThrow("PDF sem texto.")
  })

  it("converte falha de rede", async () => {
    await expect(requisitar(pedido(vi.fn().mockRejectedValue(new TypeError("net"))))).rejects.toThrow("conexão")
  })

  it("mapeia o erro do fetch como tempo esgotado quando o prazo aborta o sinal", async () => {
    const fetcher: typeof fetch = vi.fn((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("Fetch request has been canceled"), { name: "FetchError" }))
        })
      }),
    )
    await expect(requisitar({ ...pedido(fetcher), timeoutMs: 0 })).rejects.toThrow("A IA demorou demais para responder.")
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

describe("aceite do DeepSeek para documentos", () => {
  const foraDoAr = async () => ({ ia_local: false, ia_externa: "deepseek" })
  const noAr = async () => ({ ia_local: true, ia_externa: "deepseek" })
  const semDeepseek = async () => ({ ia_local: false })

  it("pergunta antes de enviar quando a IA local está fora, uma vez por sessão", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(true)
    const pedido = vi.fn(async (permitir: boolean) => permitir)
    expect(await comDeepseekNoDocumento(pedido, "u1", foraDoAr, perguntar)).toBe(true)
    expect(await comDeepseekNoDocumento(pedido, "u1", foraDoAr, perguntar)).toBe(true)
    expect(perguntar).toHaveBeenCalledTimes(1)
  })

  it("não pergunta com a IA local no ar nem sem o DeepSeek no servidor", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn()
    expect(await comDeepseekNoDocumento(async p => p, "u1", noAr, perguntar)).toBe(false)
    expect(await comDeepseekNoDocumento(async p => p, "u1", semDeepseek, perguntar)).toBe(false)
    expect(perguntar).not.toHaveBeenCalled()
  })

  it("recusar não envia nem pergunta de novo no mesmo pedido", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(false)
    const pedido = vi.fn(async (_permitir: boolean) => { throw new IaLocalIndisponivel(true) })
    const erro = await comDeepseekNoDocumento(pedido, "u1", foraDoAr, perguntar).catch(e => e as IaErro)
    expect(erro).toBeInstanceOf(IaErro)
    expect((erro as IaErro).message).toContain("preencher manualmente")
    expect(pedido.mock.calls).toEqual([[false]])
    expect(perguntar).toHaveBeenCalledTimes(1)
  })

  it("pergunta quando a IA local cai no meio do pedido", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(true)
    const pedido = vi.fn(async (permitir: boolean) => {
      if (!permitir) throw new IaLocalIndisponivel(true)
      return "lido"
    })
    expect(await comDeepseekNoDocumento(pedido, "u1", noAr, perguntar)).toBe("lido")
    expect(pedido.mock.calls).toEqual([[false], [true]])
  })

  it("o aceite de um usuário não vale para outro", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(true)
    await comDeepseekNoDocumento(async p => p, "u1", foraDoAr, perguntar)
    await comDeepseekNoDocumento(async p => p, "u2", foraDoAr, perguntar)
    expect(perguntar).toHaveBeenCalledTimes(2)
  })

  it("o 503 do servidor leva o motivo do limite e a disponibilidade do DeepSeek", () => {
    const limite = erroDaResposta(503, { codigo: "ia_local_indisponivel", limite_externo: true })
    expect((limite as IaLocalIndisponivel).limiteExterno).toBe(true)
    // `externo_disponivel` é do app antigo e não abre o DeepSeek.
    const antigo = erroDaResposta(503, { codigo: "ia_local_indisponivel", externo_disponivel: true })
    expect((antigo as IaLocalIndisponivel).deepseekDisponivel).toBe(false)
  })
})
