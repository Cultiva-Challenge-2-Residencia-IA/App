# figma-make-app

React + Vite + Tailwind CSS project running inside Figma Make.

## Development Server

A Vite development server is **already running** on `$PORT` (default 8443). You don't need to start it manually.

- Preview URL: The user can access the running app through the preview panel
- Hot reload: Changes to source files are reflected immediately

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and the usual starting point for UI work
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.ts` - Vite configuration with React, Tailwind CSS v4, and Figma Make plugins plus the `@` alias for `src`
- `.mise.toml` - Toolchain versions for Node.js and pnpm

## Dependencies

- Runtime: React 19 and React DOM 19
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8, TypeScript 5.7, and `@vitejs/plugin-react`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.

Tailwind emits utility classes in `@layer utilities`, and CSS outside any cascade layer overrides every layer regardless of specificity. Put global element styles, such as resets and defaults for `body`, headings, `button`, or `input`, inside `@layer base { ... }` so utility classes on those elements still apply. Tailwind's Preflight already applies `box-sizing: border-box`, removes default margins, and sets `font: inherit` on form controls, so do not repeat those rules.

## Release do app: Android (APK) e iPhone (web) juntos

O app tem dois canais de distribuição, e o iPhone só existe pela versão web (PWA), porque não há conta Apple Developer. **Todo PR de release (`develop` para `main`) deve entregar os dois canais ao mesmo tempo**, salvo exceção estrita justificada na descrição do PR.

- **Android:** `.github/workflows/release-apk.yml` compila, assina e publica o APK quando `expo.version` ou `expo.android.versionCode` mudam em `mobile/app.json`. Se a versão mudou para uma que já tem release, o job falha.
- **iPhone (web):** `.github/workflows/release-web.yml` gera a PWA e publica no Cloudflare Pages a cada merge na `main` que altere `mobile/`.
- **Regra prática:** o PR de release sobe `version` e `versionCode`, então o mesmo merge gera o APK e publica a web, com o mesmo código. Antes de abrir o PR, confira que a mudança funciona nos dois canais (por exemplo, uma tela nova roda no navegador e no Android; o que não existe na web tem versão `.web.ts(x)` ou aviso).
- **Exceção estrita** é só quando a mudança não pode chegar a um dos canais: por exemplo, o primeiro release da PWA, que não alterou código nativo e por isso não gerou APK novo; ou uma correção que só existe em um canal. Diga no PR qual canal fica de fora e por quê. Pressa, a espera do build do APK (20 a 30 minutos) ou "só mexi na web" quando o código é compartilhado não são exceção.

As variáveis `EXPO_PUBLIC_*` do build, a chave de assinatura e as credenciais do Cloudflare ficam em secrets do ambiente `release`; nunca as coloque no repositório. Detalhes em `mobile/README.md`, seções "Versão web (PWA)" e "Release do APK".
