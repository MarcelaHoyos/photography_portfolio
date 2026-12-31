// =========================================================
// Servidor de marcelahoyosfotografia.com (Cloudflare Worker)
//
// - Entrega los archivos de la página (index.html, galerias.html, fotos…).
// - /api/galerias: lista pública de galerías y datos de cada galería.
// - /admin: panel para crear, cambiar y borrar galerías. Solo entra quien
//   Cloudflare Access deje pasar (código al correo). Si Access no está
//   configurado, el panel queda bloqueado.
//
// Las galerías se guardan en Workers KV (binding GALERIAS, clave "galerias").
// =========================================================

const ESTADOS = ["privada", "enlace", "publica"];
const KV_KEY = "galerias";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/galerias" || path.startsWith("/api/galerias/")) {
      return publicApi(request, env, path);
    }
    if (path === "/admin" || path === "/admin/" || path === "/admin.html" || path.startsWith("/admin/")) {
      const auth = await checkAccess(request, env);
      if (!auth.ok) return denied(auth.reason, path.startsWith("/admin/api/"));
      if (path.startsWith("/admin/api/")) return adminApi(request, env, url, auth.email);
      return env.ASSETS.fetch(new Request(new URL("/admin", url), request));
    }
    return env.ASSETS.fetch(request);
  },
};

// ---------- Utilidades ----------
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readGalleries(env) {
  return (await env.GALERIAS.get(KV_KEY, "json")) || [];
}

async function writeGalleries(env, list) {
  await env.GALERIAS.put(KV_KEY, JSON.stringify(list));
}

const publicView = ({ slug, titulo, fecha, carpeta }) => ({ slug, titulo, fecha, carpeta });

// Acepta el enlace completo de la carpeta o solo su ID.
function folderId(value) {
  const s = String(value || "").trim();
  const m = s.match(/folders\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/);
  const id = m ? m[1] : s;
  return /^[\w-]{10,}$/.test(id) ? id : "";
}

function randomSuffix(length = 6) {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => chars[b % chars.length]).join("");
}

function slugify(text) {
  return String(text)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40) || "galeria";
}

// ---------- API pública ----------
async function publicApi(request, env, path) {
  if (request.method !== "GET") return json({ error: "Método no permitido" }, 405);
  const list = await readGalleries(env);
  if (path === "/api/galerias") {
    return json(list.filter((g) => g.estado === "publica").map(publicView));
  }
  const slug = decodeURIComponent(path.slice("/api/galerias/".length));
  const g = list.find((x) => x.slug === slug);
  // Una galería privada responde igual que una que no existe: no se revela nada.
  if (!g || (g.estado !== "publica" && g.estado !== "enlace")) return json({ error: "No encontrada" }, 404);
  return json(publicView(g));
}

// ---------- Cloudflare Access ----------
function denied(reason, asJson) {
  if (asJson) return json({ error: "Acceso restringido", reason }, 403);
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Acceso restringido</title>
<body style="font-family:system-ui,sans-serif;background:#0a0a0a;color:#efe6d4;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h1 style="font-weight:600">Acceso restringido</h1><p>Esta página es solo para administrar las galerías.</p></div></body>`,
    { status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

let certsCache = { at: 0, keys: [] };
async function accessKeys(teamDomain) {
  if (Date.now() - certsCache.at < 10 * 60 * 1000 && certsCache.keys.length) return certsCache.keys;
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("certs");
  const { keys } = await res.json();
  certsCache = { at: Date.now(), keys };
  return keys;
}

// Verifica el token que Cloudflare Access agrega a cada pedido ya autorizado.
async function checkAccess(request, env) {
  const team = env.TEAM_DOMAIN;
  const aud = env.POLICY_AUD;
  const allowed = String(env.ADMIN_EMAIL || "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
  if (!team || !aud || !allowed.length) return { ok: false, reason: "not_configured" };

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, reason: "no_token" };
  try {
    const [h, p, sig] = token.split(".");
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
    const jwk = (await accessKeys(team)).find((k) => k.kid === header.kid);
    if (!jwk || header.alg !== "RS256") return { ok: false, reason: "bad_key" };
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!valid) return { ok: false, reason: "bad_signature" };
    const now = Math.floor(Date.now() / 1000);
    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(aud)) return { ok: false, reason: "bad_aud" };
    if (payload.iss !== `https://${team}`) return { ok: false, reason: "bad_iss" };
    if (!payload.exp || payload.exp < now) return { ok: false, reason: "expired" };
    const email = String(payload.email || "").toLowerCase();
    if (!allowed.includes(email)) return { ok: false, reason: "bad_email" };
    return { ok: true, email };
  } catch {
    return { ok: false, reason: "invalid_token" };
  }
}

// ---------- Drive (para revisar una carpeta antes de crear la galería) ----------
async function driveList(env, id) {
  const params = new URLSearchParams({
    q: `'${id}' in parents and trashed = false`,
    fields: "files(id,name,mimeType)",
    pageSize: "1000",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    key: env.DRIVE_API_KEY,
  });
  const res = await fetch(`${DRIVE_API}?${params}`, { headers: { Referer: `${env.SITE_ORIGIN}/admin` } });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).files || [];
}

async function inspectFolder(env, id) {
  const meta = await fetch(
    `${DRIVE_API}/${id}?fields=name,mimeType&supportsAllDrives=true&key=${encodeURIComponent(env.DRIVE_API_KEY)}`,
    { headers: { Referer: `${env.SITE_ORIGIN}/admin` } },
  );
  if (!meta.ok) return null;
  const info = await meta.json();
  if (info.mimeType !== FOLDER) return null;
  const children = await driveList(env, id);
  const subfolders = children.filter((f) => f.mimeType === FOLDER);
  let fotos = children.filter((f) => (f.mimeType || "").startsWith("image/")).length;
  for (const sub of subfolders) {
    fotos += (await driveList(env, sub.id)).filter((f) => (f.mimeType || "").startsWith("image/")).length;
  }
  return { nombre: info.name.trim(), fotos, subcarpetas: subfolders.map((f) => f.name) };
}

// ---------- API del panel ----------
async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

function sameOrigin(request, url) {
  const origin = request.headers.get("Origin");
  return !origin || origin === url.origin;
}

function cleanGallery(input, existing = {}) {
  const titulo = String(input.titulo ?? existing.titulo ?? "").trim().slice(0, 120);
  const fecha = String(input.fecha ?? existing.fecha ?? "").trim().slice(0, 60);
  const carpeta = input.carpeta !== undefined ? folderId(input.carpeta) : existing.carpeta;
  const estado = input.estado ?? existing.estado;
  if (!titulo) return { error: "Falta el título." };
  if (!carpeta) return { error: "El enlace de la carpeta de Drive no es válido." };
  if (!ESTADOS.includes(estado)) return { error: "El estado no es válido." };
  return { value: { titulo, fecha, carpeta, estado } };
}

async function adminApi(request, env, url, email) {
  const path = url.pathname;
  const method = request.method;
  if (method !== "GET" && !sameOrigin(request, url)) return json({ error: "Origen no permitido" }, 403);
  if (method !== "GET" && !(request.headers.get("Content-Type") || "").includes("application/json") && method !== "DELETE") {
    return json({ error: "Formato no permitido" }, 415);
  }

  if (path === "/admin/api/yo" && method === "GET") return json({ email });

  if (path === "/admin/api/carpeta" && method === "GET") {
    const id = folderId(url.searchParams.get("url"));
    if (!id) return json({ error: "Ese enlace no parece de una carpeta de Drive." }, 400);
    try {
      const info = await inspectFolder(env, id);
      if (!info) return json({ error: "No pude abrir la carpeta. Revisa que esté compartida como \"Cualquier persona con el enlace\"." }, 404);
      return json({ carpeta: id, ...info });
    } catch {
      return json({ error: "Drive no respondió. Intenta de nuevo en un momento." }, 502);
    }
  }

  if (path === "/admin/api/galerias") {
    if (method === "GET") return json(await readGalleries(env));
    if (method === "POST") {
      const body = await readBody(request);
      if (!body) return json({ error: "Datos inválidos." }, 400);
      const { value, error } = cleanGallery({ estado: "enlace", ...body });
      if (error) return json({ error }, 400);
      const list = await readGalleries(env);
      const gallery = { slug: `${slugify(value.titulo)}-${randomSuffix()}`, ...value, creada: new Date().toISOString() };
      list.unshift(gallery);
      await writeGalleries(env, list);
      return json(gallery, 201);
    }
    return json({ error: "Método no permitido" }, 405);
  }

  if (path.startsWith("/admin/api/galerias/")) {
    const slug = decodeURIComponent(path.slice("/admin/api/galerias/".length));
    const list = await readGalleries(env);
    const index = list.findIndex((g) => g.slug === slug);
    if (index === -1) return json({ error: "No encontrada" }, 404);
    if (method === "PUT") {
      const body = await readBody(request);
      if (!body) return json({ error: "Datos inválidos." }, 400);
      const { value, error } = cleanGallery(body, list[index]);
      if (error) return json({ error }, 400);
      list[index] = { ...list[index], ...value };
      await writeGalleries(env, list);
      return json(list[index]);
    }
    if (method === "DELETE") {
      const [removed] = list.splice(index, 1);
      await writeGalleries(env, list);
      return json({ borrada: removed.slug });
    }
    return json({ error: "Método no permitido" }, 405);
  }

  return json({ error: "No encontrado" }, 404);
}
