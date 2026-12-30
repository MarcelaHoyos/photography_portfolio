// =========================================================
// GALERÍAS — lee carpetas públicas de Google Drive y las muestra
// con el diseño del portafolio. La configuración está en
// js/galerias-config.js y las instrucciones en GALERIAS.md.
// =========================================================
const CFG = window.GALERIAS_CONFIG || { apiKey: "", galerias: [] };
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

// "publica": aparece en la lista. "enlace": no aparece, pero se abre con su enlace directo.
const isListed = (g) => g.estado === "publica";
const isViewable = (g) => g.estado === "publica" || g.estado === "enlace";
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
    withBack ? el("a", { class: "gal-back", href: "galerias.html", text: "← Todas las galerías" }) : null,
  );
}

const missingKey = () => notice(
  "Falta conectar Google Drive",
  "Agrega tu clave de API en js/galerias-config.js (paso 1 de GALERIAS.md) y las galerías aparecerán aquí.",
  false,
);

// ---------- Índice de galerías ----------
function renderIndex() {
  const publicas = CFG.galerias.filter(isListed);
  root.replaceChildren(
    el("header", { class: "gal-head" },
      el("h1", { class: "display", text: "Galerías" }),
      el("p", { class: "gal-intro", text: "Sesiones completas, listas para ver y descargar." }),
    ),
  );
  if (!CFG.apiKey) return root.append(missingKey());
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
  const g = CFG.galerias.find((x) => x.slug === slug);
  if (!g) return root.replaceChildren(notice("No encontramos esta galería", "Revisa que el enlace esté completo."));
  if (!isViewable(g)) {
    return root.replaceChildren(notice("Esta galería es privada", "Todavía no está disponible. Cuando esté lista recibirás el enlace."));
  }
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
  const copyBtn = el("button", { class: "gal-btn", type: "button", text: "Copiar mis favoritas", onclick: copyFavorites });

  root.replaceChildren(
    el("a", { class: "gal-back", href: "galerias.html", text: "← Todas las galerías" }),
    el("header", { class: "gal-head gal-head--gallery" },
      el("div", {},
        el("h1", { class: "display", text: g.titulo }),
        el("p", { class: "gal-meta" }, g.fecha ? `${g.fecha} · ` : "", count),
      ),
      el("div", { class: "gal-actions" },
        copyBtn,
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

  function saveFavs() { store.set(favKey, [...favs]); }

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
  }

  async function copyFavorites() {
    const names = all.filter((p) => favs.has(p.id)).map((p) => p.name);
    if (!names.length) { status.textContent = "Todavía no has marcado favoritas."; return; }
    try {
      await navigator.clipboard.writeText(names.join("\n"));
      status.textContent = `Copiaste ${names.length} ${names.length === 1 ? "favorita" : "favoritas"}. Pégalas en un mensaje para Marcela.`;
    } catch {
      status.textContent = `Tus favoritas: ${names.join(", ")}`;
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
}

// ---------- Inicio ----------
const slug = new URLSearchParams(location.search).get("g");
slug ? renderGallery(slug) : renderIndex();
