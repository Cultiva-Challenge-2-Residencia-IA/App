# Cultiva para Android e iOS

O app usa Expo SDK 58, Expo Router, TypeScript e Supabase. Use Node.js 22.13 ou superior. O cliente envia a chave pública do projeto e a sessão do usuário. O servidor usa a chave privada do Groq para solicitar respostas aos agentes.

## Configuração

1. Use um projeto Supabase de demonstração para a entrega. Na raiz do repositório, vincule o projeto com `supabase link --project-ref <ref>` e confira as quatro migrações com `supabase db push --dry-run --remote` antes de rodar `supabase db push --remote`. Os exemplos de CLI usam a versão 3. Para desenvolvimento local com Docker, use `supabase start` e `supabase db reset`.
2. Habilite login por e-mail. O modelo [recovery.html](../supabase/templates/recovery.html) já está configurado para a CLI local. No projeto hospedado, use esse conteúdo em **Authentication → Email Templates → Reset Password**. O Supabase bloqueia a personalização do template no plano gratuito com o provedor de e-mail padrão. Use SMTP próprio para publicar o modelo e enviar e-mails fora da equipe do projeto. Se a confirmação de cadastro estiver ativa, configure também a URL de retorno. Para a demonstração sem SMTP, use uma conta de teste previamente confirmada.
3. Configure `GROQ_API_KEY`, `GROQ_MODEL` e `GROQ_VISION_MODEL` nos segredos das Edge Functions no Supabase. Publique `agent-chat`, `scan-image` e `nutrition-plan` com `supabase functions deploy <nome>` no projeto vinculado. As funções validam a sessão com Supabase Auth e compartilham uma quota por conta.
4. Em `mobile`, copie `.env.example` para `.env` e preencha a URL e a chave **publicável** do projeto. Aparelhos físicos precisam de uma URL acessível pela rede. Use HTTPS em produção.

```powershell
cd mobile
npm ci
npm start
```

Abra o projeto no Expo Go compatível com SDK 58 ou numa development build. Após atualizar o SDK, encerre a sessão anterior do Metro e inicie com `npm start -- --clear` para gerar um novo QR code. Execute `npm run android` com um emulador Android configurado. No macOS com Xcode, execute `npm run ios` para o simulador iOS.

## Validação

Em **Agentes > Nutrição > Acompanhamento**, o plano ativo e o histórico usam as tabelas de preferências e eventos desta instalação. Para interpretar texto ou PDF, publique `supabase functions deploy nutrition-plan` no projeto que já tem `GROQ_API_KEY` e `GROQ_MODEL`. O PDF precisa conter texto selecionável e ter até 2 MB e 12 páginas. Para documentos digitalizados como imagem, salve um texto revisado no Scanner e use-o como fonte. O preenchimento manual também está disponível.

Para testar a integração dos agentes com a Agenda, publique a versão atual de `agent-chat` com `supabase functions deploy agent-chat`. Peça no chat um lembrete com data e horário. A resposta pode abrir um rascunho com o botão **Revisar lembrete na Agenda**. Revise e salve a tarefa. Marque **Notificar no horário** para agendar a notificação local neste aparelho, se as permissões estiverem disponíveis.

```powershell
npm run typecheck
npm test
npm run bundle
```

Na raiz do repositório, `supabase test db` executa os testes pgTAP contra o Supabase local. Eles cobrem persistência, retry de check-in, validação de limites, isolamento entre contas e exclusão em cascata.

Em dois dispositivos, teste cadastro e confirmação, recuperação por código, login, check-in com duas tarefas, alteração e conclusão na agenda, pesquisa de notas, chat com e sem contexto, câmera/galeria, CSV, permissões de notificações e retorno à sessão após reiniciar. Use uma segunda conta para verificar o isolamento. Teste exclusão com uma conta descartável.

## APK de demonstração

1. Clone o repositório inteiro. Execute os comandos do Expo dentro de `mobile/`. O Metro inclui os validadores compartilhados em `../src/lib`.
2. Entre na conta Expo com `npx eas-cli login`. Se o projeto ainda precisar ser vinculado, use `npx eas-cli init` e selecione o projeto da equipe.
3. No ambiente **preview** do projeto EAS, configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com os valores do Supabase de demonstração.
4. Gere o APK assinado com `npx eas-cli build --platform android --profile preview`. O primeiro build pode solicitar a criação ou a seleção da chave de assinatura Android.
5. Instale o APK em um Android e valide login, check-in, Agenda, chat, scanner e retomada de sessão. Prepare uma conta confirmada com dados fictícios para a banca.

O perfil `preview` produz um APK de distribuição interna. A publicação em lojas tem um fluxo próprio de assinatura e revisão. Consulte a documentação de [APK no Expo](https://docs.expo.dev/build-reference/apk/) e de [migrações do Supabase](https://supabase.com/docs/guides/local-development/database-migrations).

## Dados e escopo

- A sessão persiste no SQLite do aparelho. Dados de rotina são sincronizados pelos endpoints do Supabase quando a aplicação está conectada.
- O scanner permite revisar uma foto do aparelho e salvar o texto confirmado com o agente de origem. A foto fica na prévia local até você pedir extração automática e autorizar o envio ao Groq.
- A exportação CSV usa o filtro e o período selecionados em Registros. O arquivo temporário é apagado após compartilhar.
- A exclusão apaga a conta e registros associados no Supabase. Retenção de backups e dados do provedor do chat é administrada nesses serviços.
- A versão Vite guarda dados no IndexedDB da instalação original. A transferência automatizada desses dados ainda precisa ser implementada.
