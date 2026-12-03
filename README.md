# Bake My Day · página web

Página estática (HTML + CSS + JavaScript, sin frameworks ni build) para tomar pedidos de dulces navideños y mandarlos por WhatsApp.

## Qué archivo tocar para cada cosa

| Quiero… | Archivo | Qué cambiar |
|---|---|---|
| Cambiar un precio | `js/productos.js` | el número `precio` del producto (sin puntos: `18000`) |
| Marcar un producto agotado | `js/productos.js` | `disponible: true` → `disponible: false` |
| Agregar / quitar un producto | `js/productos.js` | copiar o borrar un bloque `{ ... }` entero |
| Cambiar la fecha límite | `js/config.js` | `fechaLimitePedidos: "2026-12-23"` (formato AÑO-MES-DÍA) |
| Cambiar el WhatsApp | `js/config.js` | `whatsapp: "549..."` (solo números) |
| Cambiar horarios / franjas | `js/config.js` | `retiro.horarios` y `franjasHorarias` |
| Poner la foto de un producto | `img/productos/` | guardar `<id>.jpg` (ej. `budin-naranja.jpg`); el `id` está en `productos.js` |
| Cambiar el logo | `img/` | reemplazar `logo.png`, `logo-sm.png`, `favicon-*.png`, `apple-touch-icon.png` y `og.png` |

Los comentarios en español dentro de `config.js` y `productos.js` explican cada campo.

**Fotos:** usá imágenes `.jpg` livianas (idealmente de 800 px de ancho, menos de 200 KB) en proporción 4:3. Mientras no exista la foto, la tarjeta muestra un dibujo automático (en la consola del navegador aparece un aviso "404" por cada foto que falta: es normal).

## Verla en tu computadora

Desde la carpeta del proyecto:

```powershell
python -m http.server 8000
```

y abrí <http://localhost:8000> en el navegador (para frenarlo: `Ctrl + C`). No abras `index.html` con doble clic: algunas cosas (como el guardado del carrito) funcionan mejor con el servidor.

## Dónde está publicada

- **Link para los clientes (bio de Instagram):** <https://bakemyday-cba.vercel.app>
- **Código:** <https://github.com/FranRivelli/bakemyday>
- La página se aloja en Vercel (proyecto `bakemyday-cba`). El repo de GitHub guarda el código y el historial de cambios.

## Actualizar la página

1. Editá el archivo (por ejemplo, un precio en `js/productos.js`) y guardalo.
2. Guardá el cambio en git y subilo a GitHub:

```powershell
git add .
git commit -m "Actualizo precios"
git push
```

3. Publicá la versión nueva en Vercel:

```powershell
vercel deploy --prod
```

4. En un minuto queda online. Si no ves el cambio, refrescá con `Ctrl + F5` (el navegador guarda una copia vieja).

Si conectás el repo a Vercel desde su panel (Project → Settings → Git → Connect Git Repository), el paso 3 deja de hacer falta: cada `git push` publica solo.

Primera vez en otra computadora: instalá Node.js, corré `npm install -g vercel`, `vercel login` y, dentro de la carpeta del proyecto, `vercel link --project bakemyday-cba`.

## Reglas del negocio implementadas

- Envío: nunca se calcula un costo; siempre dice "a coordinar (Uber/Rappi, se suma al total)".
- La dirección del retiro no aparece en la página.
- La fecha del pedido va desde "ahora + 24 h" (según la hora de Córdoba) hasta la fecha límite.
- Si hoy es posterior a la fecha límite, o ya no alcanza la anticipación mínima para llegar a esa fecha (por ejemplo, el 23/12), se muestra "Ya cerramos los pedidos" y se desactiva el botón de enviar.
- `pedidoMinimo: 0` no muestra nada sobre pedido mínimo.
- Los precios del carrito se toman siempre del catálogo actual: si cambiás un precio, se actualiza también en los carritos guardados.
