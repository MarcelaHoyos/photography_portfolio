# Galerías con Google Drive

La página `galerias` muestra carpetas de Google Drive con el diseño del portafolio:
pestañas por subcarpeta, fotos en mosaico, vista en grande, favoritas (♥) y descarga.

Las galerías se manejan desde el **panel privado**: **https://marcelahoyosfotografia.com/admin**.
Se entra con contraseña. La sesión dura 7 días en ese navegador, y puedes cambiar la contraseña
desde el mismo panel (al cambiarla se cierran las sesiones en otros dispositivos).

---

## Crear una galería

1. En **Drive**, crea una carpeta y sube las fotos (JPG). El orden es por nombre de archivo.
   Si quieres pestañas, crea subcarpetas adentro (`Retratos`, `Detalles`…): cada una es una pestaña.
2. Clic derecho en la carpeta → **Compartir** → *Acceso general* → **Cualquier persona con el enlace** (Lector).
3. En el **panel**, pega el enlace de la carpeta. El panel revisa la carpeta y muestra su nombre
   y cuántas fotos tiene.
4. Escribe el título y la fecha, elige quién la puede ver y toca **Crear galería**.
5. Copia el enlace de la galería en la lista y mándaselo a tu cliente.

Los cambios se ven al instante en la página, sin publicar nada.

## Quién puede ver cada galería

| Estado | Quién la ve |
|---|---|
| **Solo con el enlace** | Solo quien tenga el enlace. No aparece en la lista de Galerías. **Es el ideal para entregar una sesión a un cliente.** |
| **Pública** | Cualquier visitante: aparece en la lista de Galerías. |
| **Privada** | Nadie desde la página. |

Cada enlace lleva letras al azar (por ejemplo `cindy-pfc9a3`) para que no se pueda adivinar.
Para que nadie más vea las fotos, deja la carpeta en Drive como **Restringido** cuando la galería
esté en **Privada** o la borres. **Borrar** en el panel solo quita la galería de la página:
las fotos siguen en tu Drive.

## Etiquetas para agrupar

Al crear o editar una galería puedes ponerle etiquetas separadas por comas (`Bodas, 2026`), hasta 10.
Encima de la lista aparece un botón por etiqueta: tócalo para ver solo ese grupo. **Sin etiqueta**
muestra las que faltan por organizar. Las etiquetas solo se ven en el panel, nunca en la página
ni en el enlace del cliente.

## Favoritas de tus clientes

Cada persona puede marcar fotos con ♥ y luego tocar **Descargar mis favoritas**: si es una foto se
descarga directo y si son varias se descargan juntas en un `.zip`, en calidad original. Las favoritas
se guardan solo en el navegador de esa persona.

---

## Cómo está armado (técnico)

- **Servidor:** `worker/index.js` (Cloudflare Worker). Entrega la página, la API pública
  `/api/galerias` y el panel `/admin`.
- **Datos:** las galerías se guardan en Workers KV (binding `GALERIAS`, clave `galerias`).
- **Seguridad del panel:** contraseña cifrada con PBKDF2 en KV (clave `admin_password`) y sesión en
  una cookie firmada (HMAC) con el secreto `SESSION_SECRET`, guardado en Cloudflare. Tras 5 intentos
  fallidos, esa conexión espera 15 minutos. Si falta el secreto o la contraseña, el panel queda bloqueado.
- **¿Olvidaste la contraseña?** Pide que la restablezcan: se reemplaza la clave `admin_password` en KV.
- **Clave de Google:** está en `js/galerias-config.js` y en `wrangler.jsonc`. Está limitada a
  `marcelahoyosfotografia.com` y a la Google Drive API, y solo lee carpetas compartidas.

## Si algo no carga

- "No pude abrir la carpeta" en el panel: la carpeta no está en *Cualquier persona con el enlace*.
- "No encontramos esta galería": el enlace está incompleto, o la galería está en Privada o fue borrada.
- Las fotos tardan un poco la primera vez: Drive las prepara en tamaño web.
