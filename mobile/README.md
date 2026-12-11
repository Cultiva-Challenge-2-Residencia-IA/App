# Cultiva para Android e iOS

O app usa Expo SDK 58, Expo Router, TypeScript e Supabase. Use Node.js 22.13 ou superior. O cliente envia a chave pública do projeto e a sessão do usuário. O chat e a importação de documentos chamam direto a API de IA do projeto (RAG, guardrails e modelo local), com o JWT da sessão do Supabase; nenhuma Edge Function chama provedor externo.

## Configuração

1. Use um projeto Supabase de demonstração para a entrega. Na raiz do repositório, vincule o projeto com `supabase link --project-ref <ref>` e confira as migrações com `supabase db push --dry-run --remote` antes de rodar `supabase db push --remote`. Os exemplos de CLI usam a versão 3. Para desenvolvimento local com Docker, use `supabase start` e `supabase db reset`.
2. Habilite login por e-mail. O modelo [recovery.html](../supabase/templates/recovery.html) já está configurado para a CLI local. No projeto hospedado, use esse conteúdo em **Authentication → Email Templates → Reset Password**. O Supabase bloqueia a personalização do template no plano gratuito com o provedor de e-mail padrão. Use SMTP próprio para publicar o modelo e enviar e-mails fora da equipe do projeto. Se a confirmação de cadastro estiver ativa, configure também a URL de retorno. Para a demonstração sem SMTP, use uma conta de teste previamente confirmada.
3. Defina `EXPO_PUBLIC_CULTIVA_API_URL` no `.env` com o endereço público da API de IA. A API usa `CULTIVA_SUPABASE_URL` para validar o JWT da sessão. O Chat geral usa `/chat/geral` e Estudos usa `/chat/estudos`. Ative `EXPO_PUBLIC_ESTUDOS_CHAT_ATIVO=true` no `.env` local ou no ambiente `release` após a aprovação e publicação do corpus de Estudos pelo backend #58. Saúde Mental aparece como em desenvolvimento.
4. Em `mobile`, copie `.env.example` para `.env` e preencha a URL e a chave **publicável** do projeto. Aparelhos físicos precisam de uma URL acessível pela rede. Use HTTPS em produção.

```powershell
cd mobile
npm ci
npm start
```

Abra o projeto no Expo Go compatível com SDK 58 ou numa development build. Após atualizar o SDK, encerre a sessão anterior do Metro e inicie com `npm start -- --clear` para gerar um novo QR code. Execute `npm run android` com um emulador Android configurado. No macOS com Xcode, execute `npm run ios` para o simulador iOS.

## Conta e autenticação

- Cadastro exige consentimento para armazenar registros e a declaração de que a pessoa tem 18 anos ou mais. A declaração é registrada como `age_confirmed_at` nos metadados da conta; o app não coleta data de nascimento.
- Cadastro, recuperação e alteração de senha usam o mesmo mínimo atual de 6 caracteres. Configure o mínimo do Supabase Auth para coincidir com essa validação. O reenvio de confirmação e recuperação tem um intervalo de 60 segundos no app; o Supabase também pode aplicar limites próprios.
- Em **Perfil > Editar**, a alteração de e-mail segue o estado retornado pelo Supabase: mostra o endereço pendente quando `new_email` existe ou informa se o e-mail já foi atualizado. A troca de senha solicita a senha atual, valida a confirmação da nova senha e tenta encerrar as outras sessões.
- Ao abrir ou retomar o Perfil, o app tenta renovar a sessão. Uma falha é exibida para que a pessoa possa verificar a conexão e tentar novamente.
- Excluir a conta primeiro apaga o histórico no servidor da IA. Se essa etapa falhar, a exclusão para antes de remover a foto ou apagar a conta no Supabase.

## Versão web (PWA)

O mesmo app roda no navegador e é a forma de usá-lo no iPhone sem conta Apple Developer: o Safari abre o endereço publicado e "Compartilhar > Adicionar à Tela de Início" instala o ícone.

```powershell
npm run web         # desenvolvimento em http://localhost:8081
npm run build:web   # gera dist/ (site estático)
```

Diferenças em relação ao app Android:

- os lembretes não funcionam (não há notificação local no navegador) e a tela avisa;
- a verificação de APK e o aviso de atualização existem só no Android;
- a sessão fica no `localStorage` do navegador (`src/armazenamento.web.ts`), e o Safari pode apagá-la depois de cerca de 7 dias sem uso, o que obriga a entrar de novo;
- arquivos exportados (registros em CSV, anexos) são baixados em vez de abrir o compartilhamento do sistema (`src/arquivos.web.ts`);
- confirmações e campos de data e hora usam os componentes do navegador (`src/alerta-web.ts`, `src/date-time-field.web.tsx`);
- a API de IA precisa liberar a origem do site em `CULTIVA_CORS_ORIGENS`.
- as fotos de perfil ficam no bucket privado `profile-photos` do Supabase Storage; cada conta só pode ler e alterar arquivos na própria pasta, e cada imagem pode ter até 5 MB (JPEG, PNG ou WebP).
- o iPhone não tem botão Instalar: na tela de login, no Safari ou no Chrome do iOS e com o app ainda aberto no navegador, aparece um aviso que ensina "Compartilhar > Adicionar à Tela de Início". "Agora não" só o esconde até a tela de login ser aberta de novo (ele volta a cada login novo); não aparece no app já instalado, no Android nem no computador (`src/aviso-instalacao.web.tsx`; a regra está em `src/aviso-instalacao-core.ts`).

O manifesto, os ícones e as meta tags do iPhone ficam em `public/`, que o Expo copia para `dist/`.

## Prévia do ícone e do splash do Android

O ícone adaptativo do Android é recortado por uma máscara (círculo, squircle ou outra forma do fabricante), e só o miolo de 66 dp da tela de 108 dp nunca é cortado. Antes de gerar um APK (leva de 20 a 30 minutos) com um ícone novo, confira o recorte:

```bash
python3 -m http.server -d mobile 8080   # na raiz do repositório
```

Abra `http://localhost:8080/tools/preview-icone.html`. A página lê `adaptiveIcon` e o plugin `expo-splash-screen` do `app.json`, mostra o ícone em círculo, squircle e quadrado arredondado, com as guias de zona segura, mede se o desenho passa do limite e mostra o splash (a tela de abertura) no Android 12 ou mais novo, que recorta a imagem num círculo, e nos mais antigos. Para testar um PNG novo, escolha-o em "Comparar com outra imagem" e ajuste a cor de fundo da comparação. O primeiro plano (`assets/adaptive-icon.png`) precisa ter fundo transparente e o desenho dentro do círculo de 66 dp; o fundo é a cor `adaptiveIcon.backgroundColor`. O `assets/icon.png` (iOS, web e Android antigo) é quadrado, opaco e sem canal alfa.

**Splash.** Sem o plugin `expo-splash-screen` configurado, o `expo prebuild` usa o splash padrão do Expo (uma grade com círculos), que o Android estica na tela ao abrir o app. O `app.json` configura o plugin com a folha de `assets/adaptive-icon.png` sobre o fundo `#d7ed54`, a mesma cor do ícone.

**Testar o app de verdade, sem esperar o CI.** Num emulador ou num celular com depuração USB:

```bash
cd mobile
npx expo prebuild --platform android --clean   # gera android/ (ignorado pelo git)
cd android && ./gradlew assembleRelease        # a primeira compilação leva uns 10 a 15 minutos
adb install -r app/build/outputs/apk/release/app-release.apk
```

O `assembleRelease` local assina com a chave de debug do template, o que serve para ver o ícone e o splash, mas esse APK não atualiza por cima do instalado pelo release (outra assinatura): desinstale o app antes. Nunca publique esse arquivo; o APK de release sai do CI, assinado com a chave do projeto.

## Validação

Em **Agentes > Nutrição > Acompanhamento**, o plano ativo e o histórico usam as tabelas de preferências e eventos desta instalação. Para interpretar texto ou PDF, o app chama `POST /multimodal/plano-alimentar` da API de IA; o PDF precisa conter texto selecionável e ter até 2 MB. Para documentos digitalizados como imagem, use o Scanner (opção Documento) e use o texto como fonte. Se a IA do Cultiva estiver fora e o servidor oferecer o DeepSeek, o app pergunta antes de enviar o documento a ele (uma empresa na China); o preenchimento manual também está disponível.

Os chats de Nutrição, Saúde Física, Estudos (quando ativado) e Chat geral respondem pelo backend do Cultiva, com fontes citadas. O chat de Estudos mostra a resposta do portão de integridade acadêmica e o encaminhamento a professor ou monitoria. O contexto diário respeita o consentimento de cada área. Estudos inclui matérias, tarefas próximas e minutos de foco dos últimos sete dias. O Chat geral tem apenas a conversa.

Com o chat aberto, o app consulta `GET /chat/status` para saber se a IA do Cultiva está no ar e se o servidor oferece o DeepSeek. A pessoa escolhe explicitamente se quer usar a IA externa. Se a IA do Cultiva estiver fora e a pessoa tiver escolhido a IA local, o app avisa da indisponibilidade. Falhas na consulta de status não interrompem o chat.

#### Resumo semanal

Em **Hoje → Resumo semanal**, o app reúne os agregados dos últimos sete dias completos dos blocos com consentimento ativo. O Android pode agendar um lembrete local em **Perfil → Lembretes**, com segunda-feira às 9h como horário inicial. Tocar na notificação abre o resumo. A versão web oferece o acesso manual em Hoje.

O backend #181 implementa `POST /resumo/semanal` com `{periodo: {inicio, fim}, areas}`. Os blocos são `checkin` (dias registrados e médias), `nutricao` (água por dia e contagem de refeições), `saude_fisica` (treinos concluídos) e `estudos` (minutos de foco e tarefas concluídas). A resposta usa `texto`, `por_area` com as mesmas chaves e `sugestoes` com até três itens `{titulo, descricao?, data?, horario?, categoria?}`. Um resumo bem-sucedido aparece em Registros. Aceitar ou ajustar uma sugestão abre um rascunho na Agenda para confirmar. Se a API estiver indisponível, o app oferece tentar de novo.

#### Registro por áudio

Autorize a transcrição em **Perfil → Dados e privacidade** e abra **Hoje → Registrar por áudio**. A gravação dura até dois minutos. O arquivo temporário é descartado após o processamento. O microfone na web depende de HTTPS e de suporte à gravação no navegador.

O backend #155 implementa `POST /multimodal/audio/transcricao` com o áudio no campo multipart `arquivo` e `POST /multimodal/audio/confirmacao` com o JSON `{texto}`. Para revisão, a primeira resposta traz `{texto, requer_confirmacao: true}`. A segunda resposta traz `{confirmado: true}` após revalidar o texto editado. Quando o backend retornar `bloqueado: true` ou `resposta_fixa`, o app mostra o aviso e remove a opção de salvar.

#### Ações propostas no chat

O app grava alterações de tarefas, água e refeições após uma confirmação explícita. A exclusão pede confirmação reforçada, mesmo no botão **Confirmar todas**. Cada gravação oferece **Desfazer** por 10 segundos. Consultas são respondidas em texto. O banco precisa da migração `202612100003_chat_action_decisions.sql` antes de distribuir o app.

A integração com o backend #215 parte do campo `acoes` existente. O app acrescenta listas de objetos `{id, texto, data}` ao contexto, com até 20 objetos por lista, 200 caracteres por texto e data em `YYYY-MM-DD`. Os campos novos são `nutricao.registros_itens`, `nutricao.agua_itens`, `nutricao.agua_hoje` (total em texto), `estudos.materias_itens` e `tarefas_itens` nos blocos de nutrição, treino e estudos. As listas de texto existentes preservam a compatibilidade com a API atual.

#### Tipos e argumentos aceitos

- `tarefa.editar` com `id` e pelo menos um de `label`, `due_date`, `due_time` (pode ser `null`) ou `category`.
- `tarefa.concluir`, `tarefa.remover`, `agua.remover` e `refeicao.remover` com `id`.
- `agua.ajustar` com `id` e `amount` em copos de 250 ml.
- `refeicao.atualizar` com `id` e `status` entre `completed`, `partial`, `substituted` e `skipped`.

O backend implementa `POST /feedback/chat-action`, autenticado com a sessão do app. Quando a resposta da API incluir um `resposta_id` associado ao trace, o app envia `{resposta_id, indice, tipo, decisao}` por ação decidida. O índice começa em zero na lista original, e a decisão é `aceitou`, `editou` ou `ignorou`. A API trata `(resposta_id, indice)` como chave idempotente, pois o app tenta reenviar decisões ainda pendentes ao reabrir o chat.

```powershell
npm run typecheck
npm test
npm run bundle
```

Na raiz do repositório, `supabase test db` executa os testes pgTAP contra o Supabase local. Eles cobrem persistência, retry de check-in, validação de limites, isolamento entre contas e exclusão em cascata.

**Fotos de perfil:** aplique a migração `202612080001_profile_photos.sql` no projeto Supabase (`supabase db push --remote`, após conferir com `supabase db push --dry-run --remote`). Ela cria o bucket privado e as políticas de acesso; não é necessário criar o bucket manualmente no Dashboard. A foto é enviada à pasta do ID da conta e o caminho fica nos metadados do usuário autenticado. O app usa um link temporário para exibi-la, sem tornar a imagem pública.

Em dois dispositivos, teste cadastro e confirmação, recuperação por código, login, check-in com duas tarefas, alteração e conclusão na agenda, pesquisa de notas, chat com e sem contexto, câmera/galeria, CSV, permissões de notificações e retorno à sessão após reiniciar. Use uma segunda conta para verificar o isolamento. Teste exclusão com uma conta descartável.

## APK de demonstração

1. Clone o repositório inteiro. Execute os comandos do Expo dentro de `mobile/`. O Metro inclui os validadores compartilhados em `../src/lib`.
2. Entre na conta Expo com `npx eas-cli login`. Se o projeto ainda precisar ser vinculado, use `npx eas-cli init` e selecione o projeto da equipe.
3. No ambiente **preview** do projeto EAS, configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com os valores do Supabase de demonstração.
4. Gere o APK assinado com `npx eas-cli build --platform android --profile preview`. O primeiro build pode solicitar a criação ou a seleção da chave de assinatura Android.
5. Instale o APK em um Android e valide login, check-in, Agenda, chat, scanner e retomada de sessão. Prepare uma conta confirmada com dados fictícios para a banca.

O perfil `preview` produz um APK de distribuição interna. A publicação em lojas tem um fluxo próprio de assinatura e revisão. Consulte a documentação de [APK no Expo](https://docs.expo.dev/build-reference/apk/) e de [migrações do Supabase](https://supabase.com/docs/guides/local-development/database-migrations).

## Release do app: Android (APK) e iPhone (web)

Todo PR de release (`develop` para `main`) entrega **os dois canais juntos**: o APK para Android e a versão web (PWA) para iPhone, salvo exceção estrita justificada na descrição do PR. Os dois saem do mesmo merge e do mesmo código:

- o APK é compilado e publicado pelo `.github/workflows/release-apk.yml` quando `expo.version` ou `expo.android.versionCode` mudam;
- a web é publicada no Cloudflare Pages pelo `.github/workflows/release-web.yml` a cada merge na `main` que altere `mobile/`.

Exceção estrita é só quando a mudança não pode chegar a um dos canais (o primeiro release da PWA, que não mexeu em código nativo e por isso não gerou APK novo, ou uma correção que só existe em um canal). Dizer qual canal fica de fora e por quê é obrigatório no PR. Pressa ou o tempo do build do APK não são exceção.

No Android, o app consulta o release mais recente do GitHub ao abrir e ao voltar para primeiro plano. Se houver APK mais novo, oferece Atualizar ou Depois (adiamento de 24 horas) e envia uma notificação local uma vez por versão, se notificações estiverem permitidas. A PWA não faz essa checagem; ela recebe atualizações pelo deploy do Cloudflare Pages.

**Para lançar uma versão (Android e iPhone):**

1. No PR de `develop` para `main`, suba `expo.version` e `expo.android.versionCode` em `mobile/app.json`. O `versionCode` precisa ser maior que o da versão anterior.
2. Faça o merge. O `release-apk.yml` roda os testes, compila, assina com a chave de release e cria o release `v<version>` com o arquivo `cultiva-<version>-<versionCode>.apk` e as notas geradas dos PRs (20 a 30 minutos). O `release-web.yml` gera a PWA e publica no Cloudflare Pages.
3. Se `v<version>` já existir, o job do APK falha no primeiro passo e não gera nada: suba a versão e refaça.
4. Confira os dois: o release com o APK no GitHub e a página do Pages abrindo a versão nova (no iPhone, pelo Safari).

**Configuração, uma vez só** (ambiente `release`, restrito à `main`, em Settings > Environments): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `EXPO_PUBLIC_CULTIVA_API_URL` (HTTPS, o APK de release recusa HTTP), mais os secrets da assinatura: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 cultiva-release.jks`), `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD` e `ANDROID_KEY_PASSWORD`. Use `gh secret set <nome> --env release` lendo de arquivo, para o valor não ir ao histórico do terminal. Os valores `EXPO_PUBLIC_*` entram no APK e podem ser extraídos dele: não são segredos.

O workflow valida os secrets em segundos, antes de compilar: URLs `https://`, chave publicável preenchida, keystore decodificável e aberto com o alias e a senha. Se algo estiver errado, o job falha com a mensagem do que corrigir, em vez de falhar depois de 25 minutos de build.

**Conferir a assinatura de um release:** `apksigner verify --print-certs cultiva-<version>-<versionCode>.apk` deve mostrar o mesmo SHA-256 do certificado das versões anteriores. Só assim o APK instala por cima da versão instalada.

**Plano B (à mão):** na pasta `mobile/`, com o `.env` preenchido, rode `npx expo prebuild --platform android`, `./gradlew assembleRelease` em `android/`, e depois `zipalign -f -P 16 4` e `apksigner sign` com a mesma chave. O template do Expo assina o release com a chave de debug, por isso a nova assinatura é obrigatória.

## Dados e escopo

- A sessão persiste no SQLite do aparelho. Dados de rotina são sincronizados pelos endpoints do Supabase quando a aplicação está conectada.
- O scanner tem duas opções: **Rótulo nutricional** (valores confirmados por duas leituras da foto, com fontes) e **Documento** (transcrição por OCR e visão do modelo local). O resultado vai para revisão e só é salvo depois da sua confirmação. Só JPEG e PNG.
- A exportação CSV usa o filtro e o período selecionados em Registros. O arquivo temporário é apagado após compartilhar.
- A exclusão apaga a conta e registros associados no Supabase, a foto de perfil e, antes disso, solicita a remoção do histórico no servidor da IA. Retenção de backups e dados do provedor do chat é administrada nesses serviços.
- A versão Vite guarda dados no IndexedDB da instalação original. A transferência automatizada desses dados ainda precisa ser implementada.
