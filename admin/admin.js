/* ==========================================================================
   Panel de administración — Bake My Day
   --------------------------------------------------------------------------
   - Ingreso con email y contraseña (Supabase Auth).
   - Solo pueden modificar los emails que estén en la tabla "admins": lo decide la
     base de datos (Row Level Security), no este archivo. Acá solo se usa la clave
     pública (anon). La clave "service_role" NUNCA va en el navegador.
   - Sin librerías: usa directamente la API de Supabase con fetch.
   ========================================================================== */
(function () {
  "use strict";

  // (SUPABASE_CONFIG viene de supabase-config.js; con "const" no cuelga de window, por eso el typeof.)
  var S = (typeof SUPABASE_CONFIG !== "undefined" ? SUPABASE_CONFIG : null) || {};
  var BASE = String(S.url || "").replace(/\/+$/, "");
  var KEY = S.anonKey || "";
  var LS_SESION = "bmd.admin.sesion";
  var sesion = null;           // { access_token, refresh_token, expires_at, email }
  var ajustes = null;          // { pedidos_abiertos, mensaje_cerrado, actualizado_en, actualizado_por }

  function $(id) { return document.getElementById(id); }
  var VISTAS = ["vista-cargando", "vista-sin-config", "vista-login", "vista-sin-permiso", "vista-panel"];
  function mostrar(id) { VISTAS.forEach(function (v) { $(v).hidden = v !== id; }); }

  /* ------------------------------ Sesión ------------------------------ */
  function leerSesion() {
    try { var s = JSON.parse(localStorage.getItem(LS_SESION) || "null"); return s && s.refresh_token ? s : null; }
    catch (e) { return null; }
  }
  function guardarSesion(d, emailPrevio) {
    sesion = {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: Date.now() + Math.max(30, (d.expires_in || 3600) - 60) * 1000,
      email: (d.user && d.user.email) || emailPrevio || ""
    };
    try { localStorage.setItem(LS_SESION, JSON.stringify(sesion)); } catch (e) { /* modo privado */ }
  }
  function borrarSesion() {
    sesion = null;
    try { localStorage.removeItem(LS_SESION); } catch (e) { /* nada */ }
  }

  /* ------------------------------ Llamadas a Supabase ------------------------------ */
  function cabeceras(token, extra) {
    var h = { apikey: KEY, "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  function pedirToken(cuerpo, tipo) {
    return fetch(BASE + "/auth/v1/token?grant_type=" + tipo, { method: "POST", headers: cabeceras(), body: JSON.stringify(cuerpo) });
  }

  function renovar() {
    if (!sesion) return Promise.resolve(false);
    return pedirToken({ refresh_token: sesion.refresh_token }, "refresh_token")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (!d || !d.access_token) return false; guardarSesion(d, sesion.email); return true; })
      .catch(function () { return false; });
  }

  // Llamada con la sesión del usuario; si el token venció lo renueva, y si no se puede, vuelve al login.
  function sesionVencida() {
    borrarSesion();
    ajustes = null;
    estado("");
    $("error-login").textContent = "Tu sesión venció. Ingresá de nuevo.";
    mostrar("vista-login");
    throw new Error("sesion");
  }

  function api(ruta, opciones, esReintento) {
    var vigente = sesion && sesion.expires_at > Date.now();
    return (vigente ? Promise.resolve(true) : renovar()).then(function (ok) {
      if (!ok) return sesionVencida();
      return fetch(BASE + ruta, Object.assign({}, opciones, { headers: cabeceras(sesion.access_token, (opciones || {}).headers) }));
    }).then(function (r) {
      if (r.status !== 401) return r;
      // El servidor rechazó el token: se intenta renovar la sesión una sola vez y se repite el pedido.
      if (esReintento) return sesionVencida();
      return renovar().then(function (ok) { return ok ? api(ruta, opciones, true) : sesionVencida(); });
    });
  }

  /* ------------------------------ Pantallas ------------------------------ */
  function textoFecha(iso) {
    try { return new Date(iso).toLocaleString("es-AR", { timeZone: "America/Argentina/Cordoba", dateStyle: "short", timeStyle: "short" }); }
    catch (e) { return ""; }
  }

  function pintarAjustes() {
    var abierto = ajustes.pedidos_abiertos;
    var sw = $("interruptor");
    sw.setAttribute("aria-checked", String(abierto));
    $("interruptor-texto").textContent = abierto ? "Pedidos abiertos" : "Pedidos cerrados";
    $("interruptor-detalle").textContent = abierto ? "Los clientes pueden pedir." : "Los clientes ven el aviso y no pueden pedir.";
    var area = $("mensaje");
    if (document.activeElement !== area) area.value = ajustes.mensaje_cerrado || "";
    $("contador").textContent = String(area.value.length);
    $("ultima").textContent = ajustes.actualizado_en
      ? "Última modificación: " + textoFecha(ajustes.actualizado_en) + (ajustes.actualizado_por ? " · " + ajustes.actualizado_por : "")
      : "";
    $("email-sesion").textContent = sesion ? sesion.email : "";
  }

  function estado(texto, malo) {
    var e = $("estado");
    e.textContent = texto || "";
    e.classList.toggle("malo", !!malo);
  }

  function cargarPanel() {
    mostrar("vista-cargando");
    return api("/rest/v1/rpc/es_admin", { method: "POST", body: "{}" })
      .then(function (r) { return r.ok ? r.json() : false; })
      .then(function (esAdmin) {
        if (esAdmin !== true) { $("email-sin-permiso").textContent = sesion.email; mostrar("vista-sin-permiso"); return null; }
        return api("/rest/v1/ajustes?select=pedidos_abiertos,mensaje_cerrado,actualizado_en,actualizado_por&id=eq.1", { method: "GET" })
          .then(function (r) { if (!r.ok) throw new Error("lectura"); return r.json(); })
          .then(function (filas) {
            if (!filas.length) throw new Error("vacia");
            ajustes = filas[0];
            estado("");
            pintarAjustes();
            mostrar("vista-panel");
          });
      })
      .catch(function (e) {
        if (e && e.message === "sesion") return;
        mostrar("vista-login");
        $("error-login").textContent = "No pudimos cargar el panel. Revisá tu conexión e intentá de nuevo.";
      });
  }

  // Guarda cambios en la fila única de ajustes. Devuelve una promesa con la fila nueva.
  function guardar(cambios) {
    return api("/rest/v1/ajustes?id=eq.1", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(cambios)
    }).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      return r.json();
    }).then(function (filas) {
      // Si la base rechaza el cambio por permisos, no da error: devuelve 0 filas.
      if (!filas.length) throw new Error("permiso");
      ajustes = filas[0];
      pintarAjustes();
      return ajustes;
    });
  }

  function errorGuardado(e) {
    if (e && e.message === "sesion") return;
    estado(e && e.message === "permiso"
      ? "No se guardó: tu cuenta no tiene permiso para modificar."
      : "No se pudo guardar. Revisá tu conexión e intentá de nuevo.", true);
  }

  /* ------------------------------ Eventos ------------------------------ */
  $("form-login").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = $("email").value.trim().toLowerCase(), clave = $("clave").value;
    var err = $("error-login"), btn = $("btn-login");
    err.textContent = "";
    if (!email || !clave) { err.textContent = "Escribí tu email y tu contraseña."; return; }
    btn.disabled = true; btn.textContent = "Entrando…";
    pedirToken({ email: email, password: clave }, "password")
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (!res.ok || !res.d.access_token) { err.textContent = "Email o contraseña incorrectos."; return; }
        guardarSesion(res.d, email);
        $("clave").value = "";
        return cargarPanel();
      })
      .catch(function () { err.textContent = "No pudimos conectar. Revisá tu conexión e intentá de nuevo."; })
      .then(function () { btn.disabled = false; btn.textContent = "Entrar"; });
  });

  $("interruptor").addEventListener("click", function () {
    var sw = $("interruptor");
    if (sw.disabled || !ajustes) return;
    var nuevo = !ajustes.pedidos_abiertos;
    if (!nuevo && !window.confirm("¿Cerrar los pedidos? Los clientes no van a poder pedir hasta que los vuelvas a abrir.")) return;
    sw.disabled = true;
    estado("Guardando…");
    guardar({ pedidos_abiertos: nuevo })
      .then(function () { estado(nuevo ? "Listo: los pedidos están ABIERTOS." : "Listo: los pedidos están CERRADOS."); })
      .catch(errorGuardado)
      .then(function () { sw.disabled = false; });
  });

  $("mensaje").addEventListener("input", function () { $("contador").textContent = String($("mensaje").value.length); });

  $("btn-mensaje").addEventListener("click", function () {
    var texto = $("mensaje").value.replace(/\s+/g, " ").trim();
    var btn = $("btn-mensaje");
    if (!texto) { estado("El mensaje no puede estar vacío.", true); return; }
    btn.disabled = true;
    estado("Guardando…");
    guardar({ mensaje_cerrado: texto })
      .then(function () { $("mensaje").value = ajustes.mensaje_cerrado; $("contador").textContent = String($("mensaje").value.length); estado("Mensaje guardado."); })
      .catch(errorGuardado)
      .then(function () { btn.disabled = false; });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-accion="salir"]'), function (b) {
    b.addEventListener("click", function () {
      var token = sesion && sesion.access_token;
      if (token) fetch(BASE + "/auth/v1/logout", { method: "POST", headers: cabeceras(token) }).catch(function () { /* da igual */ });
      borrarSesion();
      ajustes = null;
      $("error-login").textContent = "";
      mostrar("vista-login");
    });
  });

  /* ------------------------------ Inicio ------------------------------ */
  // https siempre; http solo para pruebas en la propia computadora (localhost).
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))\S*$/.test(S.url || "") || !KEY) {
    mostrar("vista-sin-config");
  } else {
    sesion = leerSesion();
    if (sesion) cargarPanel(); else mostrar("vista-login");
  }
})();
