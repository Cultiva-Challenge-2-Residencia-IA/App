import { AudioModule, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio"
import { Platform } from "react-native"
import { apagarCopia, copiaLocal } from "./arquivos"
import type { Arquivo } from "./ia"
import { maxAudioSeconds } from "./audio-registro"

export type AudioFile = { file: Arquivo; dispose: () => void }
export type AudioCapture = { finish: (discard?: boolean) => Promise<AudioFile | undefined> }

export async function startAudioCapture(): Promise<AudioCapture> {
  if (!(await requestRecordingPermissionsAsync()).granted)
    throw new Error("Permita o acesso ao microfone nos ajustes do aparelho.")

  await setAudioModeAsync({ allowsRecording: true, allowsBackgroundRecording: false })
  const options = { ...RecordingPresets.HIGH_QUALITY, directory: "cache" as const, numberOfChannels: 1 }
  let recorder: InstanceType<typeof AudioModule.AudioRecorder>
  try {
    recorder = new AudioModule.AudioRecorder({ ...options, ...(Platform.OS === "ios" ? options.ios : options.android) })
  } catch (error) {
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {})
    throw error
  }
  let stopped: Promise<AudioFile | undefined> | undefined

  function finish(discard = false) {
    stopped ??= (async () => {
      try {
        if (recorder.isRecording) await recorder.stop()
        const uri = recorder.uri
        if (!uri) return
        const copy = copiaLocal(uri)
        const dispose = () => apagarCopia(copy)
        if (discard) {
          dispose()
          return
        }
        return { file: { uri, type: "audio/mp4", name: "gravacao.m4a" }, dispose }
      } catch (error) {
        const uri = recorder.uri
        if (uri) apagarCopia(copiaLocal(uri))
        throw error
      } finally {
        recorder.release()
        await setAudioModeAsync({ allowsRecording: false }).catch(() => {})
      }
    })()
    return stopped.then(result => {
      if (discard) { result?.dispose(); return }
      return result
    })
  }

  try {
    await recorder.prepareToRecordAsync(options)
    recorder.record({ forDuration: maxAudioSeconds })
  } catch (error) {
    await finish(true).catch(() => {})
    throw error
  }
  return { finish }
}
