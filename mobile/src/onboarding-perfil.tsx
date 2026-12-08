import { useState } from "react"
import {
  atualizarConsentimento,
  lerConsentimentos,
  perfilParaApi,
  VERSAO_TERMO_IA,
  type ChaveConsentimento,
  type PerfilOnboardingLocal,
} from "./consentimentos"
import { definirConsentimentoMemoria, salvarPerfilIA } from "./ia"
import { usePreferences } from "./preferences"
import { ProfileSection, ProfileSheet, SettingsToggle } from "./profile-view"
import { useAccount } from "./session"
import { Button, Copy, Field, Row, Status, useAction } from "./ui"

function juntarLista(itens?: string[]) {
  return (itens ?? []).join(", ")
}

function separarLista(texto: string) {
  return texto.split(",").map(s => s.trim()).filter(Boolean)
}

export function OnboardingPerfilForm({ onFechar, onSalvo }: {
  onFechar: () => void
  onSalvo?: (mensagem: string) => void
}) {
  const user = useAccount()
  const { values, save } = usePreferences()
  const action = useAction()
  const inicial = (values.perfil as PerfilOnboardingLocal | undefined) ?? {}
  const consentimentosIniciais = lerConsentimentos(values)

  const [objetivoAlimentar, setObjetivoAlimentar] = useState(inicial.objetivo_alimentar ?? "")
  const [padraoAlimentar, setPadraoAlimentar] = useState(inicial.padrao_alimentar ?? "")
  const [restricoes, setRestricoes] = useState(juntarLista(inicial.restricao_alergia))
  const [objetivoTreino, setObjetivoTreino] = useState(inicial.objetivo_treino ?? "")
  const [atividades, setAtividades] = useState(juntarLista(inicial.atividade_praticada))
  const [frequencia, setFrequencia] = useState(inicial.frequencia_treino ?? "")
  const [limitacoes, setLimitacoes] = useState(juntarLista(inicial.limitacao_fisica))
  const [horariosEstudo, setHorariosEstudo] = useState(inicial.horarios_estudo ?? "")
  const [condicaoSaude, setCondicaoSaude] = useState(juntarLista(inicial.condicao_saude))

  const [memoria, setMemoria] = useState(consentimentosIniciais.memoria.aceito)
  const [saude, setSaude] = useState(consentimentosIniciais.saude.aceito)

  function salvar() {
    void action.run(async () => {
      const agora = new Date().toISOString()
      let proxConsentimentos = atualizarConsentimento(lerConsentimentos(values), "memoria", memoria, agora)
      proxConsentimentos = atualizarConsentimento(proxConsentimentos, "saude", memoria && saude, agora)

      const perfil: PerfilOnboardingLocal = {
        objetivo_alimentar: objetivoAlimentar.trim() || undefined,
        padrao_alimentar: padraoAlimentar.trim() || undefined,
        restricao_alergia: separarLista(restricoes),
        objetivo_treino: objetivoTreino.trim() || undefined,
        atividade_praticada: separarLista(atividades),
        frequencia_treino: frequencia.trim() || undefined,
        limitacao_fisica: separarLista(limitacoes),
        horarios_estudo: horariosEstudo.trim() || undefined,
        condicao_saude: separarLista(condicaoSaude),
        concluido_em: agora,
        pulado: false,
      }

      await definirConsentimentoMemoria(user.id, { memoria, saude: memoria && saude })
      await save("consentimentos_ia", proxConsentimentos)
      await save("perfil", perfil)
      if (memoria) {
        await salvarPerfilIA(user.id, perfilParaApi(perfil, memoria && saude))
      }
      onSalvo?.("Perfil e preferências salvos.")
      onFechar()
    })
  }

  function pular() {
    void action.run(async () => {
      const perfil: PerfilOnboardingLocal = {
        ...inicial,
        pulado: true,
      }
      await save("perfil", perfil)
      onFechar()
    })
  }

  return (
    <>
      <Copy muted label="Preencha só o que quiser compartilhar para personalizar as respostas dos agentes. Você pode pular ou editar depois no Perfil." />

      <ProfileSection>
        <Copy heading label="Nutrição" />
        <Field label="Objetivo alimentar" value={objetivoAlimentar} onChangeText={setObjetivoAlimentar} maxLength={160} placeholder="Ex.: ter mais energia" />
        <Field label="Padrão alimentar" value={padraoAlimentar} onChangeText={setPadraoAlimentar} maxLength={160} placeholder="Ex.: vegetariano, onívoro" />
        <Field label="Restrições ou alergias (separe por vírgula)" value={restricoes} onChangeText={setRestricoes} maxLength={300} placeholder="Ex.: lactose, amendoim" />
      </ProfileSection>

      <ProfileSection>
        <Copy heading label="Saúde Física" />
        <Field label="Objetivo de treino" value={objetivoTreino} onChangeText={setObjetivoTreino} maxLength={160} placeholder="Ex.: resistência" />
        <Field label="Atividades praticadas (separe por vírgula)" value={atividades} onChangeText={setAtividades} maxLength={300} placeholder="Ex.: caminhada, musculação" />
        <Field label="Frequência" value={frequencia} onChangeText={setFrequencia} maxLength={160} placeholder="Ex.: 3 vezes por semana" />
        <Field label="Limitações físicas (separe por vírgula)" value={limitacoes} onChangeText={setLimitacoes} maxLength={300} placeholder="Ex.: dor no joelho" />
      </ProfileSection>

      <ProfileSection>
        <Copy heading label="Estudos" />
        <Field label="Horários de estudo" value={horariosEstudo} onChangeText={setHorariosEstudo} maxLength={160} placeholder="Ex.: noite, 19h às 21h" />
      </ProfileSection>

      <ProfileSection>
        <Copy heading label="Memória e condição de saúde" />
        <Copy muted label={`Termo versão ${VERSAO_TERMO_IA}. A memória permite que os agentes usem seu perfil nas conversas.`} />
        <SettingsToggle label="Permitir memória dos agentes" enabled={memoria} disabled={action.busy}
          change={v => {
            setMemoria(v)
            if (!v) setSaude(false)
          }} />
        <SettingsToggle label="Consentir uso de condição de saúde (dado sensível)" enabled={saude} disabled={action.busy || !memoria}
          change={v => setSaude(v)} />
        {saude && (
          <Field label="Condições de saúde (separe por vírgula)" value={condicaoSaude} onChangeText={setCondicaoSaude} maxLength={300} placeholder="Ex.: diabetes, hipertensão" />
        )}
      </ProfileSection>

      <Status {...action} />
      <Row>
        <Button label="Salvar perfil" icon="check" disabled={action.busy} onPress={salvar} />
        <Button label="Pular" icon="arrow" selected={false} disabled={action.busy} onPress={pular} />
      </Row>
    </>
  )
}

export function OnboardingInicialModal() {
  const { values, save } = usePreferences()
  const [fechado, setFechado] = useState(false)

  if (fechado || values.perfil !== undefined) return null

  return (
    <ProfileSheet title="Personalize sua experiência" close={() => {
      setFechado(true)
      void save("perfil", { pulado: true })
    }}>
      <OnboardingPerfilForm onFechar={() => setFechado(true)} />
    </ProfileSheet>
  )
}

export const ROTULOS_CONSENTIMENTO: { chave: ChaveConsentimento; titulo: string }[] = [
  { chave: "checkin", titulo: "Compartilhar check-in do dia com agentes" },
  { chave: "nutricao", titulo: "Compartilhar plano e registros de Nutrição" },
  { chave: "saude_fisica", titulo: "Compartilhar treino ativo de Saúde Física" },
  { chave: "estudos", titulo: "Compartilhar matérias e tarefas de Estudos" },
  { chave: "memoria", titulo: "Permitir memória e perfil nos agentes" },
  { chave: "saude", titulo: "Consentir condição de saúde (dado sensível)" },
]
