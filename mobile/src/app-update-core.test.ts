import { describe, expect, it } from "vitest"
import { isSnoozed, isVersionNewer, parseAppUpdate, parseSnooze, serializeSnooze } from "./app-update-core"

describe("comparação de versões do APK", () => {
  it("compara componentes numéricos e aceita tags com v", () => {
    expect(isVersionNewer("1.10.0", "1.2.1")).toBe(true)
    expect(isVersionNewer("v1.2.1", "1.2.1")).toBe(false)
    expect(isVersionNewer("1.2.0", "1.2.1")).toBe(false)
  })

  it("ignora versões que não seguem o formato esperado", () => {
    expect(isVersionNewer("latest", "1.2.1")).toBe(false)
    expect(isVersionNewer("1.3", "1.2.1")).toBe(false)
  })
})

describe("release do GitHub", () => {
  it("exige tag válida e um APK hospedado no release do App", () => {
    const url = "https://github.com/Cultiva-Challenge-2-Residencia-IA/App/releases/download/v1.3.0/cultiva.apk"
    expect(parseAppUpdate({ tag_name: "v1.3.0", body: "Correções", assets: [{ browser_download_url: url }] }))
      .toEqual({ version: "1.3.0", notes: "Correções", apkUrl: url })
    expect(parseAppUpdate({ tag_name: "v1.3.0", assets: [] })).toBeUndefined()
    expect(parseAppUpdate({ tag_name: "latest", assets: [{ browser_download_url: url }] })).toBeUndefined()
    expect(parseAppUpdate({
      tag_name: "v1.3.0",
      assets: [{ browser_download_url: "https://example.com/cultiva.apk" }],
    })).toBeUndefined()
  })
})

describe("adiamento do aviso de atualização", () => {
  it("persiste o prazo e só adia a mesma versão", () => {
    const snooze = { version: "1.3.0", until: 2000 }
    expect(parseSnooze(serializeSnooze(snooze))).toEqual(snooze)
    expect(isSnoozed(snooze, "1.3.0", 1999)).toBe(true)
    expect(isSnoozed(snooze, "1.3.0", 2000)).toBe(false)
    expect(isSnoozed(snooze, "1.3.1", 1999)).toBe(false)
    expect(parseSnooze("inválido")).toBeUndefined()
  })
})
