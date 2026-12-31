// =========================================================
// GALERÍAS — lee carpetas públicas de Google Drive y las muestra
// con el diseño del portafolio. La configuración está en
// js/galerias-config.js y las instrucciones en GALERIAS.md.
// =========================================================
const CFG = window.GALERIAS_CONFIG || { apiKey: "" };
const API = "https://www.googleapis.com/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const root = document.getElementById("galerias");

document.getElementById("year").textContent = new Date().getFullYear();

// ---------- Navegación (igual que en el portafolio) ----------
const nav = document.querySelector(".nav");
const toggle = document.querySelector(".nav__toggle");
window.addEventListener("scroll", () => nav.classList.toggle("is-scrolled", window.scrollY > 40), { passive: true });
toggle.addEventListener("click", () => {
  const open = nav.classList.toggle("is-open");
  toggle.setAttribute("aria-expanded", open);
  document.body.style.overflow = open ? "hidden" : "";
});

// ---------- Utilidades ----------
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  children.flat().forEach((c) => c != null && node.append(c));
  return node;
}

// Acepta el enlace completo de la carpeta o solo su ID.
function folderId(value) {
  const s = String(value || "").trim();
  const m = s.match(/folders\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/);
  const id = m ? m[1] : s;
  return /^[\w-]{10,}$/.test(id) ? id : "";
}

// Las galerías vienen del servidor (worker/index.js), que se administra desde /admin:
// /api/galerias solo lista las públicas, y /api/galerias/<slug> abre también las "solo con enlace".
async function fetchJson(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json();
}
const imgUrl = (id, w) => `https://lh3.googleusercontent.com/d/${id}=w${w}`;
const downloadUrl = (id) => `https://drive.google.com/uc?export=download&id=${id}`;
const folderUrl = (id) => `https://drive.google.com/drive/folders/${id}`;

const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

// ---------- Google Drive ----------
async function listChildren(id) {
  const files = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${id}' in parents and trashed = false`,
      fields: "nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height,rotation))",
      orderBy: "folder,name",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      key: CFG.apiKey,
    });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await fetch(`${API}?${params}`);
    if (!res.ok) throw new Error(`Drive respondió ${res.status}`);
    const data = await res.json();
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return files;
}

function toPhoto(file, section) {
  const meta = file.imageMediaMetadata || {};
  const turned = meta.rotation === 1 || meta.rotation === 3;
  const w = (turned ? meta.height : meta.width) || 3;
  const h = (turned ? meta.width : meta.height) || 2;
  return { id: file.id, name: file.name, w, h, section };
}

// Fotos de la carpeta principal y de cada subcarpeta (una pestaña por subcarpeta).
async function loadGallery(id) {
  const children = await listChildren(id);
  const isImage = (f) => (f.mimeType || "").startsWith("image/");
  const subfolders = children.filter((f) => f.mimeType === FOLDER);
  const sections = [];
  const rootPhotos = children.filter(isImage);
  if (rootPhotos.length) sections.push({ name: subfolders.length ? "General" : "", photos: rootPhotos.map((f) => toPhoto(f, "General")) });
  const nested = await Promise.all(subfolders.map((f) => listChildren(f.id)));
  subfolders.forEach((folder, i) => {
    const photos = nested[i].filter(isImage).map((f) => toPhoto(f, folder.name));
    if (photos.length) sections.push({ name: folder.name, photos });
  });
  return sections;
}

async function loadCover(id) {
  const children = await listChildren(id);
  const image = children.find((f) => (f.mimeType || "").startsWith("image/"));
  if (image) return image.id;
  const sub = children.find((f) => f.mimeType === FOLDER);
  if (!sub) return "";
  const inner = await listChildren(sub.id);
  const first = inner.find((f) => (f.mimeType || "").startsWith("image/"));
  return first ? first.id : "";
}

// ---------- Mensajes ----------
function notice(title, text, withBack = true) {
  return el("div", { class: "gal-notice" },
    el("h2", { class: "gal-notice__title", text: title }),
    el("p", { text }),
    withBack ? el("a", { class: "gal-back", href: "/", text: "← Ver portafolio" }) : null,
  );
}

const missingKey = () => notice(
  "Falta conectar Google Drive",
  "Agrega tu clave de API en js/galerias-config.js (paso 1 de GALERIAS.md) y las galerías aparecerán aquí.",
  false,
);

// ---------- Índice de galerías ----------
async function renderIndex() {
  root.replaceChildren(
    el("header", { class: "gal-head" },
      el("h1", { class: "display", text: "Galerías" }),
      el("p", { class: "gal-intro", text: "Sesiones completas, listas para ver y descargar." }),
    ),
  );
  if (!CFG.apiKey) return root.append(missingKey());
  let publicas;
  try {
    publicas = (await fetchJson("/api/galerias")) || [];
  } catch {
    return root.append(notice("No se pudieron cargar las galerías", "Intenta de nuevo en un momento.", false));
  }
  if (!publicas.length) return root.append(notice("Pronto habrá galerías aquí", "Todavía no hay galerías públicas.", false));

  const grid = el("div", { class: "gal-cards" });
  publicas.forEach((g) => {
    const cover = el("div", { class: "photo gal-card__cover" });
    grid.append(el("a", { class: "gal-card", href: `galerias.html?g=${encodeURIComponent(g.slug)}` },
      cover,
      el("span", { class: "gal-card__title", text: g.titulo }),
      g.fecha ? el("span", { class: "gal-card__date", text: g.fecha }) : null,
    ));
    const id = folderId(g.carpeta);
    if (!id) return;
    loadCover(id)
      .then((photoId) => photoId && cover.append(el("img", { src: imgUrl(photoId, 900), alt: g.titulo, loading: "lazy" })))
      .catch(() => cover.classList.add("is-empty"));
  });
  root.append(grid);
}

// ---------- Una galería ----------
async function renderGallery(slug) {
  let g;
  try {
    g = await fetchJson(`/api/galerias/${encodeURIComponent(slug)}`);
  } catch {
    return root.replaceChildren(notice("No se pudo cargar la galería", "Intenta de nuevo en un momento."));
  }
  // Una galería privada responde igual que una que no existe.
  if (!g) return root.replaceChildren(notice("No encontramos esta galería", "Revisa que el enlace esté completo. Si es nueva, puede que todavía no esté disponible."));
  document.title = `${g.titulo} | Marcela Hoyos`;
  const id = folderId(g.carpeta);
  const favKey = `gal-fav:${g.slug}`;
  let favs = new Set(store.get(favKey));
  let sections = [];
  let active = "Todas";
  let visible = [];

  const count = el("span", { class: "gal-meta__count" });
  const tabs = el("div", { class: "gal-tabs", role: "tablist" });
  const grid = el("div", { class: "gal-grid" });
  const status = el("p", { class: "gal-status", role: "status" });
  const downloadBtn = el("button", { class: "gal-btn", type: "button", text: "Descargar mis favoritas", onclick: downloadFavorites });

  root.replaceChildren(
    // Las galerías de clientes (solo con enlace) vuelven al portafolio, no a la lista pública.
    g.listada
      ? el("a", { class: "gal-back", href: "/galerias", text: "← Todas las galerías" })
      : el("a", { class: "gal-back", href: "/", text: "← Ver portafolio" }),
    el("header", { class: "gal-head gal-head--gallery" },
      el("div", {},
        el("h1", { class: "display", text: g.titulo }),
        el("p", { class: "gal-meta" }, g.fecha ? `${g.fecha} · ` : "", count),
      ),
      el("div", { class: "gal-actions" },
        downloadBtn,
        id ? el("a", { class: "gal-btn gal-btn--solid", href: folderUrl(id), target: "_blank", rel: "noopener", text: "Descargar todo" }) : null,
      ),
    ),
    tabs, status, grid,
  );

  if (!CFG.apiKey) return grid.replaceWith(missingKey());
  if (!id) return grid.replaceWith(notice("Falta la carpeta", "Pega el enlace de la carpeta de Drive en js/galerias-config.js.", false));

  status.textContent = "Cargando fotos…";
  try {
    sections = await loadGallery(id);
  } catch {
    status.textContent = "";
    return grid.replaceWith(notice(
      "No se pudieron cargar las fotos",
      "Revisa que la carpeta de Drive esté compartida como \"Cualquier persona con el enlace\" y que la clave de API sea correcta.",
      false,
    ));
  }
  status.textContent = "";
  const all = sections.flatMap((s) => s.photos);
  count.textContent = `${all.length} ${all.length === 1 ? "foto" : "fotos"}`;
  if (!all.length) return grid.replaceWith(notice("Esta galería está vacía", "Todavía no hay fotos en la carpeta.", false));

  function saveFavs() { store.set(favKey, [...favs]); updateDownloadBtn(); }

  function renderTabs() {
    const names = ["Todas", ...sections.map((s) => s.name).filter(Boolean), "Favoritas"];
    tabs.replaceChildren(...names.map((name) => {
      const label = name === "Favoritas" ? `♥ Favoritas (${favs.size})` : name;
      return el("button", {
        class: `gal-tab${name === active ? " is-active" : ""}`, type: "button", role: "tab",
        "aria-selected": String(name === active), text: label,
        onclick: () => { active = name; renderTabs(); renderGrid(); },
      });
    }));
  }

  function favButton(photo) {
    const btn = el("button", { class: "gal-fav", type: "button" });
    const sync = () => {
      const on = favs.has(photo.id);
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.setAttribute("aria-label", on ? "Quitar de favoritas" : "Marcar como favorita");
    };
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      favs.has(photo.id) ? favs.delete(photo.id) : favs.add(photo.id);
      saveFavs(); sync(); renderTabs();
      if (active === "Favoritas") renderGrid();
    });
    sync();
    return btn;
  }

  function renderGrid() {
    visible = active === "Todas" ? all
      : active === "Favoritas" ? all.filter((p) => favs.has(p.id))
      : all.filter((p) => p.section === active);
    if (!visible.length) {
      grid.replaceChildren(el("p", { class: "gal-empty", text: active === "Favoritas" ? "Toca el ♥ en las fotos que más te gusten." : "No hay fotos aquí." }));
      return;
    }
    grid.replaceChildren(...visible.map((photo, i) => el("figure", { class: "gal-item" },
      el("button", { class: "gal-item__open", type: "button", "aria-label": `Ver ${photo.name}`, onclick: () => openLightbox(i) },
        el("img", { src: imgUrl(photo.id, 900), alt: photo.name, width: photo.w, height: photo.h, loading: "lazy" }),
      ),
      favButton(photo),
    )));
    layoutGrid();
  }

  // Filas justificadas (js/mosaico.js): las horizontales se ven anchas, nada se recorta.
  function layoutGrid() {
    const items = [...grid.querySelectorAll(".gal-item")];
    if (!items.length || !window.Mosaico) return;
    const width = grid.getBoundingClientRect().width;
    const narrow = width < 600;
    // La altura ideal crece con el ancho de la pantalla: así las verticales no quedan diminutas.
    const sizes = window.Mosaico.layout(visible.map((p) => p.w / p.h), width, {
      gap: narrow ? 8 : 12,
      targetHeight: narrow ? 220 : Math.min(520, Math.max(300, width * 0.42)),
      lastRowMax: 1.25,
    });
    items.forEach((item, i) => {
      item.style.width = `${sizes[i].width}px`;
      item.style.height = `${sizes[i].height}px`;
    });
    grid.classList.add("is-justified");
  }
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layoutGrid, 150);
  });

  // ---------- Descargar solo las favoritas ----------
  // Una foto se descarga directo; varias, juntas en un .zip con sus archivos originales.
  let downloading = false;

  function updateDownloadBtn() {
    downloadBtn.textContent = favs.size ? `Descargar mis favoritas (${favs.size})` : "Descargar mis favoritas";
    downloadBtn.disabled = downloading || favs.size === 0;
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function loadZipLibrary() {
    if (window.JSZip) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = el("script", { src: "js/vendor/jszip.min.js" });
      script.onload = resolve;
      script.onerror = () => reject(new Error("la herramienta para crear el archivo"));
      document.head.append(script);
    });
  }

  async function fetchOriginal(photo) {
    const res = await fetch(`${API}/${photo.id}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(CFG.apiKey)}`);
    if (!res.ok) throw new Error(photo.name);
    return res.blob();
  }

  async function downloadFavorites() {
    const chosen = all.filter((p) => favs.has(p.id));
    if (!chosen.length) { status.textContent = "Toca el ♥ en las fotos que quieras descargar."; return; }
    downloading = true;
    updateDownloadBtn();
    const label = `${chosen.length} ${chosen.length === 1 ? "favorita" : "favoritas"}`;
    try {
      if (chosen.length === 1) {
        status.textContent = "Descargando tu favorita…";
        saveBlob(await fetchOriginal(chosen[0]), chosen[0].name);
      } else {
        await loadZipLibrary();
        const zip = new window.JSZip();
        const used = new Set();
        for (const [i, photo] of chosen.entries()) {
          status.textContent = `Preparando ${i + 1} de ${chosen.length}…`;
          let name = photo.name;
          if (used.has(name)) name = `${i + 1}-${name}`;
          used.add(name);
          zip.file(name, await fetchOriginal(photo));
        }
        status.textContent = "Creando el archivo…";
        // Las fotos ya vienen comprimidas: guardarlas tal cual es más rápido y no pierde calidad.
        const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
        // Nombre sin tildes ni espacios: algunos navegadores ignoran los nombres con caracteres especiales.
        const zipName = `Favoritas-${g.titulo}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-");
        saveBlob(blob, `${zipName}.zip`);
      }
      status.textContent = `Listo: descargaste ${label} en calidad original.`;
    } catch (err) {
      status.textContent = `No se pudo descargar ${err.message}. Revisa tu conexión e intenta de nuevo.`;
    } finally {
      downloading = false;
      updateDownloadBtn();
    }
  }

  // ---------- Lightbox ----------
  const lb = document.querySelector(".lightbox");
  const lbImg = lb.querySelector(".lightbox__img");
  const lbFav = lb.querySelector(".lightbox__fav");
  const lbDownload = lb.querySelector(".lightbox__download");
  let current = 0;

  function show() {
    const photo = visible[current];
    lbImg.src = imgUrl(photo.id, 2000);
    lbImg.alt = photo.name;
    lbDownload.href = downloadUrl(photo.id);
    lbFav.classList.toggle("is-on", favs.has(photo.id));
    lbFav.setAttribute("aria-pressed", String(favs.has(photo.id)));
  }
  function openLightbox(i) {
    current = i; show();
    lb.classList.add("is-open"); lb.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
  function closeLightbox() {
    lb.classList.remove("is-open"); lb.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (active === "Favoritas") renderGrid();
  }
  const step = (d) => { current = (current + d + visible.length) % visible.length; show(); };

  lb.querySelector(".lightbox__close").addEventListener("click", closeLightbox);
  lb.querySelector(".lightbox__prev").addEventListener("click", () => step(-1));
  lb.querySelector(".lightbox__next").addEventListener("click", () => step(1));
  lb.addEventListener("click", (e) => { if (e.target === lb) closeLightbox(); });
  lbFav.addEventListener("click", () => {
    const photo = visible[current];
    favs.has(photo.id) ? favs.delete(photo.id) : favs.add(photo.id);
    saveFavs(); show(); renderTabs();
    grid.querySelectorAll(".gal-item")[current]?.querySelector(".gal-fav")
      ?.classList.toggle("is-on", favs.has(photo.id));
  });
  document.addEventListener("keydown", (e) => {
    if (!lb.classList.contains("is-open")) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });

  renderTabs();
  renderGrid();
  updateDownloadBtn();
}

// ---------- Inicio ----------
const slug = new URLSearchParams(location.search).get("g");
slug ? renderGallery(slug) : renderIndex();
