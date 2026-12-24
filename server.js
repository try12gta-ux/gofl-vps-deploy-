import express from "express";
import session from "express-session";
import helmet from "helmet";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const RAILWAY_TOKEN = process.env.RAILWAY_API_TOKEN;
const RAILWAY_PROJECT_ID = process.env.RAILWAY_PROJECT_ID || "";
const RAILWAY_ENVIRONMENT_ID = process.env.RAILWAY_ENVIRONMENT_ID || "";

if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Set ADMIN_PASSWORD and SESSION_SECRET in Railway Variables.");
  process.exit(1);
}

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  name: "gofl.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: "auto", sameSite: "strict", maxAge: 8 * 60 * 60 * 1000 }
}));

const upload = multer({
  dest: "/tmp/gofl-uploads",
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith(".zip")) cb(null, true);
    else cb(new Error("Only ZIP files are accepted."));
  }
});

const requireAuth = (req, res, next) => req.session?.authenticated ? next() : res.status(401).json({ error: "Please log in." });

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  const userOk = typeof username === "string" && username === ADMIN_USER;
  const passOk = typeof password === "string" && password.length <= 256 &&
    crypto.timingSafeEqual(
      crypto.createHash("sha256").update(password).digest(),
      crypto.createHash("sha256").update(ADMIN_PASSWORD).digest()
    );
  if (!userOk || !passOk) return res.status(401).json({ error: "Invalid username or password." });
  req.session.authenticated = true;
  res.json({ ok: true });
});
app.post("/api/logout", requireAuth, (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", (req, res) => res.json({ authenticated: !!req.session?.authenticated }));

async function railway(query, variables = {}) {
  if (!RAILWAY_TOKEN) throw new Error("RAILWAY_API_TOKEN is not configured.");
  const response = await fetch("https://backboard.railway.com/graphql/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${RAILWAY_TOKEN}` },
    body: JSON.stringify({ query, variables })
  });
  const payload = await response.json();
  if (!response.ok || payload.errors?.length) {
    throw new Error(payload.errors?.map(e => e.message).join("; ") || `Railway API error ${response.status}`);
  }
  return payload.data;
}

app.get("/api/config", requireAuth, (_req, res) => {
  res.json({ railwayConfigured: !!(RAILWAY_TOKEN && RAILWAY_PROJECT_ID && RAILWAY_ENVIRONMENT_ID) });
});

// This endpoint intentionally lists the configured project services only.
// It does not execute uploaded ZIP contents on the panel server.
app.get("/api/services", requireAuth, async (_req, res) => {
  try {
    if (!RAILWAY_PROJECT_ID) return res.json({ services: [], configured: false });
    const data = await railway(
      `query($projectId: String!) { project(id: $projectId) { services { edges { node { id name } } } } }`,
      { projectId: RAILWAY_PROJECT_ID }
    );
    const edges = data?.project?.services?.edges || [];
    res.json({ configured: true, services: edges.map(x => x.node) });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

app.post("/api/services", requireAuth, async (req, res) => {
  try {
    const { name, repo } = req.body || {};
    if (typeof name !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{1,30}$/.test(name))
      return res.status(400).json({ error: "Service name must be 2-31 letters, numbers, or hyphens." });
    if (typeof repo !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))
      return res.status(400).json({ error: "Repository must look like owner/repository." });
    if (!RAILWAY_PROJECT_ID) return res.status(400).json({ error: "Set RAILWAY_PROJECT_ID in Railway Variables." });
    const data = await railway(
      `mutation serviceCreate($input: ServiceCreateInput!) { serviceCreate(input: $input) { id name } }`,
      { input: { projectId: RAILWAY_PROJECT_ID, name, source: { repo } } }
    );
    res.json({ ok: true, service: data.serviceCreate });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// Upload is staged for review only. Deploying arbitrary ZIP code directly from
// a multi-user panel would require a separate isolated build/deployment workflow.
app.post("/api/upload", requireAuth, upload.single("archive"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a ZIP file." });
  const staging = path.join("/tmp", "gofl-staging");
  await fs.mkdir(staging, { recursive: true });
  const safeName = `${Date.now()}-${path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const target = path.join(staging, safeName);
  await fs.rename(req.file.path, target);
  res.json({ ok: true, message: "ZIP uploaded to temporary staging. It has not been executed or deployed.", filename: safeName });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, "0.0.0.0", () => console.log(`GOFL panel listening on ${PORT}`));
