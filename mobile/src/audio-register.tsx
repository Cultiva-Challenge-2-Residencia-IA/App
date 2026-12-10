import { useEffect, useRef, useState } from "react"
import { Platform } from "react-native"
import { randomUUID } from "expo-crypto"
import { client, fail, localDay } from "./backend"
import { chamarIA, formulario, timeouts } from "./ia"
import { maxAudioSeconds, maxAudioText, confirmAudio, readAudioReply } from "./audio-registro"
import { startAudioCapture, type AudioCapture } from "./audio-capture"
import { FormScreen } from "./form-screen"
import { Button, Copy, Field, Row, Status, useAction } from "./ui"

export function AudioRegister({ close }: { close: () => void }) {
  const action = useAction()
  const capture = useRef<AudioCapture>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mounted = useRef(true)
  const [recording, setRecording] = useState(false)
  const [review, setReview] = useState<{ id: string; text: string }>()
  const [notice, setNotice] = useState("")

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
      void capture.current?.finish(true).catch(() => {})
      capture.current = null
    }
  }, [])

  function finish() {
    void action.run(async () => {
      const current = capture.current
      if (!current) return
      clearTimeout(timer.current)
      try {
        const audio = await current.finish()
        setRecording(false)
        if (!audio) throw new Error("Nenhum áudio foi capturado. Grave novamente.")
        try {
          if (!mounted.current) return
          const result = await chamarIA<unknown>("/multimodal/audio/transcricao", formulario({ arquivo: audio.file }),
            { timeoutMs: timeouts.transcricao })
          const response = readAudioReply(result, "transcricao")
          if (!mounted.current) return
          if (response.status === "review") setReview({ id: randomUUID(), text: response.text })
          if (response.status === "blocked") setNotice(response.text)
        } finally {
          audio.dispose()
        }
      } finally {
        capture.current = null
        if (mounted.current) setRecording(false)
      }
    })
  }

  function record() {
    void action.run(async () => {
      setNotice("")
      const current = await startAudioCapture()
      if (!mounted.current) {
        await current.finish(true)
        return
      }
      capture.current = current
      setRecording(true)
      timer.current = setTimeout(finish, maxAudioSeconds * 1000 - (Platform.OS === "web" ? 250 : 0))
    })
  }

  function save() {
    if (!review) return
    void action.run(async () => {
      const result = await confirmAudio(review.text,
        texto => chamarIA<unknown>("/multimodal/audio/confirmacao", { texto }, { timeoutMs: timeouts.transcricao }),
        async texto => {
          if (!mounted.current) return
          const { error } = await client().from("events").upsert({
            id: review.id, type: "audio.saved",
            payload: { title: "Registro por áudio", details: texto, day: localDay() },
          }, { onConflict: "id", ignoreDuplicates: true })
          fail(error)
        })
      if (!mounted.current) return
      if (result.status === "blocked") {
        setReview(undefined)
        setNotice(result.text)
      } else if (result.status === "confirmed") close()
    })
  }

  function discard() {
    if (action.busy) return
    close()
  }

  return <FormScreen title="Registro por áudio" close={discard} busy={action.busy}>
    {!!notice && <Copy label={notice} />}
    <Status {...action} />
    {review ? <>
      <Field label="Revise a transcrição" value={review.text} onChangeText={text => setReview({ ...review, text })}
        multiline maxLength={maxAudioText} editable={!action.busy} />
      <Row>
        <Button label="Confirmar e salvar" disabled={action.busy || !review.text.trim()} onPress={save} />
        <Button label="Descartar" disabled={action.busy} selected={false} onPress={discard} />
      </Row>
    </> : recording ? <>
      <Copy label="Gravando. A gravação termina após dois minutos." />
      <Row>
        <Button label="Parar e transcrever" onPress={finish} disabled={action.busy} />
        <Button label="Descartar" selected={false} onPress={discard} disabled={action.busy} />
      </Row>
    </> : <>
      {!notice && <Copy label="Grave até dois minutos. O servidor do Cultiva transcreve o áudio, o arquivo é descartado e você revisa o texto antes de salvar." />}
      <Button label={notice ? "Gravar novamente" : "Começar gravação"} disabled={action.busy} onPress={record} />
    </>}
  </FormScreen>
}
