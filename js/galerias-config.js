/* =========================================================
   GALERÍAS — configuración
   Instrucciones completas en GALERIAS.md

   Cada galería es una carpeta de Google Drive.
   - Las subcarpetas se muestran como pestañas (por ejemplo "Ceremonia", "Retratos").
   - estado: "privada"  → no aparece en la página (y en Drive la dejas "Restringido").
   - estado: "publica"  → aparece en la página (en Drive: "Cualquier persona con el enlace").
   ========================================================= */
window.GALERIAS_CONFIG = {
  // Clave de API de Google Cloud (ver GALERIAS.md, paso 1).
  apiKey: "AIzaSyBpt8BdmMKcWssj5tf1H-z_zLC5l-hUycY",

  galerias: [
    {
      slug: "ejemplo-familia",              // va en el enlace: galerias.html?g=ejemplo-familia
      titulo: "Sesión de familia",
      fecha: "Diciembre 2026",
      carpeta: "PEGA_AQUI_EL_ENLACE_DE_LA_CARPETA_DE_DRIVE",
      estado: "privada",
    },
  ],
};
