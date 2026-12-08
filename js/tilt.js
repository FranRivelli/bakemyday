/* Efecto 3D de la tarjeta de sellos (ver css/tilt.css).
   - Con mouse o lápiz: al pasar el cursor, la tarjeta se levanta, se inclina hacia el cursor y brilla.
     Solo se mueve mientras el cursor está encima; al salir vuelve suave a su lugar.
   - Con el dedo (celulares y tablets): al tocar la tarjeta se levanta al instante y sigue al dedo hasta soltar
     (sobre la tarjeta el dedo no desplaza la página). Además, al hacer scroll por la página, la tarjeta se inclina
     sola según dónde está en la pantalla y se "empuja" un poco según la velocidad; el brillo se desliza.
   - Si la persona pidió menos animaciones (prefers-reduced-motion), no se inclina ni se agranda:
     solo se levanta la sombra y el brillo sigue al cursor o al dedo.
   Uso: BMD_TILT.activar(elementoEscena) donde elementoEscena es el .escena-3d. */
(function () {
  "use strict";

  var MAX_GRADOS = 9;
  var TOQUE_MS = 280;        // un toque más corto que esto deja la tarjeta levantada un momento
  var SALTO_MS = 520;        // duración del salto con un toque corto
  var MAX_SCROLL = 24;       // grados de inclinación según el scroll
  var EMPUJE_K = 0.5;        // grados de empujón por cada píxel que se scrolleó entre dos eventos
  var EMPUJE_MAX = 14;       // tope del empujón, en grados

  function conMouse() {
    return !!window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }
  function conToque() {
    return "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;
  }
  function menosMovimiento() {
    return !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function activar(escena) {
    if (!escena || escena.dataset.tilt === "1") return;
    var mouse = conMouse(), toque = conToque();
    if (!mouse && !toque) return;
    var tarjeta = escena.querySelector(".tarjeta-3d");
    if (!tarjeta) return;
    escena.dataset.tilt = "1";
    var reducido = menosMovimiento();
    if (reducido) escena.classList.add("sin-giro");

    var ultimo = null, cuadro = 0;

    // Apunta la tarjeta hacia la posición { clientX, clientY } (se mide la escena, que no se inclina,
    // así la posición no "tiembla" al girar la tarjeta).
    function mover() {
      cuadro = 0;
      if (!ultimo) return;
      var r = escena.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var x = Math.min(1, Math.max(0, (ultimo.clientX - r.left) / r.width));
      var y = Math.min(1, Math.max(0, (ultimo.clientY - r.top) / r.height));
      if (!reducido) {
        // El lado donde está el cursor (o el dedo) se acerca hacia quien mira.
        tarjeta.style.setProperty("--rx", ((y - 0.5) * 2 * MAX_GRADOS).toFixed(2) + "deg");
        tarjeta.style.setProperty("--ry", (-(x - 0.5) * 2 * MAX_GRADOS).toFixed(2) + "deg");
      }
      tarjeta.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
      tarjeta.style.setProperty("--my", (y * 100).toFixed(1) + "%");
    }
    function pedirCuadro() { if (!cuadro) cuadro = window.requestAnimationFrame(mover); }
    function encender(punto) { ultimo = punto; mover(); escena.classList.add("activa"); }
    function apagar() {
      if (cuadro) { window.cancelAnimationFrame(cuadro); cuadro = 0; }
      ultimo = null;
      escena.classList.remove("activa");
      tarjeta.style.removeProperty("--rx");
      tarjeta.style.removeProperty("--ry");
    }

    /* ---------- Mouse y lápiz ---------- */
    function esMouse(ev) { return ev.pointerType === "mouse" || ev.pointerType === "pen"; }
    if (mouse) {
      escena.addEventListener("pointerenter", function (ev) { if (esMouse(ev)) encender(ev); });
      escena.addEventListener("pointermove", function (ev) { if (esMouse(ev)) { ultimo = ev; pedirCuadro(); } });
      escena.addEventListener("pointerleave", function (ev) { if (esMouse(ev)) apagar(); });
      escena.addEventListener("pointercancel", function (ev) { if (esMouse(ev)) apagar(); });
    }

    /* ---------- Dedo (celulares y tablets) ---------- */
    if (toque) {
      var salto = 0;
      var inicio = 0;           // hora (ms) en que se apoyó el dedo
      var siguiendo = false;    // la tarjeta está siguiendo al dedo

      function soltar() {
        if (salto) { clearTimeout(salto); salto = 0; }
        siguiendo = false;
        apagar();
      }

      // Apenas se toca, la tarjeta se levanta y apunta al dedo. Con css/tilt.css (touch-action: none) el dedo
      // arrastrado sobre la tarjeta no desplaza la página; fuera de la tarjeta el scroll es el de siempre.
      escena.addEventListener("touchstart", function (ev) {
        if (salto) { clearTimeout(salto); salto = 0; }
        if (ev.touches.length !== 1) { siguiendo = false; apagar(); return; }   // dos dedos: zoom, no se toca
        siguiendo = true;
        inicio = Date.now();
        encender(ev.touches[0]);
      }, { passive: true });

      escena.addEventListener("touchmove", function (ev) {
        var t = ev.touches[0];
        if (!siguiendo || !t) return;
        if (ev.cancelable) ev.preventDefault();
        ultimo = t;
        pedirCuadro();
      }, { passive: false });

      escena.addEventListener("touchend", function () {
        if (!siguiendo) return;
        siguiendo = false;
        var dur = Date.now() - inicio;
        // Toque rápido: se deja la tarjeta levantada un momento para que se llegue a ver el salto.
        if (dur < TOQUE_MS) salto = setTimeout(function () { salto = 0; apagar(); }, SALTO_MS - dur);
        else apagar();
      });

      escena.addEventListener("touchcancel", soltar);

      /* Inclinación según el scroll (solo si no hay mouse y no pidió menos animaciones).
         Se suman dos cosas: dónde está la tarjeta en la pantalla, y un "empujón" según la velocidad
         del scroll (se inclina hacia donde va la página y vuelve cuando se frena). */
      if (!mouse && !reducido) {
        var pendiente = 0, frenar = 0;
        var yAntes = window.pageYOffset || 0, empuje = 0;
        escena.classList.add("por-scroll");
        var inclinarPorScroll = function () {
          pendiente = 0;
          var r = escena.getBoundingClientRect();
          var alto = window.innerHeight || document.documentElement.clientHeight || 0;
          if (!r.height || !alto || r.bottom < 0 || r.top > alto) return;   // fuera de pantalla: no se calcula
          // p: -1 cuando la tarjeta está por salir por arriba, 0 en el centro de la pantalla, 1 al entrar por abajo
          var p = ((r.top + r.height / 2) - alto / 2) / (alto / 2 + r.height / 2);
          p = Math.max(-1, Math.min(1, p));
          var x = p * MAX_SCROLL - empuje;
          tarjeta.style.setProperty("--sx", x.toFixed(2) + "deg");
          tarjeta.style.setProperty("--sy", (-Math.sin(p * Math.PI) * MAX_SCROLL * 0.8).toFixed(2) + "deg");
          tarjeta.style.setProperty("--mx", (50 - p * 30).toFixed(1) + "%");
          tarjeta.style.setProperty("--my", (50 + p * 40).toFixed(1) + "%");
        };
        var pedirScroll = function () { if (!pendiente) pendiente = window.requestAnimationFrame(inclinarPorScroll); };
        var alScrollear = function () {
          var y = window.pageYOffset || 0;
          // hacia abajo (y crece) la tarjeta se inclina más hacia atrás; se acota para que no se dé vuelta
          empuje = Math.max(-EMPUJE_MAX, Math.min(EMPUJE_MAX, (y - yAntes) * EMPUJE_K));
          yAntes = y;
          if (frenar) clearTimeout(frenar);
          frenar = setTimeout(function () { frenar = 0; empuje = 0; pedirScroll(); }, 140);
          pedirScroll();
        };
        window.addEventListener("scroll", alScrollear, { passive: true });
        window.addEventListener("resize", pedirScroll);
        inclinarPorScroll();
      }
    }
  }

  window.BMD_TILT = { activar: activar };
})();
