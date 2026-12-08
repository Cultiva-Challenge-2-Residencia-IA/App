import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { randomUUID } from "expo-crypto"
import { client, fail, preference } from "./backend"
import { lerPerfil, type Perfil } from "./onboarding"
import { useAccount } from "./session"
import { Page, Palette, Status, Button, themes, useAction } from "./ui"

type Values = Record<string, unknown>
const Context = createContext({
  values: {} as Values,
  save: async (_key: string, _value: unknown) => {},
  savePerfil: async (_anterior: unknown, perfil: Perfil) => perfil,
})
export const usePreferences = () => useContext(Context)

export function Preferences({ children }: { children: ReactNode }) {
  const { id } = useAccount()
  const [values, setValues] = useState<Values>()
  const action = useAction()
  const load = () =>
    action.run(async () => {
      const { data, error } = await client()
        .from("preferences")
        .select("key,value")
      fail(error)
      setValues(
        Object.fromEntries((data ?? []).map((row) => [row.key, row.value])),
      )
    })
  useEffect(() => {
    void load()
  }, [])
  if (!values)
    return (
      <Page title="Preparando sua conta">
        <Status {...action} />
        {!!action.error && (
          <Button label="Tentar novamente" onPress={() => void load()} />
        )}
      </Page>
    )
  const theme =
    typeof values.theme === "string" && Object.hasOwn(themes, values.theme)
      ? themes[(values.theme as keyof typeof themes)]
      : themes.punk
  async function save(key: string, value: unknown) {
    await preference(key, value)
    setValues((current) => {
      const { [key]: _removida, ...resto } = current ?? {}
      return value === null ? resto : { ...resto, [key]: value }
    })
  }
  async function savePerfil(anterior: unknown, perfil: Perfil) {
    const tabela = client().from("preferences")
    const novo = { ...perfil, revisao: randomUUID() }
    const revisao = lerPerfil(anterior).revisao
    const atualizar = tabela.update({ value: novo }).eq("owner", id).eq("key", "perfil")
    const { data, error } = anterior === undefined
      ? await tabela.upsert({ owner: id, key: "perfil", value: novo }, { ignoreDuplicates: true }).select("key")
      : await (revisao ? atualizar.eq("value->>revisao", revisao) : atualizar.is("value->>revisao", null)).select("key")
    fail(error)
    if (!data?.length) {
      const atual = await tabela.select("value").eq("owner", id).eq("key", "perfil").maybeSingle()
      fail(atual.error)
      setValues(current => ({ ...current, perfil: atual.data?.value }))
      throw new Error("O perfil foi atualizado em outro lugar. Confira as informações e tente novamente.")
    }
    setValues(current => ({ ...current, perfil: novo }))
    return novo
  }
  return (
    <Context.Provider value={{ values, save, savePerfil }}>
      <Palette.Provider value={theme}>{children}</Palette.Provider>
    </Context.Provider>
  )
}
