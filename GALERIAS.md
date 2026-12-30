# Galerías con Google Drive

La página `galerias.html` muestra carpetas de Google Drive con el diseño del portafolio:
pestañas por subcarpeta, fotos en mosaico, vista en grande, favoritas (♥) y descarga.

**Cómo funciona la privacidad:** la página nunca muestra fotos que Drive no deje ver.
Una carpeta en Drive como **Restringido** solo la ves tú, aunque alguien tenga el enlace.

---

## Paso 1 — Crear la clave de Google (una sola vez)

1. Entra a <https://console.cloud.google.com/> con tu cuenta de Google.
2. Arriba, en el selector de proyectos, toca **Nuevo proyecto**. Nómbralo, por ejemplo, `Portafolio` y créalo.
3. Busca **Google Drive API** en la barra de búsqueda y toca **Habilitar**.
4. Ve a **APIs y servicios → Credenciales → Crear credenciales → Clave de API**. Copia la clave.
5. Toca la clave para editarla y protégela:
   - **Restricciones de aplicaciones:** *Sitios web*. Agrega estas dos líneas:
     `https://marcelahoyosfotografia.com/*` y `https://www.marcelahoyosfotografia.com/*`
   - **Restricciones de API:** *Restringir clave* y elige solo **Google Drive API**.
   - Guarda.
6. Pega la clave en `js/galerias-config.js`, en `apiKey: "AQUI_LA_CLAVE"`.

> La clave solo puede leer carpetas que tú compartas como públicas. No da acceso a tu Drive.

## Paso 2 — Preparar una galería en Drive

1. Crea una carpeta, por ejemplo `2026-12 Familia Gómez`.
2. Si quieres pestañas, crea subcarpetas dentro: `Retratos`, `Juntos`, `Detalles`…
   Cada subcarpeta será una pestaña. Las fotos sueltas en la carpeta principal salen en "General".
3. Sube las fotos (JPG). El orden en la galería es por nombre de archivo.
4. Mientras trabajas, deja la carpeta en **Restringido** (es lo normal en Drive).

## Paso 3 — Agregar la galería a la página

En `js/galerias-config.js`, dentro de `galerias: [ ... ]`, agrega un bloque por galería:

```js
{
  slug: "familia-gomez",           // el enlace será galerias.html?g=familia-gomez
  titulo: "Familia Gómez",
  fecha: "Diciembre 2026",
  carpeta: "https://drive.google.com/drive/folders/1AbC...xyz",  // enlace de la carpeta
  estado: "privada",
},
```

Separa cada bloque con una coma. Puedes editar el archivo desde la web de GitHub (ícono del lápiz).

## Estados de una galería

| Estado | Quién la ve |
|---|---|
| `"privada"` | Nadie desde la página. En Drive la carpeta queda **Restringido**. |
| `"enlace"` | Solo quien tenga el enlace directo. No aparece en la lista de Galerías. **Es el ideal para entregar una sesión a un cliente.** |
| `"publica"` | Cualquier visitante: aparece en la lista de Galerías. |

Para `"enlace"` y `"publica"`, la carpeta en Drive va en **Cualquier persona con el enlace**.
Pon en `slug` el nombre más unas letras al azar (por ejemplo `cindy-k3p9x2`) para que el enlace no se pueda adivinar.

## Paso 4 — Volverla pública

1. En Drive: clic derecho en la carpeta → **Compartir** → *Acceso general* → **Cualquier persona con el enlace** (Lector).
2. En `js/galerias-config.js`, cambia `estado: "privada"` por `estado: "publica"`.

La galería aparece en la página de Galerías y su enlace directo funciona:
`https://marcelahoyosfotografia.com/galerias?g=familia-gomez`

**Para volverla privada otra vez:** cambia el estado a `"privada"` y en Drive vuelve a **Restringido**.

## Favoritas de tus clientes

Cada persona puede marcar fotos con ♥ y luego tocar **Descargar mis favoritas**: si es una foto se
descarga directo y si son varias se descargan juntas en un `.zip`, en calidad original. Las favoritas
se guardan solo en el navegador de esa persona.

## Si algo no carga

- "Falta conectar Google Drive": la clave del paso 1 no está en `js/galerias-config.js`.
- "No se pudieron cargar las fotos": la carpeta no está en *Cualquier persona con el enlace*,
  o la clave tiene una restricción de sitio que no coincide con la dirección de tu página.
- Las fotos tardan un poco la primera vez: Drive las prepara en tamaño web.
