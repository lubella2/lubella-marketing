# LuBella AI Marketing Manager — Deployment Guide

Deploy to **Cloudflare Pages** (free tier) with **Supabase** (free tier) and **Gemini API** (free tier).

## Prerequisites

- GitHub account
- Cloudflare account
- Supabase account (marketing project already created)
- Gemini API key (free tier at https://makersuite.google.com/app/apikey)
- `ENCRYPTION_KEY` — generate with: `openssl rand -hex 32`
- `CRON_SECRET` — generate with: `openssl rand -hex 32`

---

## Step 1: Push to GitHub

```bash
cd /home/user/lubella-marketing/app
git init
git add .
git commit -m "Initial commit: LuBella AI Marketing Manager"
git remote add origin https://github.com/YOUR_USERNAME/lubella-marketing.git
git push -u origin main
```

---

## Step 2: Connect to Cloudflare Pages

1. Log in to [Cloudflare Dashboard](https://dash.cloudflare.com)
2. Go to **Workers & Pages** → **Create application** → **Pages**
3. Connect your GitHub account and select the `lubella-marketing` repo
4. **Framework preset**: Next.js (Cloudflare auto-detects it)
5. **Build command**: `npm run build` (auto-detected)
6. **Build output directory**: `.next` (auto-detected)
7. Click **Save and Deploy**

---

## Step 3: Configure Environment Variables

In Cloudflare Pages dashboard: **Your project → Settings → Environment variables**

### Production variables (plain-text):

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://your-project.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your Supabase anon key |
| `MANAGEMENT_APP_URL` | `https://lubella-management.pages.dev` |

### Secrets (encrypted — Settings → Functions → Secrets):

| Variable | Value | How to generate |
|---|---|---|
| `MANAGEMENT_APP_ANON_KEY` | management app anon key | From Supabase |
| `GEMINI_API_KEY` | Gemini API key | https://makersuite.google.com/app/apikey |
| `ENCRYPTION_KEY` | encryption key | `openssl rand -hex 32` |
| `CRON_SECRET` | cron secret | `openssl rand -hex 32` |
| `META_WEBHOOK_VERIFY_TOKEN` | webhook verify token | any random string |

> ⚠️ **Never commit `.env.local` or secrets to GitHub.** They are already in `.gitignore`.

---

## Step 4: Set Up Supabase Database

Apply the migrations in order to your Supabase marketing project:

```sql
-- Run these in Supabase SQL Editor, in order:
1. src/migrations/0001_foundation.sql
2. src/migrations/0002_core.sql
3. src/migrations/0003_rls.sql
4. src/migrations/0004_social.sql
5. src/migrations/0005_tiktok.sql
6. src/migrations/0006_inbox.sql
7. src/migrations/0007_job_processor.sql
```

Also create the RPC functions referenced by the middleware (`fn_is_owner`, `fn_is_internal`, `fn_touch_updated_at`) — these should already exist from your management app setup.

---

## Step 5: Configure Meta Webhook (for Instagram DM / Facebook Page inbox)

1. Go to your Meta App dashboard → **Webhooks**
2. Add product: **Instagram** and **Facebook Page**
3. **Callback URL**: `https://lubella-marketing.pages.dev/api/inbox/webhook/meta`
4. **Verify token**: same as `META_WEBHOOK_VERIFY_TOKEN` env var
5. Subscribe to fields: `messages`, `messaging_postbacks`

---

## Step 6: Set Up Cron for Job Processing (optional)

For automatic publishing job processing, set up a cron trigger:

**Option A: Cloudflare Cron Trigger**
1. In Cloudflare Pages: **Workers & Pages → Workers → Cron Triggers**
2. Create a cron trigger: `0 */6 * * *` (every 6 hours)
3. Worker script: fetch `POST /api/jobs/process` with header `X-Cron-Secret: <CRON_SECRET>`

**Option B: External cron service** (GitHub Actions, cron-job.org, etc.)
- Call: `POST https://lubella-marketing.pages.dev/api/jobs/process`
- Header: `X-Cron-Secret: <CRON_SECRET>`

---

## Step 7: Verify Deployment

1. Visit `https://lubella-marketing.pages.dev`
2. Sign in with your Supabase credentials
3. Navigate to **Social Accounts** to connect Telegram / Facebook / Instagram / TikTok
4. Navigate to **Client Inbox** to view conversations
5. Navigate to **Job Processor** to monitor publishing jobs
6. Create content, submit for approval, then process jobs to publish

---

## Tech Stack Summary

| Layer | Technology | Free Tier |
|---|---|---|
| Frontend | Next.js 14, React 18, Tailwind CSS | ✅ Vercel/Cloudflare |
| Hosting | Cloudflare Pages | ✅ Unlimited |
| Database | Supabase PostgreSQL | ✅ 500MB |
| Auth | Supabase Auth | ✅ 50k MAU |
| Storage | Supabase Storage | ✅ 1GB |
| AI | Gemini 1.5 Flash | ✅ 15 RPM free |
| Cron | Cloudflare Cron / GitHub Actions | ✅ |
| Automation | Custom job processor (no n8n) | ✅ |

---

## File Structure (deployment-relevant)

```
app/
├── next.config.mjs          # Next.js config (unoptimized images for CF Pages)
├── wrangler.toml            # Cloudflare Pages config
├── package.json             # Build scripts + dependencies
├── .github/workflows/deploy.yml  # GitHub Actions CI/CD
├── .env.production.example  # Env var reference (copy values to CF dashboard)
├── DEPLOYMENT.md            # This file
├── src/
│   ├── migrations/          # SQL migrations 0001–0007
│   ├── services/            # Connectors, job processor, inbox, AI agents
│   ├── app/                 # Next.js pages & API routes
│   └── lib/                 # Supabase, auth, crypto, audit, format
```

---

## Troubleshooting

| Issue | Solution |
|---|---|
| Build fails on Cloudflare | Ensure all env vars are set in CF dashboard |
| API routes return 404 | Cloudflare Pages auto-detects Next.js; redeploy after push |
| Social tokens not decrypting | Verify `ENCRYPTION_KEY` is set as a secret |
| TikTok sandbox error | TikTok requires app review for public publishing |
| Cron jobs not running | Verify `CRON_SECRET` matches in worker and env |
