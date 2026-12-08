export const termosDoPerfil = "1.0"
export const limiteResposta = 240

export const gruposDoPerfil = {
  checkin: { titulo: "Check-in", campos: { objetivoCheckin: "Objetivo para o bem-estar" } },
  nutricao: { titulo: "Nutrição", campos: {
    objetivoNutricao: "Objetivo de nutrição",
    padraoAlimentar: "Padrão alimentar",
    restricoes: "Restrições alimentares",
    alergias: "Alergias",
  } },
  treino: { titulo: "Saúde física", campos: {
    objetivoTreino: "Objetivo de atividade física",
    atividade: "Atividade praticada",
    frequencia: "Frequência",
    limitacao: "Limitação física",
  } },
  estudos: { titulo: "Estudos", campos: {
    objetivoEstudos: "Objetivo de estudos",
    horariosEstudo: "Dias e horários disponíveis para estudar",
  } },
} as const

export type AreaDoPerfil = keyof typeof gruposDoPerfil
export const areasDoPerfil = Object.keys(gruposDoPerfil) as AreaDoPerfil[]
type CampoDoPerfil = { [A in AreaDoPerfil]: keyof typeof gruposDoPerfil[A]["campos"] }[AreaDoPerfil]
export type RespostasDoPerfil = Partial<Record<CampoDoPerfil | "condicaoSaude", string>>

export const permissoesDoPerfil = {
  checkin: { titulo: "Check-in", descricao: "Permitir o uso do seu objetivo e dos registros de check-in pelos agentes." },
  nutricao: { titulo: "Nutrição", descricao: "Permitir o uso dos seus objetivos, registros de alimentação, restrições e alergias." },
  treino: { titulo: "Saúde física", descricao: "Permitir o uso dos seus objetivos, treinos e limitações físicas declaradas." },
  estudos: { titulo: "Estudos", descricao: "Permitir o uso dos seus objetivos, horários e registros de estudo." },
  memoria: { titulo: "Memória da IA", descricao: "Permitir que a IA guarde e use informações sobre você como Fatos em conversas futuras." },
  saude: { titulo: "Condição de saúde", descricao: "Autorizo a IA a guardar e usar a condição de saúde que eu informar no perfil ou nas conversas. Depende da memória e pode ser revogada separadamente." },
} as const

export type PermissaoDoPerfil = keyof typeof permissoesDoPerfil
export const permissoes = Object.keys(permissoesDoPerfil) as PermissaoDoPerfil[]
export type EscolhasDoPerfil = Record<PermissaoDoPerfil, boolean>
export type RegistroDeConsentimento = { permissao: PermissaoDoPerfil; autorizado: boolean; registradoEm: string; versao: string }
export type Perfil = {
  revisao?: string
  questionario?: "concluido" | "pulado"
  respostas: RespostasDoPerfil
  consentimentos: RegistroDeConsentimento[]
  memoriaPendente?: boolean
  revogacaoPendente?: boolean
}

export function lerPerfil(value: unknown): Perfil {
  const perfil = value as Partial<Perfil> | null | undefined
  return {
    revisao: typeof perfil?.revisao === "string" ? perfil.revisao : undefined,
    questionario: perfil?.questionario,
    respostas: perfil?.respostas ?? {},
    consentimentos: Array.isArray(perfil?.consentimentos) ? perfil.consentimentos : [],
    memoriaPendente: perfil?.memoriaPendente === true,
    revogacaoPendente: perfil?.revogacaoPendente === true,
  }
}

export function ultimoConsentimento(perfil: Perfil, permissao: PermissaoDoPerfil) {
  for (let i = perfil.consentimentos.length - 1; i >= 0; i--) {
    const registro = perfil.consentimentos[i]
    if (registro?.permissao === permissao) return registro
  }
}

export function temConsentimento(perfil: Perfil, permissao: PermissaoDoPerfil) {
  const registro = ultimoConsentimento(perfil, permissao)
  return registro?.versao === termosDoPerfil && registro.autorizado === true
}

export function escolhasDoPerfil(perfil: Perfil) {
  return Object.fromEntries(permissoes.map(permissao => [permissao, temConsentimento(perfil, permissao)])) as EscolhasDoPerfil
}

export function escolherPermissao(escolhas: EscolhasDoPerfil, permissao: PermissaoDoPerfil, autorizado: boolean) {
  return {
    ...escolhas,
    [permissao]: autorizado,
    ...(permissao === "memoria" && !autorizado ? { saude: false } : {}),
  }
}

export function atualizarPerfil(
  atual: Perfil,
  escolhas: EscolhasDoPerfil,
  respostas: RespostasDoPerfil = atual.respostas,
  registradoEm = new Date().toISOString(),
): Perfil {
  const consentimentos = permissoes.flatMap(permissao => {
    const autorizado = escolhas[permissao] && (permissao !== "saude" || escolhas.memoria)
    const anterior = ultimoConsentimento(atual, permissao)
    if (anterior?.autorizado === autorizado && anterior.versao === termosDoPerfil) return []
    return [{ permissao, autorizado, registradoEm, versao: termosDoPerfil }]
  })
  const novasRespostas = Object.fromEntries(Object.entries(respostas).flatMap(([campo, valor]) => {
    if (campo === "condicaoSaude" && (!escolhas.saude || !escolhas.memoria)) return []
    const texto = typeof valor === "string" ? valor.trim().slice(0, limiteResposta) : ""
    return texto ? [[campo, texto]] : []
  }))
  const mudancasNaMemoria = consentimentos.filter(({ permissao, autorizado }) =>
    (permissao === "memoria" || permissao === "saude")
    && (autorizado || ultimoConsentimento(atual, permissao)?.autorizado === true),
  )
  return {
    ...atual,
    respostas: novasRespostas,
    consentimentos: [...atual.consentimentos, ...consentimentos],
    memoriaPendente: atual.memoriaPendente || mudancasNaMemoria.length > 0,
    revogacaoPendente: atual.revogacaoPendente || mudancasNaMemoria.some(registro => !registro.autorizado),
  }
}

// Projeção de campos do app. A serialização do PUT /perfil depende do contrato da issue #179.
export function respostasAutorizadas(perfil: Perfil): RespostasDoPerfil {
  const escolhas = escolhasDoPerfil(perfil)
  const campos = areasDoPerfil.flatMap(area => escolhas[area] ? Object.keys(gruposDoPerfil[area].campos) : [])
  if (escolhas.treino && escolhas.memoria && escolhas.saude && !perfil.memoriaPendente) campos.push("condicaoSaude")
  return Object.fromEntries(campos.flatMap(campo => {
    const valor = perfil.respostas[campo as keyof RespostasDoPerfil]
    return typeof valor === "string" && valor.trim() ? [[campo, valor]] : []
  }))
}

type ConsentimentoDaMemoria = { memoria: boolean; saude: boolean }

export async function sincronizarConsentimentoMemoria(
  usuarioId: string,
  perfil: Perfil,
  enviar: (caminho: string, corpo: ConsentimentoDaMemoria) => Promise<ConsentimentoDaMemoria>,
) {
  const memoria = temConsentimento(perfil, "memoria")
  const saude = memoria && temConsentimento(perfil, "saude")
  const resposta = await enviar("/chat/usuarios/" + encodeURIComponent(usuarioId) + "/memoria", { memoria, saude })
  if (resposta?.memoria !== memoria || resposta.saude !== saude)
    throw new Error("A API não confirmou as permissões de memória. Tente sincronizar novamente.")
}
