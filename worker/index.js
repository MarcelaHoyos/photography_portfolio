// =========================================================
// Servidor de marcelahoyosfotografia.com (Cloudflare Worker)
//
// - Entrega los archivos de la página (index.html, galerias.html, fotos…).
// - /api/galerias: lista pública de galerías y datos de cada galería.
// - /admin: panel para crear, cambiar y borrar galerías, protegido con contraseña.
//   La contraseña se guarda cifrada en KV (clave "admin_password") y la sesión es
//   una cookie firmada con el secreto SESSION_SECRET. Si falta alguno de los dos,
//   el panel queda bloqueado.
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
      if (path === "/admin/login") return login(request, env, url);
      if (path === "/admin/logout") return logout(request, url);
      const session = await checkSession(request, env);
      if (!session.ok) {
        if (path.startsWith("/admin/api/")) return json({ error: "Tu sesión terminó. Vuelve a entrar.", reason: session.reason }, 401);
        return loginPage(session.reason === "not_configured");
      }
      if (path.startsWith("/admin/api/")) return adminApi(request, env, url, session);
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

// Las etiquetas son solo para organizar el panel: no salen en la API pública.
// "listada" le dice a la página si la galería aparece en la lista pública (para el botón de volver).
const publicView = ({ slug, titulo, fecha, carpeta, estado }) => ({ slug, titulo, fecha, carpeta, listada: estado === "publica" });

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

// ---------- Contraseña y sesión ----------
const PASSWORD_KEY = "admin_password";
const SESSION_COOKIE = "mh_admin";
const SESSION_DAYS = 7;
const MAX_FAILS = 5;
const LOCK_SECONDS = 15 * 60;
const enc = new TextEncoder();

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));

// Cifra la contraseña con PBKDF2 (SHA-256) y una sal al azar.
async function hashPassword(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(bits);
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

async function passwordRecord(env) {
  return env.GALERIAS.get(PASSWORD_KEY, "json");
}

async function makeSessionCookie(env, record) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = `${exp}.${record.version}`;
  const value = `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
  return `${SESSION_COOKIE}=${value}; Path=/admin; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
}

function readCookie(request, name) {
  const match = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? match[1] : "";
}

// La sesión vale si la firma es correcta, no venció y es de la contraseña actual.
async function checkSession(request, env) {
  const record = await passwordRecord(env);
  if (!env.SESSION_SECRET || !record) return { ok: false, reason: "not_configured" };
  const [exp, version, sig] = readCookie(request, SESSION_COOKIE).split(".");
  if (!exp || !version || !sig) return { ok: false, reason: "no_session" };
  if (!safeEqual(sig, await hmac(env.SESSION_SECRET, `${exp}.${version}`))) return { ok: false, reason: "bad_signature" };
  if (Number(exp) < Date.now() / 1000) return { ok: false, reason: "expired" };
  if (Number(version) !== record.version) return { ok: false, reason: "old_password" };
  return { ok: true, record };
}

function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "local";
}

async function login(request, env, url) {
  if (request.method !== "POST") return Response.redirect(new URL("/admin", url), 303);
  if (!sameOrigin(request, url)) return json({ error: "Origen no permitido" }, 403);
  const record = await passwordRecord(env);
  if (!env.SESSION_SECRET || !record) return json({ error: "El panel todavía no está configurado." }, 503);

  // Después de varios intentos fallidos, esa conexión espera 15 minutos.
  const failKey = `login_fail:${clientIp(request)}`;
  const fails = Number(await env.GALERIAS.get(failKey)) || 0;
  if (fails >= MAX_FAILS) return json({ error: "Demasiados intentos. Espera 15 minutos y vuelve a intentar." }, 429);

  const body = await readBody(request);
  const password = String(body?.password || "");
  const hash = await hashPassword(password, record.salt, record.iterations);
  if (!password || !safeEqual(hash, record.hash)) {
    await env.GALERIAS.put(failKey, String(fails + 1), { expirationTtl: LOCK_SECONDS });
    const left = MAX_FAILS - fails - 1;
    return json({ error: left > 0 ? `Contraseña incorrecta. Te quedan ${left} ${left === 1 ? "intento" : "intentos"}.` : "Demasiados intentos. Espera 15 minutos y vuelve a intentar." }, 401);
  }
  if (fails) await env.GALERIAS.delete(failKey);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": await makeSessionCookie(env, record) },
  });
}

function logout(request, url) {
  return new Response(null, {
    status: 303,
    headers: { Location: new URL("/admin", url).toString(), "Set-Cookie": `${SESSION_COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict` },
  });
}

function loginPage(notConfigured) {
  const form = notConfigured
    ? `<p class="login__msg">El panel todavía no está configurado.</p>`
    : `<form id="login" class="login__form">
        <label for="password">Contraseña</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
        <button class="gal-btn gal-btn--solid" type="submit">Entrar</button>
        <p class="login__msg" id="msg" role="status"></p>
      </form>
      <script>
        document.getElementById("login").addEventListener("submit", async (e) => {
          e.preventDefault();
          const msg = document.getElementById("msg");
          const btn = e.target.querySelector("button");
          btn.disabled = true; msg.textContent = "Entrando…";
          try {
            const res = await fetch("/admin/login", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password: document.getElementById("password").value }) });
            if (res.ok) return location.reload();
            msg.textContent = (await res.json().catch(() => ({}))).error || "No se pudo entrar.";
          } catch { msg.textContent = "Sin conexión. Intenta de nuevo."; }
          btn.disabled = false;
        });
      </script>`;
  return new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Entrar | Panel</title>
<link rel="icon" href="/icons/favicon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Montserrat:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/galerias.css"><link rel="stylesheet" href="/css/admin.css">
</head><body><main class="login"><h1 class="display login__title">Mis galerías</h1>${form}</main></body></html>`,
    { status: notConfigured ? 503 : 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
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

// ---------- Etiquetas ----------
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 30;
// Para comparar sin importar mayúsculas ni tildes: "Bogotá" y "bogota" son la misma etiqueta.
const tagKey = (tag) => tag.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Acepta una lista o un texto separado por comas. Si la etiqueta ya existe en otra galería,
// usa la misma escritura para que no queden grupos repetidos.
function cleanTags(input, others) {
  const known = new Map(others.flatMap((g) => g.etiquetas || []).map((t) => [tagKey(t), t]));
  const result = new Map();
  for (const raw of Array.isArray(input) ? input : String(input ?? "").split(",")) {
    const tag = String(raw).replace(/[,\s]+/g, " ").trim().slice(0, MAX_TAG_LENGTH).trim();
    if (tag && !result.has(tagKey(tag))) result.set(tagKey(tag), known.get(tagKey(tag)) || tag);
  }
  return [...result.values()].slice(0, MAX_TAGS);
}

function cleanGallery(input, existing = {}, others = []) {
  const titulo = String(input.titulo ?? existing.titulo ?? "").trim().slice(0, 120);
  const fecha = String(input.fecha ?? existing.fecha ?? "").trim().slice(0, 60);
  const carpeta = input.carpeta !== undefined ? folderId(input.carpeta) : existing.carpeta;
  const estado = input.estado ?? existing.estado;
  const etiquetas = input.etiquetas !== undefined ? cleanTags(input.etiquetas, others) : existing.etiquetas || [];
  if (!titulo) return { error: "Falta el título." };
  if (!carpeta) return { error: "El enlace de la carpeta de Drive no es válido." };
  if (!ESTADOS.includes(estado)) return { error: "El estado no es válido." };
  return { value: { titulo, fecha, carpeta, estado, etiquetas } };
}

async function adminApi(request, env, url, session) {
  const path = url.pathname;
  const method = request.method;
  if (method !== "GET" && !sameOrigin(request, url)) return json({ error: "Origen no permitido" }, 403);
  if (method !== "GET" && !(request.headers.get("Content-Type") || "").includes("application/json") && method !== "DELETE") {
    return json({ error: "Formato no permitido" }, 415);
  }

  // Cambiar la contraseña: cierra las sesiones de otros dispositivos y renueva la de este.
  if (path === "/admin/api/contrasena" && method === "POST") {
    const body = await readBody(request);
    const actual = String(body?.actual || "");
    const nueva = String(body?.nueva || "");
    const record = session.record;
    if (!safeEqual(await hashPassword(actual, record.salt, record.iterations), record.hash)) {
      return json({ error: "La contraseña actual no es correcta." }, 400);
    }
    if (nueva.length < 10) return json({ error: "La nueva contraseña debe tener al menos 10 caracteres." }, 400);
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const updated = { salt, iterations: record.iterations, hash: await hashPassword(nueva, salt, record.iterations), version: record.version + 1 };
    await env.GALERIAS.put(PASSWORD_KEY, JSON.stringify(updated));
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": await makeSessionCookie(env, updated) },
    });
  }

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
      const list = await readGalleries(env);
      const { value, error } = cleanGallery({ estado: "enlace", ...body }, {}, list);
      if (error) return json({ error }, 400);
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
      const { value, error } = cleanGallery(body, list[index], list.filter((_, i) => i !== index));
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
