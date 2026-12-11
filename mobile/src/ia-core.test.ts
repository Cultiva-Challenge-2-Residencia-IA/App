import { describe, expect, it, vi } from "vitest"
import { avisoStatusIa, consentiuGroqNaSessao, comConsentimentoDaSessao, comFontes, mensagemSemIa, reiniciarConsentimento, conversaId, separarFontes, erroDaResposta, formatarRotulo, IaErro, IaLocalIndisponivel, MemoriaNaoConsentida, requisitar } from "./ia-core"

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

describe("consentimento da sessão", () => {
  const indisponivel = (externo: boolean) => new IaLocalIndisponivel(externo)

  it("pergunta uma vez por sessão e depois já envia permitir_externo=true", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(true)
    const aoConsentir = vi.fn()
    const pedido = vi.fn(async (externo: boolean) => {
      if (!externo) throw indisponivel(true)
      expect(aoConsentir).toHaveBeenCalledOnce()
      return "ok"
    })
    expect(await comConsentimentoDaSessao(pedido, "u1", perguntar, "chat", aoConsentir)).toBe("ok")
    expect(perguntar).toHaveBeenCalledTimes(1)
    expect(consentiuGroqNaSessao("u1")).toBe(true)
    expect(consentiuGroqNaSessao("u2")).toBe(false)
    expect(pedido.mock.calls.map((chamada: unknown[]) => chamada[0])).toEqual([false, true])
    const seguinte = vi.fn().mockResolvedValue("de novo")
    expect(await comConsentimentoDaSessao(seguinte, "u1", perguntar)).toBe("de novo")
    expect(seguinte).toHaveBeenCalledWith(true)
    expect(perguntar).toHaveBeenCalledTimes(1)
  })

  it("recusar não responde e explica o motivo", async () => {
    reiniciarConsentimento()
    const erro = await comConsentimentoDaSessao(async () => { throw indisponivel(true) }, "u1", async () => false)
      .catch(e => e as IaErro)
    expect(erro).toBeInstanceOf(IaErro)
    expect(erro.message).toContain("não autorizou o envio a uma IA externa")
    expect(erro.message).toContain("autorize quando for pedido")
  })

  describe("aviso de disponibilidade da IA", () => {
    it("identifica quando o Groq está em uso e quando a IA local retorna", () => {
      expect(avisoStatusIa(false, undefined)).toBe("groq")
      expect(avisoStatusIa(false, true)).toBe("groq")
      expect(avisoStatusIa(true, false)).toBe("local-retornou")
      expect(avisoStatusIa(true, true)).toBeUndefined()
      expect(avisoStatusIa(true, undefined)).toBeUndefined()
    })
  })

  it("sem reserva externa não pergunta e avisa que a IA está indisponível", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn()
    const erro = await comConsentimentoDaSessao(async () => { throw indisponivel(false) }, "u1", perguntar)
      .catch(e => e as IaErro)
    expect(perguntar).not.toHaveBeenCalled()
    expect(erro.message).toBe("A IA do Cultiva está indisponível agora. Tente de novo mais tarde.")
  })

  it("outro usuário precisa consentir de novo e outros erros passam direto", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn().mockResolvedValue(true)
    const aceita = async (externo: boolean) => { if (!externo) throw indisponivel(true); return 1 }
    await comConsentimentoDaSessao(aceita, "u1", perguntar)
    await comConsentimentoDaSessao(aceita, "u2", perguntar)
    expect(perguntar).toHaveBeenCalledTimes(2)
    await expect(comConsentimentoDaSessao(async () => { throw new IaErro("falhou", 500) }, "u2", perguntar))
      .rejects.toThrow("falhou")
  })

  it("limite de uso do Groq tem mensagem própria, sem perguntar de novo", async () => {
    reiniciarConsentimento()
    const perguntar = vi.fn()
    const erro = await comConsentimentoDaSessao(async () => { throw new IaLocalIndisponivel(false, true) }, "u1", perguntar)
      .catch(e => e as IaErro)
    expect(perguntar).not.toHaveBeenCalled()
    expect(erro.message).toBe("O limite de uso da IA externa foi atingido agora. Tente de novo em alguns segundos.")
  })

  it("o 503 do servidor com limite_externo vira o erro com limiteExterno", () => {
    const erro = erroDaResposta(503, { codigo: "ia_local_indisponivel", externo_disponivel: false, limite_externo: true })
    expect(erro).toBeInstanceOf(IaLocalIndisponivel)
    expect((erro as IaLocalIndisponivel).limiteExterno).toBe(true)
  })

  it("para documentos a mensagem sugere o preenchimento manual", () => {
    expect(mensagemSemIa(false, "documento")).toContain("preencher manualmente")
  })
})
