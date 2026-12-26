# CampusDrive — Multi-tenant SaaS File Vault

## 1. Project Overview

- **Project name:** CampusDrive
- **Student name:** `<YOUR FULL NAME>`
- **University roll number:** `2500321530137`
- **Problem chosen:** Problem 3 — CampusDrive (Cloud Hackathon 2026, Fundamental Cloud Computing `25VA302`)
- **Summary (≤ 15 words):** Multi-tenant cloud file vault with quotas, versioning, deduplication, previews, and expiring share links.

---

## 2. System Parameters

All Page 1 system parameters are centralized in **one single config file**:
[`server/src/config/systemParams.js`](server/src/config/systemParams.js)

The backend exposes them read-only at `GET /api/config`, so changing a value in `systemParams.js` updates both the API rules and the React UI immediately.

| Parameter | Value | Config Key (`server/src/config/systemParams.js`) |
| --- | --- | --- |
| Quota per tenant | **15 MB** (`15,728,640` bytes) | `QUOTA_MB` / `QUOTA_BYTES` |
| Share-link expiry | **10 minutes** (`600` seconds) | `SHARE_LINK_EXPIRY_MINUTES` / `SHARE_LINK_EXPIRY_MS` |
| Versions kept | **3** (older versions deleted automatically) | `MAX_VERSIONS_KEPT` |
| Allowed file types | **PDF, PNG, JPG, DOCX** (all else rejected with HTTP 415) | `ALLOWED_EXTENSIONS` / `ALLOWED_MIME_TYPES` |

---

## 3. Technical Architecture

![CampusDrive Architecture Diagram](docs/architecture.svg)

| Layer | Platform | Service Model | Why this model fits |
| --- | --- | --- | --- |
| **Frontend (UI)** | Vercel Hobby | **PaaS** | Managed static hosting with global CDN, automatic Git deploys, zero server patching. |
| **Backend (API)** | Render Free Web Service | **PaaS** | Managed Node.js runtime with automatic HTTPS, env vars, and Git-triggered deploys. Stateless design stores nothing on server disk or memory. |
| **Database** | Supabase Postgres (or Neon Postgres) | **PaaS** | Managed PostgreSQL for relational multi-tenant metadata (`tenants`, `users`, `files`, `file_versions`, `storage_objects`, `share_links`, `activity_logs`, `usage_snapshots`). |
| **Object Storage** | Supabase Storage (alt: Cloudinary) | **PaaS** | Private S3-compatible object storage bucket. Uploaded files flow via `multer.memoryStorage()` straight to cloud object storage — **never** written to the server's local disk. |
| **Optional AI Bonus** | Hugging Face Inference API | **SaaS** | Card-free hosted summarization model (`facebook/bart-large-cnn`) used to generate PDF summaries alongside keyword tags (with automatic local extractive fallback). |
| **Source Control & CI/CD** | GitHub (public repo) | **SaaS** | Version control, commit history, and automated deployments to Vercel & Render. |

**Multi-tenancy & Isolation Design:**
- Shared deployment, strict logical isolation: every row is scoped by `tenant_id` extracted from the verified stateless JWT (never trusted from client bodies or URLs).
- Cross-tenant API calls (`GET /api/tenants/:id/usage` returns `403`; file endpoints return `404`).
- Object keys are strictly namespaced as `tenants/{tenantId}/{sha256}.{ext}` inside a **private** bucket.
- **Bonus deduplication** uses `(tenant_id, sha256_hash)` so identical files inside the same tenant are stored once and counted once, while preventing cross-tenant existence leakage.

---

## 4. Proof of Zero Cost

| Service | Free Plan Used | Limits Checked |
| --- | --- | --- |
| **Vercel Hobby** | Free personal tier | ~100 GB bandwidth/month, auto-pauses at limit, never billed |
| **Render Free** | Free Web Service | 750 instance hours/month, sleeps after 15 min idle |
| **Supabase Free** | Free Postgres + Storage | 500 MB Postgres, 1 GB file storage, 5 GB egress |
| **GitHub** | Free public repository | Unlimited public repos |
| **Hugging Face (Optional)** | Free Inference API | Card-free token for optional PDF summarization |

> **Zero-cost confirmation:** No credit or debit card was entered on any platform, and no paid plan or pay-as-you-go trial was started.

---

## 5. Scaling to 800 Users

If all 800 ABES students access CampusDrive simultaneously:

1. **What fails first:**
   - **Render Free single instance (0.1 vCPU, 512 MB RAM):** CPU and memory saturate first because file uploads/downloads buffer files (up to 15 MB) inside Node.js RAM during proxying, plus `bcrypt` hashing is CPU-bound. Cold starts after 15 min idle would also queue the initial burst of requests (~45–60s).
   - **Database connection pool:** Our `pg.Pool` is capped at 10 connections (`max: 10`), so concurrent spikes would queue queries and risk connection timeouts against Supabase's free-tier connection limit.
   - **Free-tier egress / bandwidth:** Repeated downloads of large PDFs would consume Supabase's 5 GB/month egress quickly.

2. **How elasticity would handle it:**
   - **Stateless horizontal scaling:** Because CampusDrive keeps zero session state or files on local disk, Render (or Azure App Service / containers) can autoscale horizontally to multiple instances behind a load balancer without losing any data.
   - **Direct-to-storage presigned URLs:** Move upload/download traffic off the API server by issuing short-lived signed upload/download URLs directly from Supabase Storage / CDN, freeing API memory & CPU.
   - **Connection pooling (PgBouncer):** Route Postgres traffic through Supabase's transaction pooler so 800+ clients share a compact set of active DB connections.
   - **Edge caching & serverless API:** Serve static assets from Vercel's global CDN and offload bursts to serverless/auto-scaling compute tiers.

---

## 6. Setup and API

### Local Setup

```bash
# 1. Install dependencies for server and client
npm run install:all

# 2. Configure environment variables
cp server/.env.example server/.env
cp client/.env.example client/.env
# Fill in DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET, ROLL_NO
# (For a quick offline demo without Supabase keys, set DB_PROVIDER=memory and STORAGE_PROVIDER=memory)

# 3. Run Postgres schema migration (also runs automatically on server start)
npm run db:migrate

# 4. Run automated integration tests (covers all must-haves + bonuses)
npm test

# 5. Start backend (http://localhost:4000) and frontend (http://localhost:5173)
npm run dev:server
npm run dev:client
```

### Environment Variable Names (from `.env.example`)

- **Backend:** `PORT`, `NODE_ENV`, `FRONTEND_URL`, `CORS_ORIGINS`, `ROLL_NO`, `PROBLEM_NUMBER`, `GIT_COMMIT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `DB_PROVIDER`, `DATABASE_URL`, `DATABASE_SSL`, `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`, `HF_API_TOKEN`, `HF_SUMMARY_MODEL`
- **Frontend:** `VITE_API_BASE_URL`

### REST API Endpoints

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ "roll_no", "problem": 3, "commit" }` |
| `GET` | `/api/config` | Public | Exposes read-only system parameters from `systemParams.js` |
| `POST` | `/api/auth/register-tenant` | Public | Create a new tenant + `owner` account, returns JWT & invite code |
| `POST` | `/api/auth/join-tenant` | Public | Join an existing tenant via invite code as `member`, returns JWT |
| `POST` | `/api/auth/login` | Public | Authenticate and receive stateless JWT |
| `GET` | `/api/auth/me` | JWT | Current user and tenant profile |
| `GET` | `/api/tenants/:id/usage` | JWT | Exact quota usage, dedup savings & time-series snapshots (`403` for other tenants) |
| `GET` | `/api/tenants/members` | JWT | List workspace members |
| `POST` | `/api/tenants/invite-code/regenerate` | Owner | Rotate tenant invite code |
| `DELETE` | `/api/tenants/members/:memberId` | Owner | Remove a member from tenant |
| `POST` | `/api/files` | JWT | Upload file (`multipart/form-data`, field `file`), dedup, quota check (`413`), versioning, PDF tags |
| `GET` | `/api/files` | JWT | List current tenant's files (`?search=&type=`) |
| `GET` | `/api/files/:id` | JWT | File metadata, versions, and share links (`404` for other tenants) |
| `GET` | `/api/files/:id/download` | JWT | Stream file from object storage (`?versionId=`) |
| `GET` | `/api/files/:id/preview` | JWT | Inline browser preview stream for PDF/PNG/JPG (`?versionId=`) |
| `DELETE` | `/api/files/:id` | JWT | Delete file, all versions & unreferenced cloud objects (frees space immediately) |
| `GET` | `/api/files/:id/versions` | JWT | List kept versions (latest 3) |
| `POST` | `/api/files/:id/versions/:versionId/restore` | JWT | Restore an older version as the new latest version |
| `POST` | `/api/files/:id/share` | JWT | Generate expiring share link (10 min expiry) |
| `GET` | `/api/files/:id/shares` | JWT | List share links for a file |
| `DELETE` | `/api/shares/:shareId` | JWT | Revoke an active share link (`410` thereafter) |
| `GET` | `/s/:token` | Public | Public expiring download endpoint (`410 Gone` after expiry or revocation) |
| `GET` | `/api/activity` | JWT | Tenant-scoped activity log (`?action=upload\|download\|share\|restore\|delete`) |

---

## 7. Important Links

- **Live demo (Frontend):** https://nischalchauhan16.github.io/campusdrive2/
- **Backend `/health`:** https://campusdrive2.onrender.com/health
- **GitHub repository:** https://github.com/nischalchauhan16/campusdrive2
- **Demo video (2–3 min):** `<UNLISTED_YOUTUBE_OR_DRIVE_URL>`

---

## 8. Declaration

This project is my own individual work completed within the 48-hour Cloud Hackathon 2026 window, and I can explain every file and make live modifications during the viva.

- **AI tools used:** `<List any AI tools used and what for, e.g., Antigravity for scaffolding, debugging, and documentation review>`
