/* Efecto 3D de la tarjeta de sellos (ver css/tilt.css).
   - Solo con mouse o lápiz sobre un dispositivo con "hover": en pantallas táctiles no hace nada.
   - Si la persona pidió menos animaciones (prefers-reduced-motion), no se inclina ni se agranda:
     solo se levanta la sombra y el brillo sigue al cursor.
   - Solo se mueve mientras el cursor está encima: al salir, vuelve suave a su lugar.
   Uso: BMD_TILT.activar(elementoEscena) donde elementoEscena es el .escena-3d. */
(function () {
  "use strict";

  var MAX_GRADOS = 9;

  function conMouse() {
    return !!window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }
  function menosMovimiento() {
    return !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function activar(escena) {
    if (!escena || escena.dataset.tilt === "1" || !conMouse()) return;
    var tarjeta = escena.querySelector(".tarjeta-3d");
    if (!tarjeta) return;
    escena.dataset.tilt = "1";
    var reducido = menosMovimiento();
    if (reducido) escena.classList.add("sin-giro");

    var ultimo = null, cuadro = 0;

    function esMouse(ev) { return ev.pointerType === "mouse" || ev.pointerType === "pen"; }

    function mover() {
      cuadro = 0;
      if (!ultimo) return;
      // Se mide la escena (que no se inclina), así la posición no "tiembla" al girar la tarjeta.
      var r = escena.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var x = Math.min(1, Math.max(0, (ultimo.clientX - r.left) / r.width));
      var y = Math.min(1, Math.max(0, (ultimo.clientY - r.top) / r.height));
      if (!reducido) {
        // El lado donde está el cursor se acerca hacia quien mira.
        tarjeta.style.setProperty("--rx", ((y - 0.5) * 2 * MAX_GRADOS).toFixed(2) + "deg");
        tarjeta.style.setProperty("--ry", (-(x - 0.5) * 2 * MAX_GRADOS).toFixed(2) + "deg");
      }
      tarjeta.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
      tarjeta.style.setProperty("--my", (y * 100).toFixed(1) + "%");
    }

    escena.addEventListener("pointerenter", function (ev) {
      if (!esMouse(ev)) return;
      ultimo = ev;
      mover();
      escena.classList.add("activa");
    });
    escena.addEventListener("pointermove", function (ev) {
      if (!esMouse(ev)) return;
      ultimo = ev;
      if (!cuadro) cuadro = window.requestAnimationFrame(mover);
    });
    escena.addEventListener("pointerleave", function () {
      if (cuadro) { window.cancelAnimationFrame(cuadro); cuadro = 0; }
      ultimo = null;
      escena.classList.remove("activa");
      tarjeta.style.removeProperty("--rx");
      tarjeta.style.removeProperty("--ry");
    });
    escena.addEventListener("pointercancel", function () {
      escena.classList.remove("activa");
    });
  }

  window.BMD_TILT = { activar: activar };
})();
