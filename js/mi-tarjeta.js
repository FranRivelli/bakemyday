/* ==========================================================================
   Página "Mi tarjeta" — Bake My Day
   --------------------------------------------------------------------------
   - Crear cuenta / ingresar (email y contraseña, o Google). Las cuentas son opcionales.
   - Muestra la tarjeta de sellos del cliente, sus premios y sus pedidos.
   - Los sellos los suma SOLO el panel de administración (nunca esta página).
   - Cada cliente ve únicamente lo suyo: lo garantiza la base de datos (RLS).
   - Todo lo que viene de la base se dibuja con textContent (nunca con innerHTML).
   ========================================================================== */
(function () {
  "use strict";

  var C = window.BMD_CUENTA;
  var cfg = null;              // configuración de la tarjeta (cantidad de sellos, premios, compra mínima)
  var perfil = null;
  var mensajeBienvenida = "";  // "si" = mostrar el aviso de cuenta lista una sola vez (al confirmar el email o completar los datos)
  var necesitaPrivacidad = false;
  var ultimaCarga = 0;
  var emailPendiente = "";
  var LS_VISTOS = "bmd.cliente.vistos";

  function $(id) { return document.getElementById(id); }
  var VISTAS = ["vista-cargando", "vista-sin-config", "vista-entrada", "vista-confirmar", "vista-completar", "vista-nueva-clave", "vista-tarjeta"];
  function mostrar(id) { VISTAS.forEach(function (v) { $(v).hidden = v !== id; }); window.scrollTo(0, 0); }
  function el(tag, clase, texto) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function vaciar(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function pesos(n) { return "$ " + Number(n || 0).toLocaleString("es-AR"); }
  function textoFecha(iso) {
    try { return new Date(iso).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Cordoba", day: "numeric", month: "numeric", year: "2-digit" }); }
    catch (e) { return ""; }
  }
  function msg(id, texto) { $(id).textContent = texto || ""; }

  /* ------------------------------ Validaciones ------------------------------ */
  function nombreValido(n) { return n.length >= 2 && n.length <= 80; }
  function whatsappValido(w) {
    var digitos = w.replace(/\D/g, "");
    return /^[0-9+() .-]{8,20}$/.test(w) && digitos.length >= 8 && digitos.length <= 15;
  }
  function emailValido(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254; }
  function claveValida(c) { return c.length >= 8 && c.length <= 72; }
  function limpiarNombre(n) { return n.replace(/\s+/g, " ").trim(); }

  // Mensajes de error de Supabase Auth, en castellano.
  function textoErrorAuth(e) {
    var c = e && e.codigo;
    if (c === "invalid_credentials") return "Email o contraseña incorrectos.";
    if (c === "email_not_confirmed") return "Todavía no confirmaste tu email. Tocá el link del mail que te mandamos.";
    if (c === "user_already_exists" || c === "email_exists") return "Ese email ya tiene una cuenta. Probá ingresar.";
    if (c === "weak_password") return "Esa contraseña es muy fácil de adivinar. Probá con otra.";
    if (c === "signup_disabled") return "Por ahora no se pueden crear cuentas nuevas.";
    if (c === "over_email_send_rate_limit" || c === "over_request_rate_limit" || (e && e.http === 429)) return "Hiciste muchos intentos seguidos. Esperá unos minutos y probá de nuevo.";
    if (c === "validation_failed") return "Revisá el email y la contraseña.";
    return "No pudimos completar la acción. Revisá tu conexión e intentá de nuevo.";
  }
  function textoErrorBase(e) {
    if (e && e.codigo === "P0001" && e.message) return e.message.charAt(0).toUpperCase() + e.message.slice(1);
    return "No pudimos guardar. Revisá tu conexión e intentá de nuevo.";
  }

  /* ------------------------------ Cómo funciona (público) ------------------------------ */
  function cargarComoFunciona() {
    var ul = $("como-funciona");
    return C.obtenerPublico("/rest/v1/fidelidad_config?select=cantidad_sellos,compra_minima,sello_bienvenida,premios&id=eq.1")
      .then(function (f) {
        if (!f.length) return;
        cfg = f[0];
        vaciar(ul);
        ul.appendChild(el("li", "", "Con cada compra de " + pesos(cfg.compra_minima) + " o más sumás 1 sello. Lo cargamos cuando te entregamos el pedido."));
        if (cfg.sello_bienvenida) ul.appendChild(el("li", "", "Al crear tu cuenta te regalamos 1 sello de bienvenida."));
        ordenados(cfg.premios).forEach(function (p) { ul.appendChild(el("li", "es-premio", "En el sello " + p.sello + ": " + p.premio + ".")); });
        ul.appendChild(el("li", "", "Cuando completás los " + cfg.cantidad_sellos + " sellos, arrancás una tarjeta nueva."));
      })
      .catch(function () { /* si no se puede leer, la lista queda vacía */ });
  }
  function ordenados(premios) { return (premios || []).slice().sort(function (a, b) { return a.sello - b.sello; }); }

  /* ------------------------------ Entrada ------------------------------ */
  function elegirTab(cual) {
    var reg = cual === "registro";
    $("tab-registro").setAttribute("aria-selected", String(reg));
    $("tab-login").setAttribute("aria-selected", String(!reg));
    $("tab-registro").tabIndex = reg ? 0 : -1;
    $("tab-login").tabIndex = reg ? -1 : 0;
    $("panel-registro").hidden = !reg;
    $("panel-login").hidden = reg;
    $("panel-recuperar").hidden = true;
  }

  function mostrarEntrada(textoError) {
    msg("aviso-retorno", ""); $("aviso-retorno").hidden = true;
    if (textoError) { $("aviso-retorno").textContent = textoError; $("aviso-retorno").hidden = false; }
    elegirTab("registro");
    mostrar("vista-entrada");
  }

  /* ------------------------------ Tarjeta ------------------------------ */
  function proximoPremio(sellos) {
    var lista = ordenados(cfg.premios);
    for (var i = 0; i < lista.length; i++) if (lista[i].sello > sellos) return lista[i];
    return null;
  }

  function vistosAntes(id) {
    try { var v = JSON.parse(localStorage.getItem(LS_VISTOS) || "null"); return v && v.id === id ? v : null; }
    catch (e) { return null; }
  }

  function pintarTarjeta(datos) {
    var activa = datos.tarjetas.filter(function (t) { return !t.completa; })[0] || null;
    var completas = datos.tarjetas.filter(function (t) { return t.completa; }).length;
    var sellos = activa ? activa.sellos : 0;
    var numero = activa ? activa.numero : completas + 1;
    var total = Math.max(cfg.cantidad_sellos, sellos);
    var premiosPorSello = {};
    ordenados(cfg.premios).forEach(function (p) { premiosPorSello[p.sello] = p.premio; });

    // Saludo y aviso de bienvenida
    $("saludo").textContent = perfil.nombre ? "Hola, " + perfil.nombre.split(" ")[0] + "." : "Hola.";
    var avisoB = $("aviso-bienvenida");
    avisoB.hidden = !mensajeBienvenida;
    avisoB.textContent = mensajeBienvenida
      ? "¡Tu cuenta está lista!" + (cfg.sello_bienvenida && sellos >= 1 ? " Ya tenés tu sello de bienvenida en la tarjeta." : "")
      : "";

    // Los sellos nuevos (desde la última vez que la vio) se animan
    var antes = vistosAntes(datos.id);
    var vistos = antes && antes.numero === numero ? antes.n : null;
    try { localStorage.setItem(LS_VISTOS, JSON.stringify({ id: datos.id, numero: numero, n: sellos })); } catch (e) { /* modo privado */ }

    // La tarjeta
    $("tk-numero").textContent = "Nº " + numero;
    var grilla = $("tk-sellos"); vaciar(grilla);
    grilla.style.setProperty("--cols", String(C.columnas ? C.columnas(total) : 5));
    grilla.setAttribute("aria-label", sellos + " de " + cfg.cantidad_sellos + " sellos" +
      (activa ? "" : ", todavía sin sellos"));
    for (var i = 1; i <= total; i++) {
      var esPremio = !!premiosPorSello[i], lleno = i <= sellos;
      var s = el("span", "slot" + (esPremio ? " slot-premio" : "") + (lleno ? " slot-lleno" : "") +
        (lleno && vistos !== null && i > vistos ? " nuevo" : ""));
      s.style.setProperty("--giro", (((i * 37) % 11) - 5) + "deg");
      if (esPremio) s.title = "Premio: " + premiosPorSello[i];
      if (lleno) {
        s.appendChild(svgIcono(esPremio ? "i-regalo" : "i-sello"));
      } else {
        if (esPremio) s.appendChild(svgIcono("i-regalo"));
        s.appendChild(el("span", "num", String(i)));
      }
      grilla.appendChild(s);
    }
    $("tk-cuenta").textContent = sellos + " de " + cfg.cantidad_sellos;

    // Cuántos faltan
    var prox = proximoPremio(sellos);
    var faltan = (prox ? prox.sello : cfg.cantidad_sellos) - sellos;
    if (faltan < 0) faltan = 0;
    $("faltan").textContent = (faltan === 1 ? "Te falta 1 sello" : "Te faltan " + faltan + " sellos") +
      (prox ? " para tu próximo premio" : " para completar la tarjeta");
    $("faltan-premio").textContent = prox ? prox.premio : "";

    // Leyenda de premios
    var ley = $("leyenda"); vaciar(ley);
    if (!cfg.premios.length) ley.appendChild(el("li", "", "Por ahora no hay premios cargados."));
    ordenados(cfg.premios).forEach(function (p) {
      var li = el("li", sellos >= p.sello ? "logrado" : "");
      li.appendChild(el("span", "marca", sellos >= p.sello ? "✓" : String(p.sello)));
      li.appendChild(el("span", "", "Sello " + p.sello + ": " + p.premio));
      ley.appendChild(li);
    });
    $("minimo").textContent = pesos(cfg.compra_minima);

    // Premios ganados
    var lp = $("lista-premios"); vaciar(lp);
    if (!datos.premios.length) {
      var primero = ordenados(cfg.premios)[0];
      lp.appendChild(el("p", "vacio", primero ? "Todavía no ganaste premios. El primero te espera en el sello " + primero.sello + "." : "Todavía no ganaste premios."));
    }
    datos.premios.forEach(function (pr) {
      var disp = pr.estado === "disponible";
      var c = el("div", "premio" + (disp ? " disp" : ""));
      var cab = el("div", "premio-cab");
      cab.appendChild(el("p", "premio-nombre", pr.premio));
      cab.appendChild(el("span", "insignia" + (disp ? "" : " canjeado"), disp ? "Disponible" : "Canjeado"));
      c.appendChild(cab);
      var cod = el("p", "premio-codigo", "Código: ");
      cod.appendChild(el("strong", "", pr.codigo));
      cod.appendChild(document.createTextNode(disp ? " · ganado el " + textoFecha(pr.creado_en) : " · canjeado el " + textoFecha(pr.canjeado_en || pr.creado_en)));
      c.appendChild(cod);
      if (disp) c.appendChild(el("p", "premio-ayuda", "Se suma gratis a tu próximo pedido: lo vas a ver al armarlo en la página y elegís si lo usás."));
      lp.appendChild(c);
    });

    // Pedidos
    var lped = $("lista-pedidos"); vaciar(lped);
    $("caja-pedidos").hidden = !datos.pedidos.length;
    var ESTADOS = { pendiente: "Pendiente", entregado: "Entregado", cancelado: "Cancelado" };
    datos.pedidos.forEach(function (p) {
      var li = el("li");
      var izq = el("span", "", p.codigo + " · " + textoFecha(p.creado_en));
      var der = el("span", "");
      der.appendChild(document.createTextNode(pesos(p.total)));
      der.appendChild(document.createElement("br"));
      der.appendChild(el("span", "pedido-estado", ESTADOS[p.estado] || p.estado));
      der.style.textAlign = "right";
      li.appendChild(izq); li.appendChild(der);
      lped.appendChild(li);
    });

    // Cuenta
    $("cta-nombre").textContent = perfil.nombre || "—";
    $("cta-whatsapp").textContent = perfil.whatsapp || "—";
    $("cta-email").textContent = perfil.email || "—";
    $("cta-completas-fila").hidden = !completas;
    $("cta-completas").textContent = String(completas);
    var numeroNegocio = typeof CONFIG !== "undefined" && CONFIG && CONFIG.whatsapp ? CONFIG.whatsapp : "";
    var enlace = $("enlace-borrar");
    enlace.hidden = !numeroNegocio;
    if (numeroNegocio) {
      enlace.href = "https://wa.me/" + numeroNegocio + "?text=" + encodeURIComponent(
        "Hola! Quiero que borren mi cuenta y mis datos de Bake My Day. Mi email es " + perfil.email + ".");
    }
    mostrar("vista-tarjeta");
  }

  function svgIcono(id) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#" + id);
    svg.appendChild(use);
    return svg;
  }

  function mostrarErrorCarga(texto, conSalir) {
    var v = $("vista-cargando");
    vaciar(v);
    v.appendChild(el("p", "suave", texto));
    var b = el("button", "btn", "Reintentar"); b.type = "button";
    b.addEventListener("click", function () { cargarTarjeta(); });
    v.appendChild(b);
    if (conSalir) {
      var s = el("button", "enlace", "Cerrar sesión"); s.type = "button";
      s.addEventListener("click", cerrarSesion);
      v.appendChild(s);
    }
    mostrar("vista-cargando");
  }

  function cargarTarjeta(silencioso) {
    var yo = C.sesion();
    if (!yo) { mostrarEntrada(); return Promise.resolve(); }
    if (!silencioso) {
      var v = $("vista-cargando"); vaciar(v); v.appendChild(el("p", "suave", "Cargando…"));
      mostrar("vista-cargando");
    }
    var id = encodeURIComponent(yo.id);
    return Promise.all([
      C.obtener("/rest/v1/perfiles?select=nombre,whatsapp,email,acepto_privacidad_en&id=eq." + id),
      C.obtener("/rest/v1/fidelidad_config?select=cantidad_sellos,compra_minima,sello_bienvenida,premios&id=eq.1"),
      C.obtener("/rest/v1/tarjetas?select=numero,sellos,completa&order=numero.desc"),
      C.obtener("/rest/v1/premios?select=codigo,sello,premio,estado,creado_en,canjeado_en&order=creado_en.desc&limit=50"),
      C.obtener("/rest/v1/pedidos?select=codigo,total,estado,creado_en&order=creado_en.desc&limit=10")
    ]).then(function (r) {
      ultimaCarga = Date.now();
      if (!r[0].length || !r[1].length) {
        C.salir();
        mostrarEntrada("No pudimos cargar tu perfil. Volvé a ingresar y, si sigue pasando, escribinos por WhatsApp.");
        return;
      }
      perfil = r[0][0]; cfg = r[1][0];
      if (!perfil.nombre || !perfil.whatsapp) {
        necesitaPrivacidad = !perfil.acepto_privacidad_en;
        $("com-nombre").value = perfil.nombre || "";
        $("com-whatsapp").value = perfil.whatsapp || "";
        $("com-privacidad").checked = false;
        $("com-privacidad").closest("label").hidden = !necesitaPrivacidad;
        document.querySelector("#vista-completar .privacidad").hidden = !necesitaPrivacidad;
        msg("error-completar", "");
        mostrar("vista-completar");
        return;
      }
      pintarTarjeta({ id: yo.id, tarjetas: r[2], premios: r[3], pedidos: r[4] });
      mensajeBienvenida = "";
    }).catch(function (e) {
      if (e && e.message === "sesion") { mostrarEntrada("Tu sesión venció. Ingresá de nuevo."); return; }
      if (!silencioso) mostrarErrorCarga("No pudimos cargar tu tarjeta. Revisá tu conexión e intentá de nuevo.");
    });
  }

  function cerrarSesion() {
    C.salir();
    perfil = null; mensajeBienvenida = "";
    ["reg-clave", "log-clave", "nc-clave"].forEach(function (id) { $(id).value = ""; });
    mostrarEntrada();
  }

  /* ------------------------------ Eventos ------------------------------ */
  function enlazarEventos() {
    $("tab-registro").addEventListener("click", function () { elegirTab("registro"); });
    $("tab-login").addEventListener("click", function () { elegirTab("login"); });
    [$("tab-registro"), $("tab-login")].forEach(function (b) {
      b.addEventListener("keydown", function (ev) {
        if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
        ev.preventDefault();
        var cual = b === $("tab-registro") ? "login" : "registro";
        elegirTab(cual); $(cual === "registro" ? "tab-registro" : "tab-login").focus();
      });
    });

    // Google: no funciona dentro del navegador de Instagram / Facebook
    var enApp = /Instagram|FBAN|FBAV|FB_IAB|;\s?wv\)/i.test(navigator.userAgent);
    var g = $("btn-google");
    if (enApp) {
      g.setAttribute("aria-disabled", "true");
      g.removeAttribute("href");
      $("aviso-app").hidden = false;
    } else {
      g.href = C.urlGoogle();
    }

    // Crear cuenta
    $("panel-registro").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var nombre = limpiarNombre($("reg-nombre").value), wsp = $("reg-whatsapp").value.trim();
      var email = $("reg-email").value.trim().toLowerCase(), clave = $("reg-clave").value;
      var btn = $("btn-registro");
      msg("error-registro", "");
      if (!nombreValido(nombre)) return msg("error-registro", "Escribí tu nombre (al menos 2 letras).");
      if (!whatsappValido(wsp)) return msg("error-registro", "Revisá tu WhatsApp: usá solo números, con código de área (ej.: 351 555 1234).");
      if (!emailValido(email)) return msg("error-registro", "Revisá tu email.");
      if (!claveValida(clave)) return msg("error-registro", "La contraseña tiene que tener entre 8 y 72 caracteres.");
      if (!$("reg-privacidad").checked) return msg("error-registro", "Para crear la cuenta tenés que aceptar el aviso de privacidad.");
      btn.disabled = true; btn.textContent = "Creando…";
      C.registrar({ nombre: nombre, whatsapp: wsp, email: email, clave: clave })
        .then(function (res) {
          $("reg-clave").value = "";
          if (res.sesion) return cargarTarjeta();
          emailPendiente = email;
          $("email-confirmar").textContent = email;
          $("texto-bienvenida").textContent = cfg === null || cfg.sello_bienvenida ? " y recibir tu sello de bienvenida" : "";
          msg("info-confirmar", ""); msg("error-confirmar", "");
          mostrar("vista-confirmar");
        })
        .catch(function (e) { msg("error-registro", textoErrorAuth(e)); })
        .then(function () { btn.disabled = false; btn.textContent = "Crear mi cuenta"; });
    });

    // Ingresar
    $("panel-login").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = $("log-email").value.trim().toLowerCase(), clave = $("log-clave").value;
      var btn = $("btn-login");
      msg("error-login", ""); msg("info-login", ""); $("btn-reenviar").hidden = true;
      if (!email || !clave) return msg("error-login", "Escribí tu email y tu contraseña.");
      btn.disabled = true; btn.textContent = "Entrando…";
      C.entrar(email, clave)
        .then(function () { $("log-clave").value = ""; return cargarTarjeta(); })
        .catch(function (e) {
          msg("error-login", textoErrorAuth(e));
          if (e && e.codigo === "email_not_confirmed") { emailPendiente = email; $("btn-reenviar").hidden = false; }
        })
        .then(function () { btn.disabled = false; btn.textContent = "Entrar"; });
    });

    function reenviar(infoId, errId) {
      msg(infoId, ""); msg(errId, "");
      if (!emailPendiente) return;
      C.reenviarConfirmacion(emailPendiente)
        .then(function () { msg(infoId, "Listo, te mandamos el mail de nuevo."); })
        .catch(function (e) { msg(errId, textoErrorAuth(e)); });
    }
    $("btn-reenviar").addEventListener("click", function () { reenviar("info-login", "error-login"); });
    $("btn-reenviar2").addEventListener("click", function () { reenviar("info-confirmar", "error-confirmar"); });
    $("btn-confirmar-volver").addEventListener("click", function () { elegirTab("login"); $("log-email").value = emailPendiente; mostrar("vista-entrada"); });

    // Olvidé mi contraseña
    $("btn-olvide").addEventListener("click", function () {
      $("rec-email").value = $("log-email").value.trim();
      msg("error-recuperar", ""); msg("info-recuperar", "");
      $("panel-login").hidden = true; $("panel-recuperar").hidden = false;
    });
    $("btn-volver-login").addEventListener("click", function () { $("panel-recuperar").hidden = true; $("panel-login").hidden = false; });
    $("panel-recuperar").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = $("rec-email").value.trim().toLowerCase(), btn = $("btn-recuperar");
      msg("error-recuperar", ""); msg("info-recuperar", "");
      if (!emailValido(email)) return msg("error-recuperar", "Revisá tu email.");
      btn.disabled = true;
      C.recuperarClave(email)
        .then(function () { msg("info-recuperar", "Si ese email tiene una cuenta, te mandamos un link para elegir una contraseña nueva."); })
        .catch(function (e) {
          if (e && (e.http === 429 || /rate/.test(e.codigo || ""))) msg("error-recuperar", textoErrorAuth(e));
          else msg("info-recuperar", "Si ese email tiene una cuenta, te mandamos un link para elegir una contraseña nueva.");
        })
        .then(function () { btn.disabled = false; });
    });

    // Contraseña nueva (viene del link del mail)
    $("form-nueva-clave").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var clave = $("nc-clave").value, btn = $("btn-nueva-clave");
      msg("error-nueva-clave", "");
      if (!claveValida(clave)) return msg("error-nueva-clave", "La contraseña tiene que tener entre 8 y 72 caracteres.");
      btn.disabled = true;
      C.cambiarClave(clave)
        .then(function () { $("nc-clave").value = ""; return cargarTarjeta(); })
        .catch(function (e) {
          if (e && e.message === "sesion") return mostrarEntrada("El link venció. Pedí uno nuevo desde \"Olvidé mi contraseña\".");
          msg("error-nueva-clave", textoErrorAuth(e));
        })
        .then(function () { btn.disabled = false; });
    });

    // Completar nombre y WhatsApp
    $("form-completar").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var nombre = limpiarNombre($("com-nombre").value), wsp = $("com-whatsapp").value.trim(), btn = $("btn-completar");
      msg("error-completar", "");
      if (!nombreValido(nombre)) return msg("error-completar", "Escribí tu nombre (al menos 2 letras).");
      if (!whatsappValido(wsp)) return msg("error-completar", "Revisá tu WhatsApp: usá solo números, con código de área (ej.: 351 555 1234).");
      if (necesitaPrivacidad && !$("com-privacidad").checked) return msg("error-completar", "Para seguir tenés que aceptar el aviso de privacidad.");
      btn.disabled = true;
      C.rpc("completar_perfil", { p_nombre: nombre, p_whatsapp: wsp })
        .then(function () {
          mensajeBienvenida = "si";
          return cargarTarjeta();
        })
        .catch(function (e) {
          if (e && e.message === "sesion") return mostrarEntrada("Tu sesión venció. Ingresá de nuevo.");
          msg("error-completar", textoErrorBase(e));
        })
        .then(function () { btn.disabled = false; });
    });

    $("btn-actualizar").addEventListener("click", function () { cargarTarjeta(true); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-accion="salir"]'), function (b) { b.addEventListener("click", cerrarSesion); });

    // Si dejó la página abierta un rato, al volver se actualiza (por si Bake My Day le sumó un sello).
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && !$("vista-tarjeta").hidden && Date.now() - ultimaCarga > 30000) cargarTarjeta(true);
    });
  }

  /* ------------------------------ Inicio ------------------------------ */
  if (!C || !C.configurado) {
    mostrar("vista-sin-config");
    return;
  }
  enlazarEventos();
  if (window.BMD_TILT) BMD_TILT.activar($("tk-escena"));   // efecto 3D de la tarjeta al pasar el mouse
  cargarComoFunciona();
  // Si el link de un mail se abre en esta misma pestaña, la dirección cambia sin recargar: se recarga para procesarla.
  window.addEventListener("hashchange", function () { if (/access_token=|error=/.test(location.hash)) location.reload(); });

  C.procesarRetorno().then(function (res) {
    if (res && res.error) {
      var venc = /expired|invalid|otp/i.test((res.codigo || "") + " " + res.error);
      var texto = venc ? "El link venció o ya se usó. Ingresá con tu contraseña o pedí uno nuevo." : "No pudimos completar el ingreso. Probá de nuevo.";
      if (C.sesion()) { cargarTarjeta(); return; }
      mostrarEntrada(texto);
      return;
    }
    if (res && res.tipo === "recovery") { msg("error-nueva-clave", ""); mostrar("vista-nueva-clave"); return; }
    if (res && res.tipo === "signup") mensajeBienvenida = "si";
    if (C.sesion()) cargarTarjeta(); else mostrarEntrada();
  });
})();
