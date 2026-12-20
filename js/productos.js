/* ==========================================================================
   CATÁLOGO DE PRODUCTOS — Bake My Day
   --------------------------------------------------------------------------
   Acá se editan productos, precios y disponibilidad. NO hace falta tocar
   el HTML ni app.js.

   CÓMO EDITAR UN PRODUCTO (cada producto es un bloque entre llaves { }):

   - id:          nombre corto, SIN espacios, tildes ni mayúsculas. No lo cambies
                  una vez creado. También define el nombre de la foto:
                  si el id es "budin-naranja", la foto va en  img/productos/budin-naranja.jpg
                  (si la foto no existe, se muestra un dibujo automático).
                  Si cambiás un id, los carritos guardados con el id viejo se descartan solos.
   - categoria:   "panes", "budines", "dulces" o "regalar" (ver CATEGORIAS más abajo).
   - nombre:      el título que ve el cliente.
   - descripcion: 1 o 2 líneas tentadoras.
   - contenido:   (opcional) de qué es, en pocas palabras ("chocolate y cerezas"). Se anota en el pedido que
                  les llega a ustedes (panel y mail), para no tener que mirar cuál es cada uno.
   - variantes:   lista de presentaciones con su precio. Si el producto tiene una sola,
                  la lista tiene un solo bloque. Si tiene varias (ej. 500 g y 250 g),
                  el cliente elige con un selector; queda elegida la PRIMERA de la lista
                  y en la tarjeta se muestra "desde $X" con el precio más bajo.
       · etiqueta: lo que ve el cliente ("500 g", "caja x6"). Aparece en el pedido.
                   Si la cambiás, los carritos guardados con la etiqueta vieja se descartan.
       · precio:   número en pesos, SIN puntos ni signo ($). Ej: 18000 (no "18.000").
   - disponible:  true  = se puede pedir.
                  false = aparece como "Agotado" y no se puede agregar.
   - etiqueta:    (opcional) cartelito destacado, ej. "Ideal para regalar". Si no lo querés,
                  borrá la línea o dejala como "".
   - destacado:   (opcional) true = la tarjeta se muestra más grande/resaltada.

   EJEMPLOS RÁPIDOS
   - Cambiar un precio:          buscá el producto y cambiá el número de "precio".
   - Marcar un producto agotado: cambiá  disponible: true  por  disponible: false
   - Agregar un producto:        copiá un bloque entero { ... }, pegalo a continuación
                                 (con su coma al final) y cambiá los datos. El id tiene
                                 que ser distinto a los demás.
   - Quitar un producto:         borrá el bloque entero { ... } (con su coma).

   El orden de acá es el orden en que se muestran dentro de cada categoría.
   ========================================================================== */

// Categorías: el "id" se usa en cada producto; "nombre" es lo que se ve en pantalla.
const CATEGORIAS = [
  { id: "panes",   nombre: "Panes dulces" },
  { id: "budines", nombre: "Budines" },
  { id: "dulces",  nombre: "Dulces" },
  { id: "regalar", nombre: "Para regalar" }
];

const PRODUCTOS = [
  /* ---------------------------- PANES DULCES ---------------------------- */
  /* Todos tienen dos presentaciones: 500 g (la que queda elegida) y 250 g. */
  {
    id: "pd-tradicional",
    categoria: "panes",
    nombre: "Pan dulce Tradicional",
    descripcion: "Masa tierna con frutas abrillantadas. La receta de siempre para brindar en familia.",
    contenido: "frutas abrillantadas",
    variantes: [
      { etiqueta: "500 g", precio: 13000 },
      { etiqueta: "250 g", precio: 7000 }
    ],
    disponible: true
  },
  {
    id: "pd-goloso",
    categoria: "panes",
    nombre: "Pan dulce Goloso",
    descripcion: "Para los más golosos: masa tierna con chips de chocolate en cada porción.",
    contenido: "chips de chocolate",
    variantes: [
      { etiqueta: "500 g", precio: 14000 },
      { etiqueta: "250 g", precio: 7500 }
    ],
    disponible: true
  },
  {
    id: "pd-dulce-noche",
    categoria: "panes",
    nombre: "Pan dulce Dulce Noche",
    descripcion: "Chocolate semiamargo y dulce de leche: una dupla irresistible para los chocolateros.",
    contenido: "chocolate semiamargo y dulce de leche",
    variantes: [
      { etiqueta: "500 g", precio: 15000 },
      { etiqueta: "250 g", precio: 8000 }
    ],
    disponible: true
  },
  {
    id: "pd-selva-negra",
    categoria: "panes",
    nombre: "Pan dulce Selva Negra",
    descripcion: "Chocolate y cerezas, inspirado en la famosa torta Selva Negra, en versión navideña.",
    contenido: "chocolate y cerezas",
    variantes: [
      { etiqueta: "500 g", precio: 16000 },
      { etiqueta: "250 g", precio: 8500 }
    ],
    disponible: true
  },
  {
    id: "pd-crocante",
    categoria: "panes",
    nombre: "Pan dulce Crocante",
    descripcion: "Chocolate, almendras, nueces y castañas de cajú para los que aman el crocante.",
    contenido: "chocolate, almendras, nueces y castañas de cajú",
    variantes: [
      { etiqueta: "500 g", precio: 16500 },
      { etiqueta: "250 g", precio: 8500 }
    ],
    disponible: true
  },
  {
    id: "pd-gourmet",
    categoria: "panes",
    nombre: "Pan dulce Gourmet",
    descripcion: "Almendras, nueces y castañas de cajú: para los fanáticos de los frutos secos.",
    contenido: "almendras, nueces y castañas de cajú",
    variantes: [
      { etiqueta: "500 g", precio: 17500 },
      { etiqueta: "250 g", precio: 9000 }
    ],
    disponible: true
  },
  {
    id: "pd-de-la-casa",
    categoria: "panes",
    nombre: "Pan dulce de la Casa",
    descripcion: "Nuestra receta especial: masa con agua de azahar, frutas abrillantadas, cerezas, nueces, almendras y castañas de cajú. Sin pasas de uva.",
    contenido: "agua de azahar, frutas abrillantadas, cerezas, nueces, almendras y castañas de cajú (sin pasas de uva)",
    variantes: [
      { etiqueta: "500 g", precio: 18000 },
      { etiqueta: "250 g", precio: 9500 }
    ],
    disponible: true,
    etiqueta: "La receta de la casa"
  },

  /* ------------------------------ BUDINES ------------------------------- */
  {
    id: "budin-limon-amapola",
    categoria: "budines",
    nombre: "Budín de limón y amapola",
    descripcion: "Fresco y cítrico, con semillas de amapola y glaseado de limón por arriba.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 },
      { etiqueta: "150 g", precio: 3800 }
    ],
    disponible: true
  },
  {
    id: "budin-naranja",
    categoria: "budines",
    nombre: "Budín de naranja glaseado",
    descripcion: "Budín de naranja con un glaseado dulce que se deshace en la boca.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 },
      { etiqueta: "150 g", precio: 3800 }
    ],
    disponible: true
  },
  {
    id: "budin-marmolado",
    categoria: "budines",
    nombre: "Budín marmolado",
    descripcion: "Con su remolino marmolado de siempre. Ideal para el mate o el café.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 },
      { etiqueta: "150 g", precio: 3800 }
    ],
    disponible: true
  },
  {
    id: "budin-chocolate-chips",
    categoria: "budines",
    nombre: "Budín de chocolate con chips",
    descripcion: "Bien chocolatoso, con chips de chocolate en cada porción.",
    variantes: [
      { etiqueta: "300 g", precio: 7500 },
      { etiqueta: "150 g", precio: 4300 }
    ],
    disponible: true
  },
  {
    id: "budin-frutos-secos",
    categoria: "budines",
    nombre: "Budín de frutos secos",
    descripcion: "Con nueces, almendras y castañas de cajú, y un glasé de limón por arriba.",
    variantes: [
      { etiqueta: "300 g", precio: 8000 },
      { etiqueta: "150 g", precio: 4600 }
    ],
    disponible: true
  },
  {
    id: "budin-coco-dulce-de-leche",
    categoria: "budines",
    nombre: "Budín de coco y dulce de leche",
    descripcion: "La dupla argentina por excelencia: coco y dulce de leche en un budín tierno.",
    variantes: [
      { etiqueta: "300 g", precio: 7500 },
      { etiqueta: "150 g", precio: 4300 }
    ],
    disponible: true
  },

  /* ------------------------------ DULCES -------------------------------- */
  {
    id: "bombones-avena",
    categoria: "dulces",
    nombre: "Bombones de avena",
    descripcion: "Avena, dulce de leche y coco. Se terminan rápido.",
    variantes: [
      { etiqueta: "caja x6", precio: 7000 }
    ],
    disponible: true
  },
  {
    id: "alfajores-maicena",
    categoria: "dulces",
    nombre: "Alfajores de maicena",
    descripcion: "Tiernos, con dulce de leche y coco. No pueden faltar en la mesa dulce.",
    variantes: [
      { etiqueta: "caja x6", precio: 6500 }
    ],
    disponible: true
  },
  {
    id: "galletitas-jengibre",
    categoria: "dulces",
    nombre: "Galletitas de jengibre y canela",
    descripcion: "Decoradas con glasé. Perfectas para acompañar el café o regalar.",
    variantes: [
      { etiqueta: "bolsita x6", precio: 4500 }
    ],
    disponible: true
  },

  /* ---------------------------- PARA REGALAR ---------------------------- */
  {
    id: "caja-navidena",
    categoria: "regalar",
    nombre: "Caja Navideña",
    descripcion: "Pan dulce de la Casa 250 g + bombones de avena x6 + galletitas de jengibre y canela x6. Lista para regalar.",
    variantes: [
      { etiqueta: "caja completa", precio: 19000 }
    ],
    disponible: true,
    etiqueta: "Ideal para regalar",
    destacado: true
  }
];
