import { useState } from "react"
import { chamarIA } from "./ia"
import {
  areasDoPerfil, atualizarPerfil, escolherPermissao, escolhasDoPerfil, gruposDoPerfil, lerPerfil, limiteResposta,
  permissoes, permissoesDoPerfil, sincronizarConsentimentoMemoria, termosDoPerfil, ultimoConsentimento,
  type EscolhasDoPerfil, type Perfil, type PermissaoDoPerfil, type RespostasDoPerfil,
} from "./onboarding"
import { usePreferences } from "./preferences"
import { ProfileSection, SettingsToggle } from "./profile-view"
import { useAccount } from "./session"
import { Button, Card, Copy, Field, Page, Status, useAction } from "./ui"

const dataConsentimento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })

function useEdicaoDoPerfil() {
  const { id } = useAccount()
  const { values, savePerfil } = usePreferences()
  const action = useAction()
  const perfil = lerPerfil(values.perfil)

  async function sincronizar(novo: Perfil) {
    if (!novo.memoriaPendente) return
    await sincronizarConsentimentoMemoria(id, novo, (caminho, corpo) =>
      chamarIA(caminho, corpo, { metodo: "PUT", timeoutMs: 15_000, usuarioId: id }))
    await savePerfil(novo, { ...novo, memoriaPendente: false, revogacaoPendente: false })
  }

  async function salvar(novo: Perfil, anterior: unknown) {
    const salvo = await savePerfil(anterior, novo)
    await sincronizar(salvo)
  }

  return {
    perfil, action, salvar, valor: values.perfil,
    pular: () => action.run(async () => { await savePerfil(values.perfil, { ...perfil, questionario: "pulado" }) }),
    tentarSincronizar: () => action.run(() => sincronizar(values.perfil as Perfil)),
  }
}

function Permissoes({
  escolhas, perfil, ocupado, alterar,
}: {
  escolhas: EscolhasDoPerfil
  perfil?: Perfil
  ocupado: boolean
  alterar: (permissao: PermissaoDoPerfil, autorizado: boolean) => void
}) {
  return (
    <>
      {permissoes.map(permissao => {
        const { titulo, descricao } = permissoesDoPerfil[permissao]
        const registro = perfil && ultimoConsentimento(perfil, permissao)
        const data = Date.parse(registro?.registradoEm ?? "")
        return (
          <ProfileSection key={permissao}>
            <SettingsToggle label={titulo} enabled={escolhas[permissao]}
              disabled={ocupado || (permissao === "saude" && !escolhas.memoria)}
              change={autorizado => alterar(permissao, autorizado)} />
            <Copy muted label={descricao} />
            {!!registro && Number.isFinite(data) && (
              <Copy muted label={`${registro.autorizado ? "Autorizado" : "Desativado"} em ${dataConsentimento.format(data)} · Termo ${registro.versao}`} />
            )}
          </ProfileSection>
        )
      })}
    </>
  )
}

export function ConfiguracoesDeConsentimento() {
  const { perfil, action, salvar, tentarSincronizar, valor } = useEdicaoDoPerfil()
  const escolhas = escolhasDoPerfil(perfil)
  return (
    <>
      <Copy heading label="Permissões da IA" />
      <Copy muted label={`Termo ${termosDoPerfil}. Você pode desativar as permissões a qualquer momento.`} />
      <Permissoes escolhas={escolhas} perfil={perfil} ocupado={action.busy}
        alterar={(permissao, autorizado) => void action.run(() =>
          salvar(atualizarPerfil(perfil, escolherPermissao(escolhas, permissao, autorizado)), valor))} />
      {perfil.memoriaPendente && (
        <>
          <Copy label="A mudança na memória foi salva na conta e aguarda confirmação do servidor da IA." />
          <Button label="Sincronizar memória" selected={false} disabled={action.busy}
            onPress={() => void tentarSincronizar()} />
        </>
      )}
      <Status {...action} />
    </>
  )
}

export function ResumoDoQuestionario() {
  const { values } = usePreferences()
  const perfil = lerPerfil(values.perfil)
  const campos: [string, string][] = areasDoPerfil.flatMap(area => Object.entries(gruposDoPerfil[area].campos))
  campos.push(["condicaoSaude", "Condição de saúde"])
  const preenchidos = campos.flatMap(([campo, titulo]) => {
    const texto = perfil.respostas[campo as keyof RespostasDoPerfil]
    return texto ? [{ campo, titulo, texto }] : []
  })
  if (!preenchidos.length) return <Copy muted label="Você ainda não preencheu o questionário." />
  return (
    <>
      {preenchidos.map(({ campo, titulo, texto }) => (
        <ProfileSection key={campo}>
          <Copy muted label={titulo} />
          <Copy label={texto} />
        </ProfileSection>
      ))}
    </>
  )
}

export function QuestionarioDoPerfil({ voltar }: { voltar?: () => void }) {
  const { perfil, action, salvar, pular, valor } = useEdicaoDoPerfil()
  const [base, setBase] = useState(valor)
  const [respostas, setRespostas] = useState(perfil.respostas)
  const [escolhas, setEscolhas] = useState(() => escolhasDoPerfil(perfil))
  const desatualizado = base !== valor
  const editar = (campo: keyof RespostasDoPerfil, value: string) =>
    setRespostas(atual => ({ ...atual, [campo]: value }))

  function salvarQuestionario() {
    void action.run(async () => {
      const novo = atualizarPerfil(perfil, escolhas, respostas)
      await salvar({ ...novo, questionario: "concluido" }, base)
      voltar?.()
    })
  }

  return (
    <Page title={voltar ? "Editar questionário" : "Monte seu perfil"}
      subtitle="Conte um pouco sobre seus objetivos e sua rotina. Todas as respostas são opcionais.">
      {!voltar && <Button label="Pular" selected={false} disabled={action.busy}
        onPress={() => void pular()} />}
      {areasDoPerfil.map(area => {
        const { titulo, campos } = gruposDoPerfil[area]
        return (
          <Card key={area}>
            <Copy heading label={titulo} />
            {Object.entries(campos).map(([campo, label]) => (
              <Field key={campo} label={label} value={respostas[campo as keyof RespostasDoPerfil] ?? ""}
                onChangeText={(value: string) => editar(campo as keyof RespostasDoPerfil, value)}
                maxLength={limiteResposta} editable={!action.busy} />
            ))}
          </Card>
        )
      })}
      <Copy heading label="Permissões da IA" />
      <Copy muted label={`Termo ${termosDoPerfil}. Nesta versão, as respostas ficam na sua conta. Você pode rever cada permissão pelo Perfil.`} />
      <Permissoes escolhas={escolhas} ocupado={action.busy} alterar={(permissao, autorizado) => {
        const novasEscolhas = escolherPermissao(escolhas, permissao, autorizado)
        setEscolhas(novasEscolhas)
        if (!novasEscolhas.saude) editar("condicaoSaude", "")
      }} />
      {escolhas.saude && (
        <Card>
          <Field label="Condição de saúde (opcional)" value={respostas.condicaoSaude ?? ""}
            onChangeText={(value: string) => editar("condicaoSaude", value)} maxLength={limiteResposta} editable={!action.busy} />
        </Card>
      )}
      <Status {...action} />
      {desatualizado && !action.busy && (
        <Button label="Carregar perfil salvo" selected={false} onPress={() => {
          setBase(valor)
          setRespostas(perfil.respostas)
          setEscolhas(escolhasDoPerfil(perfil))
        }} />
      )}
      <Button label="Salvar perfil" icon="check" variant="highlight" disabled={action.busy || desatualizado} onPress={salvarQuestionario} />
      {!!voltar && <Button label="Voltar ao Perfil" selected={false} disabled={action.busy} onPress={voltar} />}
    </Page>
  )
}
