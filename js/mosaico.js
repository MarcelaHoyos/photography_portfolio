// =========================================================
// MOSAICO EN FILAS JUSTIFICADAS (compartido por el portafolio y las galerías)
//
// Reparte las fotos, en orden, en filas que llenan todo el ancho sin recortar
// ninguna. Elige dónde cortar cada fila para que su altura quede lo más cerca
// posible de la altura ideal: así las horizontales se ven anchas y las
// verticales angostas, y todas las filas terminan parejas.
// =========================================================
window.Mosaico = {
  // ratios: ancho/alto de cada foto. Devuelve [{ width, height }] en el mismo orden.
  layout(ratios, containerWidth, { gap = 8, targetHeight = 400, maxPerRow = 8 } = {}) {
    // Ancho redondeado hacia abajo: una fracción de píxel nunca empuja la última foto a otra fila.
    const width = Math.floor(containerWidth);
    const n = ratios.length;
    if (!n || !width) return [];

    // best[i]: el mejor reparto de las primeras i fotos; cut[i]: dónde empieza su última fila.
    const best = new Array(n + 1).fill(Infinity);
    const cut = new Array(n + 1).fill(0);
    best[0] = 0;
    for (let i = 1; i <= n; i++) {
      let sum = 0;
      for (let j = i - 1; j >= 0 && i - j <= maxPerRow; j--) {
        sum += ratios[j];
        const height = (width - gap * (i - j - 1)) / sum;
        // Una fila más baja de lo ideal cuesta el cuádruple: preferimos fotos grandes a fotos chiquitas.
        const off = (height - targetHeight) / targetHeight;
        const cost = best[j] + (off < 0 ? 4 : 1) * off * off;
        if (cost < best[i]) { best[i] = cost; cut[i] = j; }
      }
    }

    const sizes = new Array(n);
    for (let i = n; i > 0; i = cut[i]) {
      const j = cut[i];
      const row = ratios.slice(j, i);
      const sum = row.reduce((s, r) => s + r, 0);
      const height = (width - gap * (row.length - 1)) / sum;
      let used = 0;
      row.forEach((r, k) => {
        const w = k === row.length - 1 ? width - gap * (row.length - 1) - used : Math.floor(r * height);
        used += w;
        sizes[j + k] = { width: w, height };
      });
    }
    return sizes;
  },
};
