/* ==========================================================================
   CONEXIÓN CON SUPABASE — Bake My Day
   --------------------------------------------------------------------------
   Esto permite abrir y cerrar los pedidos desde el panel de administración,
   sin tocar código. Mientras no pegues tus datos acá, la página funciona
   normal, siempre con los pedidos abiertos.

   DÓNDE SALEN ESTOS DATOS (Supabase → tu proyecto → Project Settings → API):
   - url:     "Project URL"  →  https://xxxxxxxx.supabase.co
   - anonKey: la clave PÚBLICA: "anon public" (o "Publishable key").
              Es pública a propósito: la seguridad la dan las reglas (RLS) de la
              base de datos, no el secreto de esta clave.

   ⚠️ NUNCA pegues acá la clave "service_role" ni "secret": esa da control total
   y este archivo lo puede ver cualquiera que abra la página.
   ========================================================================== */

const SUPABASE_CONFIG = {
  url: "https://mbuycwfuhjiiazcqhary.supabase.co",
  anonKey: "sb_publishable_AJY8x_CKdRQ-79F5oGLdDg_S62_er_R"   // clave PÚBLICA (publishable), segura de publicar
};
