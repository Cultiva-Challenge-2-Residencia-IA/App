# Cultiva

Aplicativo de rotina e bem-estar com check-in, agenda, registros e agentes especializados (Nutrição, Saúde Física, Estudos e Saúde Mental).

Este repositório tem duas camadas:

| Pasta | O que é | Estado |
| --- | --- | --- |
| [`mobile/`](mobile/README.md) | App React Native para Android e iOS (Expo SDK 58, Expo Router, TypeScript e Supabase). | Versão principal. |
| `src/`, `index.html`, `vite.config.ts` | Frontend web em Vite, local-first (IndexedDB). | Referência da migração e acesso aos dados locais anteriores. |
| `supabase/` | Migrações SQL com RLS, testes pgTAP e Edge Functions `agent-chat`, `scan-image` e `nutrition-plan`. | Backend do app mobile. |

O acompanhamento da migração do Vite para o app nativo está em [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md).

## App mobile

Autenticação por e-mail com recuperação por código, check-in diário que gera tarefas, Agenda com lembretes locais, Registros com exportação CSV, notas por agente, chat de Nutrição e Saúde física (chamada direta à API de IA do Cultiva, com o JWT do Supabase; Saúde mental e Estudos em desenvolvimento) e scanner de foto com revisão manual antes de salvar. Em Nutrição há também plano alimentar com importação de texto ou PDF.

Requisitos: Node.js 22.13 ou superior.

```bash
cd mobile
cp .env.example .env   # EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
npm install
npm start
```

A configuração do Supabase (migrações, e-mail e endereço da API de IA), a validação em dispositivos e as limitações estão em [`mobile/README.md`](mobile/README.md).

Validação:

```bash
cd mobile
npm run typecheck
npm run bundle
```

Na raiz, `supabase test db` roda os testes pgTAP contra o Supabase local (exige Docker).

### Pendências do app mobile

- Validar com um projeto Supabase provisionado, provedor de e-mail e a API de IA do Cultiva.
- Validar em dispositivos Android e iOS (teclado, câmera, notificações e compartilhamento).
- Importar os históricos das instalações Vite.
- Áudio, geração de PDF, fila offline e vitrine de profissionais continuam como evolução do produto.
- As respostas dos agentes ainda não usam recuperação de fontes aprovadas nem rastreabilidade de prompt e modelo por resposta; a integração com o backend de IA do projeto fica para uma próxima etapa.
- Detecção automática de risco e encaminhamento para o CVV 188 ainda precisam de uma camada determinística e testes de segurança.

## Frontend web (Vite)

Requisitos: Node.js 22 e pnpm (versões em `.mise.toml`).

```bash
pnpm install
echo "GROQ_API_KEY=<sua chave>" > .env   # habilita os agentes
pnpm dev
```

Abra `http://localhost:8443`. Sem `GROQ_API_KEY`, o restante do app continua disponível e as conversas com agentes retornam uma indisponibilidade explícita. A chave é usada só pelo middleware do Vite e não vai para o bundle do navegador.

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm run build
```

Contas, check-ins, tarefas, mensagens, notas, eventos e preferências ficam no IndexedDB do navegador. O login é local ao dispositivo: não há servidor de contas nem recuperação de senha. Para limpar os dados da conta atual, use **Excluir todos os meus dados** no Perfil.

Limitações da versão web:

- o scanner oferece só revisão manual local, sem OCR ou visão;
- não há áudio, leitura ou geração de PDF, nem notificações agendadas;
- o modo offline usa cache de shell, sem fila de sincronização;
- exclusão e exportação cobrem apenas o dispositivo atual;
- a área de profissionais está fora do MVP.
