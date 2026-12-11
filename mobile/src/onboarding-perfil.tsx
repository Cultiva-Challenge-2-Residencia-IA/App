import { useRef, useState, type ComponentRef } from "react"
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import {
  atualizarConsentimento,
  lerConsentimentos,
  perfilParaApi,
  type ChaveConsentimento,
  type PerfilOnboardingLocal,
} from "./consentimentos"
import { definirConsentimentoMemoria, salvarPerfilIA } from "./ia"
import { Icon, type IconName } from "./icons"
import { MotionIn, MotionPressable, useMotionReduced } from "./motion"
import {
  alternar,
  areasComPerguntas,
  montarPerfil,
  OBJETIVOS,
  OPCOES,
  OUTRO,
  respostasIniciais,
  type AreaPerguntas,
  type Escolha,
  type ObjetivoCultiva,
  type RespostasOnboarding,
} from "./onboarding-etapas"
import { usePreferences } from "./preferences"
import { useAccount } from "./session"
import { CultivaBrand, Status, tones, useAction, usePalette } from "./ui"

type Passo = { etapa: 1 } | { etapa: 2; area: number } | { etapa: 3 }

const AREAS: Record<AreaPerguntas, { icone: IconName; nome: string; titulo: string; texto: string }> = {
  alimentacao: {
    icone: "utensils",
    nome: "Alimentação",
    titulo: "Vamos falar sobre sua alimentação.",
    texto: "Isso ajudará seu agente de Nutrição a sugerir o que combina com você.",
  },
  fisico: {
    icone: "activity",
    nome: "Saúde Física",
    titulo: "Vamos falar sobre seus treinos.",
    texto: "Isso ajudará seu agente de Saúde Física a compreender melhor sua rotina.",
  },
  estudos: {
    icone: "book",
    nome: "Estudos",
    titulo: "Vamos falar sobre seus estudos.",
    texto: "Isso ajudará seu agente de Estudos a planejar no seu ritmo.",
  },
}

/**
 * Onboarding em 3 etapas: objetivos, perguntas por área (com opções selecionáveis)
 * e privacidade. Abre num modal próprio, no primeiro login e ao editar pelo Perfil.
 */
export function OnboardingModal({ modo, onFechar, onSalvo }: {
  modo: "inicial" | "editar"
  onFechar: () => void
  onSalvo?: (mensagem: string) => void
}) {
  const user = useAccount()
  const { values, save } = usePreferences()
  const action = useAction()
  const color = usePalette()
  const reduced = useMotionReduced()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const inicial = (values.perfil as PerfilOnboardingLocal | undefined) ?? {}
  const consentimentosIniciais = lerConsentimentos(values)

  const [passo, setPasso] = useState<Passo>({ etapa: 1 })
  const [respostas, setRespostas] = useState<RespostasOnboarding>(() => respostasIniciais(inicial))
  const [memoria, setMemoria] = useState(consentimentosIniciais.memoria.aceito)
  const [saude, setSaude] = useState(consentimentosIniciais.saude.aceito)

  const areas = areasComPerguntas(respostas.objetivos)
  // Aba aberta na edição; se a área sair dos objetivos, volta para "objetivos".
  const [abaEscolhida, setAba] = useState<"objetivos" | AreaPerguntas | "privacidade">("objetivos")

  function ir(proximo: Passo) {
    setPasso(proximo)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }

  function avancar() {
    if (passo.etapa === 1) ir(areas.length ? { etapa: 2, area: 0 } : { etapa: 3 })
    else if (passo.etapa === 2) ir(passo.area + 1 < areas.length ? { etapa: 2, area: passo.area + 1 } : { etapa: 3 })
  }

  function voltar() {
    if (passo.etapa === 2) ir(passo.area > 0 ? { etapa: 2, area: passo.area - 1 } : { etapa: 1 })
    else if (passo.etapa === 3) ir(areas.length ? { etapa: 2, area: areas.length - 1 } : { etapa: 1 })
  }

  function mudar<K extends keyof RespostasOnboarding>(chave: K, valor: RespostasOnboarding[K]) {
    setRespostas(atual => ({ ...atual, [chave]: valor }))
  }

  function alternarObjetivo(objetivo: ObjetivoCultiva) {
    const marcados = respostas.objetivos.includes(objetivo)
      ? respostas.objetivos.filter(o => o !== objetivo)
      : [...respostas.objetivos, objetivo]
    // Mantém a ordem da lista, que é a ordem das perguntas na Etapa 2.
    mudar("objetivos", OBJETIVOS.map(o => o.chave).filter(c => marcados.includes(c)))
  }

  function salvar() {
    void action.run(async () => {
      const agora = new Date().toISOString()
      const saudeConsentida = memoria && saude
      let consentimentos = atualizarConsentimento(lerConsentimentos(values), "memoria", memoria, agora)
      consentimentos = atualizarConsentimento(consentimentos, "saude", saudeConsentida, agora)
      const perfil = montarPerfil(respostas, saudeConsentida, agora)

      const revogando = lerConsentimentos(values).memoria.aceito && !memoria
      // A revogação da memória precisa chegar ao servidor; o restante não depende da IA para ser gravado.
      if (revogando) await definirConsentimentoMemoria(user.id, { memoria, saude: saudeConsentida })
      await save("consentimentos_ia", consentimentos)
      await save("perfil", perfil)
      let aviso = "Perfil e preferências salvos."
      if (!revogando) {
        try {
          await definirConsentimentoMemoria(user.id, { memoria, saude: saudeConsentida })
          if (memoria) await salvarPerfilIA(user.id, perfilParaApi(perfil, saudeConsentida))
        } catch {
          aviso = "Perfil salvo. A IA ainda não o recebeu; o app tenta de novo na próxima abertura."
        }
      }
      onSalvo?.(aviso)
      onFechar()
    })
  }

  function personalizarDepois() {
    if (modo === "editar") return onFechar()
    void action.run(async () => {
      await save("perfil", { ...inicial, pulado: true })
      onFechar()
    })
  }

  function fecharPeloSistema() {
    if (action.busy) return
    if (passo.etapa > 1) voltar()
    else personalizarDepois()
  }

  function cartoesDeObjetivos() {
    return OBJETIVOS.map(objetivo => (
      <CartaoOpcao key={objetivo.chave} icone={objetivo.icone} titulo={objetivo.titulo}
        marcado={respostas.objetivos.includes(objetivo.chave)}
        onPress={() => alternarObjetivo(objetivo.chave)} />
    ))
  }

  function perguntasDaArea(area: AreaPerguntas) {
    return (
      <>
        {area === "alimentacao" && (
          <>
            <GrupoChips titulo="Qual é seu objetivo?" opcoes={OPCOES.objetivoAlimentar} unica
              escolha={respostas.objetivoAlimentar} onChange={v => mudar("objetivoAlimentar", v)} placeholderOutro="Ex.: ter mais disposição à tarde" />
            <GrupoChips titulo="Como você se alimenta?" opcoes={OPCOES.padraoAlimentar} unica
              escolha={respostas.padraoAlimentar} onChange={v => mudar("padraoAlimentar", v)} placeholderOutro="Ex.: flexitariano" />
            <GrupoChips titulo="Tem alguma restrição ou alergia?" opcoes={OPCOES.restricoes}
              escolha={respostas.restricoes} onChange={v => mudar("restricoes", v)} placeholderOutro="Separe por vírgula. Ex.: soja, castanhas" />
          </>
        )}
        {area === "fisico" && (
          <>
            <GrupoChips titulo="Qual é seu objetivo?" opcoes={OPCOES.objetivoTreino} unica
              escolha={respostas.objetivoTreino} onChange={v => mudar("objetivoTreino", v)} placeholderOutro="Ex.: voltar a correr" />
            <GrupoChips titulo="Quais atividades você pratica?" opcoes={OPCOES.atividades}
              escolha={respostas.atividades} onChange={v => mudar("atividades", v)} placeholderOutro="Separe por vírgula. Ex.: yoga, dança" />
            <ListaRadio titulo="Com que frequência?" opcoes={OPCOES.frequencia}
              escolha={respostas.frequencia} onChange={v => mudar("frequencia", v)} />
            <GrupoChips titulo="Alguma limitação física?" opcoes={OPCOES.limitacoes}
              escolha={respostas.limitacoes} onChange={v => mudar("limitacoes", v)} placeholderOutro="Separe por vírgula. Ex.: tendinite no punho" />
          </>
        )}
        {area === "estudos" && (
          <GrupoChips titulo="Quando você costuma estudar?" opcoes={OPCOES.horariosEstudo}
            escolha={respostas.horariosEstudo} onChange={v => mudar("horariosEstudo", v)} placeholderOutro="Ex.: 19h às 21h" />
        )}
      </>
    )
  }

  function opcoesDePrivacidade() {
    return (
      <>
        <View style={styles.lista}>
          <CartaoOpcao titulo="Ativar memória dos agentes" marcado={memoria} disabled={action.busy}
            descricao="Permite utilizar suas preferências para personalizar conversas futuras."
            onPress={() => {
              setMemoria(!memoria)
              if (memoria) setSaude(false)
            }} />
          <CartaoOpcao titulo="Permitir o uso de informações de saúde" marcado={saude} disabled={action.busy}
            descricao="Autoriza o tratamento de informações sensíveis de saúde para a finalidade informada. Liga também a memória."
            onPress={() => {
              setSaude(!saude)
              if (!saude) setMemoria(true)
            }} />
        </View>
        {saude && (
          <CampoTexto rotulo="Condições de saúde (opcional, separe por vírgula)" valor={respostas.condicaoSaude}
            onChange={v => mudar("condicaoSaude", v)} placeholder="Ex.: diabetes, hipertensão" />
        )}
      </>
    )
  }

  /** Edição pelo Perfil: o que foi respondido, separado em abas. */
  function telaDeEdicao() {
    const abas: { chave: typeof abaEscolhida; nome: string }[] = [
      { chave: "objetivos", nome: "Objetivos" },
      ...areas.map(a => ({ chave: a, nome: AREAS[a].nome })),
      { chave: "privacidade", nome: "Privacidade" },
    ]
    const aba = abas.some(item => item.chave === abaEscolhida) ? abaEscolhida : "objetivos"
    return (
      <View style={styles.body}>
        <View style={styles.cabecalhoLinha}>
          <View style={{ flex: 1 }}>
            <Titulo texto="Editar perfil e rotina" apoio="Mude só o que quiser. As suas respostas atuais estão marcadas." />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar sem salvar" disabled={action.busy} onPress={onFechar}
            style={({ pressed }) => [styles.iconeBotao, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="close" color={color.ink} size={20} />
          </Pressable>
        </View>
        <View style={styles.chips} accessibilityRole="tablist">
          {abas.map(item => {
            const ativa = item.chave === aba
            return (
              <Pressable key={item.chave} accessibilityRole="tab" accessibilityState={{ selected: ativa }}
                onPress={() => { setAba(item.chave); scroll.current?.scrollTo({ y: 0, animated: false }) }}
                style={({ pressed }) => [styles.aba, {
                  backgroundColor: ativa ? color.lime : color.surface,
                  borderColor: ativa ? color.ink : color.line,
                  opacity: pressed ? 0.6 : 1,
                }]}>
                <Text style={[styles.abaTexto, { color: ativa ? tones.onAction : color.ink }]}>{item.nome}</Text>
              </Pressable>
            )
          })}
        </View>
        {aba === "objetivos" && <View style={styles.lista}>{cartoesDeObjetivos()}</View>}
        {aba !== "objetivos" && aba !== "privacidade" && <View style={styles.lista}>{perguntasDaArea(aba)}</View>}
        {aba === "privacidade" && opcoesDePrivacidade()}
      </View>
    )
  }

  const area = passo.etapa === 2 ? areas[passo.area] : undefined
  const quantos = respostas.objetivos.length

  if (modo === "editar") return (
    <Modal visible transparent animationType={reduced ? "none" : "fade"} onRequestClose={() => { if (!action.busy) onFechar() }}>
      <SafeAreaView style={[styles.overlay, { backgroundColor: tones.canvas }]}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>
          <View accessibilityViewIsModal style={[styles.card, { backgroundColor: color.paper }]}>
            {telaDeEdicao()}
            <Status {...action} />
            <View style={styles.acoes}>
              <BotaoPrincipal label="Salvar alterações" disabled={!quantos || action.busy} onPress={salvar} />
              <BotaoTexto label="Cancelar" disabled={action.busy} onPress={onFechar} />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )

  return (
    <Modal visible transparent animationType={reduced ? "none" : "fade"} onRequestClose={fecharPeloSistema}>
      <SafeAreaView style={[styles.overlay, { backgroundColor: tones.canvas }]}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>
          <View accessibilityViewIsModal style={[styles.card, { backgroundColor: color.paper }]}>
            <Cabecalho passo={passo} onVoltar={passo.etapa > 1 && !action.busy ? voltar : undefined} />

            <MotionIn key={passo.etapa === 2 ? `2-${passo.area}` : passo.etapa} distance={6}>
              <View style={styles.body}>
                {passo.etapa === 1 && (
                  <>
                    <Titulo texto="O que você quer cultivar?"
                      apoio="Escolha seus objetivos. Vamos adaptar sua experiência ao que realmente importa para você." />
                    <View style={styles.lista}>
                      {cartoesDeObjetivos()}
                    </View>
                  </>
                )}

                {area && (
                  <>
                    <Icon name={AREAS[area].icone} color={color.ink} size={28} />
                    <Titulo texto={AREAS[area].titulo} apoio={AREAS[area].texto} />
                    {areas.length > 1 && (
                      <Text style={[styles.subetapa, { color: color.muted }]}>
                        {AREAS[area].nome} · área {(passo as { area: number }).area + 1} de {areas.length}
                      </Text>
                    )}
                    {perguntasDaArea(area)}
                  </>
                )}

                {passo.etapa === 3 && (
                  <>
                    <Icon name="shield" color={color.ink} size={28} />
                    <Titulo texto="Seus dados, suas escolhas."
                      apoio="Você decide quais informações os agentes podem utilizar." />
                    {opcoesDePrivacidade()}
                    <Text style={[styles.rodape, { color: color.muted }]}>
                      Você poderá alterar suas permissões depois, em Perfil → Privacidade. O aplicativo continua disponível mesmo sem essas autorizações.
                    </Text>
                  </>
                )}
              </View>
            </MotionIn>

            <Status {...action} />

            <View style={styles.acoes}>
              {passo.etapa === 1 && (
                <BotaoPrincipal disabled={!quantos || action.busy} onPress={avancar}
                  label={quantos ? `Continuar · ${quantos} ${quantos === 1 ? "objetivo selecionado" : "objetivos selecionados"}` : "Escolha pelo menos um objetivo"} />
              )}
              {passo.etapa === 2 && <BotaoPrincipal label="Continuar" disabled={action.busy} onPress={avancar} />}
              {passo.etapa === 3 && (
                <BotaoPrincipal label="Começar a utilizar o Cultiva"
                  disabled={action.busy} onPress={salvar} />
              )}
              {passo.etapa === 1 && (
                <BotaoTexto label="Personalizar depois" disabled={action.busy} onPress={personalizarDepois} />
              )}
              {passo.etapa === 2 && <BotaoTexto label="Pular esta etapa" disabled={action.busy} onPress={avancar} />}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

export function OnboardingInicialModal() {
  const { values } = usePreferences()
  const [fechado, setFechado] = useState(false)
  if (fechado || values.perfil !== undefined) return null
  return <OnboardingModal modo="inicial" onFechar={() => setFechado(true)} />
}

function Cabecalho({ passo, onVoltar, onFechar }: { passo: Passo; onVoltar?: () => void; onFechar?: () => void }) {
  const color = usePalette()
  return (
    <View style={styles.cabecalho}>
      <View style={styles.cabecalhoLinha}>
        {passo.etapa === 1
          ? <CultivaBrand />
          : (
            <Pressable accessibilityRole="button" accessibilityLabel="Voltar à etapa anterior" disabled={!onVoltar} onPress={onVoltar}
              style={({ pressed }) => [styles.iconeBotao, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={styles.setaVoltar}><Icon name="arrow" color={color.ink} size={22} /></View>
            </Pressable>
          )}
        <View style={styles.cabecalhoDireita}>
          <Text style={[styles.contador, { color: color.muted }]}>Etapa {passo.etapa} de 3</Text>
          {onFechar && (
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar sem salvar" onPress={onFechar}
              style={({ pressed }) => [styles.iconeBotao, { opacity: pressed ? 0.6 : 1 }]}>
              <Icon name="close" color={color.ink} size={20} />
            </Pressable>
          )}
        </View>
      </View>
      <View style={styles.progresso} accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: 3, now: passo.etapa, text: `Etapa ${passo.etapa} de 3` }}>
        {[1, 2, 3].map(n => (
          <View key={n} style={[styles.segmento, { backgroundColor: n <= passo.etapa ? color.ink : color.line }]} />
        ))}
      </View>
    </View>
  )
}

function Titulo({ texto, apoio }: { texto: string; apoio: string }) {
  const color = usePalette()
  return (
    <View style={{ gap: 6 }}>
      <Text accessibilityRole="header" style={[styles.titulo, { color: color.ink }]}>{texto}</Text>
      <Text style={[styles.apoio, { color: color.muted }]}>{apoio}</Text>
    </View>
  )
}

function CartaoOpcao({ titulo, descricao, icone, marcado, disabled, onPress }: {
  titulo: string
  descricao?: string
  icone?: IconName
  marcado: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const color = usePalette()
  const ink = marcado ? tones.onAction : color.ink
  return (
    <MotionPressable accessibilityRole="checkbox" accessibilityState={{ checked: marcado, disabled }} accessibilityHint={descricao}
      disabled={disabled} onPress={onPress}
      style={[styles.cartao, {
        backgroundColor: marcado ? color.lime : color.surface,
        borderColor: marcado ? color.ink : color.line,
      }]}>
      {icone && <Icon name={icone} color={ink} size={21} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.cartaoTitulo, { color: ink }]}>{titulo}</Text>
        {!!descricao && <Text style={[styles.cartaoDescricao, { color: marcado ? tones.onAction : color.muted }]}>{descricao}</Text>}
      </View>
      <View style={[styles.marca, { borderColor: ink, backgroundColor: marcado ? tones.onAction : "transparent" }]}>
        {marcado && <Icon name="check" color={color.lime} size={13} />}
      </View>
    </MotionPressable>
  )
}

function GrupoChips({ titulo, opcoes, escolha, onChange, unica = false, placeholderOutro }: {
  titulo: string
  opcoes: readonly string[]
  escolha: Escolha
  onChange: (escolha: Escolha) => void
  unica?: boolean
  placeholderOutro: string
}) {
  const color = usePalette()
  const outroMarcado = escolha.marcadas.includes(OUTRO)
  return (
    <View style={[styles.grupo, { borderTopColor: color.line }]}>
      <Text style={[styles.pergunta, { color: color.ink }]}>{titulo}</Text>
      <View style={styles.chips} accessibilityRole={unica ? "radiogroup" : undefined}>
        {opcoes.map(opcao => {
          const ativo = escolha.marcadas.includes(opcao)
          return (
            <Pressable key={opcao} accessibilityRole={unica ? "radio" : "checkbox"}
              accessibilityState={unica ? { selected: ativo } : { checked: ativo }}
              onPress={() => onChange(alternar(escolha, opcao, unica))}
              style={({ pressed }) => [styles.chip, {
                backgroundColor: ativo ? color.ink : color.surface,
                borderColor: ativo ? color.ink : color.line,
                opacity: pressed ? 0.75 : 1,
              }]}>
              <Text style={[styles.chipTexto, { color: ativo ? color.paper : color.ink }]}>{opcao}</Text>
            </Pressable>
          )
        })}
      </View>
      {outroMarcado && (
        <CampoTexto rotulo={`${titulo} (outro)`} esconderRotulo valor={escolha.outro} placeholder={placeholderOutro}
          onChange={outro => onChange({ ...escolha, outro })} />
      )}
    </View>
  )
}

function ListaRadio({ titulo, opcoes, escolha, onChange }: {
  titulo: string
  opcoes: readonly string[]
  escolha: Escolha
  onChange: (escolha: Escolha) => void
}) {
  const color = usePalette()
  return (
    <View style={[styles.grupo, { borderTopColor: color.line }]} accessibilityRole="radiogroup">
      <Text style={[styles.pergunta, { color: color.ink }]}>{titulo}</Text>
      {opcoes.map(opcao => {
        const ativo = escolha.marcadas.includes(opcao)
        return (
          <Pressable key={opcao} accessibilityRole="radio" accessibilityState={{ selected: ativo }}
            onPress={() => onChange(alternar(escolha, opcao, true))}
            style={({ pressed }) => [styles.radioLinha, { opacity: pressed ? 0.7 : 1 }]}>
            <View style={[styles.radio, { borderColor: ativo ? color.ink : color.muted }]}>
              {ativo && <View style={[styles.radioPonto, { backgroundColor: color.ink }]} />}
            </View>
            <Text style={[styles.radioTexto, { color: color.ink }]}>{opcao}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function CampoTexto({ rotulo, esconderRotulo, valor, onChange, placeholder }: {
  rotulo: string
  esconderRotulo?: boolean
  valor: string
  onChange: (valor: string) => void
  placeholder: string
}) {
  const color = usePalette()
  const [focado, setFocado] = useState(false)
  return (
    <View style={{ gap: 4 }}>
      {!esconderRotulo && <Text style={[styles.pergunta, { color: color.ink }]}>{rotulo}</Text>}
      <TextInput accessibilityLabel={rotulo} value={valor} onChangeText={onChange} maxLength={300}
        placeholder={placeholder} placeholderTextColor={color.muted}
        onFocus={() => setFocado(true)} onBlur={() => setFocado(false)}
        style={[styles.campo, {
          borderColor: color.muted,
          backgroundColor: color.surface,
          color: color.ink,
          outlineColor: color.ink,
          outlineWidth: focado ? 2 : 0,
        }]} />
    </View>
  )
}

function BotaoPrincipal({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  const color = usePalette()
  return (
    <MotionPressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.principal, { backgroundColor: color.ink, opacity: disabled ? 0.45 : 1 }]}>
      <Text style={[styles.principalTexto, { color: color.paper }]}>{label}</Text>
    </MotionPressable>
  )
}

function BotaoTexto({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  const color = usePalette()
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.secundario, { opacity: pressed || disabled ? 0.6 : 1 }]}>
      <Text style={[styles.secundarioTexto, { color: color.muted }]}>{label}</Text>
    </Pressable>
  )
}

export const ROTULOS_CONSENTIMENTO: { chave: ChaveConsentimento; titulo: string }[] = [
  { chave: "checkin", titulo: "Compartilhar check-in e agenda (até 30 dias) com agentes" },
  { chave: "nutricao", titulo: "Compartilhar plano e registros de Nutrição" },
  { chave: "saude_fisica", titulo: "Compartilhar treino ativo de Saúde Física" },
  { chave: "estudos", titulo: "Compartilhar matérias, tarefas e minutos de foco de Estudos" },
  { chave: "memoria", titulo: "Permitir memória e perfil nos agentes" },
  { chave: "saude", titulo: "Consentir condição de saúde (dado sensível)" },
  { chave: "audio", titulo: "Permitir transcrição de áudio no servidor do Cultiva" },
]

const styles = StyleSheet.create({
  aba: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  abaTexto: { fontSize: 14, fontWeight: "700" },
  overlay: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: "center", padding: 12 },
  card: { width: "100%", maxWidth: 560, alignSelf: "center", borderRadius: 22, padding: 18, gap: 18 },
  cabecalho: { gap: 12 },
  cabecalhoLinha: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  cabecalhoDireita: { flexDirection: "row", alignItems: "center", gap: 4 },
  contador: { fontSize: 13, fontWeight: "600" },
  iconeBotao: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  setaVoltar: { transform: [{ rotate: "180deg" }] },
  progresso: { flexDirection: "row", gap: 6 },
  segmento: { flex: 1, height: 4, borderRadius: 2 },
  body: { gap: 16 },
  titulo: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  apoio: { fontSize: 15, lineHeight: 21 },
  subetapa: { fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4 },
  lista: { gap: 10 },
  cartao: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  cartaoTitulo: { fontSize: 16, fontWeight: "600" },
  cartaoDescricao: { fontSize: 13, lineHeight: 18 },
  marca: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  grupo: { gap: 10, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  pergunta: { fontSize: 15, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
  chipTexto: { fontSize: 14, fontWeight: "600" },
  radioLinha: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  radioPonto: { width: 10, height: 10, borderRadius: 5 },
  radioTexto: { fontSize: 15 },
  campo: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  rodape: { fontSize: 13, lineHeight: 18 },
  acoes: { gap: 4 },
  principal: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  principalTexto: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  secundario: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  secundarioTexto: { fontSize: 14, fontWeight: "600" },
})
