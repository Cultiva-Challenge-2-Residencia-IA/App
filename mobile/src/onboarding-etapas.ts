import type { PerfilOnboardingLocal } from "./consentimentos"

/** Áreas que o Usuário pode escolher na Etapa 1. */
export type ObjetivoCultiva = "alimentacao" | "fisico" | "estudos" | "bem_estar" | "rotina"

/** Áreas que têm perguntas próprias na Etapa 2. */
export type AreaPerguntas = "alimentacao" | "fisico" | "estudos"

export const OBJETIVOS: { chave: ObjetivoCultiva; titulo: string; icone: "utensils" | "activity" | "book" | "heart" | "calendar" }[] = [
  { chave: "alimentacao", titulo: "Melhorar minha alimentação", icone: "utensils" },
  { chave: "fisico", titulo: "Evoluir fisicamente", icone: "activity" },
  { chave: "estudos", titulo: "Organizar meus estudos", icone: "book" },
  { chave: "bem_estar", titulo: "Cuidar do meu bem-estar", icone: "heart" },
  { chave: "rotina", titulo: "Organizar minha rotina", icone: "calendar" },
]

/** Rótulo do chip que abre um campo de texto livre. */
export const OUTRO = "Outro"
/** Rótulo do chip exclusivo de "nenhum" (limpa os outros e salva lista vazia). */
export const NENHUMA = "Nenhuma"

export const OPCOES = {
  objetivoAlimentar: ["Ter mais energia", "Emagrecimento", "Ganho de massa", "Alimentação equilibrada", "Saúde intestinal", OUTRO],
  padraoAlimentar: ["Onívoro", "Vegetariano", "Vegano", "Pescetariano", "Low carb", OUTRO],
  restricoes: [NENHUMA, "Lactose", "Glúten", "Amendoim", "Frutos do mar", "Ovo", OUTRO],
  objetivoTreino: ["Hipertrofia", "Emagrecimento", "Força", "Resistência", "Qualidade de vida", "Mobilidade", OUTRO],
  atividades: ["Musculação", "Corrida", "Caminhada", "Ciclismo", "Natação", "CrossFit", "Esportes", "Nenhuma atualmente", OUTRO],
  frequencia: ["Ainda não treino", "1–2 dias por semana", "3 dias por semana", "4–5 dias por semana", "6–7 dias por semana", "Frequência variável"],
  limitacoes: [NENHUMA, "Dor no joelho", "Dor nas costas", "Dor no ombro", "Lesão recente", OUTRO],
  horariosEstudo: ["Manhã", "Tarde", "Noite", "Madrugada", "Fins de semana", "Horário variável", OUTRO],
} as const

/** Opções que, sozinhas, significam "nada a registrar" e limpam as demais. */
const EXCLUSIVAS = new Set<string>([NENHUMA, "Nenhuma atualmente"])

/** Escolha de um grupo de chips: rótulos marcados e o texto do "Outro". */
export type Escolha = { marcadas: string[]; outro: string }

export const escolhaVazia = (): Escolha => ({ marcadas: [], outro: "" })

/** Alterna um chip. `unica` faz o grupo se comportar como rádio. */
export function alternar(escolha: Escolha, opcao: string, unica: boolean): Escolha {
  const marcada = escolha.marcadas.includes(opcao)
  if (unica) return { ...escolha, marcadas: marcada ? [] : [opcao] }
  if (marcada) return { ...escolha, marcadas: escolha.marcadas.filter(o => o !== opcao) }
  if (EXCLUSIVAS.has(opcao)) return { marcadas: [opcao], outro: "" }
  return { ...escolha, marcadas: [...escolha.marcadas.filter(o => !EXCLUSIVAS.has(o)), opcao] }
}

/** Converte a escolha nos valores salvos no perfil (o "Outro" vira o texto digitado). */
export function valoresDaEscolha(escolha: Escolha): string[] {
  const valores: string[] = []
  for (const opcao of escolha.marcadas) {
    if (EXCLUSIVAS.has(opcao)) continue
    if (opcao === OUTRO) {
      const texto = escolha.outro.trim()
      if (texto) valores.push(...texto.split(",").map(s => s.trim()).filter(Boolean))
    } else valores.push(opcao)
  }
  return valores
}

export const textoDaEscolha = (escolha: Escolha) => valoresDaEscolha(escolha).join(", ") || undefined

/**
 * Reconstrói a escolha a partir do que já está salvo: o que bate com uma opção vira chip,
 * o resto vai para o "Outro". Assim, quem preencheu o formulário antigo não perde nada.
 */
export function escolhaDosValores(valores: string[] | string | undefined, opcoes: readonly string[]): Escolha {
  const lista = Array.isArray(valores) ? valores : (valores ?? "").split(",")
  const marcadas: string[] = []
  const soltos: string[] = []
  for (const bruto of lista) {
    const valor = bruto.trim()
    if (!valor) continue
    const opcao = opcoes.find(o => o !== OUTRO && o.toLocaleLowerCase("pt-BR") === valor.toLocaleLowerCase("pt-BR"))
    if (opcao) marcadas.push(opcao)
    else soltos.push(valor)
  }
  if (soltos.length && opcoes.includes(OUTRO)) marcadas.push(OUTRO)
  return { marcadas, outro: soltos.join(", ") }
}

/** Objetivos iniciais: os salvos ou, para perfis antigos, as áreas que já têm dados. */
export function objetivosIniciais(perfil: PerfilOnboardingLocal): ObjetivoCultiva[] {
  if (perfil.objetivos?.length) return perfil.objetivos
  const objetivos: ObjetivoCultiva[] = []
  if (perfil.objetivo_alimentar || perfil.padrao_alimentar || perfil.restricao_alergia?.length) objetivos.push("alimentacao")
  if (perfil.objetivo_treino || perfil.frequencia_treino || perfil.atividade_praticada?.length || perfil.limitacao_fisica?.length) objetivos.push("fisico")
  if (perfil.horarios_estudo) objetivos.push("estudos")
  return objetivos
}

/** Áreas da Etapa 2, na ordem da Etapa 1. Bem-estar e rotina não têm perguntas próprias. */
export function areasComPerguntas(objetivos: ObjetivoCultiva[]): AreaPerguntas[] {
  return (["alimentacao", "fisico", "estudos"] as const).filter(area => objetivos.includes(area))
}

export type RespostasOnboarding = {
  objetivos: ObjetivoCultiva[]
  objetivoAlimentar: Escolha
  padraoAlimentar: Escolha
  restricoes: Escolha
  objetivoTreino: Escolha
  atividades: Escolha
  frequencia: Escolha
  limitacoes: Escolha
  horariosEstudo: Escolha
  condicaoSaude: string
}

export function respostasIniciais(perfil: PerfilOnboardingLocal): RespostasOnboarding {
  return {
    objetivos: objetivosIniciais(perfil),
    objetivoAlimentar: escolhaDosValores(perfil.objetivo_alimentar, OPCOES.objetivoAlimentar),
    padraoAlimentar: escolhaDosValores(perfil.padrao_alimentar, OPCOES.padraoAlimentar),
    restricoes: escolhaDosValores(perfil.restricao_alergia, OPCOES.restricoes),
    objetivoTreino: escolhaDosValores(perfil.objetivo_treino, OPCOES.objetivoTreino),
    atividades: escolhaDosValores(perfil.atividade_praticada, OPCOES.atividades),
    frequencia: escolhaDosValores(perfil.frequencia_treino, OPCOES.frequencia),
    limitacoes: escolhaDosValores(perfil.limitacao_fisica, OPCOES.limitacoes),
    horariosEstudo: escolhaDosValores(perfil.horarios_estudo, OPCOES.horariosEstudo),
    condicaoSaude: (perfil.condicao_saude ?? []).join(", "),
  }
}

/**
 * Monta o perfil salvo. Áreas que o Usuário desmarcou na Etapa 1 ficam vazias,
 * para os agentes não usarem respostas de um objetivo que ele não quer mais.
 */
export function montarPerfil(r: RespostasOnboarding, saudeConsentida: boolean, agoraIso: string): PerfilOnboardingLocal {
  const comida = r.objetivos.includes("alimentacao")
  const fisico = r.objetivos.includes("fisico")
  const estudos = r.objetivos.includes("estudos")
  return {
    objetivos: r.objetivos,
    objetivo_alimentar: comida ? textoDaEscolha(r.objetivoAlimentar) : undefined,
    padrao_alimentar: comida ? textoDaEscolha(r.padraoAlimentar) : undefined,
    restricao_alergia: comida ? valoresDaEscolha(r.restricoes) : [],
    objetivo_treino: fisico ? textoDaEscolha(r.objetivoTreino) : undefined,
    atividade_praticada: fisico ? valoresDaEscolha(r.atividades) : [],
    frequencia_treino: fisico ? textoDaEscolha(r.frequencia) : undefined,
    limitacao_fisica: fisico ? valoresDaEscolha(r.limitacoes) : [],
    horarios_estudo: estudos ? textoDaEscolha(r.horariosEstudo) : undefined,
    condicao_saude: saudeConsentida ? r.condicaoSaude.split(",").map(s => s.trim()).filter(Boolean) : [],
    concluido_em: agoraIso,
    pulado: false,
  }
}
