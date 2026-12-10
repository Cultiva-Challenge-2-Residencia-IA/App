import type { AudioCapture, AudioFile } from "./audio-capture"
import { maxAudioSeconds } from "./audio-registro"

const formats = [
  { mime: "audio/webm", extension: "webm" },
  { mime: "audio/ogg", extension: "ogg" },
  { mime: "audio/mp4", extension: "m4a" },
]

export async function startAudioCapture(): Promise<AudioCapture> {
  const format = typeof MediaRecorder === "undefined" ? undefined : formats.find(item => MediaRecorder.isTypeSupported(item.mime))
  if (!format || !navigator.mediaDevices?.getUserMedia)
    throw new Error("Este navegador não oferece gravação de áudio aqui. Abra o app com HTTPS ou use o Android.")
  const { mime, extension } = format

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const release = () => stream.getTracks().forEach(track => track.stop())
  const chunks: Blob[] = []
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime })
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.start()
  } catch (error) {
    release()
    throw error
  }
  const started = performance.now()

  let stopped: Promise<AudioFile | undefined> | undefined
  function finish(discard = false) {
    stopped ??= new Promise((resolve, reject) => {
      const overLimit = performance.now() - started > maxAudioSeconds * 1000
      const complete = () => {
        release()
        const file = new Blob(chunks, { type: mime })
        chunks.length = 0
        if (discard || !file.size) resolve(undefined)
        else if (overLimit) reject(new Error("A gravação passou de dois minutos. Grave novamente."))
        else resolve({ file: { uri: "", type: mime, name: "gravacao." + extension, file }, dispose: () => {} })
      }
      if (recorder.state === "inactive") {
        complete()
        return
      }
      recorder.onstop = complete
      recorder.onerror = () => {
        release()
        chunks.length = 0
        reject(new Error("Não foi possível concluir a gravação."))
      }
      try { recorder.stop() } catch (error) { release(); chunks.length = 0; reject(error) }
    })
    return stopped.then(result => discard ? undefined : result)
  }

  return { finish }
}
