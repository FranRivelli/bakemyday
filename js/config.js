/* ==========================================================================
   CONFIGURACIÓN DEL NEGOCIO — Bake My Day
   --------------------------------------------------------------------------
   Este archivo es el único lugar donde cambian los datos "generales":
   número de WhatsApp, fecha límite, horarios, etc.

   CÓMO EDITARLO
   - Cambiá solo lo que está entre comillas o los números/valores.
   - No borres las comas al final de cada línea ni las llaves { }.
   - Guardá el archivo, subilo a GitHub y en un minuto o dos queda publicado.

   Ejemplos de cambios frecuentes:
   - Cambiar la fecha límite de pedidos:  fechaLimitePedidos: "2026-12-22"
     (formato AÑO-MES-DÍA, siempre con dos dígitos en mes y día)
   - Cambiar el número de WhatsApp:  whatsapp: "549351XXXXXXX"
     (código de país 54 + 9 + código de área + número, sin espacios ni signos)
   ========================================================================== */

const CONFIG = {
  // ¿Están abiertos los pedidos?  true = sí, false = todavía no ("próximamente").
  // Con false: arriba de todo aparece el aviso de abajo (mensajeProximamente), se puede ver
  // el catálogo y armar el carrito, pero el botón "Enviar pedido por WhatsApp" queda desactivado.
  // PARA ABRIR LOS PEDIDOS: cambiá  false  por  true  (sin comillas), guardá y subí el cambio a GitHub.
  pedidosAbiertos: false,

  // Texto del aviso que se ve mientras pedidosAbiertos sea false.
  mensajeProximamente: "Estamos afinando nuestras recetas 🎄 Muy pronto abrimos los pedidos",

  // Nombre del negocio (se usa en el mensaje de WhatsApp y en los textos).
  nombre: "Bake My Day",

  // Número de WhatsApp al que llegan los pedidos: solo dígitos, sin "+" ni espacios.
  whatsapp: "5493875744728",

  // Link a Instagram y usuario que se muestra en pantalla.
  instagram: "https://instagram.com/bakemyday.cba",
  instagramUsuario: "@bakemyday.cba",

  // Envío. "costo: null" significa que NUNCA se calcula un costo en la página:
  // siempre se muestra el texto de abajo y se coordina por WhatsApp.
  envio: {
    costo: null,
    texto: "A coordinar por Uber/Rappi, se suma al total"
  },

  // Retiro en persona. La dirección exacta NO va acá: se pasa por WhatsApp.
  retiro: {
    barrio: "Centro",                    // se usa en textos cortos: "Retiro en Centro"
    zona: "Centro, Córdoba Capital",
    horarios: "11 a 20 h"
  },

  // Franjas horarias que puede elegir el cliente (dentro del horario de retiro).
  // Podés agregar, quitar o cambiar textos. Ejemplo: ["11–14 h", "14–17 h", "17–20 h"]
  franjasHorarias: ["11–14 h", "14–17 h", "17–20 h"],

  // Anticipación mínima para pedir, en horas. 24 = como mínimo el día siguiente.
  horasAnticipacion: 24,

  // Último día en que se aceptan pedidos (el cliente puede elegir hasta este día inclusive).
  // Pasado este día aparece el aviso "ya cerramos" y se bloquea el envío.
  fechaLimitePedidos: "2026-12-23",

  // Seña para confirmar el pedido, en porcentaje del total de productos (50 = la mitad).
  // Es obligatoria y se paga por transferencia: sin seña no se empieza el pedido.
  // La página muestra el monto, lo incluye en el mensaje de WhatsApp y los textos usan este número.
  seniaPorcentaje: 50,

  // Pedido mínimo en pesos. Con 0 no se muestra nada sobre pedido mínimo.
  // Si ponés, por ejemplo, 10000, se exige ese monto para poder enviar el pedido.
  pedidoMinimo: 0,

  // Zona horaria usada para calcular "hoy", "mañana" y la fecha límite.
  zonaHoraria: "America/Argentina/Cordoba",

  // Mensajes para consultas generales (botón flotante de WhatsApp).
  // Los emojis se ven bien en casi todos lados; solo el navegador interno de Instagram los rompe,
  // y ahí la página los saca sola del mensaje (ver enlaceWhatsApp en app.js).
  mensajeConsulta: "¡Hola Bake My Day! 🎄 Tengo una consulta.",

  // Texto del aviso cuando los pedidos están cerrados.
  mensajeCierre: "¡Gracias! Ya cerramos los pedidos de Navidad 🎄",

  // Año que se muestra en el pie de página.
  anio: 2026
};
