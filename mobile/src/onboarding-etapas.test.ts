import { describe, expect, it } from "vitest"
import {
  alternar,
  areasComPerguntas,
  escolhaDosValores,
  escolhaVazia,
  montarPerfil,
  NENHUMA,
  OPCOES,
  OUTRO,
  respostasIniciais,
  valoresDaEscolha,
} from "./onboarding-etapas"

const AGORA = "2026-12-09T12:00:00.000Z"

describe("onboarding em etapas", () => {
  it("chip único funciona como rádio", () => {
    let e = alternar(escolhaVazia(), "Força", true)
    e = alternar(e, "Hipertrofia", true)
    expect(e.marcadas).toEqual(["Hipertrofia"])
    expect(alternar(e, "Hipertrofia", true).marcadas).toEqual([])
  })

  it("'Nenhuma' limpa as outras opções e some ao marcar outra", () => {
    let e = alternar(escolhaVazia(), "Lactose", false)
    e = alternar(e, NENHUMA, false)
    expect(e.marcadas).toEqual([NENHUMA])
    expect(valoresDaEscolha(e)).toEqual([])
    e = alternar(e, "Glúten", false)
    expect(e.marcadas).toEqual(["Glúten"])
  })

  it("'Outro' vira o texto digitado, separado por vírgula", () => {
    const e = { marcadas: ["Corrida", OUTRO], outro: " yoga, dança ," }
    expect(valoresDaEscolha(e)).toEqual(["Corrida", "yoga", "dança"])
    expect(valoresDaEscolha({ marcadas: [OUTRO], outro: "  " })).toEqual([])
  })

  it("recupera respostas do formulário antigo, mandando o texto livre para 'Outro'", () => {
    const e = escolhaDosValores(["musculação", "yoga"], OPCOES.atividades)
    expect(e).toEqual({ marcadas: ["Musculação", OUTRO], outro: "yoga" })
    expect(escolhaDosValores("Noite, 19h às 21h", OPCOES.horariosEstudo))
      .toEqual({ marcadas: ["Noite", OUTRO], outro: "19h às 21h" })
  })

  it("deduz os objetivos de um perfil antigo sem a Etapa 1", () => {
    const r = respostasIniciais({ objetivo_treino: "resistência", horarios_estudo: "noite" })
    expect(r.objetivos).toEqual(["fisico", "estudos"])
    expect(r.objetivoTreino.marcadas).toEqual(["Resistência"])
  })

  it("só pergunta sobre áreas com perguntas, na ordem da lista", () => {
    expect(areasComPerguntas(["rotina", "estudos", "alimentacao", "bem_estar"])).toEqual(["alimentacao", "estudos"])
  })

  it("monta o perfil, esvaziando áreas desmarcadas e a saúde sem consentimento", () => {
    const r = respostasIniciais({
      objetivo_alimentar: "Ter mais energia",
      restricao_alergia: ["lactose"],
      objetivo_treino: "Força",
      condicao_saude: ["asma"],
    })
    r.objetivos = ["fisico"]
    r.frequencia = alternar(r.frequencia, "3 dias por semana", true)
    const perfil = montarPerfil(r, false, AGORA)
    expect(perfil).toMatchObject({
      objetivos: ["fisico"],
      objetivo_alimentar: undefined,
      restricao_alergia: [],
      objetivo_treino: "Força",
      frequencia_treino: "3 dias por semana",
      condicao_saude: [],
      concluido_em: AGORA,
      pulado: false,
    })
    expect(montarPerfil(r, true, AGORA).condicao_saude).toEqual(["asma"])
  })
})
