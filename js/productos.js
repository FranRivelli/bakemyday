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
   - categoria:   "panes", "budines", "dulces" o "regalar" (ver CATEGORIAS más abajo).
   - nombre:      el título que ve el cliente.
   - descripcion: 1 o 2 líneas tentadoras.
   - variantes:   lista de presentaciones con su precio. Si el producto tiene una sola,
                  la lista tiene un solo bloque. Si tiene varias (ej. 500 g y 250 g),
                  el cliente elige con un selector.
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
  {
    id: "pan-dulce-casa",
    categoria: "panes",
    nombre: "Pan dulce de la Casa",
    descripcion: "Masa con agua de azahar, frutas abrillantadas, cerezas, nueces, almendras, castañas de cajú y pasas. El clásico de la mesa navideña, hecho en casa.",
    variantes: [
      { etiqueta: "500 g", precio: 18000 },
      { etiqueta: "250 g", precio: 9500 }
    ],
    disponible: true
  },
  {
    id: "pan-dulce-premium",
    categoria: "panes",
    nombre: "Pan dulce Premium",
    descripcion: "Para los chocolateros: pan dulce con chocolate semiamargo y dulce de leche. Irresistible.",
    variantes: [
      { etiqueta: "500 g", precio: 15000 }
    ],
    disponible: true
  },

  /* ------------------------------ BUDINES ------------------------------- */
  {
    id: "budin-limon-amapola",
    categoria: "budines",
    nombre: "Budín de limón y amapola",
    descripcion: "Fresco y cítrico, con semillas de amapola y glaseado de limón por arriba.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 }
    ],
    disponible: true
  },
  {
    id: "budin-naranja",
    categoria: "budines",
    nombre: "Budín de naranja glaseado",
    descripcion: "Budín de naranja con un glaseado dulce que se deshace en la boca.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 }
    ],
    disponible: true
  },
  {
    id: "budin-marmolado",
    categoria: "budines",
    nombre: "Budín marmolado",
    descripcion: "El clásico de siempre, con su remolino marmolado. Ideal para el mate o el café.",
    variantes: [
      { etiqueta: "300 g", precio: 6500 }
    ],
    disponible: true
  },
  {
    id: "budin-chocolate-chips",
    categoria: "budines",
    nombre: "Budín de chocolate con chips",
    descripcion: "Bien chocolatoso, con chips de chocolate en cada porción.",
    variantes: [
      { etiqueta: "300 g", precio: 7500 }
    ],
    disponible: true
  },
  {
    id: "budin-navideno",
    categoria: "budines",
    nombre: "Budín navideño de frutas",
    descripcion: "Con frutas abrillantadas, pasas y nueces: el sabor de la Navidad en formato budín.",
    variantes: [
      { etiqueta: "300 g", precio: 8000 }
    ],
    disponible: true
  },
  {
    id: "budin-coco-dulce-de-leche",
    categoria: "budines",
    nombre: "Budín de coco y dulce de leche",
    descripcion: "La dupla argentina por excelencia: coco y dulce de leche en un budín tierno.",
    variantes: [
      { etiqueta: "300 g", precio: 7500 }
    ],
    disponible: true
  },
  {
    id: "budin-banana-chocolate",
    categoria: "budines",
    nombre: "Budín de banana y chocolate",
    descripcion: "Banana y chocolate, una combinación que nunca falla.",
    variantes: [
      { etiqueta: "300 g", precio: 7000 }
    ],
    disponible: true
  },

  /* ------------------------------ DULCES -------------------------------- */
  {
    id: "bombones-avena",
    categoria: "dulces",
    nombre: "Bombones de avena",
    descripcion: "Avena, dulce de leche y coco, bañados en chocolate. Se terminan rápido.",
    variantes: [
      { etiqueta: "caja x6", precio: 7000 }
    ],
    disponible: true
  },
  {
    id: "alfajores-maicena",
    categoria: "dulces",
    nombre: "Alfajores de maicena",
    descripcion: "Tiernos, con dulce de leche y coco. Un clásico que no puede faltar.",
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
