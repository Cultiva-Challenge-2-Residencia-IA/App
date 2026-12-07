import { describe, expect, it } from "vitest"
import { deveAvisarInstalacao, type AmbienteDoNavegador } from "./aviso-instalacao-core"

const safariIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
const chromeIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1"
const firefoxIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15"
const navegadorInterno = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0"
const safariMac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
const chromeAndroid = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"

function ambiente(extra: Partial<AmbienteDoNavegador> = {}): AmbienteDoNavegador {
  return { userAgent: safariIphone, platform: "iPhone", maxTouchPoints: 5, instalado: false, dispensado: false, ...extra }
}

describe("aviso de instalação no iPhone", () => {
  it("aparece no Safari do iPhone e no Chrome do iOS", () => {
    expect(deveAvisarInstalacao(ambiente())).toBe(true)
    expect(deveAvisarInstalacao(ambiente({ userAgent: chromeIphone }))).toBe(true)
  })

  it("aparece no iPad, que se identifica como Mac com toque", () => {
    expect(deveAvisarInstalacao(ambiente({ userAgent: safariMac, platform: "MacIntel", maxTouchPoints: 5 }))).toBe(true)
  })

  it("não aparece com o app já instalado ou depois de dispensado", () => {
    expect(deveAvisarInstalacao(ambiente({ instalado: true }))).toBe(false)
    expect(deveAvisarInstalacao(ambiente({ dispensado: true }))).toBe(false)
  })

  it("não aparece no Mac, no Android nem em navegadores sem a opção", () => {
    expect(deveAvisarInstalacao(ambiente({ userAgent: safariMac, platform: "MacIntel", maxTouchPoints: 0 }))).toBe(false)
    expect(deveAvisarInstalacao(ambiente({ userAgent: chromeAndroid, platform: "Linux armv8l" }))).toBe(false)
    expect(deveAvisarInstalacao(ambiente({ userAgent: firefoxIphone }))).toBe(false)
    expect(deveAvisarInstalacao(ambiente({ userAgent: navegadorInterno }))).toBe(false)
  })
})
