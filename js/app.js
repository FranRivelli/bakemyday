/* ==========================================================================
   Bake My Day — lógica de la página
   --------------------------------------------------------------------------
   Normalmente NO hace falta tocar este archivo: los datos que cambian seguido
   están en config.js (negocio) y productos.js (catálogo).

   Qué hace este archivo:
   1. Rellena los textos que dependen de config.js.
   2. Dibuja el catálogo y los filtros.
   3. Maneja el carrito (se guarda en localStorage).
   4. Valida el formulario y arma el mensaje de WhatsApp.
   5. Lee de Supabase si los pedidos están abiertos o cerrados (ver supabase-config.js).
   ========================================================================== */
(function () {
  "use strict";

  var LS_KEY = "bakemyday.carrito.v1";
  var MAX_CANT = 99;

  /* ------------------------------ Utilidades ------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // Crea un elemento. attrs: className, text y cualquier otro atributo HTML.
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === "className") node.className = v;
      else if (k === "text") node.textContent = v;
      else node.setAttribute(k, v === true ? "" : v);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function svgUse(id, cls) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("class", cls || "icon");
    s.setAttribute("aria-hidden", "true");
    var u = document.createElementNS(ns, "use");
    u.setAttribute("href", "#" + id);
    s.appendChild(u);
    return s;
  }

  // Precios: $18.000 (separador de miles argentino, sin decimales)
  var nf = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0, useGrouping: "always" });
  function precio(n) { return "$" + nf.format(n); }

  /* ------------------------------ Fechas (hora de Córdoba) ------------------------------ */
  // Devuelve "AAAA-MM-DD" de un instante, según la zona horaria de CONFIG (no UTC).
  function isoEnZona(date) {
    var partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: CONFIG.zonaHoraria, year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(date);
    function g(t) { return partes.filter(function (p) { return p.type === t; })[0].value; }
    return g("year") + "-" + g("month") + "-" + g("day");
  }
  function hoyISO() { return isoEnZona(new Date()); }
  // Primer día permitido: ahora + horas de anticipación (24 h = mañana).
  function minISO() { return isoEnZona(new Date(Date.now() + CONFIG.horasAnticipacion * 3600 * 1000)); }

  function isoValido(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
  }
  function fechaCorta(iso) { var p = iso.split("-"); return p[2] + "/" + p[1]; }              // 20/12
  function fechaCompleta(iso) { var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; } // 20/12/2026
  function fechaLarga(iso) {                                                                      // 23 de diciembre
    var p = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));
  }

  // No hay fecha límite: solo se exige la anticipación mínima (horasAnticipacion).
  function estadoPedidos() {
    return { hoy: hoyISO(), min: minISO() };
  }

  /* ------------------------------ Datos de config en el HTML ------------------------------ */
  // ¿Es un celular/tablet? (táctil o con "Mobile" en el navegador)
  function esCelular() {
    var tactil = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return tactil || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  // En celulares usa wa.me (abre la app de WhatsApp). En computadoras usa WhatsApp Web:
  // la app de WhatsApp de Windows rompe los emojis de los mensajes precargados (se ven como "�").
  //
  // El navegador interno de Instagram/Facebook rompe los emojis de los mensajes precargados
  // (se ven como "�"). Si la página se abrió desde ahí, el mensaje se manda sin emojis.
  function enNavegadorDeApp() {
    return /Instagram|FBAN|FBAV|FB_IAB/i.test(navigator.userAgent);
  }
  function sinEmojis(texto) {
    return texto
      .replace(/[\uD83C-\uD83E][\uDC00-\uDFFF]|[←-⯿]|[️‍]/g, "")   // emojis y símbolos
      .split("\n").map(function (l) { return l.replace(/ {2,}/g, " ").replace(/^ +| +$/g, ""); }).join("\n");
  }
  function enlaceWhatsApp(texto) {
    if (enNavegadorDeApp()) texto = sinEmojis(texto);
    var q = "text=" + encodeURIComponent(texto);
    return esCelular()
      ? "https://wa.me/" + CONFIG.whatsapp + "?" + q
      : "https://web.whatsapp.com/send?phone=" + CONFIG.whatsapp + "&" + q;
  }

  function aplicarConfig() {
    $$("[data-cfg]").forEach(function (nodo) {
      var valor = nodo.getAttribute("data-cfg").split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, CONFIG);
      if (valor == null) return;
      var fmt = nodo.getAttribute("data-fmt");
      if (fmt === "fecha") valor = fechaLarga(valor);
      else if (fmt === "precio") valor = precio(valor);
      nodo.textContent = valor;
    });
    $("#link-instagram").href = CONFIG.instagram;
    $("#link-whatsapp-footer").href = enlaceWhatsApp(CONFIG.mensajeConsulta);
    $("#fab-whatsapp").href = enlaceWhatsApp(CONFIG.mensajeConsulta);
    // Pedido mínimo: solo se muestra si es mayor a 0.
    $("#tarjeta-minimo").hidden = !(CONFIG.pedidoMinimo > 0);
  }

  /* ------------------------------ Catálogo ------------------------------ */
  var porId = {};
  PRODUCTOS.forEach(function (p) { porId[p.id] = p; });
  var categoriaNombre = {};
  CATEGORIAS.forEach(function (c) { categoriaNombre[c.id] = c.nombre; });

  var filtroActual = "todos";

  // Productos ocultos desde /admin → Ajustes. No se ven ni se pueden pedir. Se guarda la última lista conocida
  // para que, al volver a entrar, no aparezcan un instante antes de que responda Supabase.
  var LS_OCULTOS = "bmd.ocultos";
  var ocultos = (function () {
    try {
      var d = JSON.parse(localStorage.getItem(LS_OCULTOS) || "[]");
      return Array.isArray(d) ? d.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (e) { return []; }
  })();
  function visible(p) { return ocultos.indexOf(p.id) === -1; }
  function categoriaConProductos(c) { return PRODUCTOS.some(function (p) { return p.categoria === c.id && visible(p); }); }

  function renderFiltros() {
    var cont = $("#filtros");
    cont.textContent = "";
    var cats = CATEGORIAS.filter(categoriaConProductos);
    if (filtroActual !== "todos" && !cats.some(function (c) { return c.id === filtroActual; })) filtroActual = "todos";
    [{ id: "todos", nombre: "Todos" }].concat(cats).forEach(function (c) {
      var b = el("button", { type: "button", className: "chip", "data-cat": c.id, "aria-pressed": String(c.id === filtroActual), text: c.nombre });
      b.addEventListener("click", function () {
        filtroActual = c.id;
        $$(".chip", cont).forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-cat") === filtroActual)); });
        $$(".grupo").forEach(function (g) { g.hidden = filtroActual !== "todos" && g.getAttribute("data-cat") !== filtroActual; });
      });
      cont.appendChild(b);
    });
  }

  function placeholder(p) {
    var ph = el("div", { className: "ph ph-" + p.categoria, "aria-hidden": "true" });
    ph.appendChild(svgUse("holly", "holly"));
    ph.appendChild(el("span", { className: "ph-nombre", text: p.nombre }));
    ph.appendChild(el("span", { className: "ph-cat", text: categoriaNombre[p.categoria] || "" }));
    return ph;
  }

  function crearQty(nombre, valor, onChange) {
    var input = el("input", { type: "number", min: "1", max: String(MAX_CANT), value: String(valor), inputmode: "numeric", "aria-label": "Cantidad de " + nombre });
    var menos = el("button", { type: "button", "aria-label": "Quitar una unidad de " + nombre, text: "−" });
    var mas = el("button", { type: "button", "aria-label": "Sumar una unidad de " + nombre, text: "+" });
    function fijar(n) {
      n = parseInt(n, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > MAX_CANT) n = MAX_CANT;
      input.value = String(n);
      if (onChange) onChange(n);
      return n;
    }
    menos.addEventListener("click", function () { fijar((parseInt(input.value, 10) || 1) - 1); });
    mas.addEventListener("click", function () { fijar((parseInt(input.value, 10) || 1) + 1); });
    input.addEventListener("change", function () { fijar(input.value); });
    var wrap = el("div", { className: "qty" }, [menos, input, mas]);
    return { wrap: wrap, input: input, menos: menos, mas: mas };
  }

  function crearTarjeta(p) {
    var disponible = p.disponible !== false;
    var card = el("article", { className: "card" + (p.destacado ? " destacado" : "") + (disponible ? "" : " agotado"), id: "prod-" + p.id });

    // Imagen: se intenta img/productos/<id>.jpg; si no existe queda el placeholder.
    var imgWrap = el("div", { className: "card-img" });
    imgWrap.appendChild(placeholder(p));
    var img = el("img", { alt: "", loading: "lazy", decoding: "async", src: "img/productos/" + p.id + ".jpg" });
    img.addEventListener("load", function () { img.alt = p.nombre; img.classList.add("cargada"); });
    img.addEventListener("error", function () { img.remove(); });
    imgWrap.appendChild(img);
    if (p.etiqueta) imgWrap.appendChild(el("span", { className: "cinta", text: p.etiqueta }));
    if (!disponible) imgWrap.appendChild(el("span", { className: "sello-agotado", text: "Agotado" }));
    card.appendChild(imgWrap);

    var body = el("div", { className: "card-body" });
    body.appendChild(el("h3", { className: "card-nombre", text: p.nombre }));
    body.appendChild(el("p", { className: "card-desc", text: p.descripcion }));

    var selVar = null;
    var precioEl = el("p", { className: "card-precio", text: precio(p.variantes[0].precio) });
    if (p.variantes.length > 1) {
      // Con varias presentaciones: queda elegida la primera y la tarjeta muestra el precio de la que está elegida.
      selVar = el("select", { "aria-label": "Tamaño de " + p.nombre, className: "select" });
      p.variantes.forEach(function (v, i) {
        selVar.appendChild(el("option", { value: String(i), text: v.etiqueta }));
      });
      selVar.addEventListener("change", function () { precioEl.textContent = precio(p.variantes[selVar.selectedIndex].precio); });
      body.appendChild(selVar);
    } else {
      body.appendChild(el("p", { className: "card-presentacion", text: p.variantes[0].etiqueta }));
    }
    body.appendChild(precioEl);

    var acciones = el("div", { className: "card-acciones" });
    var q = crearQty(p.nombre, 1);
    var btn = el("button", { type: "button", className: "btn btn-primary btn-agregar", "aria-label": "Agregar " + p.nombre + " al pedido", text: disponible ? "Agregar" : "Agotado" });
    if (!disponible) {
      btn.disabled = true;
      q.input.disabled = true; q.menos.disabled = true; q.mas.disabled = true;
    } else {
      btn.addEventListener("click", function () {
        var v = p.variantes[selVar ? selVar.selectedIndex : 0];
        var cant = parseInt(q.input.value, 10) || 1;
        agregar(p.id, v.etiqueta, cant);
        q.input.value = "1";
      });
    }
    acciones.appendChild(q.wrap);
    acciones.appendChild(btn);
    body.appendChild(acciones);
    card.appendChild(body);
    return card;
  }

  function renderCatalogo() {
    var cont = $("#catalogo");
    cont.textContent = "";
    CATEGORIAS.forEach(function (c) {
      var items = PRODUCTOS.filter(function (p) { return p.categoria === c.id && visible(p); });
      if (!items.length) return;
      var grupo = el("div", { className: "grupo", "data-cat": c.id });
      grupo.hidden = filtroActual !== "todos" && filtroActual !== c.id;
      grupo.appendChild(el("h3", { className: "grupo-titulo", text: c.nombre }));
      var grid = el("div", { className: "grid" });
      items.forEach(function (p) { grid.appendChild(crearTarjeta(p)); });
      grupo.appendChild(grid);
      cont.appendChild(grupo);
    });
  }

  /* ------------------------------ Carrito ------------------------------ */
  // Se guarda solo { id, etiqueta, cant }; el precio se toma siempre del catálogo actual.
  var carrito = [];

  function clave(it) { return it.id + "|" + it.etiqueta; }
  function buscarVariante(p, etiqueta) {
    for (var i = 0; i < p.variantes.length; i++) if (p.variantes[i].etiqueta === etiqueta) return p.variantes[i];
    return null;
  }

  function cargarCarrito() {
    try {
      var data = JSON.parse(localStorage.getItem(LS_KEY) || "[]");
      if (!Array.isArray(data)) return [];
      return data.filter(function (it) {
        var p = it && porId[it.id];
        return p && visible(p) && p.disponible !== false && buscarVariante(p, it.etiqueta) && Number.isInteger(it.cant) && it.cant > 0;
      }).map(function (it) { return { id: it.id, etiqueta: it.etiqueta, cant: Math.min(it.cant, MAX_CANT) }; });
    } catch (e) { return []; }
  }
  function guardarCarrito() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(carrito)); } catch (e) { /* modo privado: se sigue sin guardar */ }
  }

  function lineas() {
    return carrito.map(function (it) {
      var p = porId[it.id], v = buscarVariante(p, it.etiqueta);
      return { key: clave(it), item: it, prod: p, variante: v, subtotal: v.precio * it.cant };
    });
  }
  function totalProductos() { return lineas().reduce(function (s, l) { return s + l.subtotal; }, 0); }

  // Código promocional aplicado (lo validó la base) y premios ganados que la persona puede sumar al pedido.
  var promo = null;            // { codigo, tipo: "porcentaje"|"monto", valor, compra_minima }
  var premiosDisp = [];        // [{ id, codigo, sello, premio }]
  var premiosUsar = {};        // id -> true si decidió usarlo en este pedido
  function descuentoPromo() {
    if (!promo) return 0;
    var sub = totalProductos();
    if (sub <= 0 || sub < (promo.compra_minima || 0)) return 0;
    return promo.tipo === "porcentaje" ? Math.floor(sub * promo.valor / 100) : Math.min(promo.valor, sub);
  }
  function premiosElegidos() { return premiosDisp.filter(function (p) { return premiosUsar[p.id]; }); }
  // Total que se paga por los productos: con el descuento ya aplicado.
  function totalFinal() { return totalProductos() - descuentoPromo(); }
  // Seña obligatoria: porcentaje del total de productos con descuento (el envío no entra: se coordina aparte).
  function senia() { return Math.ceil(totalFinal() * (CONFIG.seniaPorcentaje || 0) / 100); }
  function textoDescuento() {
    return promo ? (promo.tipo === "porcentaje" ? promo.valor + "% de descuento" : precio(promo.valor) + " de descuento") : "";
  }
  function totalUnidades() { return carrito.reduce(function (s, it) { return s + it.cant; }, 0); }

  function agregar(id, etiqueta, cant) {
    if (!pedidosAbiertos) return;   // con los pedidos cerrados no se puede agregar
    var it = carrito.filter(function (x) { return x.id === id && x.etiqueta === etiqueta; })[0];
    if (it) it.cant = Math.min(MAX_CANT, it.cant + cant);
    else carrito.push({ id: id, etiqueta: etiqueta, cant: Math.min(MAX_CANT, cant) });
    guardarCarrito();
    renderCarrito();
    var badge = $("#carrito-cantidad");
    badge.classList.remove("pop"); void badge.offsetWidth; badge.classList.add("pop");
    mostrarToast(cant + "× " + porId[id].nombre + " agregado a tu pedido");
  }
  function cambiarCant(key, n) {
    var it = carrito.filter(function (x) { return clave(x) === key; })[0];
    if (!it) return;
    it.cant = Math.max(1, Math.min(MAX_CANT, n));
    guardarCarrito(); renderCarrito();
  }
  function quitar(key) {
    carrito = carrito.filter(function (x) { return clave(x) !== key; });
    guardarCarrito(); renderCarrito();
  }
  function vaciar() { carrito = []; guardarCarrito(); renderCarrito(); }

  function esEnvio() {
    var r = $('input[name="entrega"]:checked');
    return !!r && r.value === "envio";
  }

  function renderCarrito() {
    // Recordar qué control tenía el foco para devolvérselo después de redibujar.
    var activo = document.activeElement, foco = null;
    if (activo && activo.closest && activo.closest("#carrito-items")) {
      var li = activo.closest("li");
      foco = { key: li && li.getAttribute("data-key"), accion: activo.getAttribute("data-accion") };
    }

    var lista = $("#carrito-items");
    lista.textContent = "";
    var ls = lineas();
    ls.forEach(function (l) {
      var nombre = l.prod.nombre;
      var li = el("li", { className: "item", "data-key": l.key });
      var info = el("div", {}, [
        el("div", { className: "item-nombre", text: nombre }),
        el("div", { className: "item-var", text: l.variante.etiqueta + " · " + precio(l.variante.precio) + " c/u" })
      ]);
      var tot = el("div", { className: "item-precio", text: precio(l.subtotal) });

      var q = crearQty(nombre, l.item.cant, function (n) { cambiarCant(l.key, n); });
      q.menos.setAttribute("data-accion", "menos"); q.mas.setAttribute("data-accion", "mas"); q.input.setAttribute("data-accion", "input");
      // En el carrito "−" nunca baja de 1: para sacar un producto está el botón "Quitar".
      var btnQuitar = el("button", { type: "button", className: "item-quitar", "data-accion": "quitar", "aria-label": "Quitar " + nombre + " del pedido" }, [svgUse("i-trash"), el("span", { text: "Quitar" })]);
      btnQuitar.addEventListener("click", function () { quitar(l.key); });

      li.appendChild(info); li.appendChild(tot);
      li.appendChild(el("div", { className: "item-controles" }, [q.wrap, btnQuitar]));
      lista.appendChild(li);
    });

    var hayItems = ls.length > 0;
    $("#carrito-vacio").hidden = hayItems;
    $("#subtotal-fila").hidden = !hayItems;
    var total = totalFinal(), desc = descuentoPromo();
    $("#subtotal").textContent = precio(totalProductos());
    $("#fila-descuento").hidden = !hayItems || desc <= 0;
    $("#desc-etiqueta").textContent = promo ? "Descuento " + promo.codigo + (promo.tipo === "porcentaje" ? " (" + promo.valor + "%)" : "") : "Descuento";
    $("#desc-monto").textContent = "−" + precio(desc);
    $("#total").textContent = precio(total);
    renderPromo();
    $("#total-envio").hidden = !esEnvio();
    $("#senia").textContent = precio(senia());
    $("#fila-senia").hidden = !hayItems || !(CONFIG.seniaPorcentaje > 0);

    var n = totalUnidades();
    $("#carrito-cantidad").textContent = String(n);
    $("#btn-carrito").setAttribute("aria-label", "Abrir mi pedido, " + n + (n === 1 ? " producto" : " productos"));

    if (foco && foco.key) {
      $$("#carrito-items li").forEach(function (li) {
        if (li.getAttribute("data-key") === foco.key) {
          var objetivo = $('[data-accion="' + foco.accion + '"]', li);
          if (objetivo) objetivo.focus();
        }
      });
    }
  }

  /* ------------------------------ Aviso (toast) ------------------------------ */
  var toastEl = null, toastTimer = null;
  function mostrarToast(texto) {
    if (!toastEl) {
      toastEl = el("div", { className: "toast", role: "status", "aria-live": "polite" });
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = texto;
    toastEl.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("visible"); }, 2200);
  }

  /* ------------------------------ Drawer del carrito ------------------------------ */
  var drawer, overlay, ultimoFoco = null;
  var reducirMovimiento = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fondo = ["header.site-header", "main", "footer.site-footer", "#fab-whatsapp", "#aviso-cierre"];

  function ponerFondoInerte(valor) {
    fondo.forEach(function (s) { var n = $(s); if (n) { if (valor) n.setAttribute("inert", ""); else n.removeAttribute("inert"); } });
  }

  function abrirCarrito() {
    ultimoFoco = document.activeElement;
    actualizarFechas();
    overlay.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("sin-scroll");
    ponerFondoInerte(true);
    requestAnimationFrame(function () {
      overlay.classList.add("visible");
      drawer.classList.add("abierto");
      $("#btn-cerrar").focus();
    });
  }
  function cerrarCarrito() {
    overlay.classList.remove("visible");
    drawer.classList.remove("abierto");
    drawer.setAttribute("aria-hidden", "true");
    document.body.classList.remove("sin-scroll");
    ponerFondoInerte(false);
    setTimeout(function () { if (!drawer.classList.contains("abierto")) overlay.hidden = true; }, reducirMovimiento ? 0 : 300);
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }
  function drawerAbierto() { return drawer.classList.contains("abierto"); }

  function iniciarDrawer() {
    drawer = $("#carrito"); overlay = $("#overlay");
    $("#btn-carrito").addEventListener("click", abrirCarrito);
    $("#btn-cerrar").addEventListener("click", cerrarCarrito);
    overlay.addEventListener("click", cerrarCarrito);
    document.addEventListener("keydown", function (e) {
      if (!drawerAbierto()) return;
      if (e.key === "Escape") { cerrarCarrito(); return; }
      if (e.key === "Tab") {   // el foco se queda dentro del panel mientras está abierto
        var f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', drawer)
          .filter(function (n) { return !n.disabled && n.offsetParent !== null; });
        if (!f.length) return;
        var primero = f[0], ultimo = f[f.length - 1];
        if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
      }
    });
  }

  /* ------------------------------ Formulario ------------------------------ */
  function limpiar(s) { return String(s || "").replace(/\s+/g, " ").trim(); }

  function setError(id, msg) {
    var p = $("#err-" + id);
    if (p) p.textContent = msg || "";
    var campo = $("#" + id);
    if (campo && campo.tagName !== "FIELDSET") {
      if (msg) { campo.classList.add("invalido"); campo.setAttribute("aria-invalid", "true"); }
      else { campo.classList.remove("invalido"); campo.removeAttribute("aria-invalid"); }
    }
  }
  function limpiarErrores() {
    ["nombre", "apellido", "telefono", "entrega", "direccion", "barrio", "fecha", "franja", "pago", "efectivo", "general"].forEach(function (id) { setError(id, ""); });
  }

  function actualizarFechas() {
    var est = estadoPedidos();
    var fecha = $("#fecha");
    fecha.min = est.min;
    $("#ayuda-fecha").textContent = "Pedimos al menos " + CONFIG.horasAnticipacion + " h de anticipación: desde el " + fechaCompleta(est.min) + ".";
  }

  /* ------------------------------ Pedidos abiertos / cerrados ------------------------------ */
  // El estado se lee de la tabla "ajustes" de Supabase (se cambia desde el panel de administración).
  // Por defecto, y si Supabase no responde, los pedidos están ABIERTOS.
  var MENSAJE_CERRADO_DEFECTO = "Por ahora no estamos tomando pedidos. ¡Volvemos pronto!";
  var pedidosAbiertos = true;
  var interruptorAbierto = true;   // lo que dice el interruptor del panel
  var cierreProgramado = null;     // milisegundos: desde esa fecha y hora se cierra solo (null = no hay)
  var mensajeCerrado = MENSAJE_CERRADO_DEFECTO;
  var avisoGeneral = { activo: false, texto: "" };   // aviso arriba de la página (se escribe en /admin → Ajustes)
  var ultimaLecturaAjustes = 0;
  var enviando = false;       // mientras se registra un pedido con cuenta (evita doble envío)
  var ultimoPedido = null;    // { firma, codigo } del último pedido registrado en esta visita

  // Abierto = el interruptor del panel está en "abierto" Y no llegó la fecha del cierre programado.
  // Se vuelve a evaluar cada tanto: si alguien deja la página abierta, se cierra justo a la hora.
  function evaluarCierre() {
    var abierto = interruptorAbierto && !(cierreProgramado !== null && Date.now() >= cierreProgramado);
    if (abierto !== pedidosAbiertos) { pedidosAbiertos = abierto; aplicarEstadoPedidos(); }
  }
  setInterval(evaluarCierre, 15000);

  // Cerrado: banner arriba de todo y botones de agregar y de enviar desactivados.
  // El catálogo, las fotos y los precios se siguen viendo.
  function aplicarEstadoPedidos() {
    var cerrado = !pedidosAbiertos;
    var aviso = $("#aviso-cierre"), nota = $("#nota-cierre");
    aviso.textContent = cerrado ? mensajeCerrado : "";
    aviso.hidden = !cerrado;
    nota.textContent = cerrado ? mensajeCerrado : "";
    nota.hidden = !cerrado;
    var ag = $("#aviso-general");
    ag.textContent = avisoGeneral.activo ? avisoGeneral.texto : "";
    ag.hidden = !(avisoGeneral.activo && avisoGeneral.texto);
    $("#btn-enviar").disabled = cerrado;
    $$(".card").forEach(function (card) {
      if (card.classList.contains("agotado")) return;   // los agotados ya están desactivados
      $$(".btn-agregar, .qty button, .qty input", card).forEach(function (n) { n.disabled = cerrado; });
    });
  }

  // (SUPABASE_CONFIG viene de supabase-config.js; con "const" no cuelga de window, por eso el typeof.)
  function configSupabase() { return typeof SUPABASE_CONFIG !== "undefined" ? SUPABASE_CONFIG : null; }
  function supabaseListo() {
    var s = configSupabase();
    // https siempre; http solo para pruebas en la propia computadora (localhost).
    return !!(s && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))\S*$/.test(s.url || "") && s.anonKey);
  }

  // Si cambió la lista de productos ocultos: se vuelve a dibujar el catálogo y se sacan del pedido los que ya no se muestran.
  function aplicarOcultos(lista) {
    var nuevos = lista.filter(function (x) { return typeof x === "string"; });
    if (JSON.stringify(nuevos.slice().sort()) === JSON.stringify(ocultos.slice().sort())) return;
    ocultos = nuevos;
    try { localStorage.setItem(LS_OCULTOS, JSON.stringify(ocultos)); } catch (e) { /* modo privado: se sigue sin guardar */ }
    renderFiltros();
    renderCatalogo();
    var antes = carrito.length;
    carrito = carrito.filter(function (it) { var p = porId[it.id]; return p && visible(p); });
    if (carrito.length !== antes) {
      guardarCarrito();
      mostrarToast("Sacamos de tu pedido un producto que ya no está disponible");
    }
    renderCarrito();
  }

  // Lee la fila de "ajustes" (lectura pública). Si algo falla (sin internet, Supabase caído,
  // tarda más de 5 s), no pasa nada: se deja el estado como está (abierto al cargar la página).
  function cargarAjustes() {
    if (!supabaseListo()) return Promise.resolve();
    ultimaLecturaAjustes = Date.now();
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var corte = setTimeout(function () { if (ctrl) ctrl.abort(); }, 5000);
    var cfg = configSupabase();
    var base = cfg.url.replace(/\/+$/, "") + "/rest/v1/ajustes?select=";
    function pedirAjustes(columnas) {
      return fetch(base + columnas + "&id=eq.1", {
        headers: { apikey: cfg.anonKey, Accept: "application/json" },
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    }
    // Si la base todavía no tiene las columnas nuevas (productos ocultos, aviso general, cierre programado), se piden solo las que existan.
    return pedirAjustes("pedidos_abiertos,mensaje_cerrado,aviso_activo,aviso_texto,cierre_programado,productos_ocultos")
      .catch(function () { return pedirAjustes("pedidos_abiertos,mensaje_cerrado,aviso_activo,aviso_texto,cierre_programado"); })
      .catch(function () { return pedirAjustes("pedidos_abiertos,mensaje_cerrado,aviso_activo,aviso_texto"); })
      .catch(function () { return pedirAjustes("pedidos_abiertos,mensaje_cerrado"); })
      .then(function (filas) {
        var f = Array.isArray(filas) && filas[0];
        if (!f || typeof f.pedidos_abiertos !== "boolean") return;   // respuesta rara: se ignora
        interruptorAbierto = f.pedidos_abiertos;
        var t = f.cierre_programado ? Date.parse(f.cierre_programado) : NaN;
        cierreProgramado = isNaN(t) ? null : t;
        pedidosAbiertos = interruptorAbierto && !(cierreProgramado !== null && Date.now() >= cierreProgramado);
        mensajeCerrado = String(f.mensaje_cerrado || "").trim() || MENSAJE_CERRADO_DEFECTO;
        avisoGeneral = { activo: f.aviso_activo === true, texto: String(f.aviso_texto || "").trim() };
        if (Array.isArray(f.productos_ocultos)) aplicarOcultos(f.productos_ocultos);
        aplicarEstadoPedidos();
      })
      .catch(function () { /* sin conexión con Supabase: la página sigue funcionando igual */ })
      .then(function () { clearTimeout(corte); });
  }

  // Si el cliente deja la pestaña abierta y vuelve más tarde, se vuelve a consultar.
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && Date.now() - ultimaLecturaAjustes > 30000) cargarAjustes();
  });

  function iniciarFormulario() {
    // Franjas horarias desde config.js
    var sel = $("#franja");
    sel.appendChild(el("option", { value: "", text: "Elegí una franja" }));
    CONFIG.franjasHorarias.forEach(function (f) { sel.appendChild(el("option", { value: f, text: f })); });

    actualizarFechas();

    // Mostrar/ocultar dirección según el tipo de entrega
    $$('input[name="entrega"]').forEach(function (r) {
      r.addEventListener("change", function () {
        $("#campos-envio").hidden = !esEnvio();
        $("#total-envio").hidden = !esEnvio();
        setError("entrega", "");
        if (!esEnvio()) { setError("direccion", ""); setError("barrio", ""); }
        actualizarEfectivo();
      });
    });
    $$('input[name="pago"]').forEach(function (r) {
      r.addEventListener("change", function () { setError("pago", ""); actualizarEfectivo(); });
    });
    actualizarEfectivo();
    // Al escribir, se borra el error de ese campo
    ["nombre", "apellido", "telefono", "direccion", "barrio", "fecha", "franja", "efectivo-monto"].forEach(function (id) {
      var c = $("#" + id);
      c.addEventListener("input", function () { setError(id, ""); });
      c.addEventListener("change", function () { setError(id, ""); });
    });

    $("#form-pedido").addEventListener("submit", function (e) {
      e.preventDefault();
      enviarPedido();
    });
  }

  // Efectivo: solo si retira. Con envío se deshabilita (y si estaba elegido, se pasa a transferencia).
  // Si paga en efectivo, se pide con cuánto paga para tener el cambio listo.
  function actualizarEfectivo() {
    var radio = $('input[name="pago"][value="Efectivo"]');
    var envio = esEnvio();
    radio.disabled = envio;
    $("#opcion-efectivo").classList.toggle("deshabilitada", envio);
    $("#nota-efectivo").hidden = !envio;
    if (envio && radio.checked) {
      radio.checked = false;
      var t = $('input[name="pago"][value="Transferencia"]'); if (t) t.checked = true;
    }
    var efectivo = !envio && radio.checked;
    $("#campo-efectivo").hidden = !efectivo;
    if (!efectivo) setError("efectivo", "");
  }
  // "20.000", "$ 20000" → 20000. Devuelve null si no es un monto válido.
  function montoDe(texto) {
    var t = String(texto || "").replace(/[\s$]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "");
    return /^\d{1,9}$/.test(t) ? parseInt(t, 10) : null;
  }
  // Lo que se paga en mano: el saldo (total con descuento menos la seña que se transfiere).
  function saldoAPagar() { return totalFinal() - senia(); }

  // Devuelve { errores: [[id, mensaje], ...], datos }
  function validar() {
    var errores = [];
    var est = estadoPedidos();
    var datos = {
      nombre: limpiar($("#nombre").value),
      apellido: limpiar($("#apellido").value),
      efectivoTexto: limpiar($("#efectivo-monto").value),
      telefono: limpiar($("#telefono").value),
      entrega: ($('input[name="entrega"]:checked') || {}).value || "",
      direccion: limpiar($("#direccion").value),
      barrio: limpiar($("#barrio").value),
      fecha: $("#fecha").value,
      franja: $("#franja").value,
      pago: ($('input[name="pago"]:checked') || {}).value || "",
      notas: limpiar($("#notas").value)
    };

    if (!pedidosAbiertos) errores.push(["general", mensajeCerrado]);
    else if (!carrito.length) errores.push(["general", "Tu pedido está vacío. Agregá al menos un producto del catálogo."]);
    else if (CONFIG.pedidoMinimo > 0 && totalProductos() < CONFIG.pedidoMinimo) {
      errores.push(["general", "El pedido mínimo es de " + precio(CONFIG.pedidoMinimo) + "."]);
    }

    if (!datos.nombre) errores.push(["nombre", "Ingresá tu nombre."]);
    else if (datos.nombre.length < 2) errores.push(["nombre", "Revisá tu nombre."]);
    if (!datos.apellido) errores.push(["apellido", "Ingresá tu apellido."]);
    else if (datos.apellido.length < 2) errores.push(["apellido", "Revisá tu apellido."]);

    var digitos = datos.telefono.replace(/\D/g, "");
    if (!datos.telefono) errores.push(["telefono", "Ingresá un teléfono de contacto."]);
    else if (digitos.length < 8 || digitos.length > 15 || /[^\d\s()+\-.]/.test(datos.telefono)) errores.push(["telefono", "Revisá el teléfono: usá solo números (con código de área)."]);

    if (!datos.entrega) errores.push(["entrega", "Elegí si retirás o querés envío."]);
    else if (datos.entrega === "envio") {
      if (!datos.direccion) errores.push(["direccion", "Ingresá la dirección de entrega."]);
      if (!datos.barrio) errores.push(["barrio", "Ingresá el barrio."]);
    }

    if (!datos.fecha) errores.push(["fecha", "Elegí para qué día querés tu pedido."]);
    else if (!isoValido(datos.fecha)) errores.push(["fecha", "La fecha no es válida."]);
    else if (datos.fecha < est.min) errores.push(["fecha", "Pedimos al menos " + CONFIG.horasAnticipacion + " h de anticipación: elegí una fecha desde el " + fechaCompleta(est.min) + "."]);
    if (!datos.franja) errores.push(["franja", "Elegí una franja horaria."]);
    else if (CONFIG.franjasHorarias.indexOf(datos.franja) === -1) errores.push(["franja", "Elegí una de las franjas disponibles."]);

    if (!datos.pago) errores.push(["pago", "Elegí el medio de pago."]);
    else if (datos.pago === "Efectivo" && datos.entrega === "envio") errores.push(["pago", "Con envío el saldo se paga por transferencia."]);
    else if (datos.pago === "Efectivo" && datos.entrega === "retiro") {
      var monto = montoDe(datos.efectivoTexto);
      if (!datos.efectivoTexto) errores.push(["efectivo", "Escribí con cuánto dinero vas a pagar."]);
      else if (monto === null || monto < 1) errores.push(["efectivo", "Escribí solo el monto en números, por ejemplo 20000."]);
      else if (carrito.length && monto < saldoAPagar()) errores.push(["efectivo", "Tiene que alcanzar para el saldo: " + precio(saldoAPagar()) + " como mínimo."]);
      else datos.efectivoMonto = monto;
    }

    return { errores: errores, datos: datos };
  }

  // codigo: opcional, el que le asignó la base (BMD-0042) cuando el cliente pidió con su cuenta.
  function armarMensaje(d, codigo) {
    var out = [];
    // *texto* = negrita y _texto_ = cursiva en WhatsApp.
    out.push("¡Hola *" + CONFIG.nombre + "*! 🎄");
    out.push("Quiero hacer este pedido" + (codigo ? " (código *" + codigo + "*)" : "") + ":");
    out.push("");
    out.push("🍞 *Mi pedido*");
    lineas().forEach(function (l) {
      out.push("• " + l.item.cant + "x " + l.prod.nombre + " (" + l.variante.etiqueta + ") — " + precio(l.subtotal));
    });
    premiosElegidos().forEach(function (p) { out.push("• 🎁 Premio: " + p.premio + " — gratis"); });
    out.push("");
    if (descuentoPromo() > 0) {
      out.push("*Subtotal:* " + precio(totalProductos()));
      out.push("🏷️ *Código " + promo.codigo + " (" + textoDescuento() + "):* −" + precio(descuentoPromo()));
    }
    out.push("*Total productos:* " + precio(totalFinal()) + (d.entrega === "envio" ? " _(+ envío a coordinar)_" : ""));
    if (CONFIG.seniaPorcentaje > 0) {
      var s = senia(), saldo = totalFinal() - s;
      out.push("💰 *Seña " + CONFIG.seniaPorcentaje + "% (transferencia):* " + precio(s));
      out.push("*Saldo:* " + precio(saldo) + (d.entrega === "envio" ? " _(+ envío)_" : "") + " — al " + (d.entrega === "envio" ? "recibir" : "retirar"));
    }
    out.push("");
    out.push("*Nombre:* " + d.nombre + " " + d.apellido);
    out.push("*Teléfono:* " + d.telefono);
    out.push("📍 *Entrega:* " + (d.entrega === "envio" ? "Envío a " + d.direccion + ", " + d.barrio : "Retiro en " + CONFIG.retiro.barrio));
    out.push("📅 *Fecha:* " + fechaCorta(d.fecha));
    out.push("*Horario:* " + d.franja);
    out.push("*Pago del saldo:* " + d.pago);
    if (d.efectivoMonto) out.push("💵 *Pago en efectivo con:* " + precio(d.efectivoMonto) + " _(vuelto: " + precio(d.efectivoMonto - saldoAPagar()) + ")_");
    if (d.notas) out.push("*Notas:* " + d.notas);
    out.push("");
    out.push("🎁 _Pasame el alias para transferir la seña y confirmar el pedido. ¡Gracias!_");
    return out.join("\n");
  }
  // Se expone solo para poder probar el mensaje desde la consola del navegador.
  window.__bmd = { armarMensaje: armarMensaje, validar: validar, estadoPedidos: estadoPedidos, sinEmojis: sinEmojis };

  function enviarPedido() {
    limpiarErrores();
    var r = validar();
    var previo = $("#msg-enviado"); if (previo) previo.remove();
    if (r.errores.length) {
      r.errores.forEach(function (e) { setError(e[0], e[1]); });
      var primero = r.errores[0][0];
      var destino = primero === "entrega" ? $('input[name="entrega"]') :
                    primero === "pago" ? $('input[name="pago"]') :
                    primero === "efectivo" ? $("#efectivo-monto") :
                    primero === "general" ? $("#err-general") : $("#" + primero);
      if (destino) {
        destino.scrollIntoView({ block: "center", behavior: reducirMovimiento ? "auto" : "smooth" });
        if (destino.focus) destino.focus({ preventScroll: true });
      }
      return;
    }
    var d = r.datos;
    // Sin cuenta: se abre WhatsApp en el momento, igual que siempre. Además se anota el pedido en segundo plano
    // (para el aviso por mail a Bake My Day); si eso falla, no se nota.
    if (!cuentaActiva()) { avisarPedidoInvitado(d); abrirWhatsApp(d, null, "invitado"); return; }

    // Con cuenta: primero se registra el pedido (para que Bake My Day lo vea y pueda sumar el sello al entregarlo).
    // Si algo falla, el pedido se manda igual por WhatsApp: la cuenta nunca puede impedir pedir.
    if (enviando) return;
    enviando = true;
    $("#btn-enviar").disabled = true;
    var espera = el("div", { className: "nota", id: "msg-enviado", role: "status", text: "Registrando tu pedido…" });
    $("#form-pedido").appendChild(espera);
    var usaExtras = descuentoPromo() > 0 || premiosElegidos().length > 0;
    registrarPedido(d).then(function (res) {
      enviando = false;
      $("#btn-enviar").disabled = !pedidosAbiertos;
      var esp = $("#msg-enviado"); if (esp) esp.remove();
      // Con código o premio, WhatsApp solo se abre si la base confirmó el pedido: así no se promete un descuento
      // o un premio que la base no aplicó.
      if (res.estado === "rechazado") {
        setError("general", res.mensaje + " Quitalo o ajustalo y volvé a enviar.");
        cargarPremiosDisp();   // por si el premio ya se usó en otro pedido
        $("#err-general").scrollIntoView({ block: "center" });
        return;
      }
      if (usaExtras && res.estado !== "guardado") {
        setError("general", res.estado === "sesion"
          ? "Tu sesión venció, así que no pudimos aplicar tu código o tu premio. Ingresá de nuevo desde “Mi tarjeta”, o quitalos para enviar el pedido sin ellos."
          : "No pudimos aplicar tu código o tu premio en este momento. Probá de nuevo, o quitalos para enviar el pedido sin ellos.");
        $("#err-general").scrollIntoView({ block: "center" });
        return;
      }
      if (res.estado === "sesion") avisarPedidoInvitado(d);   // la sesión venció: igual se anota para el aviso por mail
      abrirWhatsApp(d, res.codigo, res.estado);
    });
  }

  // Anota en la base un pedido sin cuenta. Si se toca "enviar" otra vez con el mismo pedido, no se repite.
  var ultimoInvitado = "";
  function avisarPedidoInvitado(d) {
    if (typeof BMD_CUENTA === "undefined" || !BMD_CUENTA.pedidoInvitado) return;
    var detalle = detallePedido(d), total = totalProductos();
    var firma = detalle + "|" + total;
    if (firma === ultimoInvitado) return;
    ultimoInvitado = firma;
    BMD_CUENTA.pedidoInvitado(detalle, total);
  }

  // Hay una sesión de cliente guardada en este navegador (puede estar vencida: se comprueba al enviar).
  function cuentaActiva() {
    return typeof BMD_CUENTA !== "undefined" && BMD_CUENTA.configurado && !!BMD_CUENTA.sesion();
  }

  // Texto del pedido que se guarda para Bake My Day (lo lee la persona del panel): claro, sin formato de WhatsApp.
  function detallePedido(d) {
    var out = ["Pedido:"];
    lineas().forEach(function (l) {
      out.push("- " + l.item.cant + "x " + l.prod.nombre + " (" + l.variante.etiqueta + "): " + precio(l.subtotal));
      // De qué es (para el equipo: así no hay que mirar en la página qué lleva cada pan dulce)
      if (l.prod.contenido) out.push("    Lleva: " + l.prod.contenido);
    });
    premiosElegidos().forEach(function (p) { out.push("- Premio: " + p.premio + " (gratis)"); });
    if (descuentoPromo() > 0) {
      out.push("Subtotal productos: " + precio(totalProductos()));
      out.push("Descuento código " + promo.codigo + " (" + textoDescuento() + "): -" + precio(descuentoPromo()));
    }
    out.push("Total productos: " + precio(totalFinal()) + (d.entrega === "envio" ? " (+ envío a coordinar)" : ""));
    if (CONFIG.seniaPorcentaje > 0) out.push("Seña " + CONFIG.seniaPorcentaje + "%: " + precio(senia()));
    out.push("");
    out.push("Nombre: " + d.nombre);
    out.push("Apellido: " + d.apellido);
    out.push("Teléfono: " + d.telefono);
    out.push("Entrega: " + (d.entrega === "envio" ? "Envío a " + d.direccion + ", " + d.barrio : "Retiro en " + CONFIG.retiro.barrio));
    out.push("Fecha: " + fechaCorta(d.fecha) + " · " + d.franja);
    out.push("Pago del saldo: " + d.pago);
    if (d.efectivoMonto) out.push("Paga en efectivo con: " + precio(d.efectivoMonto) + " (vuelto a preparar: " + precio(d.efectivoMonto - saldoAPagar()) + ")");
    if (d.notas) out.push("Notas: " + d.notas);
    var t = out.join("\n");
    return t.length > 3900 ? t.slice(0, 3890) + "…" : t;
  }

  // Guarda el pedido con la función crear_pedido de la base (aplica el código y usa los premios). Devuelve { estado, codigo }:
  //   guardado | sesion (venció la sesión) | rechazado (la base explica por qué: mensaje) | fallo (no se pudo guardar)
  function registrarPedido(d) {
    var detalle = detallePedido(d), subtotal = totalProductos();
    var codigoPromo = descuentoPromo() > 0 ? promo.codigo : "";
    var ids = premiosElegidos().map(function (p) { return p.id; });
    var firma = detalle + "|" + subtotal + "|" + codigoPromo + "|" + ids.join(",");
    // Si toca "enviar" de nuevo con el mismo pedido, no se duplica: se reutiliza el código.
    if (ultimoPedido && ultimoPedido.firma === firma) return Promise.resolve({ estado: "guardado", codigo: ultimoPedido.codigo });

    var yo = BMD_CUENTA.sesion();
    var corte = new Promise(function (resolve) { setTimeout(function () { resolve({ estado: "fallo", codigo: null }); }, 8000); });
    function codigoValido(c) { return /^BMD-\d{4,}$/.test(String(c)) ? String(c) : null; }
    var guardar = BMD_CUENTA.rpc("crear_pedido", { p_detalle: detalle, p_subtotal: subtotal, p_codigo: codigoPromo || null, p_premios: ids })
      .then(function (res) {
        var codigo = res && codigoValido(res.codigo);
        if (!codigo) return { estado: "fallo", codigo: null };
        ultimoPedido = { firma: firma, codigo: codigo };
        return { estado: "guardado", codigo: codigo };
      })
      .catch(function (e) {
        if (e && e.message === "sesion") return { estado: "sesion", codigo: null };
        // La base todavía sin actualizar (no existe crear_pedido): sin código ni premio, se guarda como antes.
        if (e && (e.http === 404 || e.codigo === "PGRST202") && !codigoPromo && !ids.length) {
          return BMD_CUENTA.insertar("pedidos", { cliente_id: yo.id, detalle: detalle, total: subtotal }, "codigo")
            .then(function (filas) {
              var codigo = Array.isArray(filas) && filas[0] && codigoValido(filas[0].codigo);
              if (!codigo) return { estado: "fallo", codigo: null };
              ultimoPedido = { firma: firma, codigo: codigo };
              return { estado: "guardado", codigo: codigo };
            })
            .catch(function (e2) { return { estado: e2 && e2.message === "sesion" ? "sesion" : "fallo", codigo: null }; });
        }
        if (e && e.codigo === "P0001" && e.message) return { estado: "rechazado", mensaje: e.message, codigo: null };
        return { estado: "fallo", codigo: null };
      });
    return Promise.race([guardar, corte]);
  }

  function abrirWhatsApp(d, codigo, estadoCuenta) {
    var previo = $("#msg-enviado"); if (previo) previo.remove();
    var url = enlaceWhatsApp(armarMensaje(d, codigo));
    // Un enlace con click() funciona mejor que window.open en celulares (no lo bloquea el navegador).
    var a = el("a", { href: url, target: "_blank", rel: "noopener" });
    document.body.appendChild(a); a.click(); a.remove();

    var aviso = el("div", { className: "nota", id: "msg-enviado", role: "status" });
    aviso.appendChild(document.createTextNode("Se abrió WhatsApp con tu pedido. Tocá “Enviar” allá para mandarlo. Te pasamos el alias y, cuando transferís la seña, queda confirmado. "));
    aviso.appendChild(el("a", { href: url, target: "_blank", rel: "noopener", text: "¿No se abrió? Tocá acá." }));
    if (estadoCuenta === "guardado") {
      aviso.appendChild(el("p", { className: "nota-aparte-texto", text: "Tu pedido quedó registrado con el código " + codigo + ". Cuando te lo entreguemos, se suma a tu tarjeta de sellos." }));
    } else if (estadoCuenta === "sesion") {
      aviso.appendChild(el("p", { className: "nota-aparte-texto", text: "Tu sesión venció, así que este pedido no quedó asociado a tu tarjeta. Ingresá de nuevo desde “Mi tarjeta”." }));
    } else if (estadoCuenta === "fallo") {
      aviso.appendChild(el("p", { className: "nota-aparte-texto", text: "No pudimos registrar el pedido en tu cuenta, pero se envía igual por WhatsApp. Avisanos en el chat para que lo tengamos en cuenta en tu tarjeta." }));
    }
    $("#form-pedido").appendChild(aviso);
    aviso.scrollIntoView({ block: "center" });
  }

  /* ------------------------------ Código promocional y premio en el pedido ------------------------------ */
  // Con cuenta: se puede escribir un código promocional (lo valida la base y el descuento se aplica al total) y, si hay
  // un premio ganado, aparece para sumarlo gratis al pedido. Sin cuenta: se invita a ingresar.
  var pr = { firmaPremios: null };

  function iniciarCodigos() {
    if (typeof BMD_CUENTA === "undefined" || !BMD_CUENTA.configurado) return;
    var caja = $("#codigo-promo-caja");
    caja.textContent = "";

    pr.invitado = el("p", { className: "nota-cuenta" }, [
      document.createTextNode("¿Tenés un código promocional o un premio ganado? "),
      el("a", { href: "mi-tarjeta/", text: "Ingresá a tu cuenta" }),
      document.createTextNode(" para usarlo en este pedido.")
    ]);

    pr.input = el("input", { type: "text", id: "codigo-promo", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "30", "aria-describedby": "codigo-msg" });
    pr.boton = el("button", { type: "button", className: "btn btn-claro", text: "Aplicar" });
    pr.msg = el("p", { className: "codigo-msg", id: "codigo-msg", role: "status", "aria-live": "polite" });
    pr.form = el("div", {}, [
      el("label", { "for": "codigo-promo", text: "¿Tenés un código promocional?" }),
      el("div", { className: "codigo-fila" }, [pr.input, pr.boton]),
      pr.msg
    ]);

    pr.aplicadoTexto = el("div", {});
    pr.quitar = el("button", { type: "button", className: "quitar-codigo", text: "Quitar" });
    pr.aplicado = el("div", { className: "codigo-aplicado" }, [pr.aplicadoTexto, pr.quitar]);

    [pr.invitado, pr.form, pr.aplicado].forEach(function (n) { caja.appendChild(n); });

    pr.boton.addEventListener("click", aplicarCodigo);
    pr.input.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); aplicarCodigo(); } });
    pr.quitar.addEventListener("click", function () { promo = null; renderCarrito(); });
  }

  function msgCodigo(texto, malo) { pr.msg.textContent = texto || ""; pr.msg.classList.toggle("malo", !!malo); }

  function aplicarCodigo() {
    var txt = limpiar(pr.input.value).toUpperCase();
    if (!txt) { msgCodigo("Escribí tu código.", true); return; }
    if (!cuentaActiva()) return;
    pr.boton.disabled = true; msgCodigo("Revisando…");
    BMD_CUENTA.rpc("validar_codigo", { p_codigo: txt, p_subtotal: totalProductos() })
      .then(function (res) {
        if (res && res.ok) {
          promo = { codigo: res.codigo, tipo: res.tipo, valor: res.valor, compra_minima: res.compra_minima || 0 };
          pr.input.value = ""; msgCodigo("");
          renderCarrito();
        } else {
          msgCodigo((res && res.mensaje) || "Ese código no es válido.", true);
        }
      })
      .catch(function (e) {
        if (e && e.message === "sesion") msgCodigo("Tu sesión venció. Ingresá de nuevo desde “Mi tarjeta”.", true);
        else if (e && (e.http === 404 || e.codigo === "PGRST202")) msgCodigo("Los códigos promocionales todavía no están disponibles.", true);
        else msgCodigo("No pudimos revisar el código. Probá de nuevo.", true);
      })
      .then(function () { pr.boton.disabled = false; });
  }

  // Premios que el cliente ganó y todavía no usó. Por defecto se suman al pedido; puede destildarlos para guardarlos.
  function cargarPremiosDisp() {
    if (!cuentaActiva()) return Promise.resolve();
    return BMD_CUENTA.obtener("/rest/v1/premios?select=id,codigo,sello,premio&estado=eq.disponible&order=creado_en.asc&limit=10")
      .then(function (filas) {
        var antes = premiosUsar;
        premiosDisp = Array.isArray(filas) ? filas : [];
        premiosUsar = {};
        premiosDisp.forEach(function (p) { premiosUsar[p.id] = antes[p.id] === undefined ? true : antes[p.id]; });
        renderCarrito();
      })
      .catch(function () { /* si no se pueden leer, el pedido sigue sin premio */ });
  }

  function firmaPremios() { return premiosDisp.map(function (p) { return p.id + ":" + (premiosUsar[p.id] ? 1 : 0); }).join("|"); }

  function renderPromo() {
    var bloque = $("#bloque-promo");
    if (!pr.form) { bloque.hidden = true; return; }
    var conCuenta = cuentaActiva();
    if (!conCuenta) { promo = null; premiosDisp = []; premiosUsar = {}; }
    bloque.hidden = !carrito.length;

    // Premios ganados
    var cajaP = $("#premio-uso");
    cajaP.hidden = !premiosDisp.length;
    if (premiosDisp.length && firmaPremios() !== pr.firmaPremios) {
      cajaP.textContent = "";
      cajaP.appendChild(el("h4", { text: premiosDisp.length > 1 ? "¡Ganaste premios!" : "¡Ganaste un premio!" }));
      premiosDisp.forEach(function (p) {
        var cb = el("input", { type: "checkbox" });
        cb.checked = !!premiosUsar[p.id];
        cb.addEventListener("change", function () {
          premiosUsar[p.id] = cb.checked;
          pr.firmaPremios = firmaPremios();   // no se redibuja: se conserva el foco
          renderCarrito();
        });
        var txt = el("span", { text: "Sumar a este pedido: " + p.premio + " (gratis)" }, [
          el("small", { text: cb.checked ? "Lo sumamos gratis a tu pedido." : "Queda guardado para tu próximo pedido." })
        ]);
        cajaP.appendChild(el("label", {}, [cb, txt]));
      });
      pr.firmaPremios = firmaPremios();
    } else if (premiosDisp.length) {
      // El texto chico depende de si está tildado
      $$("#premio-uso label").forEach(function (lab, i) {
        var p = premiosDisp[i], sm = $("small", lab);
        if (p && sm) sm.textContent = premiosUsar[p.id] ? "Lo sumamos gratis a tu pedido." : "Queda guardado para tu próximo pedido.";
      });
    }
    if (!premiosDisp.length) pr.firmaPremios = null;

    // Código promocional
    pr.invitado.hidden = conCuenta;
    pr.form.hidden = !conCuenta || !!promo;
    pr.aplicado.hidden = !(conCuenta && promo);
    if (promo) {
      var falta = (promo.compra_minima || 0) - totalProductos();
      pr.aplicadoTexto.textContent = "";
      pr.aplicadoTexto.appendChild(document.createTextNode("🏷️ " + promo.codigo));
      pr.aplicadoTexto.appendChild(el("small", { text: falta > 0
        ? "Sumá " + precio(falta) + " más para usar este código (pedido mínimo " + precio(promo.compra_minima) + ")."
        : textoDescuento() }));
    }
  }

  // Avisa si el cliente está pidiendo con su cuenta y le completa el nombre y el teléfono si los dejó vacíos.
  function iniciarCuenta() {
    var nota = $("#nota-cuenta");
    if (typeof BMD_CUENTA === "undefined" || !BMD_CUENTA.configurado) return;
    var yo = BMD_CUENTA.sesion();
    if (!yo) {
      nota.className = "nota-cuenta";
      nota.textContent = "";
      nota.appendChild(document.createTextNode("¿Tenés cuenta? "));
      nota.appendChild(el("a", { href: "mi-tarjeta/", text: "Ingresá" }));
      nota.appendChild(document.createTextNode(" para sumar sellos con este pedido. Si no, pedí igual sin cuenta."));
      nota.hidden = false;
      return;
    }
    nota.className = "nota-cuenta con-cuenta";
    nota.textContent = "Estás pidiendo con tu cuenta (" + yo.email + "): este pedido suma a tu tarjeta de sellos cuando lo pagues.";
    nota.hidden = false;
    cargarPremiosDisp();
    BMD_CUENTA.obtener("/rest/v1/perfiles?select=nombre,whatsapp&id=eq." + encodeURIComponent(yo.id))
      .then(function (f) {
        var p = f && f[0]; if (!p) return;
        // El perfil guarda un solo nombre: se parte en la primera palabra y el resto (se puede corregir a mano)
        if (p.nombre && !$("#nombre").value && !$("#apellido").value) {
          var partes = p.nombre.trim().split(/\s+/);
          $("#nombre").value = partes[0] || "";
          $("#apellido").value = partes.slice(1).join(" ");
        }
        if (p.whatsapp && !$("#telefono").value) $("#telefono").value = p.whatsapp;
      })
      .catch(function () { /* si no se puede, el cliente completa los datos a mano */ });
  }

  /* ------------------------------ Cartel de la tarjeta de sellos (portada) ------------------------------ */
  // Lo ve quien no tiene sesión. Arranca con textos generales y, apenas llega la configuración
  // del panel (cantidad de sellos, compra mínima, premios), los reemplaza por los reales.
  var PROMO_BASE = { cantidad_sellos: 10, compra_minima: 0, sello_bienvenida: false, premios: [] };

  function pintarPromo(cfg, real) {
    var lista = $("#promo-lista"); lista.textContent = "";
    var premios = (cfg.premios || []).slice().sort(function (a, b) { return a.sello - b.sello; });
    if (real) {
      lista.appendChild(el("li", { text: "1 sello por cada compra" + (cfg.compra_minima > 0 ? " de " + precio(cfg.compra_minima) + " o más" : "") }));
      if (cfg.sello_bienvenida) lista.appendChild(el("li", { text: "1 sello de regalo al crear tu cuenta" }));
      premios.forEach(function (p) { lista.appendChild(el("li", { className: "es-premio", text: "Sello " + p.sello + ": " + p.premio })); });
    } else {
      lista.appendChild(el("li", { text: "Un sello con cada compra" }));
      lista.appendChild(el("li", { className: "es-premio", text: "Premios al juntar sellos" }));
    }

    // Tarjeta de ejemplo: 2 sellos puestos y los casilleros de premio resaltados.
    var grilla = $("#promo-sellos"); grilla.textContent = "";
    var total = Math.max(2, Math.min(Number(cfg.cantidad_sellos) || 10, 20));
    grilla.style.setProperty("--cols", String(BMD_CUENTA.columnas ? BMD_CUENTA.columnas(total) : 5));
    var sello = {}; premios.forEach(function (p) { sello[p.sello] = true; });
    var giros = ["-6deg", "5deg"];
    for (var i = 1; i <= total; i++) {
      var lleno = i <= 2, premio = !!sello[i];
      var s = el("span", { className: "promo-slot" + (premio ? " promo-slot-premio" : "") + (lleno ? " promo-slot-lleno" : "") });
      if (lleno) s.style.setProperty("--giro", giros[i - 1]);
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      var uso = document.createElementNS("http://www.w3.org/2000/svg", "use");
      uso.setAttribute("href", (lleno || !premio) ? "#i-sello" : "#i-regalo");
      svg.appendChild(uso);
      if (lleno || premio) s.appendChild(svg); else s.appendChild(el("span", { className: "num", text: String(i) }));
      grilla.appendChild(s);
    }
  }

  function iniciarPromo() {
    var caja = $("#promo-tarjeta");
    if (!caja || typeof BMD_CUENTA === "undefined" || !BMD_CUENTA.configurado) return;
    if (BMD_CUENTA.sesion()) return;                 // ya tiene cuenta: no hace falta convencerlo
    pintarPromo(PROMO_BASE, false);
    caja.hidden = false;
    if (window.BMD_TILT) BMD_TILT.activar($("#promo-escena"));
    BMD_CUENTA.obtenerPublico("/rest/v1/fidelidad_config?select=cantidad_sellos,compra_minima,sello_bienvenida,premios&id=eq.1")
      .then(function (f) { if (f && f[0]) pintarPromo(f[0], true); })
      .catch(function () { /* se quedan los textos generales */ });
  }

  /* ------------------------------ Inicio ------------------------------ */
  function iniciar() {
    aplicarConfig();
    renderFiltros();
    renderCatalogo();
    carrito = cargarCarrito();
    guardarCarrito();
    iniciarDrawer();
    iniciarFormulario();
    iniciarCodigos();
    iniciarCuenta();
    iniciarPromo();
    renderCarrito();
    aplicarEstadoPedidos();   // arranca abierto...
    cargarAjustes();          // ...y se corrige apenas responde Supabase
  }

  iniciar();
})();
