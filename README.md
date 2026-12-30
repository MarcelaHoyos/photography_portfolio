# Portafolio de fotografía — Marcela Hoyos

Sitio estático (HTML + CSS + JS, sin dependencias). Abre `index.html` en el navegador para verlo.

- **Fotos:** van en `images/`. La lista de nombres está en [`images/README.md`](images/README.md).
- **Galerías (Google Drive):** se configuran en `js/galerias-config.js`. Instrucciones en [`GALERIAS.md`](GALERIAS.md).
- **Textos:** se editan directamente en `index.html`.
- **Colores y tipografías:** al inicio de `css/styles.css` (`:root`).

## Publicación

El sitio está en **https://marcelahoyosfotografia.com**, publicado en Cloudflare como el Worker
`photography-portfolio`, conectado a este repositorio: cada cambio que se sube a la rama
`claude/sweet-lovelace-yrpd60` se publica solo en 1–2 minutos.

La configuración está en `wrangler.jsonc`: antes de publicar copia solo los archivos de la
página a `dist/`, así que la documentación y los archivos internos nunca se publican.
