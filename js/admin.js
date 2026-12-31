// =========================================================
// PANEL DE GALERÍAS — crea, cambia y borra galerías.
// Habla con /admin/api/… (worker/index.js), protegido por Cloudflare Access.
// =========================================================
const ESTADOS = {
  enlace: "Solo con el enlace",
  publica: "Pública",
  privada: "Privada",
};

const $ = (sel) => document.querySelector(sel);
const lista = $("#lista");
const listMsg = $("#list-msg");
const formMsg = $("#form-msg");
const count = $("#count");
const carpetaInput = $("#f-carpeta");
const carpetaInfo = $("#f-carpeta-info");
const tituloInput = $("#f-titulo");
const filtro = $("#filtro");
const etiquetasInput = $("#f-etiquetas");
const etiquetasSugeridas = $("#f-etiquetas-sugeridas");

let galleries = [];
// Filtro activo: null = todas, "" = sin etiqueta, o el nombre de una etiqueta.
let activeTag = null;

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

async function api(path, options = {}) {
  const res = await fetch(`/admin/api/${path}`, {
    ...options,
    headers: options.body ? { "Content-Type": "application/json" } : {},
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  // Si la sesión terminó, vuelve a la pantalla de entrada.
  if (res.status === 401) { location.href = "/admin"; throw new Error(data.error || "Sesión terminada"); }
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

const galleryLink = (g) => `${location.origin}/galerias?g=${encodeURIComponent(g.slug)}`;

async function copy(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copiado";
  } catch {
    button.textContent = "Selecciona y copia";
  }
  setTimeout(() => (button.textContent = "Copiar"), 1800);
}

// ---------- Etiquetas ----------
const tagsOf = (g) => g.etiquetas || [];
const tagKey = (tag) => tag.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const allTags = () => [...new Set(galleries.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
const splitTags = (text) => text.split(",").map((t) => t.trim()).filter(Boolean);
const matches = (g) => activeTag === null || (activeTag === "" ? !tagsOf(g).length : tagsOf(g).includes(activeTag));

function setFilter(tag) {
  activeTag = tag;
  listMsg.classList.remove("is-error");
  listMsg.textContent = "";
  renderList();
}

function renderFilter() {
  const tags = allTags();
  // Si la etiqueta activa ya no existe, vuelve a mostrar todas.
  if (activeTag && !tags.includes(activeTag)) activeTag = null;
  const untagged = galleries.filter((g) => !tagsOf(g).length).length;
  if (!tags.length || (activeTag === "" && !untagged)) activeTag = null;
  filtro.hidden = !tags.length;
  const options = [[null, "Todas", galleries.length], ...tags.map((t) => [t, t, galleries.filter((g) => tagsOf(g).includes(t)).length])];
  if (untagged) options.push(["", "Sin etiqueta", untagged]);
  filtro.replaceChildren(...options.map(([value, label, n]) =>
    el("button", { class: "tag", type: "button", "aria-pressed": String(value === activeTag), onclick: () => setFilter(value) },
      label, el("span", { class: "tag__n", text: String(n) }))));
}

// Botones con las etiquetas que ya usas: un toque la agrega al campo y otro la quita.
function renderSuggestions(input, box) {
  const tags = allTags();
  const current = splitTags(input.value).map(tagKey);
  box.hidden = !tags.length;
  box.replaceChildren(...tags.map((t) => {
    const on = current.includes(tagKey(t));
    return el("button", { class: "tag", type: "button", "aria-pressed": String(on), text: t, onclick: () => {
      const now = splitTags(input.value);
      input.value = (on ? now.filter((x) => tagKey(x) !== tagKey(t)) : [...now, t]).join(", ");
      const i = tags.indexOf(t);
      renderSuggestions(input, box);
      box.children[i]?.focus();
    } });
  }));
}
etiquetasInput.addEventListener("input", () => renderSuggestions(etiquetasInput, etiquetasSugeridas));

// ---------- Lista ----------
function renderList() {
  renderFilter();
  renderSuggestions(etiquetasInput, etiquetasSugeridas);
  count.textContent = galleries.length ? `(${galleries.length})` : "";
  // Solo cambia el aviso si la lista está vacía o si todavía decía "Cargando…": así no se borra
  // el mensaje de confirmación de la última acción.
  if (!galleries.length) listMsg.textContent = "Todavía no tienes galerías. Crea la primera arriba.";
  else if (listMsg.textContent === "Cargando…") listMsg.textContent = "";
  lista.replaceChildren(...galleries.filter(matches).map(renderItem));
}

function renderItem(g) {
  const linkInput = el("input", { value: galleryLink(g), readonly: "", "aria-label": `Enlace de ${g.titulo}` });
  linkInput.addEventListener("focus", () => linkInput.select());
  const copyBtn = el("button", { class: "admin-btn-small", type: "button", text: "Copiar" });
  copyBtn.addEventListener("click", () => copy(linkInput.value, copyBtn));

  const select = el("select", { "aria-label": `Quién puede ver ${g.titulo}` },
    ...Object.entries(ESTADOS).map(([value, label]) => {
      const opt = el("option", { value, text: label });
      if (value === g.estado) opt.selected = true;
      return opt;
    }),
  );
  select.addEventListener("change", async () => {
    select.disabled = true;
    try {
      await api(`galerias/${encodeURIComponent(g.slug)}`, { method: "PUT", body: JSON.stringify({ estado: select.value }) });
      listMsg.classList.remove("is-error");
      listMsg.textContent = `"${g.titulo}" ahora es: ${ESTADOS[select.value].toLowerCase()}.`;
      load();
    } catch (err) {
      listMsg.classList.add("is-error");
      listMsg.textContent = `No se pudo cambiar: ${err.message}`;
      select.value = g.estado;
      select.disabled = false;
    }
  });

  // Borrar pide un segundo clic para confirmar.
  const delBtn = el("button", { class: "admin-btn-small admin-btn-small--danger", type: "button", text: "Borrar" });
  let confirmTimer;
  delBtn.addEventListener("click", async () => {
    if (!delBtn.classList.contains("is-confirm")) {
      delBtn.classList.add("is-confirm");
      delBtn.textContent = "¿Seguro? Borrar";
      confirmTimer = setTimeout(() => { delBtn.classList.remove("is-confirm"); delBtn.textContent = "Borrar"; }, 4000);
      return;
    }
    clearTimeout(confirmTimer);
    delBtn.disabled = true;
    try {
      await api(`galerias/${encodeURIComponent(g.slug)}`, { method: "DELETE" });
      listMsg.classList.remove("is-error");
      listMsg.textContent = `Borraste "${g.titulo}" de la página. Las fotos siguen en tu Drive.`;
      load();
    } catch (err) {
      listMsg.classList.add("is-error");
      listMsg.textContent = `No se pudo borrar: ${err.message}`;
      delBtn.disabled = false;
    }
  });

  // Editar título, fecha y etiquetas: el enlace de la galería no cambia.
  const editBtn = el("button", { class: "admin-btn-small", type: "button", text: "Editar" });
  editBtn.addEventListener("click", () => {
    const tituloEdit = el("input", { value: g.titulo, maxlength: "120", "aria-label": "Título" });
    const fechaEdit = el("input", { value: g.fecha || "", maxlength: "60", placeholder: "Fecha", "aria-label": "Fecha" });
    const tagsEdit = el("input", { class: "admin-item__tags-input", value: tagsOf(g).join(", "), maxlength: "300", placeholder: "Etiquetas, separadas por comas", "aria-label": "Etiquetas, separadas por comas" });
    const tagsBox = el("div", { class: "tags" });
    tagsEdit.addEventListener("input", () => renderSuggestions(tagsEdit, tagsBox));
    renderSuggestions(tagsEdit, tagsBox);
    const save = el("button", { class: "admin-btn-small admin-btn-small--solid", type: "submit", text: "Guardar" });
    const cancel = el("button", { class: "admin-btn-small", type: "button", text: "Cancelar", onclick: () => item.replaceWith(renderItem(g)) });
    const form = el("form", { class: "admin-item__edit" }, tituloEdit, fechaEdit, tagsEdit, tagsBox, save, cancel);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        const updated = await api(`galerias/${encodeURIComponent(g.slug)}`, {
          method: "PUT", body: JSON.stringify({ titulo: tituloEdit.value, fecha: fechaEdit.value, etiquetas: tagsEdit.value }),
        });
        listMsg.classList.remove("is-error");
        listMsg.textContent = `Guardaste los cambios de "${updated.titulo}". El enlace sigue igual.`;
        galleries = galleries.map((x) => (x.slug === updated.slug ? updated : x));
        renderList();
      } catch (err) {
        listMsg.classList.add("is-error");
        listMsg.textContent = `No se pudo guardar: ${err.message}`;
        save.disabled = false;
      }
    });
    header.replaceWith(form);
    tituloEdit.focus();
    tituloEdit.select();
  });

  const openLink = el("a", { class: "admin-btn-small", href: galleryLink(g), target: "_blank", rel: "noopener", text: "Abrir" });
  const driveLink = el("a", { class: "admin-btn-small", href: `https://drive.google.com/drive/folders/${g.carpeta}`, target: "_blank", rel: "noopener", text: "Drive" });

  // Todos los controles van en una sola fila, con el mismo espacio entre cada uno.
  const header = el("div", {},
    el("p", { class: "admin-item__title" }, g.titulo, el("span", { class: `badge badge--${g.estado}`, text: ESTADOS[g.estado] })),
    el("p", { class: "admin-item__meta", text: [g.fecha, g.creada ? `creada el ${new Date(g.creada).toLocaleDateString("es")}` : ""].filter(Boolean).join(" · ") }),
    tagsOf(g).length
      ? el("div", { class: "tags admin-item__tags" }, tagsOf(g).map((t) =>
        el("button", { class: "tag", type: "button", text: t, "aria-label": `Ver galerías con la etiqueta ${t}`, onclick: () => setFilter(t) })))
      : null,
  );
  const item = el("li", { class: "admin-item" },
    header,
    el("div", { class: "admin-item__controls" }, linkInput, copyBtn, select, editBtn, openLink, driveLink, delBtn),
  );
  return item;
}

async function load() {
  try {
    galleries = await api("galerias");
    renderList();
  } catch (err) {
    listMsg.classList.add("is-error");
    listMsg.textContent = `No se pudieron cargar las galerías: ${err.message}`;
  }
}

// ---------- Revisar la carpeta al pegar el enlace ----------
let lastChecked = "";
async function checkFolder() {
  const value = carpetaInput.value.trim();
  if (!value || value === lastChecked) return;
  lastChecked = value;
  carpetaInfo.className = "field__hint";
  carpetaInfo.textContent = "Revisando la carpeta…";
  try {
    const info = await api(`carpeta?url=${encodeURIComponent(value)}`);
    const tabs = info.subcarpetas.length ? ` · pestañas: ${info.subcarpetas.join(", ")}` : "";
    carpetaInfo.className = "field__hint is-ok";
    // El título lo escribes tú: el nombre de la carpeta solo se ofrece como sugerencia.
    const useName = el("button", { class: "link-btn", type: "button", text: "Usar como título" });
    useName.addEventListener("click", () => { tituloInput.value = info.nombre; tituloInput.focus(); });
    carpetaInfo.replaceChildren(`✓ ${info.nombre} · ${info.fotos} ${info.fotos === 1 ? "foto" : "fotos"}${tabs} · `, useName);
  } catch (err) {
    carpetaInfo.className = "field__hint is-error";
    carpetaInfo.textContent = err.message;
  }
}
carpetaInput.addEventListener("change", checkFolder);
carpetaInput.addEventListener("paste", () => setTimeout(checkFolder, 0));

// ---------- Crear ----------
$("#form-nueva").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const submit = $("#f-submit");
  const data = Object.fromEntries(new FormData(form));
  submit.disabled = true;
  formMsg.classList.remove("is-error");
  formMsg.textContent = "Creando…";
  try {
    const g = await api("galerias", { method: "POST", body: JSON.stringify(data) });
    form.reset();
    activeTag = null; // para que la galería nueva se vea en la lista
    lastChecked = "";
    carpetaInfo.className = "field__hint";
    carpetaInfo.textContent = "La carpeta debe estar compartida como \"Cualquier persona con el enlace\".";
    formMsg.textContent = `Listo: creaste "${g.titulo}". Copia su enlace en la lista de abajo.`;
    load();
  } catch (err) {
    formMsg.classList.add("is-error");
    formMsg.textContent = err.message;
  } finally {
    submit.disabled = false;
  }
});

// ---------- Cambiar contraseña ----------
$("#form-clave").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = $("#clave-msg");
  const data = Object.fromEntries(new FormData(form));
  msg.classList.remove("is-error");
  if (data.nueva.length < 10) {
    msg.classList.add("is-error");
    msg.textContent = "La nueva contraseña debe tener al menos 10 caracteres.";
    return;
  }
  $("#c-submit").disabled = true;
  msg.textContent = "Guardando…";
  try {
    await api("contrasena", { method: "POST", body: JSON.stringify(data) });
    form.reset();
    msg.textContent = "Listo: cambiaste la contraseña. Úsala la próxima vez que entres.";
  } catch (err) {
    msg.classList.add("is-error");
    msg.textContent = err.message;
  } finally {
    $("#c-submit").disabled = false;
  }
});

// ---------- Inicio ----------
load();
