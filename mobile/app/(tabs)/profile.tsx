import { useCallback, useEffect, useState } from "react"
import { Alert, AppState, Linking, Platform } from "react-native"
import { useFocusEffect, useRouter } from "expo-router"
import * as ImagePicker from "expo-image-picker"
import { randomUUID } from "expo-crypto"
import { useAccount } from "../../src/session"
import { client, fail, remove } from "../../src/backend"
import { lerBytes, tipoDe } from "../../src/arquivos"
import { usePreferences } from "../../src/preferences"
import { ReminderSettings } from "../../src/reminder-settings"
import { clearReminders } from "../../src/reminders"
import { sincronizarPerfilIA } from "../../src/sincronizar-perfil"
import { apagarHistoricoDaIA, definirConsentimentoMemoria, salvarPerfilIA } from "../../src/ia"
import { deleteAccountAfterAiCleanup } from "../../src/account-actions"
import { atualizarConsentimento, lerConsentimentos, perfilParaApi, VERSAO_TERMO_IA, type ChaveConsentimento, type PerfilOnboardingLocal } from "../../src/consentimentos"
import { OnboardingModal, ROTULOS_CONSENTIMENTO } from "../../src/onboarding-perfil"
import { AccountPanel, ProfileSection, ProfileSheet, SettingsRow, SettingsToggle, ThemePreviews, type ThemeName } from "../../src/profile-view"
import { Button, Copy, Field, Page, Row, Status, themes, useAction } from "../../src/ui"
import { validateEmail, validatePassword } from "../../../src/lib/validation"

type Panel = "account" | "reminders" | "safety" | "privacy" | "onboarding"
const headings: Record<Panel, string> = {
  account: "Editar perfil",
  reminders: "Lembretes",
  safety: "Cuidado e segurança",
  privacy: "Dados e privacidade",
  onboarding: "Perfil e rotina para a IA",
}
const consentFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" })
const maxProfilePhotoBytes = 5 * 1024 * 1024

function ownProfilePhotoPath(path: unknown, userId: string) {
  return typeof path === "string" && path.startsWith(`${userId}/`) && !path.includes("..")
    ? path
    : undefined
}

function confirmDelete(title: string, description: string, label: string, removeItem: () => void) {
  Alert.alert(title, description, [
    { text: "Cancelar", style: "cancel" },
    { text: label, style: "destructive", onPress: removeItem },
  ])
}

export default function Profile() {
  const router = useRouter()
  const user = useAccount()
  const { values, save } = usePreferences()
  const action = useAction()
  const [panel, setPanel] = useState<Panel>()
  const [notice, setNotice] = useState("")
  const [sessionNotice, setSessionNotice] = useState("")
  const [draftName, setDraftName] = useState("")
  const [emailDraft, setEmailDraft] = useState("")
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [contactName, setContactName] = useState("")
  const [phone, setPhone] = useState("")
  const [photoUri, setPhotoUri] = useState("")

  const name = typeof user.user_metadata.name === "string" ? user.user_metadata.name : ""
  const photoPath = ownProfilePhotoPath(user.user_metadata.avatar_path, user.id)
  const consent = typeof user.user_metadata.consent_at === "string" ? Date.parse(user.user_metadata.consent_at) : NaN
  const ageConsent = typeof user.user_metadata.age_confirmed_at === "string"
    ? Date.parse(user.user_metadata.age_confirmed_at)
    : NaN
  const contact = values.contact as { name?: string; phone?: string } | null | undefined
  const consentimentos = lerConsentimentos(values)
  const sharing = consentimentos.checkin.aceito
  const sharingChats = values.share_conversations === true
  const theme = typeof values.theme === "string" && Object.hasOwn(themes, values.theme)
    ? values.theme as ThemeName
    : "punk"

  useFocusEffect(useCallback(() => {
    let focused = true
    let refreshing = false
    async function refreshSession() {
      if (!focused || refreshing) return
      refreshing = true
      try {
        const { data, error } = await client().auth.refreshSession()
        if (error) throw error
        if (!data.session) throw new Error("Nenhuma sessão ativa.")
        if (focused) setSessionNotice("")
      } catch {
        if (focused) setSessionNotice("Não foi possível renovar a sessão. Verifique a conexão e tente novamente.")
      } finally {
        refreshing = false
      }
    }
    void refreshSession()
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void refreshSession()
    })
    return () => {
      focused = false
      subscription.remove()
    }
  }, []))

  useEffect(() => {
    let canceled = false
    if (!photoPath) {
      setPhotoUri("")
      return
    }
    void client().storage.from("profile-photos").createSignedUrl(photoPath, 60 * 60 * 24)
      .then(({ data, error }) => {
        if (canceled) return
        if (error) {
          setNotice("Não foi possível carregar a foto de perfil: " + error.message)
          return
        }
        setPhotoUri(data.signedUrl)
      })
      .catch((error: unknown) => {
        if (!canceled) {
          setNotice("Não foi possível carregar a foto de perfil: " +
            (error instanceof Error ? error.message : "Tente novamente."))
        }
      })
    return () => { canceled = true }
  }, [photoPath, user.id])

  function open(section: Panel) {
    setNotice("")
    if (section === "account") {
      setDraftName(name)
      setEmailDraft("")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    }
    if (section === "safety") {
      setContactName(contact?.name ?? "")
      setPhone(contact?.phone ?? "")
    }
    setPanel(section)
  }

  function dial(number: string) {
    void action.run(async () => { await Linking.openURL("tel:" + number) })
  }

  function changeSharing(value: boolean) {
    void changeConsent("checkin", value)
  }

  function changeConsent(chave: ChaveConsentimento, aceito: boolean) {
    void action.run(async () => {
      const proximos = atualizarConsentimento(lerConsentimentos(values), chave, aceito)
      if (chave === "memoria" || chave === "saude") {
        await definirConsentimentoMemoria(user.id, {
          memoria: proximos.memoria.aceito,
          saude: proximos.saude.aceito,
        })
        if (proximos.memoria.aceito && values.perfil) {
          await salvarPerfilIA(user.id, perfilParaApi(values.perfil as PerfilOnboardingLocal, proximos.saude.aceito))
        }
      }
      await save("consentimentos_ia", proximos)
      if (chave === "checkin") await save("share_checkin", aceito)
    })
  }

  function changeSharingChats(value: boolean) {
    void action.run(() => save("share_conversations", value))
  }

  function saveContact() {
    void action.run(async () => {
      const number = phone.replace(/[^+\d]/g, "")
      if (!contactName.trim() || !/^\+?\d{8,15}$/.test(number))
        throw new Error("Revise o nome e o telefone.")
      await save("contact", { name: contactName.trim(), phone: number })
      setNotice("Contato salvo.")
      setPanel(undefined)
    })
  }

  function chooseProfilePhoto() {
    void action.run(async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      })
      if (result.canceled) return
      const asset = result.assets[0]
      const mimeType = tipoDe(asset).toLowerCase()
      const extension = mimeType === "image/jpeg" ? "jpg"
        : mimeType === "image/png" ? "png"
        : mimeType === "image/webp" ? "webp"
        : undefined
      if (!extension) throw new Error("Selecione uma imagem JPEG, PNG ou WebP.")
      if (asset.fileSize !== undefined && asset.fileSize > maxProfilePhotoBytes)
        throw new Error("A foto precisa ter até 5 MB.")
      let image: ArrayBuffer
      try {
        image = await lerBytes(asset)
      } catch (error) {
        console.error("[profile-photo] read failed", {
          platform: Platform.OS,
          source: asset.file ? "web-file" : "local-uri",
          mimeType,
          fileSize: asset.fileSize,
          errorName: error instanceof Error ? error.name : typeof error,
          errorMessage: error instanceof Error ? error.message : String(error),
        })
        throw new Error("Não foi possível ler a foto selecionada. Tente escolher outra imagem.")
      }
      if (image.byteLength > maxProfilePhotoBytes) throw new Error("A foto precisa ter até 5 MB.")

      const storage = client().storage.from("profile-photos")
      const path = `${user.id}/${randomUUID()}.${extension}`
      fail((await storage.upload(path, image, { contentType: mimeType, upsert: false })).error)
      try {
        fail((await client().auth.updateUser({ data: { avatar_path: path } })).error)
      } catch (error) {
        const { error: cleanupError } = await storage.remove([path])
        if (cleanupError) {
          throw new Error("Não foi possível atualizar o perfil e a imagem temporária não pôde ser removida: " + cleanupError.message)
        }
        throw error
      }
      const oldPath = ownProfilePhotoPath(user.user_metadata.avatar_path, user.id)
      if (oldPath) fail((await storage.remove([oldPath])).error)
      setNotice("Foto de perfil atualizada.")
      setPanel(undefined)
    })
  }

  function removeProfilePhoto() {
    void action.run(async () => {
      const oldPath = ownProfilePhotoPath(user.user_metadata.avatar_path, user.id)
      if (!oldPath) return
      fail((await client().auth.updateUser({ data: { avatar_path: null } })).error)
      fail((await client().storage.from("profile-photos").remove([oldPath])).error)
      setNotice("Foto de perfil removida.")
    })
  }

  function changeEmail() {
    void action.run(async () => {
      const email = emailDraft.trim().toLowerCase()
      validateEmail(email)
      if (email === user.email)
        throw new Error("Informe um e-mail diferente do atual.")
      const { data, error } = await client().auth.updateUser({ email })
      fail(error)
      setEmailDraft("")
      const pendingEmail = data.user?.new_email
      if (pendingEmail) {
        setNotice(`Confirme a alteração pelo link enviado para ${pendingEmail}.`)
      } else if (data.user?.email?.toLowerCase() === email) {
        setNotice(`E-mail atualizado para ${email}.`)
      } else {
        setNotice("Solicitação enviada. Siga as instruções de confirmação enviadas por e-mail.")
      }
    })
  }

  function changePassword() {
    void action.run(async () => {
      if (!user.email) throw new Error("Não foi possível identificar o e-mail da conta.")
      validatePassword(newPassword)
      if (newPassword !== confirmPassword)
        throw new Error("A confirmação da nova senha não confere.")
      const auth = client().auth
      const { error: identityError } = await auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      })
      if (identityError)
        throw new Error("Senha atual incorreta ou não foi possível confirmar sua identidade.")
      fail((await auth.updateUser({ password: newPassword })).error)
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      const { error: signOutError } = await auth.signOut({ scope: "others" })
      if (signOutError) {
        setNotice("A senha foi alterada, mas não foi possível encerrar as outras sessões.")
        throw new Error("A senha foi alterada, mas outras sessões podem continuar ativas.")
      }
      setNotice("Senha alterada. As outras sessões foram encerradas.")
    })
  }

  function deleteConversations() {
    confirmDelete("Apagar todas as conversas?", "A exclusão do histórico é permanente.", "Apagar conversas", () =>
      void action.run(async () => {
        await apagarHistoricoDaIA(user.id)
        await remove("messages", "owner", user.id)
        // A exclusão no servidor da IA apaga também o perfil: ele é reenviado, para a restrição continuar valendo.
        await sincronizarPerfilIA(user.id, values)
        setNotice("Conversas apagadas.")
      }),
    )
  }

  function deleteAccount() {
    confirmDelete("Excluir conta e dados?", "Esta ação apaga permanentemente sua conta e seus registros no Cultiva, o histórico de chat no servidor da IA e a foto de perfil, além de cancelar os lembretes deste aparelho. Se a limpeza do histórico da IA falhar, a exclusão será interrompida.", "Excluir conta", () =>
      void action.run(async () => {
        await clearReminders()
        const photoPath = ownProfilePhotoPath(user.user_metadata.avatar_path, user.id)
        await deleteAccountAfterAiCleanup(
          () => apagarHistoricoDaIA(user.id),
          async () => {
            if (photoPath)
              fail((await client().storage.from("profile-photos").remove([photoPath])).error)
          },
          async () => fail((await client().rpc("delete_my_account")).error),
        )
        fail((await client().auth.signOut({ scope: "local" })).error)
      }),
    )
  }

  function status() {
    return <>
      <Status {...action} />
      {!!sessionNotice && <Copy muted label={sessionNotice} />}
      {!!notice && <Copy muted label={notice} />}
    </>
  }

  return (
    <Page title="Perfil" subtitle="Sua conta e preferências">
      <AccountPanel name={name} email={user.email ?? ""} photoUri={photoUri} onEdit={() => open("account")} />

      <ProfileSection>
        <SettingsRow icon="spark" title="Aparência" />
        <ThemePreviews selected={theme} disabled={action.busy}
          select={next => void action.run(() => save("theme", next))} />
      </ProfileSection>

      <ProfileSection>
        <SettingsRow icon="bell" title="Lembretes" description="Notificações neste aparelho" open={() => open("reminders")} />
      </ProfileSection>

      <ProfileSection>
        <SettingsRow icon="shield" title="Cuidado e segurança"
          description={contact?.name ? "Contato: " + contact.name : "Apoio emocional e contato de confiança"}
          open={() => open("safety")} />
        <Row>
          <Button label="CVV 188" icon="heart" selected={false} onPress={() => dial("188")} />
          {contact?.phone ? (
            <Button label="Ligar para contato" icon="user" selected={false} onPress={() => dial(contact.phone!)} />
          ) : (
            <Button label="Adicionar contato" icon="plus" selected={false} onPress={() => open("safety")} />
          )}
        </Row>
      </ProfileSection>

      <ProfileSection>
        <SettingsRow icon="record" title="Dados e privacidade" description="Consentimento e uso das informações"
          open={() => open("privacy")} />
        <SettingsRow icon="user" title="Perfil e rotina para a IA" description="Objetivos, alimentação, treino e estudos"
          open={() => open("onboarding")} />
        <SettingsToggle label="Compartilhar check-in e agenda com agentes" enabled={sharing} disabled={action.busy} change={changeSharing} />
        <SettingsToggle label="Compartilhar conversas com a equipe" enabled={sharingChats} disabled={action.busy} change={changeSharingChats} />
      </ProfileSection>

      {!panel && status()}
      <Button label="Sair da conta" icon="logout" selected={false} disabled={action.busy}
        onPress={() => void action.run(async () => {
          await clearReminders()
          fail((await client().auth.signOut()).error)
        })} />

      {panel === "onboarding" && (
        <OnboardingModal modo="editar" onFechar={() => setPanel(undefined)} onSalvo={msg => setNotice(msg)} />
      )}
      {panel && panel !== "onboarding" && (
        <ProfileSheet title={headings[panel]} close={() => { if (!action.busy) setPanel(undefined) }}>
          {panel === "account" && (
            <>
              <Copy heading label="E-mail e senha" />
              <Copy muted label={"E-mail atual: " + (user.email ?? "")} />
              {!!user.new_email && <Copy label={`Confirmação pendente para ${user.new_email}. Conclua a alteração pelo link enviado por e-mail.`} />}
              <Field label="Novo e-mail" value={emailDraft} onChangeText={setEmailDraft}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
              <Button label="Alterar e-mail" icon="check" disabled={action.busy} onPress={changeEmail} />
              <Copy muted label="A alteração só será concluída após a confirmação enviada pelo Supabase." />
              <Field label="Senha atual" value={currentPassword} onChangeText={setCurrentPassword}
                secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" />
              <Field label="Nova senha" value={newPassword} onChangeText={setNewPassword}
                secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" />
              <Copy muted label="Use pelo menos 6 caracteres." />
              <Field label="Confirmar nova senha" value={confirmPassword} onChangeText={setConfirmPassword}
                secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password" />
              <Button label="Alterar senha" icon="check" disabled={action.busy} onPress={changePassword} />
              <Copy heading label="Perfil" />
              <Button label={photoPath ? "Trocar foto de perfil" : "Adicionar foto de perfil"} icon="user"
                disabled={action.busy} onPress={chooseProfilePhoto} />
              {!!photoPath && <Button label="Remover foto de perfil" icon="trash" selected={false}
                disabled={action.busy} onPress={removeProfilePhoto} />}
              <Field label="Nome" value={draftName} onChangeText={setDraftName} maxLength={100} />
              <Button label="Salvar nome" icon="check" disabled={action.busy} onPress={() => void action.run(async () => {
                if (draftName.trim().length < 2) throw new Error("Informe um nome válido.")
                fail((await client().auth.updateUser({ data: { name: draftName.trim() } })).error)
                setNotice("Nome atualizado.")
                setPanel(undefined)
              })} />
            </>
          )}
          {panel === "reminders" && (
            <>
              <ReminderSettings />
              <Copy muted label="Para receber lembretes de tarefas, defina um horário ao criar ou editar um compromisso." />
              <Button label="Abrir Agenda" icon="calendar" selected={false} onPress={() => {
                setPanel(undefined)
                router.navigate("/agenda")
              }} />
            </>
          )}
          {panel === "safety" && (
            <>
              <Copy label="Em uma emergência, procure atendimento imediato na sua região. Você também pode ligar para sua pessoa de confiança." />
              <Button label="Apoio emocional no Brasil · CVV 188" icon="heart" selected={false} onPress={() => dial("188")} />
              <Field label="Nome do contato de confiança" value={contactName} onChangeText={setContactName} maxLength={100} />
              <Field label="Telefone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={24} />
              <Row>
                <Button label="Salvar contato" icon="check" disabled={action.busy} onPress={saveContact} />
                {!!contact?.phone && (
                  <Button label="Remover contato" icon="trash" selected={false} disabled={action.busy}
                    onPress={() => void action.run(async () => {
                      await save("contact", null)
                      setContactName("")
                      setPhone("")
                      setNotice("Contato removido.")
                    })} />
                )}
              </Row>
            </>
          )}
          {panel === "privacy" && (
            <>
              <ProfileSection>
                <Copy heading label="Consentimento e compartilhamento" />
                {Number.isFinite(consent) && <Copy muted label={"Aceite no cadastro em " + consentFormat.format(consent)} />}
                {Number.isFinite(ageConsent) && <Copy muted label={"Declaração de 18 anos ou mais em " + consentFormat.format(ageConsent)} />}
                <Copy label="Suas mensagens são processadas pela IA do Cultiva, no servidor da equipe. Se ele estiver fora do ar, o chat fica indisponível. Se a opção de IA externa (DeepSeek) aparecer no menu do chat e você a escolher, suas mensagens são enviadas ao DeepSeek, uma empresa na China. Fotos e documentos só vão ao DeepSeek se a IA do Cultiva estiver fora e você autorizar na hora. O contexto das áreas (check-in, Nutrição, Saúde Física e Estudos) só é enviado quando você autoriza abaixo, é efêmero e nunca fica salvo no servidor da IA. O check-in inclui a sua agenda: o título e o horário dos compromissos pendentes de hoje até 30 dias à frente, e a hora do seu aparelho, para o assistente planejar sem sugerir o que já passou. Com a IA externa, esse texto também vai ao DeepSeek, com e-mail, telefone e CPF mascarados, mas sem anonimizar o título dos compromissos." />
                <Copy muted label={`Versão do termo de consentimento: ${VERSAO_TERMO_IA}`} />
                {ROTULOS_CONSENTIMENTO.map(({ chave, titulo }) => (
                  <SettingsToggle key={chave} label={titulo} enabled={consentimentos[chave].aceito}
                    disabled={action.busy} change={v => changeConsent(chave, v)} />
                ))}
                <Copy label="Compartilhar conversas com a equipe é opcional e vem desligado. Ligado, o texto das suas conversas, com dados pessoais mascarados, pode ser visto pela equipe do Cultiva numa ferramenta de análise nos Estados Unidos, para melhorar as respostas. Desligado, a equipe vê só dados técnicos, como tempo de resposta e se houve citação, sem o texto. Você pode desligar quando quiser. Mensagens em que o app detecta risco nunca têm o texto compartilhado." />
                <SettingsToggle label="Compartilhar conversas com a equipe" enabled={sharingChats} disabled={action.busy} change={changeSharingChats} />
                <Copy muted label="Cada agente lembra a conversa anterior para entender perguntas curtas; apagar as conversas pelo Perfil também apaga esse histórico. Ao permitir memória, seu perfil de onboarding fica disponível para personalizar respostas (condição de saúde exige consentimento próprio)." />
              </ProfileSection>
              <ProfileSection>
                <Copy heading label="Exclusão de dados" />
                <Copy muted label="Cada ação abaixo exige confirmação." />
                <Button label="Apagar conversas" icon="trash" selected={false} disabled={action.busy} onPress={deleteConversations} />
                <Button label="Excluir conta e dados" icon="trash" selected={false} disabled={action.busy} onPress={deleteAccount} />
              </ProfileSection>
            </>
          )}
          {status()}
        </ProfileSheet>
      )}
    </Page>
  )
}
