/* ==========================================================================
   Panel de administración — Bake My Day
   --------------------------------------------------------------------------
   - Ingreso con email y contraseña (Supabase Auth).
   - Solo pueden modificar los emails que estén en la tabla "admins": lo decide la
     base de datos (Row Level Security y funciones que comprueban es_admin()), no
     este archivo. Acá solo se usa la clave pública (anon). La clave "service_role"
     NUNCA va en el navegador.
   - Secciones: Pedidos pendientes (Entregado / Cancelar), Clientes (buscar y sumar o
     restar sellos), Premios (Canjeado) y Ajustes (abrir/cerrar pedidos, mensaje y
     configuración de la tarjeta de sellos).
   - Todo lo que viene de la base se dibuja con textContent (nunca con innerHTML),
     así que un nombre o un pedido con símbolos raros no puede romper la pantalla.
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
  var ajustes = null;          // { pedidos_abiertos, mensaje_cerrado, aviso_activo, aviso_texto, actualizado_en, actualizado_por }
  var sinCierre = false;       // true si la base todavía no tiene el cierre programado (falta correr supabase/cierre-programado.sql)
  var sinAviso = false;        // true si la base todavía no tiene las columnas del aviso (falta correr supabase/aviso-pagina.sql)
  var sinOcultos = false;      // true si la base todavía no tiene la columna productos_ocultos (falta correr supabase/productos-ocultos.sql)
  var productosSucio = false;  // true si hay tildes cambiadas en "Productos de la página" que todavía no se guardaron
  var cfg = null;              // configuración de la tarjeta de sellos (tabla fidelidad_config)
  var sinFidelidad = false;    // true si todavía no se corrió supabase/fidelidad.sql
  var sinPagos = false;        // true si la base todavía no tiene el estado de pago (falta volver a correr fidelidad.sql)
  var pestana = "pedidos";
  var clienteActual = null;
  var ultimaCargaPedidos = 0;

  function $(id) { return document.getElementById(id); }
  var VISTAS = ["vista-cargando", "vista-sin-config", "vista-login", "vista-sin-permiso", "vista-panel"];
  function mostrar(id) { VISTAS.forEach(function (v) { $(v).hidden = v !== id; }); }

  function el(tag, clase, texto) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function vaciar(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function pesos(n) { return "$ " + Number(n || 0).toLocaleString("es-AR"); }
  function plural(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }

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
    ajustes = null; cfg = null; clienteActual = null;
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

  // Igual que api(), pero si la base responde con error lo convierte en un Error con el mensaje de la base.
  function pedir(ruta, opciones) {
    return api(ruta, opciones).then(function (r) {
      if (r.ok) return r;
      return r.json().catch(function () { return null; }).then(function (d) {
        var e = new Error(d && d.message ? String(d.message) : "http " + r.status);
        e.codigo = d && d.code; e.http = r.status;
        throw e;
      });
    });
  }
  function obtener(ruta) { return pedir(ruta, { method: "GET" }).then(function (r) { return r.json(); }); }
  function rpc(nombre, args) {
    return pedir("/rest/v1/rpc/" + nombre, { method: "POST", body: JSON.stringify(args || {}) })
      .then(function (r) { return r.text(); })
      .then(function (t) { return t ? JSON.parse(t) : null; });
  }
  // PATCH que devuelve la fila nueva. Si la base rechaza el cambio por permisos, no da error: devuelve 0 filas.
  function modificar(ruta, cambios) {
    return pedir(ruta, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(cambios) })
      .then(function (r) { return r.json(); })
      .then(function (filas) {
        if (!filas.length) throw new Error("permiso");
        return filas[0];
      });
  }

  // Texto de error para mostrar. Los mensajes que escribió la base (en castellano) se muestran tal cual.
  function textoError(e) {
    if (!e || e.message === "sesion") return null;
    if (e.message === "permiso" || e.message === "sin permiso") return "Tu cuenta no tiene permiso para hacer esto.";
    if (e.codigo === "P0001" && e.message) return e.message.charAt(0).toUpperCase() + e.message.slice(1);
    return "No se pudo completar. Revisá tu conexión e intentá de nuevo.";
  }
  function faltaInstalar(e) {
    return !!e && (e.http === 404 || e.codigo === "PGRST205" || e.codigo === "42P01" || e.codigo === "PGRST202");
  }
  function msg(id, texto, malo) {
    var e = $(id);
    e.textContent = texto || "";
    e.classList.toggle("malo", !!malo);
  }
  function estado(texto, malo) { msg("estado", texto, malo); }
  function aviso(id, e) { var t = textoError(e); if (t) msg(id, t, true); }

  /* ------------------------------ Formato ------------------------------ */
  function textoFecha(iso) {
    try { return new Date(iso).toLocaleString("es-AR", { timeZone: "America/Argentina/Cordoba", dateStyle: "short", timeStyle: "short" }); }
    catch (e) { return ""; }
  }
  function nombreCliente(p) {
    if (!p) return "Cuenta eliminada";
    return p.nombre || p.email || "Cliente sin nombre";
  }
  // Deja un número argentino listo para wa.me (solo dígitos, con 54 9 adelante).
  // Acepta +54 387 5192554, 0387 15 5192554, 387 5192554, 5493875192554, etc. Devuelve "" si no parece un teléfono.
  function numeroWhatsApp(num) {
    var d = String(num || "").replace(/\D/g, "");
    if (d.length < 8) return "";
    if (d.indexOf("54") === 0 && d.length >= 12) {
      if (d.indexOf("549") !== 0) d = "549" + d.slice(2);   // +54 387… sin el 9 de celular: se agrega
      return d;
    }
    d = d.replace(/^0+/, "");                                  // 0387… → 387…
    if (d.length === 12) {                                     // 0387 15 5192554 → 387 5192554 (se saca el 15)
      for (var a = 2; a <= 4; a++) if (d.substr(a, 2) === "15") { d = d.slice(0, a) + d.slice(a + 2); break; }
    }
    if (d.length === 10) d = "549" + d;                        // número argentino sin código de país
    return d;
  }
  // ¿Es un celular/tablet? (táctil o con "Mobile" en el navegador)
  function esCelular() {
    var tactil = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return tactil || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }
  // Sin mensaje: wa.me. Con mensaje: en celulares wa.me (abre la app) y en computadoras WhatsApp Web, porque la app de
  // WhatsApp de Windows rompe los emojis de los mensajes precargados (se ven como "�"). Igual que en la página pública.
  function enlaceWhatsApp(num, texto) {
    var d = numeroWhatsApp(num);
    if (!d) return "";
    if (!texto) return "https://wa.me/" + d;
    var q = "text=" + encodeURIComponent(texto);
    return esCelular() ? "https://wa.me/" + d + "?" + q : "https://web.whatsapp.com/send?phone=" + d + "&" + q;
  }

  // Lee una línea "Clave: valor" del texto del pedido (el que arma la página al enviar).
  function campoDetalle(detalle, clave) {
    var m = new RegExp("^" + clave + ":[ \\t]*(.+)$", "mi").exec(detalle || "");
    return m ? m[1].trim() : "";
  }
  function pesosDe(texto) {
    var m = /\$\s*([\d.]+)/.exec(texto || "");
    var n = m ? parseInt(m[1].replace(/\./g, ""), 10) : NaN;
    return isNaN(n) ? null : n;
  }

  // Nombre completo que figura en el pedido: "Nombre" + "Apellido" (pedidos nuevos) o solo "Nombre" (pedidos viejos).
  function nombreDePedido(detalle) {
    return ((campoDetalle(detalle, "Nombre") || "") + " " + (campoDetalle(detalle, "Apellido") || "")).replace(/\s+/g, " ").trim();
  }

  // Dónde se puede retirar (para el mensaje de "pedido listo"). La primera es la que queda elegida al principio.
  // Para agregar o cambiar una dirección, se edita esta lista.
  function enlaceMapa(direccion) {
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(direccion + ", Córdoba, Argentina");
  }
  var RETIROS = [
    { id: "san-juan", direccion: "Bv. San Juan 550" },
    { id: "27-de-abril", direccion: "27 de Abril 359" }
  ];
  RETIROS.forEach(function (r) { r.mapa = enlaceMapa(r.direccion); });
  var LS_RETIRO = "bmd.admin.retiro";   // el último lugar elegido queda como el de siempre en los pedidos siguientes
  function retiroGuardado() {
    var id = ""; try { id = localStorage.getItem(LS_RETIRO) || ""; } catch (e) { /* nada */ }
    for (var i = 0; i < RETIROS.length; i++) if (RETIROS[i].id === id) return RETIROS[i];
    return RETIROS[0];
  }
  function esEnvio(detalle) { return /^env/i.test(campoDetalle(detalle || "", "Entrega")); }

  // Mensaje de "pedido listo" para mandarle al cliente por WhatsApp. Si es para retirar, "retiro" es el lugar elegido.
  function mensajeListo(p, retiro) {
    retiro = retiro || RETIROS[0];
    var d = p.detalle || "";
    // Pedidos nuevos: se saluda solo por el nombre. Pedidos viejos (un solo campo "nombre y apellido"): se usa completo,
    // porque no se sabe en qué orden lo escribió.
    var nombre = (campoDetalle(d, "Apellido") ? campoDetalle(d, "Nombre") : nombreDePedido(d) || (p.perfiles && p.perfiles.nombre) || "").replace(/\s+/g, " ").trim();
    var entrega = campoDetalle(d, "Entrega"), fecha = campoDetalle(d, "Fecha"), pago = campoDetalle(d, "Pago del saldo");
    var envio = /^env/i.test(entrega);
    var senia = pesosDe(campoDetalle(d, "Seña[^:\\n]*"));
    // Qué falta pagar depende de lo que se marcó en el panel: pagado completo = nada; señado = total menos la seña;
    // sin pago marcado = no se dice ningún monto (mejor no afirmar algo que puede no ser cierto).
    var pagoEstado = p.pago_estado || "sin_pago";
    var saldo = pagoEstado === "pagado" ? 0 : (pagoEstado === "senado" && senia !== null ? Math.max(0, p.total - senia) : null);

    var l = [];
    l.push("¡Hola" + (nombre ? " " + nombre : "") + "! 🎄");
    l.push("");
    l.push("Tu pedido *" + p.codigo + "* de *Bake My Day* ya está listo 🥳🍞");
    l.push("");
    if (envio) {
      l.push("🚚 " + entrega);
      l.push("Coordinamos el envío por acá, así te lo llevamos sin problema.");
    } else {
      l.push("Ya podés pasar a retirarlo 😊");
      l.push("📍 Retiro en " + retiro.direccion);
      l.push("🗺️ Cómo llegar: " + retiro.mapa);
    }
    if (fecha) l.push("🗓️ " + fecha);
    if (saldo === 0) {
      l.push("");
      l.push("✅ Tu pedido ya está abonado" + (envio ? ", solo queda el costo del envío" : ", no tenés que pagar nada al retirarlo") + ".");
    } else if (saldo !== null) {
      l.push("");
      l.push("💰 Te queda por abonar *" + pesos(saldo) + "*" + (pago ? " (" + pago.toLowerCase() + ")" : "") + (envio ? ", más el envío" : "") + ".");
    }
    l.push("");
    l.push("📸 Si subís una historia a Instagram etiquetándonos (@bakemyday.cba), en tu próxima compra tenés un *15% de descuento* 🎁 Avisanos por acá cuando la subas. Recordá tener tu cuenta pública para poder chequear que subiste la historia 🔓");
    l.push("");
    l.push("Cualquier duda, escribinos por acá. ¡Gracias por elegirnos! 💛");
    return l.join("\n");
  }
  function lineaContacto(p) {
    var partes = [];
    if (p && p.email) partes.push(p.email);
    if (p && p.whatsapp) partes.push(p.whatsapp);
    return partes.join(" · ");
  }
  function compraMinima() { return cfg ? cfg.compra_minima : 0; }
  function cantidadSellos() { return cfg ? cfg.cantidad_sellos : 10; }

  function avisoSinFidelidad(contenedor) {
    vaciar(contenedor);
    contenedor.appendChild(el("p", "vacio", "Falta instalar la tarjeta de sellos en Supabase: corré el archivo supabase/fidelidad.sql en el SQL Editor (los pasos están en SUPABASE.md)."));
  }

  /* ------------------------------ Pestañas ------------------------------ */
  var NOMBRES_TAB = ["pedidos", "clientes", "premios", "ajustes"];

  function irA(nombre) {
    pestana = nombre;
    NOMBRES_TAB.forEach(function (n) {
      var activa = n === nombre;
      var b = $("tab-" + n);
      b.setAttribute("aria-selected", String(activa));
      b.tabIndex = activa ? 0 : -1;
      $("seccion-" + n).hidden = !activa;
    });
    if (nombre === "pedidos") cargarPedidos();
    if (nombre === "premios") cargarPremios();
    if (nombre === "ajustes" && !sinFidelidad) cargarPromos();
    if (nombre === "clientes") {
      if (sinFidelidad) avisoSinFidelidad($("lista-clientes"));
      else if (!clienteActual) buscarClientes();      // muestra la lista (o el resultado de la búsqueda)
    }
  }

  function globo(id, n) {
    var g = $(id);
    g.textContent = n > 99 ? "99+" : String(n);
    g.hidden = !n;
  }

  /* ------------------------------ Pedidos pendientes ------------------------------ */
  function textoAyudaPedidos() {
    $("ayuda-pedidos").textContent = cfg
      ? "Cuando marcás un pedido como señado o pagado, si el total llega a " + pesos(cfg.compra_minima) + " el cliente suma 1 sello (una sola vez por pedido). Revisá el detalle y el total antes de confirmar."
      : "";
  }

  function cargarPedidos() {
    var lista = $("lista-pedidos");
    if (sinFidelidad) { avisoSinFidelidad(lista); globo("globo-pedidos", 0); return Promise.resolve(); }
    msg("estado-pedidos", "");
    textoAyudaPedidos();
    var base = "/rest/v1/pedidos?select=id,codigo,detalle,total,creado_en,cliente_id,";
    var resto = "perfiles(nombre,email,whatsapp)&estado=eq.pendiente&order=creado_en.asc&limit=100";
    // Si la base todavía no tiene el estado de pago, se pide sin esas columnas y el panel sigue andando (sin los botones de pago).
    return obtener(base + "pago_estado,sello_otorgado," + resto)
      .then(function (filas) { sinPagos = false; return filas; }, function (e) {
        if (e && e.http === 400 && /pago_estado|sello_otorgado/.test(e.message || "")) {
          sinPagos = true;
          return obtener(base + resto);
        }
        throw e;
      })
      .then(function (filas) {
        ultimaCargaPedidos = Date.now();
        globo("globo-pedidos", filas.length);
        vaciar(lista);
        if (!filas.length) { lista.appendChild(el("p", "vacio", "No hay pedidos pendientes.")); return; }
        filas.forEach(function (p) { lista.appendChild(tarjetaPedido(p)); });
      })
      .catch(function (e) {
        if (faltaInstalar(e)) { sinFidelidad = true; avisoSinFidelidad(lista); return; }
        aviso("estado-pedidos", e);
      });
  }

  function tarjetaPedido(p) {
    var c = el("article", "item");
    var cab = el("div", "item-cab");
    cab.appendChild(el("span", "item-cod", p.codigo));
    cab.appendChild(el("span", "item-fecha", textoFecha(p.creado_en)));
    c.appendChild(cab);

    // Con cuenta: nombre y contacto de la cuenta. Sin cuenta: lo que la persona escribió en el pedido.
    var contactoPed = p.perfiles || { email: "", whatsapp: campoDetalle(p.detalle, "Teléfono") };
    c.appendChild(el("p", "item-cliente", p.perfiles ? nombreCliente(p.perfiles) : (nombreDePedido(p.detalle) || "Cliente sin cuenta")));
    if (contactoPed.email || contactoPed.whatsapp) {
      var contacto = el("p", "item-dato");
      if (contactoPed.email) contacto.appendChild(document.createTextNode(contactoPed.email));
      if (contactoPed.whatsapp) {
        if (contactoPed.email) contacto.appendChild(document.createTextNode(" · "));
        var url = enlaceWhatsApp(contactoPed.whatsapp);
        if (url) {
          var a = el("a", "", contactoPed.whatsapp);
          a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
          contacto.appendChild(a);
        } else {
          contacto.appendChild(document.createTextNode(contactoPed.whatsapp));
        }
      }
      c.appendChild(contacto);
    }
    c.appendChild(el("pre", "item-detalle", p.detalle));
    c.appendChild(el("p", "item-total", "Total: " + pesos(p.total)));

    var pagoEstado = sinPagos ? "sin_pago" : (p.pago_estado || "sin_pago");
    var yaSello = !!p.sello_otorgado;
    var suma = !!p.cliente_id && !yaSello && p.total >= compraMinima();
    c.appendChild(el("p", "item-nota " + (suma || (yaSello && !!p.cliente_id) ? "si" : "no"),
      !p.cliente_id ? "Sin cuenta: no suma sello."
        : yaSello ? "✓ A este pedido ya se le sumó su sello."
        : suma ? (sinPagos ? "Suma 1 sello al entregarlo." : "Suma 1 sello cuando lo marques como señado o pagado (o al entregarlo).")
        : "No llega al mínimo de " + pesos(compraMinima()) + ": no suma sello."));

    var botonesPago = [];
    if (!sinPagos) {
      var ETIQUETA_PAGO = { sin_pago: "Sin pago registrado todavía", senado: "💵 Seña recibida", pagado: "✅ Pagado completo" };
      var caja = el("div", "pago-caja");
      caja.appendChild(el("p", "pago-estado pago-" + pagoEstado, ETIQUETA_PAGO[pagoEstado] || ETIQUETA_PAGO.sin_pago));
      if (pagoEstado !== "pagado") {
        var fila = el("div", "botones-par" + (pagoEstado === "sin_pago" ? "" : " uno"));
        if (pagoEstado === "sin_pago") {
          var bSen = el("button", "btn btn-claro", "💵 Señado"); bSen.type = "button";
          bSen.addEventListener("click", function () { marcarPago("senado"); });
          fila.appendChild(bSen); botonesPago.push(bSen);
        }
        var bPag = el("button", "btn btn-claro", "✅ Pagado completo"); bPag.type = "button";
        bPag.addEventListener("click", function () { marcarPago("pagado"); });
        fila.appendChild(bPag); botonesPago.push(bPag);
        caja.appendChild(fila);
      }
      c.appendChild(caja);
    }

    // "Pedido listo": abre WhatsApp con el cliente y un mensaje armado para avisarle que ya puede retirarlo / que lo coordinamos.
    var tel = campoDetalle(p.detalle, "Teléfono") || (p.perfiles && p.perfiles.whatsapp) || "";
    // Si es para retirar, se elige en qué dirección; el link de WhatsApp se arma con la dirección elegida.
    var selRetiro = null;
    function retiroElegido() {
      if (!selRetiro) return null;
      for (var i = 0; i < RETIROS.length; i++) if (RETIROS[i].id === selRetiro.value) return RETIROS[i];
      return RETIROS[0];
    }
    if (!esEnvio(p.detalle)) {
      var cajaRetiro = el("div", "retiro-caja");
      var labRetiro = el("label", "", "Retira en:");
      labRetiro.htmlFor = "retiro-" + p.id;
      selRetiro = el("select"); selRetiro.id = "retiro-" + p.id;
      RETIROS.forEach(function (r) { var o = el("option", "", r.direccion); o.value = r.id; selRetiro.appendChild(o); });
      selRetiro.value = retiroGuardado().id;
      cajaRetiro.appendChild(labRetiro); cajaRetiro.appendChild(selRetiro);
      c.appendChild(cajaRetiro);
    }
    var urlListo = enlaceWhatsApp(tel, mensajeListo(p, retiroElegido()));
    var claveAviso = "bmd.admin.listo." + p.codigo, yaAvisado = false;
    try { yaAvisado = !!localStorage.getItem(claveAviso); } catch (e) { /* nada */ }
    if (urlListo) {
      var bListo = el("a", "btn btn-wa", yaAvisado ? "✓ Avisado · avisar de nuevo" : "📲 Pedido listo · avisar por WhatsApp");
      bListo.href = urlListo; bListo.target = "_blank"; bListo.rel = "noopener noreferrer";
      if (selRetiro) selRetiro.addEventListener("change", function () {
        try { localStorage.setItem(LS_RETIRO, selRetiro.value); } catch (e) { /* nada */ }
        bListo.href = enlaceWhatsApp(tel, mensajeListo(p, retiroElegido()));
      });
      bListo.addEventListener("click", function () {
        try { localStorage.setItem(claveAviso, String(Date.now())); } catch (e) { /* nada */ }
        bListo.textContent = "✓ Avisado · avisar de nuevo";
      });
      c.appendChild(bListo);
    } else {
      c.appendChild(el("p", "item-nota no", "No hay un WhatsApp válido para avisarle que el pedido está listo."));
    }

    var botones = el("div", "botones-par");
    var bEnt = el("button", "btn btn-verde", "Entregado"); bEnt.type = "button";
    var bCan = el("button", "btn btn-claro", "Cancelar pedido"); bCan.type = "button";
    botones.appendChild(bCan); botones.appendChild(bEnt);
    c.appendChild(botones);
    var m = el("p", "item-msg"); m.setAttribute("role", "status");
    c.appendChild(m);

    function bloquear(si) { bEnt.disabled = si; bCan.disabled = si; botonesPago.forEach(function (b) { b.disabled = si; }); }

    // Texto sobre lo que pasó con el sello, según lo que devolvió la base.
    function fraseSello(res) {
      var t = res && res.tarjeta, r = res && res.resultado;
      if (r === "sello_sumado" && t) {
        var f = "Sello sumado a " + nombreCliente(p.perfiles) + (t.tarjeta_completada
          ? ": completó la tarjeta y arrancó una nueva."
          : " (" + t.sellos + " de " + cantidadSellos() + ").");
        if (t.premios_nuevos && t.premios_nuevos.length) f += " ¡Ganó un premio! Lo ves en la pestaña Premios.";
        return f;
      }
      if (r === "sello_ya_sumado") return "El sello ya se había sumado antes: no se repite.";
      if (r === "compra_menor_al_minimo") return "No llegó al mínimo: sin sello.";
      return "Sin cuenta: sin sello.";
    }

    function marcarPago(nuevo) {
      var cuando = nuevo === "senado" ? "señado" : "pagado completo";
      var texto = "¿Marcar " + p.codigo + " como " + cuando + "?" +
        (suma ? "\nSe le suma 1 sello a " + nombreCliente(p.perfiles) + "." : yaSello ? "" : "\nNo suma sello.");
      if (!window.confirm(texto)) return;
      bloquear(true); m.className = "item-msg"; m.textContent = "Guardando…";
      rpc("marcar_pago", { p_pedido: p.id, p_estado: nuevo }).then(function (res) {
        var frase = p.codigo + " marcado como " + cuando + ". " + fraseSello(res);
        msg("estado-pedidos", frase);
        cargarPedidos().then(function () { msg("estado-pedidos", frase); });
        cargarPremios();
      }).catch(function (e) {
        var t2 = faltaInstalar(e)
          ? "Falta actualizar la base de datos: volvé a correr supabase/fidelidad.sql en Supabase (pasos en SUPABASE.md)."
          : textoError(e);
        if (!t2) return;
        m.className = "item-msg malo"; m.textContent = t2; bloquear(false);
      });
    }

    bEnt.addEventListener("click", function () {
      var texto = "¿Marcar " + p.codigo + " como entregado?" +
        (suma ? "\nSe le suma 1 sello a " + nombreCliente(p.perfiles) + "." : yaSello ? "\nSu sello ya se sumó antes." : "\nNo suma sello.") +
        (!sinPagos && pagoEstado === "sin_pago" ? "\n\nOJO: este pedido no figura como señado ni pagado." : "");
      if (!window.confirm(texto)) return;
      bloquear(true); m.className = "item-msg"; m.textContent = "Guardando…";
      rpc("entregar_pedido", { p_pedido: p.id }).then(function (res) {
        var frase = p.codigo + " entregado. " + fraseSello(res);
        if (c.parentNode) c.parentNode.removeChild(c);
        msg("estado-pedidos", frase);
        cargarPedidos().then(function () { msg("estado-pedidos", frase); });
        cargarPremios();
      }).catch(function (e) {
        var t2 = textoError(e); if (!t2) return;
        m.className = "item-msg malo"; m.textContent = t2; bloquear(false);
      });
    });

    bCan.addEventListener("click", function () {
      var texto = "¿Cancelar el pedido " + p.codigo + "? No suma sello y sale de la lista." +
        (yaSello ? "\n\nOJO: a este pedido ya se le sumó 1 sello. Si corresponde, restalo desde Clientes." : "");
      if (!window.confirm(texto)) return;
      bloquear(true); m.className = "item-msg"; m.textContent = "Guardando…";
      rpc("cancelar_pedido", { p_pedido: p.id }).then(function () {
        if (c.parentNode) c.parentNode.removeChild(c);
        cargarPedidos().then(function () { msg("estado-pedidos", p.codigo + " cancelado."); });
      }).catch(function (e) {
        var t2 = textoError(e); if (!t2) return;
        m.className = "item-msg malo"; m.textContent = t2; bloquear(false);
      });
    });
    return c;
  }

  /* ------------------------------ Premios ------------------------------ */
  function cargarPremios() {
    var lista = $("lista-premios"), canj = $("lista-canjeados");
    if (sinFidelidad) { avisoSinFidelidad(lista); globo("globo-premios", 0); return Promise.resolve(); }
    msg("estado-premios", "");
    return Promise.all([
      obtener("/rest/v1/premios?select=id,codigo,sello,premio,creado_en,cliente_id,perfiles(nombre,email,whatsapp)&estado=eq.disponible&order=creado_en.asc&limit=100"),
      obtener("/rest/v1/premios?select=codigo,premio,canjeado_en,canjeado_por,perfiles(nombre,email)&estado=eq.canjeado&order=canjeado_en.desc&limit=10")
    ]).then(function (res) {
      globo("globo-premios", res[0].length);
      vaciar(lista);
      if (!res[0].length) lista.appendChild(el("p", "vacio", "No hay premios esperando ser canjeados."));
      res[0].forEach(function (pr) { lista.appendChild(tarjetaPremio(pr, true, cargarPremios)); });
      vaciar(canj);
      if (!res[1].length) canj.appendChild(el("li", "", "Todavía no se canjeó ninguno."));
      res[1].forEach(function (pr) {
        canj.appendChild(el("li", "", pr.codigo + " · " + pr.premio + " · " + nombreCliente(pr.perfiles) + " · " + textoFecha(pr.canjeado_en) + (/^pedido /.test(pr.canjeado_por || "") ? " · en el " + pr.canjeado_por : "")));
      });
    }).catch(function (e) {
      if (faltaInstalar(e)) { sinFidelidad = true; avisoSinFidelidad(lista); return; }
      aviso("estado-premios", e);
    });
  }

  // Tarjeta de un premio. conCliente: muestra a quién pertenece. despues: qué recargar tras canjear.
  function tarjetaPremio(pr, conCliente, despues) {
    var c = el("article", "item");
    var cab = el("div", "item-cab");
    cab.appendChild(el("span", "item-cod", pr.codigo));
    cab.appendChild(el("span", "item-fecha", textoFecha(pr.creado_en)));
    c.appendChild(cab);
    c.appendChild(el("p", "item-premio", pr.premio));
    c.appendChild(el("p", "item-dato", "Ganado en el sello " + pr.sello));
    if (conCliente) {
      c.appendChild(el("p", "item-cliente", nombreCliente(pr.perfiles)));
      var datos = lineaContacto(pr.perfiles);
      if (datos) c.appendChild(el("p", "item-dato", datos));
    }
    if (pr.estado === "canjeado") {
      c.appendChild(el("p", "item-nota no", "Canjeado" + (pr.canjeado_en ? " el " + textoFecha(pr.canjeado_en) : "") + "."));
      return c;
    }
    var b = el("button", "btn btn-verde btn-chico", "Canjeado"); b.type = "button";
    var m = el("p", "item-msg"); m.setAttribute("role", "status");
    c.appendChild(b); c.appendChild(m);
    b.addEventListener("click", function () {
      if (!window.confirm("¿Marcar " + pr.codigo + " (" + pr.premio + ") como canjeado?")) return;
      b.disabled = true; m.className = "item-msg"; m.textContent = "Guardando…";
      rpc("canjear_premio", { p_premio: pr.id }).then(function () { despues(); })
        .catch(function (e) {
          var t = textoError(e); if (!t) return;
          m.className = "item-msg malo"; m.textContent = t; b.disabled = false;
        });
    });
    return c;
  }

  /* ------------------------------ Clientes ------------------------------ */
  var buscarTimer = null, buscarNro = 0;
  var LIMITE_CLIENTES = 100;      // el mismo número que el límite de buscar_clientes en el SQL
  var avisoLista = "";            // mensaje que se muestra arriba de la lista una vez (por ejemplo, "Se borró la cuenta…")

  function buscarClientes() {
    var q = $("buscar").value.trim();
    var lista = $("lista-clientes");
    var nro = ++buscarNro;
    if (sinFidelidad) { avisoSinFidelidad(lista); return; }
    if (q.length === 1) { vaciar(lista); msg("estado-clientes", "Escribí al menos 2 letras o números."); return; }
    // Sin texto: se muestran todos los clientes (los más recientes primero).
    msg("estado-clientes", q ? "Buscando…" : "Cargando clientes…");
    rpc("buscar_clientes", { p_texto: q }).then(function (filas) {
      if (nro !== buscarNro) return;      // llegó tarde: ya hay una búsqueda más nueva
      vaciar(lista);
      var previo = avisoLista ? avisoLista + " " : "";
      avisoLista = "";
      if (!filas.length) {
        msg("estado-clientes", previo.trim());
        lista.appendChild(el("p", "vacio", q ? "No encontramos clientes con ese dato." : "Todavía no hay clientes con cuenta."));
        return;
      }
      msg("estado-clientes", previo + (q ? "" :
        plural(filas.length, "cliente", "clientes") + (filas.length >= LIMITE_CLIENTES ? " (los más recientes: usá el buscador para encontrar a otro)" : "")));
      filas.forEach(function (cl) { lista.appendChild(tarjetaCliente(cl)); });
    }).catch(function (e) {
      if (nro !== buscarNro) return;
      if (faltaInstalar(e)) { sinFidelidad = true; avisoSinFidelidad(lista); return; }
      aviso("estado-clientes", e);
    });
  }

  function tarjetaCliente(cl) {
    var b = el("button", "item item-cliente-btn"); b.type = "button";
    b.appendChild(el("span", "item-cliente", nombreCliente(cl)));
    b.appendChild(el("span", "item-dato", lineaContacto(cl))).style.display = "block";
    var resumen = "Sellos " + cl.sellos + " de " + cantidadSellos() +
      (cl.premios_disponibles > 0 ? " · " + plural(Number(cl.premios_disponibles), "premio disponible", "premios disponibles") : "");
    var r = el("span", "item-resumen", resumen); r.style.display = "block";
    b.appendChild(r);
    b.addEventListener("click", function () { abrirCliente({ id: cl.id, nombre: cl.nombre, email: cl.email, whatsapp: cl.whatsapp }); });
    return b;
  }

  function abrirCliente(cl) {
    clienteActual = cl;
    $("clientes-busqueda").hidden = true;
    $("cliente-detalle").hidden = false;
    $("det-nombre").textContent = nombreCliente(cl);
    $("det-datos").textContent = lineaContacto(cl);
    $("det-nota").value = "";
    msg("estado-detalle", "");
    msg("estado-borrar", "");
    cargarDetalle();
    window.scrollTo(0, 0);
  }

  function cerrarCliente() {
    clienteActual = null;
    $("cliente-detalle").hidden = true;
    $("clientes-busqueda").hidden = false;
    buscarClientes();      // refresca los números de la lista
  }

  function cargarDetalle() {
    var cl = clienteActual; if (!cl) return Promise.resolve();
    var id = encodeURIComponent(cl.id);
    return Promise.all([
      obtener("/rest/v1/tarjetas?select=numero,sellos&cliente_id=eq." + id + "&completa=eq.false"),
      obtener("/rest/v1/tarjetas?select=numero&cliente_id=eq." + id + "&completa=eq.true"),
      obtener("/rest/v1/premios?select=id,codigo,sello,premio,estado,creado_en,canjeado_en&cliente_id=eq." + id + "&order=creado_en.desc&limit=30"),
      obtener("/rest/v1/movimientos_sellos?select=delta,motivo,nota,admin_email,creado_en&cliente_id=eq." + id + "&order=creado_en.desc&limit=15")
    ]).then(function (res) {
      if (clienteActual !== cl) return;
      var t = res[0][0] || null, sellos = t ? t.sellos : 0;
      pintarSellosMini(sellos);
      $("det-cuenta").textContent = "Sellos: " + sellos + " de " + cantidadSellos() +
        (t ? " · Tarjeta Nº " + t.numero : " · todavía no tiene tarjeta (se crea con el primer sello)") +
        " · Tarjetas completas: " + res[1].length;

      var lp = $("det-premios"); vaciar(lp);
      if (!res[2].length) lp.appendChild(el("p", "vacio", "Todavía no ganó premios."));
      res[2].forEach(function (pr) { lp.appendChild(tarjetaPremio(pr, false, cargarDetalle)); });

      var lm = $("det-movs"); vaciar(lm);
      if (!res[3].length) lm.appendChild(el("li", "", "Sin movimientos."));
      res[3].forEach(function (mv) {
        var li = el("li");
        li.appendChild(el("span", mv.delta > 0 ? "mas" : "menos", mv.delta > 0 ? "+1 " : "−1 "));
        var motivo = mv.motivo === "pedido" ? "por pedido" : mv.motivo === "bienvenida" ? "sello de bienvenida" : "ajuste manual";
        var txt = motivo + (mv.nota ? " (" + mv.nota + ")" : "") + " · " + textoFecha(mv.creado_en) + (mv.admin_email ? " · " + mv.admin_email : "");
        li.appendChild(document.createTextNode(txt));
        lm.appendChild(li);
      });
    }).catch(function (e) { aviso("estado-detalle", e); });
  }

  function pintarSellosMini(sellos) {
    var cont = $("det-sellos"); vaciar(cont);
    var total = Math.max(cantidadSellos(), sellos);
    var premiosPorSello = {};
    ((cfg && cfg.premios) || []).forEach(function (p) { premiosPorSello[p.sello] = p.premio; });
    for (var i = 1; i <= total; i++) {
      var s = el("span", "sello-mini" + (i <= sellos ? " lleno" : "") + (premiosPorSello[i] ? " premio" : ""), String(i));
      if (premiosPorSello[i]) s.title = "Premio: " + premiosPorSello[i];
      cont.appendChild(s);
    }
  }

  function ajustarSellos(delta) {
    if (!clienteActual) return;
    var cl = clienteActual;
    var bMas = $("btn-sumar"), bMenos = $("btn-restar");
    if (delta < 0 && !window.confirm("¿Restar 1 sello a " + nombreCliente(cl) + "?")) return;
    bMas.disabled = true; bMenos.disabled = true;
    msg("estado-detalle", "Guardando…");
    rpc("ajustar_sellos", { p_cliente: cl.id, p_delta: delta, p_nota: $("det-nota").value.trim() || null })
      .then(function (res) {
        var frase;
        if (!res || !res.movimientos) {
          frase = delta < 0 ? "No había sellos para restar." : "No se pudo sumar.";
        } else if (delta > 0) {
          frase = res.sellos_actuales === 0
            ? "Listo: completó la tarjeta y arrancó una nueva."
            : "Listo: ahora tiene " + res.sellos_actuales + " de " + cantidadSellos() + ".";
          if (res.premios_nuevos && res.premios_nuevos.length) frase += " ¡Ganó un premio!";
        } else {
          frase = "Listo: ahora tiene " + res.sellos_actuales + " de " + cantidadSellos() + ".";
        }
        $("det-nota").value = "";
        msg("estado-detalle", frase);
        if (res && res.premios_nuevos && res.premios_nuevos.length) cargarPremios();
        if (clienteActual === cl) return cargarDetalle();
      })
      .catch(function (e) { aviso("estado-detalle", e); })
      .then(function () { bMas.disabled = false; bMenos.disabled = false; });
  }

  // Borra la cuenta del cliente abierto (a pedido suyo). Pide escribir BORRAR para evitar toques sin querer.
  function borrarCliente() {
    if (!clienteActual) return;
    var cl = clienteActual, nombre = nombreCliente(cl);
    var resp = window.prompt(
      "Vas a borrar la cuenta de " + nombre + ".\n\n" +
      "Se borran su tarjeta, sus sellos y sus premios. No se puede deshacer.\n\n" +
      "Para confirmar, escribí BORRAR:");
    if (resp === null) return;
    if (resp.trim().toUpperCase() !== "BORRAR") { msg("estado-borrar", "No se borró nada: no escribiste BORRAR.", true); return; }
    var b = $("btn-borrar");
    b.disabled = true;
    msg("estado-borrar", "Borrando…");
    rpc("borrar_cliente", { p_cliente: cl.id })
      .then(function (res) {
        if (!res || !res.borrado) throw new Error("fallo");
        avisoLista = "Se borró la cuenta de " + nombre + ".";
        cerrarCliente();
      })
      .catch(function (e) {
        if (faltaInstalar(e)) { msg("estado-borrar", "Falta actualizar la base de datos (la función borrar_cliente). Mirá SUPABASE.md.", true); return; }
        aviso("estado-borrar", e);
      })
      .then(function () { b.disabled = false; });
  }

  /* ------------------------------ Ajustes: abrir/cerrar pedidos ------------------------------ */
  // ¿Ya pasó la fecha del cierre programado? (entonces la página está cerrada aunque el interruptor diga "abierto")
  function cierrePasado() {
    return !!ajustes && !!ajustes.cierre_programado && Date.parse(ajustes.cierre_programado) <= Date.now();
  }
  // Para el campo de fecha y hora: "2026-12-21T12:00" en la hora de este dispositivo.
  function aInputFecha(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    function dos(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate()) + "T" + dos(d.getHours()) + ":" + dos(d.getMinutes());
  }

  // Lista de productos con una tilde: tildado = se ve en la página; destildado = oculto.
  function idsOcultos() {
    return ajustes && Array.isArray(ajustes.productos_ocultos) ? ajustes.productos_ocultos : [];
  }
  function resumenProductos() {
    var n = $("lista-productos").querySelectorAll("input:not(:checked)").length;
    $("resumen-productos").textContent = n ? plural(n, "producto oculto", "productos ocultos") + " (cuando guardes, no se ven en la página)." : "Todos los productos se ven en la página.";
  }
  function pintarProductos() {
    var lista = $("lista-productos");
    $("btn-productos").disabled = sinOcultos;
    if (sinOcultos) {
      vaciar(lista); $("resumen-productos").textContent = "";
      msg("estado-productos", "Falta un paso en Supabase: corré el archivo supabase/productos-ocultos.sql en el SQL Editor (está explicado en SUPABASE.md).", true);
      return;
    }
    if (productosSucio) return;   // hay cambios sin guardar: no se pisan
    var ocultos = idsOcultos();
    vaciar(lista);
    CATEGORIAS.forEach(function (cat) {
      var items = PRODUCTOS.filter(function (pr) { return pr.categoria === cat.id; });
      if (!items.length) return;
      lista.appendChild(el("p", "productos-grupo", cat.nombre));
      items.forEach(function (pr) {
        var lab = el("label", "casilla" + (ocultos.indexOf(pr.id) !== -1 ? " oculto" : ""));
        var inp = el("input"); inp.type = "checkbox"; inp.value = pr.id; inp.checked = ocultos.indexOf(pr.id) === -1;
        inp.addEventListener("change", function () {
          productosSucio = true;
          lab.classList.toggle("oculto", !inp.checked);
          msg("estado-productos", ""); resumenProductos();
        });
        lab.appendChild(inp);
        lab.appendChild(el("span", "", pr.nombre + (pr.disponible === false ? " (agotado)" : "")));
        lista.appendChild(lab);
      });
    });
    resumenProductos();
  }

  function pintarAjustes() {
    var abierto = ajustes.pedidos_abiertos && !cierrePasado();
    var sw = $("interruptor");
    sw.setAttribute("aria-checked", String(abierto));
    $("interruptor-texto").textContent = abierto ? "Pedidos abiertos" : "Pedidos cerrados";
    $("interruptor-detalle").textContent = abierto ? "Los clientes pueden pedir."
      : (ajustes.pedidos_abiertos ? "Se cerró solo por la fecha programada: los clientes no pueden pedir." : "Los clientes ven el aviso y no pueden pedir.");
    var cf = $("cierre-fecha");
    cf.disabled = sinCierre; $("btn-cierre").disabled = sinCierre; $("btn-cierre-quitar").disabled = sinCierre;
    if (sinCierre) {
      msg("estado-cierre", "Falta un paso en Supabase: corré el archivo supabase/cierre-programado.sql en el SQL Editor (está explicado en SUPABASE.md).", true);
    } else {
      if (document.activeElement !== cf) cf.value = ajustes.cierre_programado ? aInputFecha(ajustes.cierre_programado) : "";
      $("btn-cierre-quitar").hidden = !ajustes.cierre_programado;
      $("cierre-detalle").textContent = !ajustes.cierre_programado ? "No hay ningún cierre programado."
        : cierrePasado() ? "El cierre programado (" + textoFecha(ajustes.cierre_programado) + ") ya se cumplió. Para volver a recibir pedidos, usá el interruptor de arriba."
        : "Los pedidos se cierran solos el " + textoFecha(ajustes.cierre_programado);
    }
    var area = $("mensaje");
    if (document.activeElement !== area) area.value = ajustes.mensaje_cerrado || "";
    $("contador").textContent = String(area.value.length);
    var av = $("aviso-texto");
    $("aviso-activo").disabled = sinAviso; av.disabled = sinAviso; $("btn-aviso").disabled = sinAviso;
    if (sinAviso) {
      msg("estado-aviso", "Falta un paso en Supabase: corré el archivo supabase/aviso-pagina.sql en el SQL Editor (está explicado en SUPABASE.md).", true);
    } else if (document.activeElement !== av && document.activeElement !== $("aviso-activo")) {
      av.value = ajustes.aviso_texto || "";
      $("aviso-activo").checked = !!ajustes.aviso_activo;
      $("aviso-contador").textContent = String(av.value.length);
    }
    pintarProductos();
    $("ultima").textContent = ajustes.actualizado_en
      ? "Última modificación: " + textoFecha(ajustes.actualizado_en) + (ajustes.actualizado_por ? " · " + ajustes.actualizado_por : "")
      : "";
    $("email-sesion").textContent = sesion ? sesion.email : "";
  }

  function guardarAjustes(cambios) {
    return modificar("/rest/v1/ajustes?id=eq.1", cambios).then(function (fila) {
      ajustes = fila;
      pintarAjustes();
      return ajustes;
    });
  }

  /* ------------------------------ Ajustes: tarjeta de sellos ------------------------------ */
  function filaPremio(sello, nombre) {
    var f = el("div", "premio-fila");
    var n = el("input"); n.type = "number"; n.inputMode = "numeric"; n.min = "1"; n.max = "30"; n.step = "1";
    n.placeholder = "Sello"; n.value = sello === "" ? "" : String(sello); n.setAttribute("aria-label", "Número de sello");
    var t = el("input"); t.type = "text"; t.maxLength = 80; t.placeholder = "Premio"; t.value = nombre || ""; t.setAttribute("aria-label", "Nombre del premio");
    var q = el("button", "quitar", "✕"); q.type = "button"; q.setAttribute("aria-label", "Quitar este premio");
    q.addEventListener("click", function () { if (f.parentNode) f.parentNode.removeChild(f); revisarCantidad(); });
    f.appendChild(n); f.appendChild(t); f.appendChild(q);
    return f;
  }

  // La tarjeta que ve el cliente tiene tantos casilleros como "Cantidad de sellos de la tarjeta", sin importar los premios.
  // Si el último premio está antes del final (por ejemplo premios en el 3 y el 6 con 10 casilleros), se avisa y se ofrece ajustarla.
  function revisarCantidad() {
    var cant = parseInt($("cfg-cantidad").value, 10), ultimo = 0;
    Array.prototype.forEach.call($("cfg-premios").children, function (f) {
      var n = parseInt(f.children[0].value, 10);
      if (n > ultimo && n <= 30) ultimo = n;
    });
    var caja = $("aviso-cantidad");
    if (!cant || ultimo < 2 || cant <= ultimo) { caja.hidden = true; return; }
    $("aviso-cantidad-texto").textContent = "Ojo: tu último premio es en el sello " + ultimo + ", pero la tarjeta tiene " + cant +
      " casilleros. Los clientes la van a ver de " + cant + " sellos, y la tarjeta nueva arranca recién al llegar al " + cant + ".";
    $("btn-ajustar-cantidad").textContent = "Dejar la tarjeta en " + ultimo + " sellos";
    $("btn-ajustar-cantidad").dataset.cantidad = String(ultimo);
    caja.hidden = false;
  }

  function pintarConfig() {
    if (!cfg) {
      $("btn-fidelidad").disabled = true;
      $("btn-agregar-premio").disabled = true;
      $("error-fidelidad").textContent = "Todavía no está instalada la tarjeta de sellos en Supabase (falta correr supabase/fidelidad.sql).";
      return;
    }
    $("btn-fidelidad").disabled = false;
    $("btn-agregar-premio").disabled = false;
    $("error-fidelidad").textContent = "";
    $("cfg-cantidad").value = String(cfg.cantidad_sellos);
    $("cfg-minima").value = String(cfg.compra_minima);
    $("cfg-bienvenida").checked = !!cfg.sello_bienvenida;
    var cont = $("cfg-premios"); vaciar(cont);
    (cfg.premios || []).slice().sort(function (a, b) { return a.sello - b.sello; })
      .forEach(function (p) { cont.appendChild(filaPremio(p.sello, p.premio)); });
    $("ultima-fidelidad").textContent = cfg.actualizado_en
      ? "Última modificación: " + textoFecha(cfg.actualizado_en) + (cfg.actualizado_por ? " · " + cfg.actualizado_por : "")
      : "";
    revisarCantidad();
  }

  // Lee y valida el formulario. Devuelve { datos } o { error }.
  function leerConfig() {
    var cant = $("cfg-cantidad").value.trim(), minima = $("cfg-minima").value.trim();
    if (!/^\d+$/.test(cant) || +cant < 2 || +cant > 30) return { error: "La cantidad de sellos tiene que ser un número entre 2 y 30." };
    if (!/^\d+$/.test(minima) || +minima > 10000000) return { error: "La compra mínima tiene que ser un número de pesos (0 o más)." };
    var cantidad = +cant, premios = [], usados = {}, error = "";
    Array.prototype.forEach.call($("cfg-premios").children, function (f) {
      if (error) return;
      var s = f.children[0].value.trim(), nombre = f.children[1].value.replace(/\s+/g, " ").trim();
      if (!s && !nombre) return;             // fila vacía: se ignora
      if (!/^\d+$/.test(s) || +s < 1 || +s > cantidad) { error = "Cada premio necesita un número de sello entre 1 y " + cantidad + "."; return; }
      if (!nombre || nombre.length > 80) { error = "El premio del sello " + s + " necesita un nombre (hasta 80 letras)."; return; }
      if (usados[+s]) { error = "Hay dos premios en el sello " + s + ": dejá uno solo."; return; }
      usados[+s] = true;
      premios.push({ sello: +s, premio: nombre });
    });
    if (error) return { error: error };
    premios.sort(function (a, b) { return a.sello - b.sello; });
    return { datos: { cantidad_sellos: cantidad, compra_minima: +minima, sello_bienvenida: $("cfg-bienvenida").checked, premios: premios } };
  }

  /* ------------------------------ Ajustes: códigos promocionales ------------------------------ */
  var sinPromos = false;      // true si la base todavía no tiene los códigos (falta volver a correr fidelidad.sql)

  function descripcionPromo(c) {
    var partes = [c.tipo === "porcentaje" ? c.valor + "% de descuento" : pesos(c.valor) + " de descuento"];
    if (c.compra_minima > 0) partes.push("pedido mínimo " + pesos(c.compra_minima));
    if (c.vence_en) {
      partes.push("vence el " + new Date(c.vence_en).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Cordoba", day: "numeric", month: "numeric", year: "2-digit" }));
    }
    return partes.join(" · ");
  }

  function cargarPromos() {
    var lista = $("lista-promos");
    msg("estado-promo", "");
    return Promise.all([
      obtener("/rest/v1/codigos_promo?select=id,codigo,tipo,valor,compra_minima,vence_en,max_usos,activo&order=creado_en.desc&limit=100"),
      obtener("/rest/v1/pedidos?select=codigo_promo&codigo_promo=not.is.null&estado=neq.cancelado&limit=1000")
    ]).then(function (res) {
      sinPromos = false; $("btn-promo").disabled = false;
      var usos = {};
      res[1].forEach(function (p) { usos[p.codigo_promo] = (usos[p.codigo_promo] || 0) + 1; });
      vaciar(lista);
      if (!res[0].length) lista.appendChild(el("p", "vacio", "Todavía no creaste ningún código."));
      res[0].forEach(function (c) { lista.appendChild(tarjetaPromo(c, usos[c.codigo] || 0)); });
    }).catch(function (e) {
      if (faltaInstalar(e) || (e && e.http === 400 && /codigo_promo|codigos_promo/.test(e.message || ""))) {
        sinPromos = true; $("btn-promo").disabled = true;
        vaciar(lista);
        lista.appendChild(el("p", "vacio", "Falta actualizar la base de datos para usar códigos: volvé a correr supabase/fidelidad.sql en el SQL Editor (pasos en SUPABASE.md)."));
        return;
      }
      aviso("estado-promo", e);
    });
  }

  function tarjetaPromo(c, usos) {
    var vencido = !!c.vence_en && new Date(c.vence_en).getTime() <= Date.now();
    var agotado = c.max_usos !== null && c.max_usos !== undefined && usos >= c.max_usos;
    var estadoTxt = !c.activo ? "En pausa" : vencido ? "Vencido" : agotado ? "Agotado" : "Activo";
    var a = el("article", "item");
    var cab = el("div", "item-cab");
    cab.appendChild(el("span", "item-cod", c.codigo));
    cab.appendChild(el("span", "item-fecha", estadoTxt));
    a.appendChild(cab);
    a.appendChild(el("p", "item-dato", descripcionPromo(c)));
    a.appendChild(el("p", "item-dato", "Usos: " + usos + (c.max_usos ? " de " + c.max_usos : "")));
    var botones = el("div", "botones-par");
    var bPausa = el("button", "btn btn-claro", c.activo ? "Pausar" : "Activar"); bPausa.type = "button";
    var bBorrar = el("button", "btn btn-claro", "Borrar"); bBorrar.type = "button";
    botones.appendChild(bPausa); botones.appendChild(bBorrar);
    a.appendChild(botones);
    var m = el("p", "item-msg"); m.setAttribute("role", "status"); a.appendChild(m);

    function fallo(e) { var t = textoError(e); if (t) { m.className = "item-msg malo"; m.textContent = t; } bPausa.disabled = bBorrar.disabled = false; }
    bPausa.addEventListener("click", function () {
      bPausa.disabled = bBorrar.disabled = true; m.className = "item-msg"; m.textContent = "Guardando…";
      modificar("/rest/v1/codigos_promo?id=eq." + encodeURIComponent(c.id), { activo: !c.activo })
        .then(function () { return cargarPromos(); }).catch(fallo);
    });
    bBorrar.addEventListener("click", function () {
      if (!window.confirm("¿Borrar el código " + c.codigo + "? Los pedidos que ya lo usaron no cambian.")) return;
      bPausa.disabled = bBorrar.disabled = true; m.className = "item-msg"; m.textContent = "Borrando…";
      pedir("/rest/v1/codigos_promo?id=eq." + encodeURIComponent(c.id), { method: "DELETE" })
        .then(function () { return cargarPromos(); }).catch(fallo);
    });
    return a;
  }

  function leerPromo() {
    var cod = $("promo-codigo").value.trim().toUpperCase(), tipo = $("promo-tipo").value;
    var valor = $("promo-valor").value.trim(), min = $("promo-minimo").value.trim();
    var vence = $("promo-vence").value, max = $("promo-max").value.trim();
    if (!/^[A-Z0-9_-]{3,30}$/.test(cod)) return { error: "El código tiene que tener entre 3 y 30 letras o números, sin espacios ni tildes." };
    if (!/^\d+$/.test(valor) || +valor < 1) return { error: "Escribí cuánto descuenta (un número de 1 en adelante)." };
    if (tipo === "porcentaje" && +valor > 100) return { error: "El porcentaje no puede ser más de 100." };
    if (min !== "" && (!/^\d+$/.test(min) || +min > 10000000)) return { error: "El pedido mínimo tiene que ser un número de pesos (o dejalo vacío)." };
    if (max !== "" && (!/^\d+$/.test(max) || +max < 1)) return { error: "El máximo de usos tiene que ser 1 o más (o dejalo vacío)." };
    if (vence !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(vence)) return { error: "La fecha de vencimiento no es válida." };
    return { datos: {
      codigo: cod, tipo: tipo, valor: +valor, compra_minima: min === "" ? 0 : +min,
      vence_en: vence === "" ? null : vence + "T23:59:59-03:00",     // vence al final de ese día (hora de Argentina)
      max_usos: max === "" ? null : +max
    } };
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

  // Pestañas (con flechas del teclado)
  NOMBRES_TAB.forEach(function (n, i) {
    var b = $("tab-" + n);
    b.addEventListener("click", function () { irA(n); });
    b.addEventListener("keydown", function (ev) {
      var d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      ev.preventDefault();
      var sig = NOMBRES_TAB[(i + d + NOMBRES_TAB.length) % NOMBRES_TAB.length];
      irA(sig); $("tab-" + sig).focus();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-accion="actualizar"]'), function (b) {
    b.addEventListener("click", function () { if (b.dataset.que === "premios") cargarPremios(); else cargarPedidos(); });
  });

  // Si dejaron el panel abierto un rato en segundo plano, al volver se recarga la lista de pedidos.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && sesion && !$("vista-panel").hidden && pestana === "pedidos" &&
        Date.now() - ultimaCargaPedidos > 30000) cargarPedidos();
  });

  $("form-buscar").addEventListener("submit", function (ev) { ev.preventDefault(); clearTimeout(buscarTimer); buscarClientes(); });
  $("buscar").addEventListener("input", function () { clearTimeout(buscarTimer); buscarTimer = setTimeout(buscarClientes, 350); });
  $("btn-volver").addEventListener("click", cerrarCliente);
  $("btn-sumar").addEventListener("click", function () { ajustarSellos(1); });
  $("btn-restar").addEventListener("click", function () { ajustarSellos(-1); });
  $("btn-borrar").addEventListener("click", borrarCliente);

  $("interruptor").addEventListener("click", function () {
    var sw = $("interruptor");
    if (sw.disabled || !ajustes) return;
    var estabaAbierto = ajustes.pedidos_abiertos && !cierrePasado();
    var nuevo = !estabaAbierto;
    if (!nuevo && !window.confirm("¿Cerrar los pedidos? Los clientes no van a poder pedir hasta que los vuelvas a abrir.")) return;
    sw.disabled = true;
    estado("Guardando…");
    var cambios = { pedidos_abiertos: nuevo };
    // Al abrir, si había un cierre programado que ya pasó, se borra: si no, la página seguiría cerrada.
    if (nuevo && !sinCierre && ajustes.cierre_programado && cierrePasado()) cambios.cierre_programado = null;
    guardarAjustes(cambios)
      .then(function () { estado(nuevo ? "Listo: los pedidos están ABIERTOS." : "Listo: los pedidos están CERRADOS."); })
      .catch(function (e) { aviso("estado", e); })
      .then(function () { sw.disabled = false; });
  });

  $("mensaje").addEventListener("input", function () { $("contador").textContent = String($("mensaje").value.length); });

  $("btn-mensaje").addEventListener("click", function () {
    var texto = $("mensaje").value.replace(/\s+/g, " ").trim();
    var btn = $("btn-mensaje");
    if (!texto) { estado("El mensaje no puede estar vacío.", true); return; }
    btn.disabled = true;
    estado("Guardando…");
    guardarAjustes({ mensaje_cerrado: texto })
      .then(function () { $("mensaje").value = ajustes.mensaje_cerrado; $("contador").textContent = String($("mensaje").value.length); estado("Mensaje guardado."); })
      .catch(function (e) { aviso("estado", e); })
      .then(function () { btn.disabled = false; });
  });

  $("btn-cierre").addEventListener("click", function () {
    var v = $("cierre-fecha").value, err = $("error-cierre"), btn = $("btn-cierre");
    err.textContent = ""; msg("estado-cierre", "");
    var t = v ? new Date(v) : null;
    if (!t || isNaN(t.getTime())) { err.textContent = "Elegí el día y la hora del cierre."; return; }
    if (t.getTime() <= Date.now() && !window.confirm("Esa fecha ya pasó: los pedidos se van a cerrar ahora mismo. ¿Seguro?")) return;
    btn.disabled = true; msg("estado-cierre", "Guardando…");
    guardarAjustes({ cierre_programado: t.toISOString() })
      .then(function () { msg("estado-cierre", "Listo: los pedidos se cierran solos el " + textoFecha(ajustes.cierre_programado)); })
      .catch(function (e) { msg("estado-cierre", ""); aviso("error-cierre", e); })
      .then(function () { btn.disabled = sinCierre; });
  });
  $("btn-cierre-quitar").addEventListener("click", function () {
    var btn = $("btn-cierre-quitar");
    $("error-cierre").textContent = ""; btn.disabled = true; msg("estado-cierre", "Guardando…");
    guardarAjustes({ cierre_programado: null })
      .then(function () { msg("estado-cierre", "Listo: se quitó el cierre programado."); })
      .catch(function (e) { msg("estado-cierre", ""); aviso("error-cierre", e); })
      .then(function () { btn.disabled = sinCierre; });
  });

  $("aviso-texto").addEventListener("input", function () { $("aviso-contador").textContent = String($("aviso-texto").value.length); });
  $("btn-aviso").addEventListener("click", function () {
    var texto = $("aviso-texto").value.replace(/\s+/g, " ").trim(), activo = $("aviso-activo").checked;
    var btn = $("btn-aviso"), err = $("error-aviso");
    err.textContent = ""; msg("estado-aviso", "");
    if (activo && !texto) { err.textContent = "Escribí el texto del aviso para poder mostrarlo."; return; }
    btn.disabled = true; msg("estado-aviso", "Guardando…");
    guardarAjustes({ aviso_texto: texto, aviso_activo: activo })
      .then(function () {
        $("aviso-texto").value = ajustes.aviso_texto; $("aviso-contador").textContent = String($("aviso-texto").value.length);
        msg("estado-aviso", ajustes.aviso_activo ? "Listo: el aviso ya se ve en la página." : "Guardado. El aviso está apagado: no se ve en la página.");
      })
      .catch(function (e) { msg("estado-aviso", ""); aviso("error-aviso", e); })
      .then(function () { btn.disabled = sinAviso; });
  });

  $("btn-productos").addEventListener("click", function () {
    var btn = $("btn-productos"), err = $("error-productos");
    err.textContent = ""; msg("estado-productos", "");
    var ocultos = [].slice.call($("lista-productos").querySelectorAll("input:not(:checked)")).map(function (i) { return i.value; });
    btn.disabled = true; msg("estado-productos", "Guardando…");
    guardarAjustes({ productos_ocultos: ocultos })
      .then(function () {
        productosSucio = false; pintarProductos();
        msg("estado-productos", ocultos.length
          ? "Listo: " + plural(ocultos.length, "producto oculto", "productos ocultos") + ". Los clientes lo ven en la próxima vez que abran o actualicen la página."
          : "Listo: todos los productos se ven en la página.");
      })
      .catch(function (e) { msg("estado-productos", ""); aviso("error-productos", e); })
      .then(function () { btn.disabled = sinOcultos; });
  });

  $("btn-agregar-premio").addEventListener("click", function () {
    var f = filaPremio("", "");
    $("cfg-premios").appendChild(f);
    f.children[0].focus();
  });
  $("promo-tipo").addEventListener("change", function () {
    $("promo-valor-etiqueta").textContent = $("promo-tipo").value === "porcentaje" ? "Porcentaje de descuento (1 a 100)" : "Monto del descuento ($)";
  });
  $("form-promo").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (sinPromos) return;
    var err = $("error-promo"), btn = $("btn-promo");
    err.textContent = ""; msg("estado-promo", "");
    var r = leerPromo();
    if (r.error) { err.textContent = r.error; return; }
    btn.disabled = true; msg("estado-promo", "Guardando…");
    pedir("/rest/v1/codigos_promo", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(r.datos) })
      .then(function () {
        ["promo-codigo", "promo-valor", "promo-minimo", "promo-vence", "promo-max"].forEach(function (id) { $(id).value = ""; });
        return cargarPromos().then(function () { msg("estado-promo", "Código " + r.datos.codigo + " creado. Ya lo pueden usar los clientes con cuenta."); });
      })
      .catch(function (e) {
        msg("estado-promo", "");
        if (e && (e.codigo === "23505" || e.http === 409)) err.textContent = "Ya existe un código con ese nombre.";
        else { var t = textoError(e); if (t) err.textContent = t; }
      })
      .then(function () { btn.disabled = sinPromos; });
  });
  $("cfg-cantidad").addEventListener("input", revisarCantidad);
  $("cfg-premios").addEventListener("input", revisarCantidad);
  $("btn-ajustar-cantidad").addEventListener("click", function () {
    $("cfg-cantidad").value = this.dataset.cantidad || $("cfg-cantidad").value;
    revisarCantidad();
    msg("estado-fidelidad", "Falta tocar “Guardar tarjeta de sellos” para que se aplique.");
  });

  $("form-fidelidad").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!cfg) return;
    var err = $("error-fidelidad"), btn = $("btn-fidelidad");
    err.textContent = ""; msg("estado-fidelidad", "");
    var r = leerConfig();
    if (r.error) { err.textContent = r.error; return; }
    btn.disabled = true;
    msg("estado-fidelidad", "Guardando…");
    modificar("/rest/v1/fidelidad_config?id=eq.1", r.datos)
      .then(function (fila) {
        cfg = fila;
        pintarConfig();
        textoAyudaPedidos();
        msg("estado-fidelidad", "Tarjeta de sellos guardada.");
      })
      .catch(function (e) {
        var t = textoError(e);
        if (t) { msg("estado-fidelidad", ""); err.textContent = t; }
      })
      .then(function () { btn.disabled = !cfg; });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-accion="salir"]'), function (b) {
    b.addEventListener("click", function () {
      var token = sesion && sesion.access_token;
      if (token) fetch(BASE + "/auth/v1/logout", { method: "POST", headers: cabeceras(token) }).catch(function () { /* da igual */ });
      borrarSesion();
      ajustes = null; cfg = null; clienteActual = null; sinFidelidad = false;
      $("error-login").textContent = "";
      $("buscar").value = ""; vaciar($("lista-clientes")); vaciar($("lista-pedidos")); vaciar($("lista-premios"));
      $("cliente-detalle").hidden = true; $("clientes-busqueda").hidden = false;
      mostrar("vista-login");
    });
  });

  /* ------------------------------ Carga del panel ------------------------------ */
  function cargarConfig() {
    return obtener("/rest/v1/fidelidad_config?select=cantidad_sellos,compra_minima,sello_bienvenida,premios,actualizado_en,actualizado_por&id=eq.1")
      .then(function (filas) { sinFidelidad = !filas.length; return filas[0] || null; })
      .catch(function (e) {
        if (e && e.message === "sesion") throw e;
        // Si todavía no se corrió fidelidad.sql, el panel sigue sirviendo para abrir y cerrar pedidos.
        if (faltaInstalar(e)) { sinFidelidad = true; return null; }
        throw e;
      });
  }

  // Lee los ajustes. Si la base todavía no tiene las columnas nuevas (cierre programado, aviso general), pide las que existan.
  function cargarAjustesPanel() {
    var base = "/rest/v1/ajustes?select=pedidos_abiertos,mensaje_cerrado,";
    var fin = "actualizado_en,actualizado_por&id=eq.1";
    sinCierre = false; sinAviso = false; sinOcultos = false;
    // Si falta alguna columna nueva, la base contesta 400: se pide sin ella y se avisa qué SQL falta correr.
    return obtener(base + "aviso_activo,aviso_texto,cierre_programado,productos_ocultos," + fin).catch(function (e0) {
      if (!(e0 && e0.http === 400)) throw e0;
      sinOcultos = true;
      return obtener(base + "aviso_activo,aviso_texto,cierre_programado," + fin).catch(function (e) {
        if (!(e && e.http === 400)) throw e;
        sinCierre = true;
        return obtener(base + "aviso_activo,aviso_texto," + fin).catch(function (e2) {
          if (!(e2 && e2.http === 400)) throw e2;
          sinAviso = true;
          return obtener(base + fin);
        });
      });
    });
  }

  function cargarPanel() {
    mostrar("vista-cargando");
    sinFidelidad = false;
    return api("/rest/v1/rpc/es_admin", { method: "POST", body: "{}" })
      .then(function (r) { return r.ok ? r.json() : false; })
      .then(function (esAdmin) {
        if (esAdmin !== true) { $("email-sin-permiso").textContent = sesion.email; mostrar("vista-sin-permiso"); return null; }
        return Promise.all([
          cargarAjustesPanel(),
          cargarConfig()
        ]).then(function (res) {
          if (!res[0].length) throw new Error("vacia");
          ajustes = res[0][0];
          cfg = res[1];
          estado("");
          pintarAjustes();
          pintarConfig();
          mostrar("vista-panel");
          irA("pedidos");
          cargarPremios();       // para el numerito de la pestaña Premios
        });
      })
      .catch(function (e) {
        if (e && e.message === "sesion") return;
        mostrar("vista-login");
        $("error-login").textContent = "No pudimos cargar el panel. Revisá tu conexión e intentá de nuevo.";
      });
  }

  /* ------------------------------ Inicio ------------------------------ */
  // https siempre; http solo para pruebas en la propia computadora (localhost).
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))\S*$/.test(S.url || "") || !KEY) {
    mostrar("vista-sin-config");
  } else {
    sesion = leerSesion();
    if (sesion) cargarPanel(); else mostrar("vista-login");
  }
})();
