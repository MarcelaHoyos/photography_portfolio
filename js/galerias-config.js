/* =========================================================
   GALERÍAS — configuración
   Instrucciones completas en GALERIAS.md

   Cada galería es una carpeta de Google Drive.
   - Las subcarpetas se muestran como pestañas (por ejemplo "Ceremonia", "Retratos").
   - estado: "privada"  → no se puede ver (y en Drive la dejas "Restringido").
   - estado: "enlace"   → no aparece en la lista, pero se abre con su enlace directo.
                          Ideal para entregar la sesión a un cliente.
   - estado: "publica"  → aparece en la lista de Galerías para cualquier visitante.
   Para "enlace" y "publica", en Drive la carpeta va en "Cualquier persona con el enlace".
   ========================================================= */
window.GALERIAS_CONFIG = {
  // Clave de API de Google Cloud (ver GALERIAS.md, paso 1).
  apiKey: "AIzaSyBpt8BdmMKcWssj5tf1H-z_zLC5l-hUycY",

  galerias: [
    {
      slug: "cindy-pfc9a3",                 // enlace: marcelahoyosfotografia.com/galerias?g=cindy-pfc9a3
      titulo: "Sesión de Cindy",
      fecha: "Noviembre 2026",
      carpeta: "https://drive.google.com/drive/folders/17GKSinD5D1W7EFk1ph0Z1UysVjUb5Fs4",
      estado: "enlace",
    },
  ],
};
