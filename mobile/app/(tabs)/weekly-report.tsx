import { useEffect, useState } from "react"
import { useLocalSearchParams, useRouter } from "expo-router"
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto"
import { client, fail, localDay, rows, type CheckIn, type Event, type Task } from "../../src/backend"
import { lerConsentimentos } from "../../src/consentimentos"
import { chamarIA } from "../../src/ia"
import { usePreferences } from "../../src/preferences"
import { areasResumo, lerResumoSemanal, montarResumoSemanal, periodoSemanal, rascunhoSemanal, type ResumoSemanal } from "../../src/resumo-semanal"
import { useAccount } from "../../src/session"
import { Button, Card, Copy, Page, Row, Status, useAction } from "../../src/ui"

async function reportId(owner: string, inicio: string) {
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, "weekly-report:" + owner + ":" + inicio)
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-")
}

function readSaved(event: Event) {
  return lerResumoSemanal({ texto: event.payload.details, por_area: event.payload.por_area, sugestoes: event.payload.sugestoes },
    Object.keys(areasResumo))
}

export default function WeeklyReport() {
  const router = useRouter()
  const { opened } = useLocalSearchParams<{ opened?: string }>()
  const user = useAccount()
  const { values, save } = usePreferences()
  const action = useAction()
  const [report, setReport] = useState<ResumoSemanal>()
  const [empty, setEmpty] = useState(false)
  const today = localDay()
  const periodo = periodoSemanal(today)

  function generate() {
    void action.run(async () => {
      setEmpty(false)
      setReport(undefined)
      const database = client()
      const id = await reportId(user.id, periodo.inicio)
      const { data, error } = await database.from("events").select().eq("id", id).eq("type", "report.saved").maybeSingle()
      fail(error)
      const saved = data && readSaved(data as Event)
      if (saved) {
        setReport(saved)
        return
      }

      const consentimentos = lerConsentimentos(values)
      const hasDataConsent = Object.keys(areasResumo).some(area => consentimentos[area as keyof typeof areasResumo].aceito)
      if (!hasDataConsent) {
        setEmpty(true)
        return
      }
      const [checkins, events, tasks] = await Promise.all([
        consentimentos.checkin.aceito ? rows<CheckIn>("checkins") : [],
        rows<Event>("events"),
        consentimentos.estudos.aceito ? rows<Task>("tasks") : [],
      ])
      const input = montarResumoSemanal(today, consentimentos, checkins, events, tasks, values.water_goal)
      if (!input) {
        setEmpty(true)
        return
      }

      let next: ResumoSemanal | undefined
      try {
        const result = await chamarIA<unknown>("/resumo/semanal", input)
        next = lerResumoSemanal(result, Object.keys(input.areas))
      } catch {
        throw new Error("O resumo não pôde ser gerado agora.")
      }
      if (!next) throw new Error("O resumo não pôde ser gerado agora.")
      const { error: writeError } = await database.from("events").upsert({
        id, type: "report.saved", payload: { agent: "geral", title: "Resumo semanal", details: next.texto,
          por_area: next.por_area, sugestoes: next.sugestoes, periodo },
      }, { onConflict: "id", ignoreDuplicates: true })
      fail(writeError)
      const { data: persisted, error: loadError } = await database.from("events").select().eq("id", id).single()
      fail(loadError)
      setReport(readSaved(persisted as Event))
    })
  }
  useEffect(generate, [today, opened, user.id])

  function openDraft(suggestion: ResumoSemanal["sugestoes"][number]) {
    router.navigate({ pathname: "/agenda", params: { draft: JSON.stringify(rascunhoSemanal(suggestion, today)) } })
  }

  return <Page title="Resumo semanal" subtitle={periodo.inicio + " a " + periodo.fim}
    onBack={() => router.navigate("/today")}>
    <Status {...action} />
    {!!action.error && !report && <Button label="Tentar de novo" disabled={action.busy} onPress={generate} />}
    {empty && <Copy muted label="Ainda não há registros autorizados para gerar o resumo dos últimos sete dias." />}
    {report && <>
      <Copy label={report.texto} />
      {Object.entries(report.por_area).map(([area, text]) => (
        <Card key={area}><Copy heading label={areasResumo[area as keyof typeof areasResumo]} /><Copy label={text} /></Card>
      ))}
      {report.sugestoes.map((suggestion, index) => {
        const preference = "weekly_ignored_" + periodo.inicio + "_" + index
        if (values[preference] === true) return null
        return <Card key={index}>
          <Copy heading label={suggestion.titulo} />
          {!!suggestion.descricao && <Copy label={suggestion.descricao} />}
          <Row>
            <Button label="Aceitar" disabled={action.busy} onPress={() => openDraft(suggestion)} />
            <Button label="Ajustar" selected={false} disabled={action.busy} onPress={() => openDraft(suggestion)} />
            <Button label="Ignorar" selected={false} disabled={action.busy} onPress={() => void action.run(() => save(preference, true))} />
          </Row>
        </Card>
      })}
    </>}
  </Page>
}
