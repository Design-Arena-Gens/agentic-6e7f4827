# Jarvis Agentic Assistant

Jarvis is a Next.js + Tailwind application that delivers an autonomous, Jarvis-inspired operator for tactical planning, knowledge synthesis, and rapid execution. It blends chat, voice capture, and tool-powered intelligence into a deploy-ready experience for the web.

## Features

- **Conversational Intelligence** — Memory-rich chat interface styled with a cinematic UI.
- **OpenAI Integration** — Uses GPT-4o mini (configurable) when `OPENAI_API_KEY` is provided.
- **Tooling Layer** — Weather and chrono intelligence automatically activated based on user intent.
- **Voice Support** — Browser speech recognition for input and optional speech synthesis for responses.
- **Quick Commands** — Curated prompt shortcuts to showcase capabilities.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Provide your OpenAI key:

   ```bash
   cp .env.example .env.local
   # edit .env.local and set OPENAI_API_KEY
   ```

3. Run locally:

   ```bash
   npm run dev
   ```

   The app lives at [http://localhost:3000](http://localhost:3000).

## Deployment

Ready for Vercel:

```bash
vercel deploy --prod --yes --token $VERCEL_TOKEN --name agentic-6e7f4827
```

Remember to add `OPENAI_API_KEY` to your Vercel project environment variables before deploying.
