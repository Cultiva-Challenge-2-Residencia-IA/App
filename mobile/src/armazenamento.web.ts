/** Armazenamento da sessão do Supabase na web: `localStorage`, sem o SQLite em WASM (que exigiria COOP/COEP). */
const armazenamento = {
  getItem: (chave: string) => window.localStorage.getItem(chave),
  setItem: (chave: string, valor: string) => window.localStorage.setItem(chave, valor),
  removeItem: (chave: string) => window.localStorage.removeItem(chave),
}

export default armazenamento
