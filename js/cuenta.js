/* ==========================================================================
   Cuentas de clientes — Bake My Day
   --------------------------------------------------------------------------
   - Las cuentas son OPCIONALES: se puede pedir igual sin tener cuenta.
   - Ingreso con email y contraseña, o con Google (Supabase Auth).
   - Acá solo se usa la clave pública (anon). Lo que cada cliente puede ver o
     hacer lo decide la base de datos (Row Level Security y funciones), no este
     archivo. La clave "service_role" NUNCA va en el navegador.
   - Sin librerías: usa directamente la API de Supabase con fetch.
   - Expone window.BMD_CUENTA para que lo usen la página de la tarjeta y,
     más adelante, el envío del pedido.
   ========================================================================== */
(function () {
  "use strict";

  // (SUPABASE_CONFIG viene de supabase-config.js; con "const" no cuelga de window, por eso el typeof.)
  var S = (typeof SUPABASE_CONFIG !== "undefined" ? SUPABASE_CONFIG : null) || {};
  var BASE = String(S.url || "").replace(/\/+$/, "");
  var KEY = S.anonKey || "";
  var LS_SESION = "bmd.cliente.sesion";
  var sesion = null;     // { access_token, refresh_token, expires_at, email, id }

  // https siempre; http solo para pruebas en la propia computadora (localhost).
  var CONFIGURADO = /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))\S*$/.test(S.url || "") && !!KEY;

  /* ------------------------------ Sesión ------------------------------ */
  function leerSesion() {
    try { var s = JSON.parse(localStorage.getItem(LS_SESION) || "null"); return s && s.refresh_token ? s : null; }
    catch (e) { return null; }
  }
  function guardarSesion(d, previo) {
    var u = d.user || {};
    sesion = {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: d.expires_at ? d.expires_at * 1000 : Date.now() + Math.max(30, (d.expires_in || 3600) - 60) * 1000,
      email: u.email || (previo && previo.email) || "",
      id: u.id || (previo && previo.id) || ""
    };
    try { localStorage.setItem(LS_SESION, JSON.stringify(sesion)); } catch (e) { /* modo privado */ }
  }
  function borrarSesion() {
    sesion = null;
    try { localStorage.removeItem(LS_SESION); } catch (e) { /* nada */ }
  }
  sesion = CONFIGURADO ? leerSesion() : null;

  /* ------------------------------ Llamadas a Supabase ------------------------------ */
  function cabeceras(token, extra) {
    var h = { apikey: KEY, "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  // Convierte una respuesta con error en un Error con el código que mandó Supabase.
  function errorDe(r) {
    return r.json().catch(function () { return null; }).then(function (d) {
      var e = new Error((d && (d.message || d.msg || d.error_description)) ? String(d.message || d.msg || d.error_description) : "http " + r.status);
      e.codigo = d && (d.error_code || d.code);
      e.http = r.status;
      throw e;
    });
  }

  function pedirToken(cuerpo, tipo) {
    return fetch(BASE + "/auth/v1/token?grant_type=" + tipo, { method: "POST", headers: cabeceras(), body: JSON.stringify(cuerpo) });
  }

  function renovar() {
    if (!sesion) return Promise.resolve(false);
    return pedirToken({ refresh_token: sesion.refresh_token }, "refresh_token")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (!d || !d.access_token) return false; guardarSesion(d, sesion); return true; })
      .catch(function () { return false; });
  }

  function sinSesion() {
    borrarSesion();
    throw new Error("sesion");
  }

  // Llamada con la sesión del cliente; renueva el token si hace falta (y repite una vez si el servidor lo rechaza).
  function api(ruta, opciones, esReintento) {
    if (!sesion) return Promise.reject(new Error("sesion"));
    var vigente = sesion.expires_at > Date.now();
    return (vigente ? Promise.resolve(true) : renovar()).then(function (ok) {
      if (!ok || !sesion) return sinSesion();
      return fetch(BASE + ruta, Object.assign({}, opciones, { headers: cabeceras(sesion.access_token, (opciones || {}).headers) }));
    }).then(function (r) {
      if (r.status !== 401) return r;
      if (esReintento) return sinSesion();
      return renovar().then(function (ok) { return ok ? api(ruta, opciones, true) : sinSesion(); });
    });
  }
  function pedir(ruta, opciones) {
    return api(ruta, opciones).then(function (r) { return r.ok ? r : errorDe(r); });
  }
  function obtener(ruta) { return pedir(ruta, { method: "GET" }).then(function (r) { return r.json(); }); }
  function rpc(nombre, args) {
    return pedir("/rest/v1/rpc/" + nombre, { method: "POST", body: JSON.stringify(args || {}) })
      .then(function (r) { return r.text(); })
      .then(function (t) { return t ? JSON.parse(t) : null; });
  }
  function insertar(tabla, fila, columnas) {
    return pedir("/rest/v1/" + tabla + (columnas ? "?select=" + columnas : ""), {
      method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(fila)
    }).then(function (r) { return r.json(); });
  }
  // Consulta pública (sin sesión): por ejemplo, la configuración de la tarjeta.
  function obtenerPublico(ruta) {
    return fetch(BASE + ruta, { headers: cabeceras() }).then(function (r) { return r.ok ? r.json() : errorDe(r); });
  }

  // Registra en la base un pedido hecho SIN cuenta (así Bake My Day recibe el aviso por mail).
  // Es "mandar y olvidar": no bloquea ni cambia nada de lo que ve la persona, y si falla (sin internet, o la base
  // todavía sin instalar) no pasa nada, porque el pedido igual sale por WhatsApp. No lleva sesión ni datos de cuenta.
  function pedidoInvitado(detalle, total) {
    if (!CONFIGURADO) return Promise.resolve(null);
    return fetch(BASE + "/rest/v1/rpc/registrar_pedido_invitado", {
      method: "POST", headers: cabeceras(), keepalive: true,
      body: JSON.stringify({ p_detalle: detalle, p_total: total })
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  // Cuántos sellos van por fila en la tarjeta para que las filas queden parejas (máx. 5 por fila):
  // 6 → 3+3, 8 → 4+4, 9 → 3+3+3, 10 → 5+5. Si no hay forma exacta (7, 11, 13…) se reparten lo más parejo posible
  // y la última fila queda más corta, centrada.
  function columnasTarjeta(n) {
    n = Math.max(1, Math.floor(n) || 1);
    if (n <= 5) return n;
    var filasMin = Math.ceil(n / 5);
    for (var c = 5; c >= 3; c--) {
      if (n % c === 0 && n / c <= filasMin + 1) return c;
    }
    return Math.ceil(n / filasMin);
  }

  /* ------------------------------ Autenticación ------------------------------ */
  function destino(ruta) { return location.origin + (ruta || "/mi-tarjeta/"); }

  // Crea la cuenta. Con la confirmación de email activada no hay sesión hasta que el cliente toca el link del mail.
  function registrar(d) {
    return fetch(BASE + "/auth/v1/signup?redirect_to=" + encodeURIComponent(destino()), {
      method: "POST", headers: cabeceras(),
      body: JSON.stringify({
        email: d.email, password: d.clave,
        data: { nombre: d.nombre, whatsapp: d.whatsapp, acepto_privacidad: true }
      })
    }).then(function (r) { return r.ok ? r.json() : errorDe(r); })
      .then(function (res) {
        if (res && res.access_token) { guardarSesion(res, null); return { sesion: true }; }
        return { sesion: false };
      });
  }

  function entrar(email, clave) {
    return pedirToken({ email: email, password: clave }, "password")
      .then(function (r) { return r.ok ? r.json() : errorDe(r); })
      .then(function (res) { guardarSesion(res, null); return true; });
  }

  function reenviarConfirmacion(email) {
    return fetch(BASE + "/auth/v1/resend?redirect_to=" + encodeURIComponent(destino()), {
      method: "POST", headers: cabeceras(), body: JSON.stringify({ type: "signup", email: email })
    }).then(function (r) { return r.ok ? true : errorDe(r); });
  }

  function recuperarClave(email) {
    return fetch(BASE + "/auth/v1/recover?redirect_to=" + encodeURIComponent(destino()), {
      method: "POST", headers: cabeceras(), body: JSON.stringify({ email: email })
    }).then(function (r) { return r.ok ? true : errorDe(r); });
  }

  function cambiarClave(clave) {
    return pedir("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password: clave }) }).then(function () { return true; });
  }

  // Dirección a la que hay que mandar al cliente para entrar con Google.
  function urlGoogle() {
    return BASE + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(destino());
  }

  function salir() {
    var token = sesion && sesion.access_token;
    if (token) fetch(BASE + "/auth/v1/logout", { method: "POST", headers: cabeceras(token) }).catch(function () { /* da igual */ });
    borrarSesion();
  }

  // Cuando el cliente vuelve de Google o del link de un mail, Supabase deja los datos en la dirección (#access_token=...).
  // Esto los guarda como sesión y limpia la dirección. Devuelve { tipo } o { error }; null si no había nada.
  function procesarRetorno() {
    var hash = (location.hash || "").replace(/^#/, "");
    var query = (location.search || "").replace(/^\?/, "");
    var h = new URLSearchParams(hash), q = new URLSearchParams(query);
    var error = h.get("error_description") || q.get("error_description") || h.get("error") || q.get("error");
    var token = h.get("access_token"), refresh = h.get("refresh_token");
    if (!error && !(token && refresh)) return Promise.resolve(null);

    try { history.replaceState(null, "", location.pathname); } catch (e) { /* nada */ }
    if (error) return Promise.resolve({ error: error, codigo: h.get("error_code") || q.get("error_code") || "" });

    var tipo = h.get("type") || "";
    var expiraEn = Number(h.get("expires_in")) || 3600;
    guardarSesion({ access_token: token, refresh_token: refresh, expires_in: expiraEn }, null);
    // El token no trae el email a mano: se le pregunta a Supabase quién es.
    return fetch(BASE + "/auth/v1/user", { headers: cabeceras(token) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (u) {
        if (!u || !u.id) { borrarSesion(); return { error: "No pudimos verificar tu ingreso. Probá de nuevo." }; }
        guardarSesion({ access_token: token, refresh_token: refresh, expires_in: expiraEn, user: u }, null);
        return { tipo: tipo };
      })
      .catch(function () { borrarSesion(); return { error: "No pudimos conectar. Probá de nuevo." }; });
  }

  window.BMD_CUENTA = {
    configurado: CONFIGURADO,
    sesion: function () { return sesion ? { email: sesion.email, id: sesion.id } : null; },
    api: api, obtener: obtener, rpc: rpc, insertar: insertar, obtenerPublico: obtenerPublico, pedidoInvitado: pedidoInvitado, columnas: columnasTarjeta,
    registrar: registrar, entrar: entrar, salir: salir, reenviarConfirmacion: reenviarConfirmacion,
    recuperarClave: recuperarClave, cambiarClave: cambiarClave, urlGoogle: urlGoogle,
    procesarRetorno: procesarRetorno
  };
})();
