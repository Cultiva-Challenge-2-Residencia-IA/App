import { useCallback, useEffect, useRef, useState } from "react"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { Alert, Image, View } from "react-native"
import * as ImagePicker from "expo-image-picker"
import * as DocumentPicker from "expo-document-picker"
import * as Clipboard from "expo-clipboard"
import { formatarConversa } from "../../src/chat-export"
import { AgentDirectory } from "../../src/agent-directory"
import { StudyTools, type FocusSession } from "../../src/study-tools"
import { NutritionTools } from "../../src/nutrition-tools"
import { WorkoutTools } from "../../src/workout-tools"
import { MentalTools } from "../../src/mental-tools"
import { AgentChatView } from "../../src/agent-chat-view"
import { MotionIn } from "../../src/motion"
import { Notebook } from "../../src/notebook"
import { useNotebook } from "../../src/notebook-data"
import { AgentWorkspace, type WorkspaceTab } from "../../src/agent-workspace"
import { randomUUID } from "expo-crypto"
import {
  chatAgents,
  chatInDevelopment,
  client,
  fail,
  localDay,
  put,
  rows,
  type Agent,
  type ChatAgent,
  type CheckIn,
  type Event,
  type Message,
  type Task,
} from "../../src/backend"
import { montarContextoIA } from "../../src/contexto-ia"
import { usePreferences } from "../../src/preferences"
import { apagarCopia, chamarIA, comConsentimento, comFontes, copiaLocal, conversaId, formatarRotulo, formulario, timeouts, type Rotulo } from "../../src/ia"
import { tamanhoDe, tipoDe } from "../../src/arquivos"
import { agendaDraft, type TaskDraft } from "../../src/agenda-suggestions"
import { chatRetryWindowMs, parseChatActions, parseNewChatActions } from "../../src/chat-actions"
import { idRespostaChat } from "../../src/chat-action-contract"
import { useChatActionControls } from "../../src/use-chat-actions"
import { lerConsentimentos } from "../../src/consentimentos"
import { textoDaResposta, type RespostaChatApp } from "../../src/chat-response"
import { avisoStatusIa, consentiuGroqNaSessao, type AvisoStatusIa } from "../../src/ia-core"
import { useAccount } from "../../src/session"
import {
  Button,
  Card,
  Copy,
  Field,
  Row,
  Status,
  useAction,
} from "../../src/ui"

const chatPath: Partial<Record<ChatAgent, string>> = {
  nutrition: "nutricao",
  physical: "saude-fisica",
  study: "estudos",
  geral: "geral",
}

function Chat({ agent, draft, setDraft, changeTab, active }: {
  agent: ChatAgent
  draft: string
  setDraft: (draft: string) => void
  changeTab: (tab: WorkspaceTab) => void
  active: boolean
}) {
  const router = useRouter()
  const [messages, setMessages] = useState<Message[]>()
  const pending = useRef<{ id: string; content: string }>(null)
  const action = useAction()
  const notebook = useNotebook()
  const { values } = usePreferences()
  const consentimentos = lerConsentimentos(values)
  const chatActions = useChatActionControls(messages, setMessages, action.run, values, consentimentos.nutricao.aceito, active)
  const user = useAccount()
  const [groqConsent, setGroqConsent] = useState(() => consentiuGroqNaSessao(user.id))
  const [iaNotice, setIaNotice] = useState<AvisoStatusIa>()
  const lastIaStatus = useRef<boolean | undefined>(undefined)
  async function load() {
    const messages = await rows<Message>("messages", { column: "agent", value: agent })
    const loaded = messages.reverse().map(message => ({
      ...message,
      actions: parseChatActions(message.actions),
    }))
    setMessages(loaded)
    await chatActions.refreshTargets(loaded)
  }
  useFocusEffect(
    useCallback(() => {
      void action.run(load)
    }, [agent]),
  )
  useFocusEffect(useCallback(() => {
    if (!active || !groqConsent || !chatPath[agent]) {
      if (!groqConsent) setIaNotice(undefined)
      return
    }

    let polling = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async () => {
      try {
        const status = await chamarIA<{ ia_local: boolean }>("/chat/status", undefined, {
          metodo: "GET",
          timeoutMs: 8_000,
        })
        if (typeof status?.ia_local !== "boolean") throw new Error("Status inválido da IA.")
        if (!polling) return
        const previous = lastIaStatus.current
        lastIaStatus.current = status.ia_local
        setIaNotice(avisoStatusIa(status.ia_local, previous))
      } catch {
        // A consulta de status é auxiliar e não deve interromper o chat.
      }
      if (polling) timer = setTimeout(() => void check(), 45_000)
    }
    void check()
    return () => {
      polling = false
      if (timer) clearTimeout(timer)
    }
  }, [active, agent, groqConsent]))

  async function reply(id: string) {
    const database = client()
    const { data: existing, error: lookupError } = await database.from("messages")
      .select("id").eq("agent", agent).eq("in_reply_to", id).maybeSingle()
    fail(lookupError)
    if (existing) {
      await load()
      return
    }
    const { data: pergunta, error: questionError } = await database.from("messages")
      .select("content").eq("id", id).maybeSingle()
    fail(questionError)
    if (!pergunta?.content) throw new Error("A mensagem não foi encontrada.")
    const sessao = (await database.auth.getSession()).data.session
    if (!sessao) throw new Error("Sua sessão expirou. Entre novamente para usar o chat.")
    const [checkins, events, tasks] = await Promise.all([
      rows<CheckIn>("checkins"),
      rows<Event>("events"),
      rows<Task>("tasks"),
    ])
    const today = localDay()
    const contexto = montarContextoIA({
      consentimentos,
      checkin: checkins[0],
      checkins,
      values,
      events,
      tasks,
      today,
      tomPreferido: typeof values[agent + "_tone"] === "string" ? values[agent + "_tone"] as string : undefined,
    })
    const path = chatPath[agent]
    if (!path || (agent !== "geral" && chatInDevelopment.includes(agent)))
      throw new Error("Este chat ainda está em desenvolvimento.")
    let data: RespostaChatApp
    try {
      data = await comConsentimento(permitirExterno => chamarIA<RespostaChatApp>(
        "/chat/" + path,
        { conversa_id: conversaId(sessao.user.id, agent), mensagem: pergunta.content, permitir_externo: permitirExterno,
          compartilhar_texto: values.share_conversations === true, contexto: { ...contexto, data_local: today } },
        { timeoutMs: timeouts.chat },
      ), "chat", () => setGroqConsent(true))
    } finally {
      if (consentiuGroqNaSessao(sessao.user.id)) setGroqConsent(true)
    }
    if (!data?.texto) throw new Error("O agente devolveu uma resposta vazia.")
    const acoes = parseNewChatActions(data.acoes, contexto?.nutricao?.refeicoes.map(meal => meal.id))
    const responseId = acoes.length ? idRespostaChat(data.resposta_id) : undefined
    const { error: saveError } = await database.from("messages").upsert({
      agent,
      role: "assistant",
      content: comFontes(textoDaResposta(agent, data), data.citacoes),
      actions: acoes,
      ...(responseId ? { action_response_id: responseId } : {}),
      model: "cultiva-backend",
      in_reply_to: id,
    }, { onConflict: "in_reply_to", ignoreDuplicates: true })
    fail(saveError)
    await load()
  }

  async function copyChat() {
    if (!messages?.length) {
      Alert.alert("Nada para copiar", "Esta conversa ainda não tem mensagens.")
      return
    }
    await Clipboard.setStringAsync(formatarConversa(chatAgents[agent].title, messages))
    Alert.alert("Conversa copiada", messages.length + (messages.length === 1 ? " mensagem copiada" : " mensagens copiadas") + " para a área de transferência.")
  }

  const last = messages?.at(-1)
  function openAgenda(task: TaskDraft) {
    router.navigate({ pathname: "/agenda", params: { draft: JSON.stringify(task) } })
  }
  function send() {
    const content = draft.trim()
    if (!content) return
    void action.run(async () => {
      if (pending.current?.content !== content) {
        const { data: recent, error } = await client().from("messages").select("id,content")
          .eq("agent", agent).eq("role", "user")
          .gte("created_at", new Date(Date.now() - chatRetryWindowMs).toISOString())
          .order("created_at", { ascending: false }).limit(1).maybeSingle()
        fail(error)
        pending.current = { id: recent?.content === content ? recent.id : randomUUID(), content }
      }
      const { id } = pending.current
      const { error } = await client().from("messages").upsert({ id, agent, role: "user", content },
        { onConflict: "id", ignoreDuplicates: true })
      fail(error)
      pending.current = null
      setDraft("")
      await load()
      await reply(id)
    })
  }

  function saveNote(message: Message, text: string) {
    if (agent === "geral") return
    if (!notebook.notes) {
      Alert.alert("Caderno indisponível", notebook.error ?? "Aguarde o carregamento das notas.")
      return
    }
    if (notebook.notes.some(note => note.source_message_id === message.id)) {
      Alert.alert("Mensagem já salva", "A nota está no caderno deste agente.", [
        { text: "Fechar", style: "cancel" },
        { text: "Abrir notas", onPress: () => changeTab("Notas") },
      ])
      return
    }
    Alert.alert("Salvar mensagem como nota?", "Uma cópia do texto ficará no caderno deste agente.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salvar", onPress: () => void (async () => {
        try {
          const body = text.trim().slice(0, 8000)
          const first = body.split("\n").find(line => line.trim())
          await notebook.save({ agent, title: first?.trim().slice(0, 120) || "Mensagem do chat", body,
            category: "Conversa", source_message_id: message.id })
          Alert.alert("Nota salva", "A mensagem está disponível no caderno e em Registros.", [
            { text: "Continuar no chat", style: "cancel" },
            { text: "Abrir notas", onPress: () => changeTab("Notas") },
          ])
        } catch (error) {
          Alert.alert("Não foi possível salvar", error instanceof Error ? error.message : "Tente novamente.")
        }
      })() },
    ])
  }

  return (
    <AgentChatView
      agent={agent}
      active={active}
      messages={messages}
      draft={draft}
      changeDraft={setDraft}
      busy={action.busy}
      unavailable={agent !== "geral" && chatInDevelopment.includes(agent)}
      statusNotice={iaNotice}
      error={action.error}
      send={send}
      retry={() => { if (last?.role === "user") void action.run(() => reply(last.id)) }}
      refresh={() => void action.run(load)}
      onActions={chatActions.decide}
      actionRecords={chatActions.records}
      actionErrors={chatActions.errors}
      undoItems={chatActions.undo}
      onUndo={chatActions.revert}
      saveNote={saveNote}
      actions={agent === "geral" ? [
        { label: "Copiar conversa", icon: "note", run: () => void copyChat() },
      ] : [
        { label: "Criar lembrete na Agenda", icon: "calendar", run: () => openAgenda(agendaDraft(agent)) },
        { label: "Abrir Scanner", icon: "scan", run: () => changeTab("Scanner") },
        { label: "Usar relatório", icon: "record", run: () => changeTab("Ferramentas") },
        { label: "Consultar notas", icon: "note", run: () => changeTab("Notas") },
        { label: "Copiar conversa", icon: "note", run: () => void copyChat() },
      ]}
    />
  )
}

function Scanner({ agent, onUseReport }: { agent: Agent; onUseReport: () => void }) {
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>()
  const [title, setTitle] = useState("")
  const [details, setDetails] = useState("")
  const [notice, setNotice] = useState<"review" | "saved">()
  const [mode, setMode] = useState<"rotulo" | "documento">("rotulo")
  const action = useAction()
  function pick(camera: boolean) {
    void action.run(async () => {
      if (
        camera &&
        !(await ImagePicker.requestCameraPermissionsAsync()).granted
      )
        throw new Error("Permita o uso da câmera nos ajustes do dispositivo.")
      const result = camera
        ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] })
      if (!result.canceled) {
        setPhoto(result.assets[0])
        setNotice(undefined)
      }
    })
  }
  function pickPdf() {
    void action.run(async () => {
      const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true })
      if (result.canceled) return
      const asset = result.assets[0]
      const original = copiaLocal(asset.uri)
      try {
        if (tamanhoDe(asset) > 2_000_000) throw new Error("Selecione um PDF de até 2 MB.")
        const data = await chamarIA<{ texto?: string }>(
          "/multimodal/pdf/texto",
          formulario({ arquivo: { uri: asset.uri, name: asset.name, type: "application/pdf", file: asset.file } }),
          { timeoutMs: timeouts.transcricao },
        )
        if (typeof data.texto !== "string" || !data.texto.trim()) throw new Error("O PDF não retornou texto.")
        setPhoto(undefined)
        setMode("documento")
        setDetails(data.texto.slice(0, 4000))
        if (!title.trim()) setTitle(asset.name.replace(/\.pdf$/i, "").slice(0, 200))
        setNotice("review")
      } finally {
        apagarCopia(original)
      }
    })
  }
  return (
    <Card>
      <Copy heading label="Digitalize ou envie uma imagem" />
      <Copy label="Revise a foto e escreva as informações que deseja registrar." />
      <Row>
        <Button
          label="Câmera"
          disabled={action.busy}
          onPress={() => pick(true)}
        />
        <Button
          label="Galeria"
          disabled={action.busy}
          onPress={() => pick(false)}
        />
        <Button
          label="PDF"
          disabled={action.busy}
          onPress={pickPdf}
        />
      </Row>
      {(photo || !!details) && (
        <>
          {photo && (
            <>
            <Image
              accessibilityLabel="Imagem selecionada"
              source={{ uri: photo.uri }}
              resizeMode="contain"
              style={{ width: "100%", height: 200 }}
            />
            <Row>
              <Button
                label="Rótulo nutricional"
                selected={mode === "rotulo"}
                disabled={action.busy}
                onPress={() => setMode("rotulo")}
              />
              <Button
                label="Documento"
                selected={mode === "documento"}
                disabled={action.busy}
                onPress={() => setMode("documento")}
              />
            </Row>
            <Button
              label={mode === "rotulo" ? "Ler o rótulo" : "Transcrever o documento"}
              selected={false}
              disabled={action.busy}
              onPress={() =>
                void action.run(async () => {
                  const mime = tipoDe(photo)
                  if (!["image/jpeg", "image/png"].includes(mime))
                    throw new Error("Use uma foto JPEG ou PNG.")
                  if (tamanhoDe(photo) > 9_000_000)
                    throw new Error("Selecione uma imagem de até 9 MB.")
                  const arquivo = { uri: photo.uri, name: mime === "image/png" ? "foto.png" : "foto.jpg", type: mime, file: photo.file }
                  if (mode === "rotulo") {
                    const rotulo = await chamarIA<Rotulo>(
                      "/multimodal/imagem/rotulo",
                      formulario({ arquivo, explicar: false }),
                      { timeoutMs: timeouts.rotulo },
                    )
                    const texto = formatarRotulo(rotulo)
                    if (!texto.trim()) throw new Error("Não foi possível ler o rótulo.")
                    setDetails(texto)
                    if (!title.trim()) setTitle("Rótulo nutricional")
                  } else {
                    const resultado = await comConsentimento(permitirExterno =>
                      chamarIA<{ texto: string; avisos?: string[]; resposta_fixa?: string | null }>(
                        "/multimodal/imagem/documento/transcricao",
                        formulario({ arquivo, permitir_externo: permitirExterno }),
                        { timeoutMs: timeouts.transcricao },
                      ), "documento",
                    )
                    if (!resultado.texto) throw new Error(resultado.resposta_fixa ?? "Não encontrei texto na foto.")
                    setDetails([resultado.texto, ...(resultado.avisos ?? [])].join("\n\n"))
                    if (!title.trim()) setTitle("Documento")
                  }
                  setNotice("review")
                })
              }
            />
            </>
          )}
          <Field
            label="Título"
            value={title}
            onChangeText={setTitle}
            maxLength={200}
          />
          <Field
            label="Informações revisadas"
            value={details}
            onChangeText={setDetails}
            multiline
            maxLength={4000}
          />
          <Button
            label="Salvar registro"
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                if (!title.trim() || !details.trim())
                  throw new Error("Preencha o título e revise as informações.")
                await put("events", {
                  type: "scan.saved",
                  payload: {
                    agent,
                    title: title.trim(),
                    details: details.trim(),
                    kind: mode,
                  },
                })
                setPhoto(undefined)
                setTitle("")
                setDetails("")
                setNotice("saved")
              })
            }
          />
        </>
      )}
      <Status {...action} />
      {notice === "review" && <Copy label="Revise a extração antes de salvar." />}
      {notice === "saved" && (
        <>
          <Copy label="Registro salvo." />
          {mode === "documento" && (
            <Button label={agent === "nutrition" ? "Usar no acompanhamento" : "Usar em Ferramentas"} icon="note" selected={false} onPress={onUseReport} />
          )}
        </>
      )}
    </Card>
  )
}

function Settings({ agent }: { agent: Agent }) {
  const { values, save } = usePreferences()
  const action = useAction()
  const tone =
    values[agent + "_tone"] === "Objetivo" ? "Objetivo" : "Acolhedor e direto"
  return (
    <Card>
      <Copy heading label="Preferências do agente" />
      <Copy label="Tom da conversa" />
      <Row>
        {["Acolhedor e direto", "Objetivo"].map((item) => (
          <Button
            key={item}
            label={item}
            selected={tone === item}
            disabled={action.busy}
            onPress={() => void action.run(() => save(agent + "_tone", item))}
          />
        ))}
      </Row>
      <Status {...action} />
    </Card>
  )
}

export default function AgentsPage() {
  const router = useRouter()
  const notebook = useNotebook()
  const { agent: id } = useLocalSearchParams<{ agent?: ChatAgent }>()
  const agent = typeof id === "string" && Object.hasOwn(chatAgents, id) ? id : undefined
  const [selection, setSelection] = useState<{ agent?: ChatAgent; tab: WorkspaceTab }>({ tab: "Conversa" })
  const [studySession, setStudySession] = useState<FocusSession>()
  const [drafts, setDrafts] = useState<Partial<Record<ChatAgent, string>>>({})
  const [nutritionImport, setNutritionImport] = useState(false)
  const [workoutImport, setWorkoutImport] = useState(false)
  const tab = selection.agent === agent ? selection.tab : "Conversa"

  const setTab = useCallback((next: WorkspaceTab) => {
    setSelection({ agent, tab: next })
  }, [agent])

  function updateDraft(target: ChatAgent, text: string) {
    setDrafts(current => ({ ...current, [target]: text }))
  }

  function openChat(target: Agent, message?: string) {
    const show = () => {
      if (message) updateDraft(target, message)
      setTab("Conversa")
    }
    if (message && drafts[target]?.trim()) {
      Alert.alert("Substituir o rascunho?", "Já existe uma mensagem não enviada para este agente.", [
        { text: "Cancelar", style: "cancel" },
        { text: "Substituir rascunho", onPress: show },
      ])
    } else {
      show()
    }
  }
  useEffect(() => {
    if (!agent || notebook.request?.agent !== agent) return
    const { message } = notebook.request
    notebook.setRequest(undefined)
    openChat(agent, message)
  }, [agent, notebook.request])
  if (agent) {
    return (
      <AgentWorkspace key={agent} agent={agent} tab={tab} changeTab={setTab} conversationOnly={agent === "geral"} back={() => {
        setTab("Conversa")
        router.setParams({ agent: "" })
      }} screens={{
        Conversa: <Chat agent={agent} draft={drafts[agent] ?? ""} setDraft={text => updateDraft(agent, text)} changeTab={setTab} active={tab === "Conversa"} />,
        Ferramentas: agent === "geral" ? null : agent === "nutrition"
          ? <NutritionTools openChat={message => openChat(agent, message)} scanner={() => setTab("Scanner")}
              startImport={nutritionImport} acceptImport={() => setNutritionImport(false)} />
          : agent === "physical"
            ? <WorkoutTools openChat={message => openChat(agent, message)} scanner={() => setTab("Scanner")}
                startImport={workoutImport} acceptImport={() => setWorkoutImport(false)} />
            : agent === "mental"
              ? <MentalTools openChat={message => openChat(agent, message)} />
              : <StudyTools session={studySession} setSession={setStudySession} openChat={message => openChat(agent, message)} />,
        Notas: agent === "geral" ? null : <Notebook agent={agent} />,
        Scanner: agent === "geral" ? null : <Scanner agent={agent} onUseReport={() => {
          if (agent === "nutrition") setNutritionImport(true)
          if (agent === "physical") setWorkoutImport(true)
          setTab("Ferramentas")
        }} />,
        Ajustes: agent === "geral" ? null : <Settings agent={agent} />,
      }} />
    )
  }

  return (
    <MotionIn style={{ flex: 1 }} distance={8}>
    <AgentDirectory
      openAgent={item => {
        setTab("Conversa")
        router.setParams({ agent: item })
      }}
      openProfile={() => router.navigate("/profile")}
    />
    </MotionIn>
  )
}
