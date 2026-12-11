import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { Alert } from "react-native"
import { localDay, type Message } from "./backend"
import { createChatActionDecision, feedbackFor, type ChatActionRequest, type ChatActionTarget } from "./chat-action-flow"
import { loadActionTargets, saveChatDecision, sendActionFeedback, undoChatDecision, type ChatUndo } from "./chat-action-storage"
import { hasTaskReminder, setTaskReminder } from "./reminders"

function confirmDeletion(count: number) {
  return new Promise<boolean>(resolve => Alert.alert(
    count === 1 ? "Excluir registro?" : "Excluir registros?",
    count === 1 ? "Esta ação vai apagar o registro mostrado no card." : "Esta confirmação também vai apagar os registros indicados nos cards.",
    [
      { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
      { text: "Excluir", style: "destructive", onPress: () => resolve(true) },
    ],
    { cancelable: true, onDismiss: () => resolve(false) },
  ))
}

async function syncReminder(record: ChatActionTarget | null, taskId: string, enabled: boolean) {
  if (record && !("label" in record)) return
  const when = record?.due_time ? new Date(record.due_date + "T" + record.due_time.slice(0, 5) + ":00") : null
  await setTaskReminder(taskId, record?.label ?? "", enabled && !record?.done && when && when.getTime() > Date.now() ? when : null)
}

export function useChatActionControls(
  messages: Message[] | undefined, setMessages: Dispatch<SetStateAction<Message[] | undefined>>,
  run: (operation: () => Promise<void>) => Promise<void>, values: Record<string, unknown>,
  nutritionConsent: boolean, active: boolean,
) {
  const [records, setRecords] = useState<Record<string, ChatActionTarget>>({})
  const [undo, setUndo] = useState<ChatUndo[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [execute] = useState(createChatActionDecision)
  const sent = useRef(new Set<string>())
  const timers = useRef(new Map<ChatUndo, ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const scheduled = timers.current
    return () => { for (const timeout of scheduled.values()) clearTimeout(timeout) }
  }, [])

  useEffect(() => {
    if (!active || !messages) return
    let cancelled = false
    void (async () => {
      for (const message of messages) {
        for (const [index, proposal] of (message.actions ?? []).entries()) {
          if (cancelled) return
          if (!feedbackFor(message, proposal, index)) continue
          const key = message.id + ":" + index
          if (sent.current.has(key)) continue
          sent.current.add(key)
          try {
            await sendActionFeedback(message, index)
          } catch {
            sent.current.delete(key)
            return
          }
        }
      }
    })()
    return () => { cancelled = true }
  }, [active, messages])

  async function refreshTargets(items: Message[]) {
    setRecords(await loadActionTargets(items))
  }

  function saveActions(messageId: string, actions: Message["actions"]) {
    setMessages(current => current?.map(message => message.id === messageId ? { ...message, actions } : message))
  }

  function forgetUndo(item: ChatUndo) {
    clearTimeout(timers.current.get(item))
    timers.current.delete(item)
    setUndo(current => current.filter(entry => entry !== item))
  }

  function offerUndo(item: ChatUndo) {
    const timer = setTimeout(() => forgetUndo(item), Math.max(0, Math.min(10000, Date.parse(item.receipt.until) - Date.now())))
    timers.current.set(item, timer)
    setUndo(current => [...current, item])
  }

  function decide(messageId: string, requests: ChatActionRequest[]) {
    void run(async () => {
      setErrors(current => {
        const next = { ...current }
        for (const { index } of requests) delete next[messageId + ":" + index]
        return next
      })
      try {
        await execute(requests, confirmDeletion, async (request, destructiveConfirmed) => {
          const { actions, receipt } = await saveChatDecision(
            messageId, request, destructiveConfirmed, localDay(), values, nutritionConsent,
          )
          saveActions(messageId, actions)
          if (!receipt) return
          const { after } = receipt
          if (after) setRecords(current => ({ ...current, [receipt.id]: after }))
          else setRecords(current => {
            const { [receipt.id]: _removed, ...rest } = current
            return rest
          })

          const isTask = request.proposal.tipo.startsWith("tarefa.")
          const hadReminder = receipt.before && isTask ? await hasTaskReminder(receipt.id).catch(() => false) : undefined
          offerUndo({ messageId, index: request.index, receipt, label: request.proposal.texto, hadReminder })
          if (isTask) await syncReminder(receipt.after, receipt.id, hadReminder ?? request.proposal.tipo === "tarefa.criar").catch(() => {})
        }, (request, error) => setErrors(current => ({
          ...current, [messageId + ":" + request.index]: error instanceof Error ? error.message : "Não foi possível concluir a ação.",
        })))
      } catch (error) {
        await refreshTargets(messages ?? []).catch(() => {})
        throw error
      }
    })
  }

  function revert(item: ChatUndo) {
    void run(async () => {
      const result = await undoChatDecision(item)
      saveActions(item.messageId, result.actions)
      forgetUndo(item)
      const { before, after, id } = item.receipt
      if (before) setRecords(current => ({ ...current, [id]: before }))
      else setRecords(current => {
        const { [id]: _removed, ...rest } = current
        return rest
      })
      if ((before && "label" in before) || (after && "label" in after))
        await syncReminder(before, id, item.hadReminder ?? false).catch(() => {})
    })
  }

  return { records, undo, errors, refreshTargets, decide, revert }
}
