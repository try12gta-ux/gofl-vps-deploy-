# GOFL VPS Deploy — Railway starter panel

## Deploy
1. Push this repository to GitHub.
2. In Railway, open the connected service and confirm the root directory is this project.
3. Railway detects `package.json`; start command is `npm start`.
4. In Variables, set:
   - `ADMIN_USER` — choose your admin username
   - `ADMIN_PASSWORD` — long unique password
   - `SESSION_SECRET` — long random secret
   - `RAILWAY_API_TOKEN` — private Railway API token (server-side only)
   - `RAILWAY_PROJECT_ID` — project ID to inspect
   - `RAILWAY_ENVIRONMENT_ID` — environment ID (reserved for later deploy workflow)
5. Redeploy and open the generated domain.

## Current features
- Password-protected admin login
- Responsive black/gold dashboard
- Railway project service listing (when token and project ID are configured)
- ZIP upload to temporary staging only

## Important limitations
This is a secure-minded starter UI, not a complete public multi-tenant hosting platform.
ZIP files are NOT executed or automatically deployed. The create-service feature deploys from a GitHub repository, not from the uploaded ZIP. Do not add arbitrary ZIP execution to the web process.
To launch customer bots, implement a separate isolated build/deploy workflow and enforce per-user quotas, resource limits, audit logs, and access controls. Keep the Railway token in Railway Variables; never expose it to browser code or commit it to GitHub.
The default Express session MemoryStore is suitable only for a small demo; use a persistent session store before production.
