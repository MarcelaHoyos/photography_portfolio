// ---------- Año del footer ----------
document.getElementById("year").textContent = new Date().getFullYear();

// ---------- Placeholders: muestra el nombre del archivo que falta ----------
document.querySelectorAll(".photo img").forEach((img) => {
  const frame = img.closest(".photo");
  frame.dataset.file = img.getAttribute("src");
  const markMissing = () => frame.classList.add("is-missing");
  if (img.complete && img.naturalWidth === 0) markMissing();
  img.addEventListener("error", markMissing);
  img.addEventListener("load", () => frame.classList.remove("is-missing"));
});

// ---------- Mosaicos en filas justificadas ----------
// Reparte las fotos en filas que llenan todo el ancho, sin recortar ninguna,
// para que el bloque termine parejo. Los espacios sin foto no se muestran.
function ratioOf(img) {
  const w = img.naturalWidth || +img.getAttribute("width");
  const h = img.naturalHeight || +img.getAttribute("height");
  return w && h ? w / h : 0;
}

// Divide la lista en `rows` filas seguidas cuyas sumas de proporciones sean lo más parejas posible.
function partition(ratios, rows) {
  const n = ratios.length;
  const prefix = [0];
  ratios.forEach((r, i) => (prefix[i + 1] = prefix[i] + r));
  const ideal = prefix[n] / rows;
  const cost = Array.from({ length: rows + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: rows + 1 }, () => new Array(n + 1).fill(0));
  cost[0][0] = 0;
  for (let k = 1; k <= rows; k++) {
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        const c = cost[k - 1][j] + (prefix[i] - prefix[j] - ideal) ** 2;
        if (c < cost[k][i]) { cost[k][i] = c; cut[k][i] = j; }
      }
    }
  }
  const result = [];
  for (let k = rows, i = n; k > 0; k--) {
    const j = cut[k][i];
    result.unshift([j, i]);
    i = j;
  }
  return result;
}

function justify(grid) {
  const gap = 8;
  // Ancho redondeado hacia abajo: así una fracción de píxel nunca empuja la última foto a otra fila.
  const width = Math.floor(grid.getBoundingClientRect().width);
  if (!width) return;
  const items = [];
  grid.querySelectorAll(".photo").forEach((frame) => {
    const ratio = ratioOf(frame.querySelector("img"));
    const ready = ratio > 0 && !frame.classList.contains("is-missing");
    frame.classList.toggle("is-pending", !ready);
    if (ready) items.push({ frame, ratio });
  });
  if (!items.length) return;
  const targetHeight = width < 600 ? 240 : 420;
  const total = items.reduce((sum, item) => sum + item.ratio, 0);
  const rows = Math.min(items.length, Math.max(1, Math.round((total * targetHeight) / width)));
  partition(items.map((item) => item.ratio), rows).forEach(([from, to]) => {
    const row = items.slice(from, to);
    const sum = row.reduce((s, item) => s + item.ratio, 0);
    const height = (width - gap * (row.length - 1)) / sum;
    let used = 0;
    row.forEach((item, i) => {
      const w = i === row.length - 1
        ? width - gap * (row.length - 1) - used
        : Math.floor(item.ratio * height);
      used += w;
      item.frame.style.width = `${w}px`;
      item.frame.style.height = `${height}px`;
    });
  });
  grid.classList.add("is-justified");
}

const mosaics = [...document.querySelectorAll(".masonry")];
mosaics.forEach((grid) => {
  grid.querySelectorAll("img").forEach((img) => {
    // Las fotos nuevas (sin medidas en el HTML) se cargan de inmediato para conocer su forma.
    if (!img.getAttribute("width")) img.loading = "eager";
    img.addEventListener("load", () => justify(grid));
    img.addEventListener("error", () => justify(grid));
  });
  justify(grid);
});
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => mosaics.forEach(justify), 150);
});

// ---------- Navegación ----------
const nav = document.querySelector(".nav");
const toggle = document.querySelector(".nav__toggle");

window.addEventListener("scroll", () => {
  nav.classList.toggle("is-scrolled", window.scrollY > 40);
}, { passive: true });

toggle.addEventListener("click", () => {
  const open = nav.classList.toggle("is-open");
  toggle.setAttribute("aria-expanded", open);
  document.body.style.overflow = open ? "hidden" : "";
});

document.querySelectorAll(".nav__links a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", false);
    document.body.style.overflow = "";
  });
});

// ---------- Animación al hacer scroll ----------
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));

// ---------- Lightbox ----------
const lightbox = document.querySelector(".lightbox");
const lightboxImg = lightbox.querySelector(".lightbox__img");
const galleryPhotos = [
  ...document.querySelectorAll(
    ".grid .photo, .masonry .photo, .travel__strip .photo, .retrato__gallery .photo"
  ),
];
let current = 0;

const visiblePhotos = () => galleryPhotos.filter((p) => !p.classList.contains("is-missing"));

function openLightbox(photo) {
  const list = visiblePhotos();
  current = list.indexOf(photo);
  if (current < 0) return;
  showCurrent(list);
  lightbox.classList.add("is-open");
  lightbox.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function showCurrent(list = visiblePhotos()) {
  const img = list[current].querySelector("img");
  lightboxImg.src = img.currentSrc || img.src;
  lightboxImg.alt = img.alt;
}

function step(dir) {
  const list = visiblePhotos();
  current = (current + dir + list.length) % list.length;
  showCurrent(list);
}

function closeLightbox() {
  lightbox.classList.remove("is-open");
  lightbox.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

galleryPhotos.forEach((photo) => {
  photo.classList.add("zoomable");
  photo.addEventListener("click", () => openLightbox(photo));
});

lightbox.querySelector(".lightbox__close").addEventListener("click", closeLightbox);
lightbox.querySelector(".lightbox__prev").addEventListener("click", () => step(-1));
lightbox.querySelector(".lightbox__next").addEventListener("click", () => step(1));
lightbox.addEventListener("click", (e) => { if (e.target === lightbox) closeLightbox(); });

document.addEventListener("keydown", (e) => {
  if (!lightbox.classList.contains("is-open")) return;
  if (e.key === "Escape") closeLightbox();
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
