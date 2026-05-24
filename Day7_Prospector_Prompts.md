# Day 7 — Prospector Build Prompts

**Category:** Agent (research / SDR)
**Effort:** 6-8 hours
**Deploy to:** prospector-demo.vercel.app
**Stack:** Next.js 16 + Tailwind v4 + **Featherless (Kimi K2.6)** agent loop + **Apollo.io free-tier API** + Supabase + SSE "watch the agent work" UI
**Hackathon reuse:** Autopsy's SSE streaming + step-reveal UI (the "watch the agent think" pattern)
**Sales angle:** "An AI agent that builds your prospect list overnight — replaces an SDR hire."

---

## Why this demo

Every agency and B2B founder needs a pipeline. Prospector turns a one-line ICP into a scored, exportable lead list — and shows the agent reasoning live. It's the most "this saves me a salary" demo in the lab.

LLM provider: **Featherless/Kimi K2.6** (Anthropic is paid). Same env pattern as the other demos.

---

## Phase 1 — Pre-work (you, ~20 min)

1. **Apollo.io** → sign up free → Settings → API → create an API key. Free tier gives limited credits (enough for a demo). Save as `APOLLO_API_KEY`.
2. **Featherless** key (same as prior demos): `FEATHERLESS_API_KEY`, `FEATHERLESS_BASE_URL=https://api.featherless.ai/v1`, `FEATHERLESS_MODEL=moonshotai/Kimi-K2-Instruct`.
3. Pick 2-3 demo ICPs to seed the quick-start chips, e.g. "Webflow agencies, US, 5-50 staff" / "B2B SaaS founders, seed-stage, EU".
4. Decide the demo guardrail: cap each run to ~10 leads so you don't burn Apollo credits.

---

## Phase 2 — Claude Code / vibe-tool session (~6-8 hours)

### Step 1: Create the directory
```bash
mkdir -p ~/Documents/AI-Demos/prospector-demo
cd ~/Documents/AI-Demos/prospector-demo
```

### Step 2: Paste this exact prompt

> Build "Prospector" at prospector-demo.vercel.app — an AI research agent that turns a one-line ICP into a scored prospect list, streaming its reasoning live.
>
> Reference https://github.com/anilandcode/autopsy for the SSE streaming + step-reveal UI (port the SSE-Edge mechanics + the "agent step" reveal component, not the multi-agent debate).
>
> Before coding, ask me for: my Featherless API key + base URL + model, and my Apollo.io API key.
>
> **Critical:** Do NOT use the `openai` npm package on Edge. Use raw `fetch()` to Featherless `/chat/completions` (OpenAI-compatible). Use Kimi K2.6 JSON mode (`response_format: { type: "json_object" }`) for lead scoring. Strip any ```json fences.
>
> Stack:
> - Next.js 16 App Router + TypeScript, Tailwind v4 (tokens in @theme inline, no tailwind.config.ts)
> - Featherless/Kimi for the agent loop (parse ICP → plan search → score leads)
> - Apollo.io People Search API for the actual lead data
> - Supabase (optional) to persist runs; fine to keep in memory for the demo
> - Match the visual style of https://supportpilot-demo.vercel.app/ (column layout, Geist + Geist Mono, accent #ff5a3c)
>
> Backend routes:
> 1. POST `/api/run` (Node runtime, streams SSE):
>    - Body: `{ icp: string, maxLeads?: number (default 10, hard cap 15) }`
>    - Step 1 — Kimi parses the ICP into Apollo search params (titles, employee range, locations, keywords). Emit an SSE "thinking" event with the parsed params.
>    - Step 2 — Call Apollo People Search with those params. Emit "searching" + result count.
>    - Step 3 — For each lead, Kimi scores fit 0-100 + writes a one-line "why they fit" + a suggested opener. Emit a "scored" event per lead so the UI fills in live.
>    - Step 4 — Emit "done" with the full ranked list.
>    - Hard cap leads to maxLeads to protect Apollo credits.
> 2. GET `/api/export?runId=` — returns the current list as CSV download.
>
> Frontend (single page /):
> 1. Hero: EyebrowLabel "AGENT" + DisplayHeading "Describe your customer." + muted serif "Get a scored list by morning." + subhead.
> 2. ICP input: big textarea + "Build my list" button + 3 quick-start chips (pre-filled ICPs).
> 3. Live agent panel (the wow): a terminal/step-reveal feed showing each SSE event as the agent works — "Parsed ICP → searching Apollo → found 12 → scoring lead 3/12…". Reuse Autopsy's reveal component.
> 4. Results table (fills in live): name · title · company · fit score (colored bar) · "why" · suggested opener. Sortable by score.
> 5. Export bar: "Download CSV" button → /api/export.
> 6. CTA panel: "Want this pointed at your exact ICP? Brief me." → https://anilpervaiz.com/contact
>
> Env vars (set via vercel env add): FEATHERLESS_API_KEY, FEATHERLESS_BASE_URL, FEATHERLESS_MODEL, APOLLO_API_KEY.
> Deploy: Vercel project prospector-demo; GitHub anilandcode/prospector-demo.
>
> Acceptance:
> - Enter "Webflow agencies, US, 5-50 staff" → agent streams its steps → 10 scored leads appear live
> - Each lead has a fit score + one-line reason + opener
> - CSV export works
> - Hard cap prevents >15 Apollo calls per run
> - Lighthouse perf 90+, mobile 375px works

### Step 3: Watch for
- **Apollo free-tier limits** — cap leads per run + cache; don't loop unbounded.
- **Kimi JSON mode** — validate each scored lead parses; skip + log malformed ones rather than crashing the run.
- **SSE on Vercel** — use a streaming Response with ReadableStream; flush per lead.

---

## Phase 3 — Post-ship sync (~10 min, in /Users/apple/Documents/Clone Sites)

1. Screenshot the live agent feed → `public/demos/prospector.svg` (or .png).
2. Add a NEW entry to `src/data/ai-demos.ts`:
   ```ts
   {
     slug: "prospector",
     title: "Prospector",
     category: "Agent",
     status: "live",
     displayType: "live-embed",
     blurb: "Describe your ideal customer; the agent searches, scores, and writes an opener for each lead — then hands you a CSV. Watch it reason live.",
     embedUrl: "https://prospector-demo.vercel.app",
     gradient: "linear-gradient(135deg, #2541b2, #6c8cff)",
     thumbnail: "/demos/prospector.svg",
     kind: "demo",
   },
   ```
3. Update Sanity Studio `/studio` → add the same. Commit + push.

---

## Marketing angle
LinkedIn: "I gave an AI agent my ICP and it built a scored 10-lead list in 40 seconds — watch it reason through each one. This is what 'AI replaces an SDR' actually looks like." + Loom of the live agent feed. CTA → contact.
