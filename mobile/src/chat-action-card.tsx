import { useEffect, useState } from "react"
import { Button, Card, Copy, Field, Row } from "./ui"
import { DateField, TimeField } from "./date-time-field"
import { mealStatus } from "./nutrition-data"
import type { ChatAction } from "./chat-actions"

export function ChatActionCard({ proposal, busy, onConfirm, onIgnore }: {
  proposal: ChatAction
  busy: boolean
  onConfirm: (action: ChatAction) => void
  onIgnore: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(proposal.tipo === "tarefa.criar" ? proposal.argumentos.label : "")
  const [day, setDay] = useState(proposal.tipo === "tarefa.criar" ? proposal.argumentos.due_date : "")
  const [time, setTime] = useState(proposal.tipo === "tarefa.criar" ? proposal.argumentos.due_time ?? "" : "")
  const [category, setCategory] = useState(proposal.tipo === "tarefa.criar" ? proposal.argumentos.category : "")
  const [amount, setAmount] = useState(proposal.tipo === "agua.registrar" ? String(proposal.argumentos.amount) : "")
  const [amountInvalid, setAmountInvalid] = useState(false)
  const [status, setStatus] = useState(proposal.tipo === "refeicao.registrar" ? proposal.argumentos.status : "completed")

  useEffect(() => {
    setEditing(false)
    setLabel(proposal.tipo === "tarefa.criar" ? proposal.argumentos.label : "")
    setDay(proposal.tipo === "tarefa.criar" ? proposal.argumentos.due_date : "")
    setTime(proposal.tipo === "tarefa.criar" ? proposal.argumentos.due_time ?? "" : "")
    setCategory(proposal.tipo === "tarefa.criar" ? proposal.argumentos.category : "")
    setAmount(proposal.tipo === "agua.registrar" ? String(proposal.argumentos.amount) : "")
    setAmountInvalid(false)
    setStatus(proposal.tipo === "refeicao.registrar" ? proposal.argumentos.status : "completed")
  }, [proposal])

  function confirm() {
    if (proposal.tipo === "tarefa.criar") {
      onConfirm({ ...proposal, argumentos: { label, due_date: day, due_time: time, category } })
    } else if (proposal.tipo === "agua.registrar") {
      if (!/^(?:0|[1-9]|10)$/.test(amount)) {
        setAmountInvalid(true)
        return
      }
      setAmountInvalid(false)
      onConfirm({ ...proposal, argumentos: { amount: Number(amount) } })
    } else {
      onConfirm({ ...proposal, argumentos: { ...proposal.argumentos, status } })
    }
  }

  return (
    <Card>
      <Copy heading label="Ação sugerida" />
      <Copy label={proposal.texto} />
      {proposal.decisao === "processando" && <Copy muted label="A ação começou; confirme novamente para concluir se algo falhou." />}
      {editing && proposal.tipo === "tarefa.criar" && (
        <>
          <Field label="Tarefa" value={label} onChangeText={setLabel} maxLength={200} />
          <DateField label="Data" value={day} onChange={setDay} />
          <TimeField label="Horário" value={time} onChange={setTime} optional />
          <Field label="Categoria" value={category} onChangeText={setCategory} maxLength={80} />
        </>
      )}
      {editing && proposal.tipo === "agua.registrar" && (
        <>
          <Field label="Quantidade em copos de 250 ml" value={amount} onChangeText={value => {
            setAmount(value)
            setAmountInvalid(false)
          }} keyboardType="number-pad" maxLength={2} />
          {amountInvalid && <Copy muted label="Informe um número inteiro de 0 a 10." />}
        </>
      )}
      {editing && proposal.tipo === "refeicao.registrar" && (
        <>
          <Copy label="Situação da refeição" />
          <Row>{(Object.keys(mealStatus) as (keyof typeof mealStatus)[]).map(item => (
            <Button key={item} label={mealStatus[item]} selected={status === item} onPress={() => setStatus(item)} />
          ))}</Row>
        </>
      )}
      <Row>
        {editing ? (
          <>
            <Button label="Confirmar ação" disabled={busy} onPress={confirm} />
            <Button label="Cancelar edição" selected={false} disabled={busy} onPress={() => setEditing(false)} />
          </>
        ) : (
          <>
            <Button label={proposal.decisao === "processando" ? "Tentar novamente" : "Confirmar"}
              disabled={busy} onPress={confirm} />
            <Button label="Editar" selected={false} disabled={busy} onPress={() => setEditing(true)} />
          </>
        )}
        <Button label="Ignorar" selected={false} disabled={busy} onPress={onIgnore} />
      </Row>
    </Card>
  )
}
