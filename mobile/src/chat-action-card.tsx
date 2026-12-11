import { useState } from "react"
import { Button, Card, Copy, Field, Row, Status } from "./ui"
import { DateField, TimeField } from "./date-time-field"
import { mealStatus, readPlan } from "./nutrition-data"
import { isDestructive, parseChatAction, type ChatAction, type MealActionStatus, type TaskFields } from "./chat-actions"
import { actionPreview, targetError, targetLabel, type ChatActionTarget } from "./chat-action-flow"
import { usePreferences } from "./preferences"

export function ChatActionCard({ proposal, target, busy, editing, setEditing, onConfirm, onIgnore, failure }: {
  proposal: ChatAction
  target?: ChatActionTarget
  busy: boolean
  failure?: string
  editing: boolean
  setEditing: (value: boolean) => void
  onConfirm: (action: ChatAction) => void
  onIgnore: () => void
}) {
  const [draft, setEdit] = useState<ChatAction>()
  const edit = editing ? draft : undefined
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const { values } = usePreferences()
  const missing = "id" in proposal.argumentos && !target
  const destructive = isDestructive(proposal)
  const editable = "amount" in proposal.argumentos || "status" in proposal.argumentos ||
    proposal.tipo === "tarefa.criar" || proposal.tipo === "tarefa.editar"
  const mealId = proposal.tipo === "refeicao.registrar" ? proposal.argumentos.mealId : undefined
  const meal = mealId ? readPlan(values.nutrition_plan)?.meals.find(item => item.id === mealId) : undefined
  const preview = actionPreview(proposal, target)

  function changeTask(fields: Partial<TaskFields>) {
    setEdit(current => {
      if (current?.tipo === "tarefa.criar") return { ...current, argumentos: { ...current.argumentos, ...fields } }
      if (current?.tipo === "tarefa.editar") return { ...current, argumentos: { ...current.argumentos, ...fields } }
      return current
    })
    setError("")
  }

  function changeMeal(status: MealActionStatus) {
    setEdit(current => {
      if (current?.tipo === "refeicao.registrar") return { ...current, argumentos: { ...current.argumentos, status } }
      if (current?.tipo === "refeicao.atualizar") return { ...current, argumentos: { ...current.argumentos, status } }
      return current
    })
    setError("")
  }

  function confirm() {
    if (!edit) {
      onConfirm(proposal)
      return
    }
    if ("amount" in edit.argumentos && !/^(?:0|[1-9]|10)$/.test(amount)) {
      setError("Informe um número inteiro de 0 a 10.")
      return
    }
    const candidate = parseChatAction("amount" in edit.argumentos
      ? { ...edit, argumentos: { ...edit.argumentos, amount: Number(amount) } }
      : edit)
    if (!candidate) {
      setError("Revise os dados da ação antes de confirmar.")
      return
    }
    onConfirm(candidate)
  }

  return (
    <Card>
      <Copy heading label={proposal.texto} />
      {target && <Copy label={targetLabel(target)} />}
      {meal && <Copy label={meal.name} />}
      {missing && !busy && !failure && <Status error={targetError} />}
      {!edit && preview.map(field => (
        <Copy key={field.label} label={field.before === undefined
          ? field.label + ": " + field.after
          : field.label + " · Antes: " + field.before + " · Depois: " + field.after} />
      ))}
      {edit && (edit.tipo === "tarefa.criar" || edit.tipo === "tarefa.editar") && (
        <>
          {edit.argumentos.label !== undefined && <Field label="Tarefa" value={edit.argumentos.label}
            onChangeText={label => changeTask({ label })} maxLength={200} />}
          {edit.argumentos.due_date !== undefined && <DateField label="Data" value={edit.argumentos.due_date}
            onChange={due_date => changeTask({ due_date })} />}
          {(edit.tipo === "tarefa.criar" || edit.argumentos.due_time !== undefined) && <TimeField label="Horário"
            value={edit.argumentos.due_time ?? ""} onChange={due_time => changeTask({ due_time: due_time || null })} optional />}
          {edit.argumentos.category !== undefined && <Field label="Categoria" value={edit.argumentos.category}
            onChangeText={category => changeTask({ category })} maxLength={80} />}
        </>
      )}
      {edit && "amount" in edit.argumentos && (
        <Field label="Quantidade em copos de 250 ml" value={amount} onChangeText={value => {
          setAmount(value)
          setError("")
        }} keyboardType="number-pad" maxLength={2} />
      )}
      {edit && "status" in edit.argumentos && (
        <>
          <Copy label="Situação da refeição" />
          <Row>{(Object.keys(mealStatus) as (keyof typeof mealStatus)[]).map(item => (
            <Button key={item} label={mealStatus[item]} selected={"status" in edit.argumentos && edit.argumentos.status === item}
              onPress={() => changeMeal(item)} />
          ))}</Row>
        </>
      )}
      {!!(error || failure) && <Status error={error || failure} />}
      <Row>
        <Button label={edit ? "Confirmar ação" : destructive ? "Excluir" : "Confirmar"} disabled={busy || missing}
          onPress={confirm} />
        {edit ? (
          <Button label="Cancelar edição" selected={false} disabled={busy} onPress={() => { setEditing(false); setError("") }} />
        ) : editable && (
          <Button label="Editar" selected={false} disabled={busy || missing} onPress={() => {
            if ("amount" in proposal.argumentos) setAmount(String(proposal.argumentos.amount))
            setError("")
            setEdit(proposal)
            setEditing(true)
          }} />
        )}
        <Button label="Ignorar" selected={false} disabled={busy} onPress={onIgnore} />
      </Row>
    </Card>
  )
}
