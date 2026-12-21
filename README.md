<div align="center">
  
  <img src="public/logo.png" alt="SchoolSoft+ Logo" width="72" height="72" />

  <h1>SchoolSoft+</h1>

  <p>
    A fast & modern dashboard for your SchoolSoft account.<br/>
    Built by a student. For students.
  </p>

  [ssp.elias4044.com](https://ssp.elias4044.com)
  <br>
  <p>
    <a href="https://developer.ssp.elias4044.com"><img src="https://img.shields.io/badge/docs-developer.ssp.elias4044.com-0ea5e9?style=flat-square&logo=readthedocs" alt="Developer Docs" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js" alt="Next.js" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-0ea5e9?style=flat-square&logo=tailwindcss" alt="Tailwind" />
    <img src="https://img.shields.io/badge/version-1.4.5-8b5cf6?style=flat-square" alt="Version" />
    <img src="https://img.shields.io/badge/Lines_of_code-50k%2B-white?style=flat-square">
  </p>

  <br/>
</div>
 
---

## What is SchoolSoft+?

SchoolSoft+ is an independent, open-source web app that gives your existing **SchoolSoft** account a dramatically better and smoother interface. Same data—modern experience.

> **Not affiliated with SchoolSoft AB.** This project proxies SchoolSoft's login flow on your behalf and never stores your password.

**Why?** Because SchoolSoft's interface is slow, cluttered, and stuck in 2010. SchoolSoft+ is everything it should have been.

---

## Screenshots

<img src="public/preview_dashboard.png" alt="SchoolSoft+ dashboard">
<img src="public/preview_news.png">
<img src="public/preview_profile.png">

---

## Features

### Core

| Feature           | Description                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**     | Customisable drag-and-drop widget grid — schedule, assignments, lunch, news, notes, countdowns and weather all in one view |
| **Schedule**      | Clean weekly timetable with subject colours and week navigation                                                            |
| **Lunch menu**    | Weekly lunch menu fetched and rendered automatically                                                                       |
| **News**          | School news feed with full article view                                                                                    |
| **Subjects**      | Subject list with teacher info and related assignments, with advanced analytics                                            |
| **Countdown**     | Custom countdown timers to any date — displayed as a dashboard widget                                                      |
| **Notes**         | Personal rich-text notes with public shareable links                                                                       |
| **Class & Staff** | Browse your class list and staff directory with search, section filters, and CSV export                                    |
| **Final Grades**  | Gain advanced insights on how your grades have been moving over years with tips and more                                   |

### Social & Messaging

| Feature                   | Description                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------- |
| **Messaging**             | Real-time encrypted and unencrypted group and direct message chats                 |
| **End-to-end encryption** | AES-256-GCM encrypted group chats with per-session password unlock                 |
| **Friends system**        | Friend requests, friend list, and friend-gated direct messages                     |
| **Group invites**         | Admins invite users to groups; users accept or decline                             |
| **Online status**         | Per-user presence: Online (< 3 min), In SchoolSoft+ (3–15 min), Offline (> 15 min) |
| **GIF support**           | Giphy-powered GIF picker in all chats including encrypted ones                     |
| **People search**         | Search any SchoolSoft+ user, view their profile, add friends                       |
| **Referrals**             | Invite others to join SchoolSoft+ and join the leaderboard                         |

### SchoolSoft+ Spaces

Open **Spaces** from the sidebar or a scheduled lesson to work on a subject board. Link your existing notes and flashcard decks, arrange coursework and study tools, or use **Alt+J** to capture an idea from another dashboard page. Use topics to keep units separate and invite classmates to a separate project when you want to share material.

See the [Spaces guide](docs/spaces.md) for controls, lesson matching, privacy, backups, setup and developer notes.

### AI & Productivity

| Feature                     | Description                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| **AI Assistant**            | Conversational AI (Google Gemini) with full access to your schedule, assignments, and more |
| **Shared AI conversations** | Share AI chat threads via public link                                                      |

### Platform

| Feature                | Description                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------- |
| **Live stats**         | Public stats page with real-time aggregate usage across all users                     |
| **Keyboard shortcuts** | `Alt+1–7`, `Alt+N/M/U/P/,/A/Q` for instant navigation anywhere in the app             |
| **Dark-first design**  | Designed in `oklch` colour space for pixel-perfect dark mode                          |
| **Private by default** | Credentials forwarded directly to SchoolSoft and immediately discarded — never stored |

---

## Tech Stack

| Layer         | Technology                                                                |
| ------------- | ------------------------------------------------------------------------- |
| Framework     | [Next.js 16](https://nextjs.org) (App Router, React 19)                   |
| Language      | TypeScript 5                                                              |
| Styling       | Tailwind CSS v4 · oklch colour space                                      |
| UI components | shadcn/ui · Radix UI primitives                                           |
| Animation     | Framer Motion                                                             |
| Database      | Firebase Firestore (notes, messages, friends, presence, stats)            |
| Auth          | httpOnly session cookies proxied from SchoolSoft + Firebase custom tokens |
| AI            | Google Gemini via `@google/genai`                                         |
| HTML parsing  | Cheerio + iconv-lite (ISO-8859-1 → UTF-8)                                 |
| Drag and drop | @dnd-kit                                                                  |
| Deployment    | Vercel or Cloudflare Workers                                              |

---

## Getting Started

### Prerequisites

- Node.js 20+
- A SchoolSoft account (student)
- Firebase project with Firestore enabled
- [ImageHost](https://github.com/elias4044/imagehost) for any image uploads
- Google Gemini API key (optional — only needed for AI features)

### Local Development

```bash
# 1. Clone
git clone https://github.com/elias4044/schoolsoftplus.git
cd schoolsoftplus

# 2. Install
npm install
# OR (requires bun)
bun install

# 3. Configure
cp .env.example .env.local
# Edit .env.local — see Environment Variables below

# 4. Run
npm run dev
# OR (requires bun)
bun run dev
# → http://localhost:3000
```

### Environment Variables

Copy `.env.example` to `.env.local` and fill in:

```env
# Firebase Admin SDK (server-side)
FIREBASE_SERVICE_ACCOUNT_KEY=base64-encoded-service-account-json

# Google Gemini AI (optional — AI Assistant won't work without it)
GEMINI_API_KEY=your-gemini-key

# App base URL
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### Cloudflare Workers

The Workers deployment uses vinext to run the App Router and its API routes.
Use Node.js 26.13.1 and install dependencies with `bun install --frozen-lockfile`.

```bash
bun run dev:vinext       # Worker development server on http://localhost:3001
bun run build:vinext     # Build the production Worker
bun run start:vinext     # Run the production build in the local Workers runtime
bun run deploy:vinext    # Build and deploy to the configured Worker
```

For **Workers Builds** connected to Git, enter the following commands in the
Worker’s build settings.

| Setting | Command |
| --- | --- |
| Build command | `bun run build:vinext` |
| Production deploy command | `bun run deploy:vinext --skip-build` |
| Preview / non-production branch deploy command | `bun run deploy:preview` |
| Root directory | Repository root (`/`) |
| Production branch | `main` |
| Preview branch control | Enable Preview Builds and include `mutliaccount` |

Set `CLOUDFLARE_PREVIEW_BUILD=true` in the **Preview** build variables only.
The installed Vite plugin reads this during the shared build command. The Preview
command requires output marked as a Preview. Leave this variable unset for production.
Use Node.js 26.13.1 (for example via `NODE_VERSION`) and install dev dependencies
so both Vite and the repository's `cf` CLI are available.

Enable a Preview host (workers.dev Preview URLs or a custom domain for Previews).
If the dashboard offers **Set up Worker Previews**, review the one-time migration
before switching. Set Preview runtime secrets under **Previews Base**. Use
credentials for the preview Firebase project and set the matching Firebase web
configuration in the Preview build variables. The Worker name is the connected
Worker's name; the CLI uses the Git branch separately as the Preview name.

| Preview setting | Value |
| --- | --- |
| Build variable `SSP_WORKER_NAME` | Exact name of the parent Worker in Workers & Pages, as a fallback when Cloudflare's name override is unavailable during the build. |
| Build variable `NEXT_PUBLIC_APP_URL` | Stable HTTPS origin for this branch. The auth callback and passkey bindings use this origin. If Cloudflare assigns the URL on first deploy, set it afterwards and rebuild. |
| Firebase web build variables | Copy the preview Firebase web app's `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, and `NEXT_PUBLIC_FIREBASE_APP_ID`. |
| Previews Base secret `FIREBASE_SERVICE_ACCOUNT_KEY` | Base64 of the entire preview Firebase service account JSON file. |
| Previews Base secret `PASSKEY_ENCRYPTION_KEY` | A persistent 32-byte preview key encoded as 64 hex characters. |
| Other declared Previews Base secrets | `GEMINI_API_KEY`, `GITHUB_TOKEN`, `GIPHY_API_KEY`, `IMAGE_HOST_API_TOKEN`. Supply preview credentials for enabled integrations. Remove the corresponding preview binding if disabling an integration. |

Workers Builds supplies `WRANGLER_CI_OVERRIDE_NAME` for the connected Worker.
The Cloudflare config uses that value during the build so the generated output
matches the Worker selected in the dashboard. For a manual deployment outside
Workers Builds, set `SSP_WORKER_NAME` to the target Worker name if it is not
`schoolsoftplus`.

- For local development, put the server bindings in `.dev.vars` or use the
  existing `.env` files. If `.dev.vars` exists, include every local server secret
  there. A mode-specific file such as `.dev.vars.production` takes precedence.
- Set the `NEXT_PUBLIC_*` variables in the Workers Builds environment or local
  `.env.production`. Use the Firebase Web app settings listed in `.env.example`.
  The web API key and project ID are required for browser features that use
  Firebase. Set the local app URL to `http://localhost:3001` when using the Worker
  development server.
- For production, configure the Worker secrets declared in `cloudflare.config.ts`.
  `FIREBASE_SERVICE_ACCOUNT_KEY` is required for database access. Preserve the
  existing `PASSKEY_ENCRYPTION_KEY` when migrating passkeys. Remove declarations
  for integrations you leave disabled.
- If you use the native mobile token endpoint, add `MOBILE_JWT_SECRET` to the
  deployed Worker as a runtime secret. Reuse the existing value when migrating
  an installation. To test that endpoint with local vinext, also declare the
  binding in `cloudflare.config.ts` and set the value in `.dev.vars`.
- Set the production passkey RP ID and origin in `cloudflare.config.ts`.
  Keep the existing RP ID to continue using credentials already registered for
  that RP, and use an HTTPS app URL on a matching domain.

For a first deploy, you can upload the secrets with the built Worker. Create a
local `.dev.vars.deploy` containing only the secrets you want to upload, then run
`bun run build:vinext` followed by
`npx --no-install cf deploy --prebuilt --secrets-file .dev.vars.deploy`.

---

## Backend documentation

The [backend reference](docs/README.md) explains all routes, authentication flows, data models, realtime signaling, configuration, and failure behavior. The [route index](docs/backend/routes/README.md) covers every exported HTTP operation with examples and source-derived contracts. These Markdown files also load in the Developer Portal after publication to this repository's main branch.

---

## Contributing

Contributions are what make open source great, any PR is hugely appreciated.

1. **Fork** the repository
2. **Create** a feature branch: `git checkout -b feature/amazing-feature`
3. **Commit** your changes: `git commit -m 'feat: add amazing feature'`
4. **Push**: `git push origin feature/amazing-feature`
5. **Open a Pull Request**

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on the development workflow and coding conventions.

### Ways to Help

- [Report a bug](https://github.com/elias4044/schoolsoftplus/issues/new?template=bug_report.md)
- [Request a feature](https://github.com/elias4044/schoolsoftplus/issues/new?template=feature_request.md)
- Improve documentation
- Browse the [Developer Portal](https://developer.ssp.elias4044.com) for API docs and integration guides ([elias4044/ssp-developer](https://github.com/elias4044/ssp-developer))
- Star the repo ⭐

---

## Privacy & Security

- Passwords are **never stored** — authentication is handled fully through SchoolSoft.
- Session tokens are stored as **httpOnly cookies** (inaccessible to JavaScript)
- E2EE group chat keys are **never sent to the server** — derived client-side and stored only in `sessionStorage`
- Only notes, messages, friend data, and anonymous aggregate stats are stored in Firebase
- No advertising & no tracking

See [Terms & Privacy](https://ssp.elias4044.com/terms) for full details.

---

## License

MIT © [Elias](https://github.com/elias4044) — see [LICENSE](LICENSE) for details.

You're free to use, modify, and distribute this code. A credit or link back is highly appreciated.

---

<div align="center">
  <p>Built by <a href="https://github.com/elias4044">Elias</a></p>
  <p>
    <a href="https://ssp.elias4044.com">Live site</a> ·
    <a href="https://developer.ssp.elias4044.com">Developer docs</a> ·
    <a href="https://ssp.elias4044.com/stats">Stats</a> ·
    <a href="https://ssp.elias4044.com/open-source">Open Source</a>
  </p>
</div>
