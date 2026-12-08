/* Efecto 3D de la tarjeta de sellos (ver css/tilt.css).
   - Con mouse o lápiz: al pasar el cursor, la tarjeta se levanta, se inclina hacia el cursor y brilla.
     Solo se mueve mientras el cursor está encima; al salir vuelve suave a su lugar.
   - Con el dedo (celulares y tablets): un toque corto la hace "saltar" un instante; si se mantiene
     apretado un momento, se levanta y sigue al dedo hasta soltar. Deslizar el dedo desde el principio
     sigue haciendo scroll normal: la tarjeta no atrapa la página.
   - Si la persona pidió menos animaciones (prefers-reduced-motion), no se inclina ni se agranda:
     solo se levanta la sombra y el brillo sigue al cursor o al dedo.
   Uso: BMD_TILT.activar(elementoEscena) donde elementoEscena es el .escena-3d. */
(function () {
  "use strict";

  var MAX_GRADOS = 9;
  var ESPERA_MS = 280;       // cuánto hay que mantener el dedo para que la tarjeta lo siga
  var TOLERANCIA_PX = 10;    // si el dedo se mueve más que esto antes, es un scroll
  var SALTO_MS = 520;        // duración del salto con un toque corto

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
      var espera = 0, salto = 0;
      var inicio = null;        // { clientX, clientY, t } del toque que empezó
      var sostenido = false;    // el dedo se mantuvo y la tarjeta lo está siguiendo

      function cancelarEspera() { if (espera) { clearTimeout(espera); espera = 0; } }

      escena.addEventListener("touchstart", function (ev) {
        cancelarEspera();
        if (salto) { clearTimeout(salto); salto = 0; apagar(); }
        sostenido = false;
        if (ev.touches.length !== 1) { inicio = null; return; }   // dos dedos: es un gesto de zoom, no se toca
        var t = ev.touches[0];
        inicio = { clientX: t.clientX, clientY: t.clientY, t: Date.now() };
        espera = setTimeout(function () {
          espera = 0;
          sostenido = true;
          encender(inicio);
        }, ESPERA_MS);
      }, { passive: true });

      escena.addEventListener("touchmove", function (ev) {
        var t = ev.touches[0];
        if (!t || !inicio) return;
        if (!sostenido) {
          // Se movió antes de que se cumpla la espera: es un scroll normal. No se interviene.
          if (Math.abs(t.clientX - inicio.clientX) > TOLERANCIA_PX || Math.abs(t.clientY - inicio.clientY) > TOLERANCIA_PX) {
            cancelarEspera();
            inicio = null;
          }
          return;
        }
        if (ev.cancelable) ev.preventDefault();      // mientras sigue al dedo, la página no se desplaza
        ultimo = t;
        pedirCuadro();
      }, { passive: false });

      escena.addEventListener("touchend", function () {
        cancelarEspera();
        if (sostenido) {
          apagar();
        } else if (inicio && Date.now() - inicio.t < ESPERA_MS) {
          // Toque corto: la tarjeta salta hacia donde se tocó y vuelve.
          encender(inicio);
          salto = setTimeout(function () { salto = 0; apagar(); }, SALTO_MS);
        }
        sostenido = false;
        inicio = null;
      });

      escena.addEventListener("touchcancel", function () {
        cancelarEspera();
        sostenido = false;
        inicio = null;
        apagar();
      });
    }
  }

  window.BMD_TILT = { activar: activar };
})();
