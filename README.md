# Bake My Day · página web

Página estática (HTML + CSS + JavaScript, sin frameworks ni build) para tomar pedidos de dulces navideños y mandarlos por WhatsApp.

## Qué archivo tocar para cada cosa

| Quiero… | Archivo | Qué cambiar |
|---|---|---|
| Cambiar un precio | `js/productos.js` | el número `precio` del producto (sin puntos: `18000`) |
| Ocultar / mostrar un producto | panel `/admin` → Ajustes | lista "Productos de la página" (se activa una vez con `supabase/productos-ocultos.sql`) |
| Marcar un producto agotado | `js/productos.js` | `disponible: true` → `disponible: false` |
| Agregar / quitar un producto | `js/productos.js` | copiar o borrar un bloque `{ ... }` entero |
| Abrir / cerrar los pedidos | panel `/admin` → Ajustes | interruptor y mensaje, sin tocar código (configuración inicial en `SUPABASE.md`) |
| Sumar sellos, entregar pedidos y premios | panel `/admin` | pestañas Pedidos, Clientes y Premios |
| Cambiar cantidad de sellos, premios o compra mínima | panel `/admin` → Ajustes | sección "Tarjeta de sellos" |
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

3. Listo: Vercel está conectado al repo, así que cada `git push` publica solo. En 1 o 2 minutos queda online. Si no ves el cambio, refrescá con `Ctrl + F5` (el navegador guarda una copia vieja).

Primera vez en otra computadora: instalá Git y cloná el repo (`git clone https://github.com/FranRivelli/bakemyday.git`). No hace falta instalar nada de Vercel para actualizar.

## Reglas del negocio implementadas

- Envío: nunca se calcula un costo; siempre dice "a coordinar (Uber/Rappi, se suma al total)".
- La dirección del retiro no aparece en la página.
- No hay fecha límite de pedidos: la fecha elegible empieza en "ahora + 24 h" (según la hora de Córdoba) y no tiene tope.
- Pedidos abiertos o cerrados: se guarda en Supabase y se cambia desde `/admin` (solo emails de la tabla `admins`). Cerrado = aviso arriba con el mensaje, botones de agregar y de enviar desactivados, catálogo visible. Si Supabase no responde, la página funciona como si estuviera abierta.
- La página pública no tiene ningún enlace al panel; `/admin` lleva `noindex`.

## Tarjeta de sellos (fidelidad)

Toda la configuración (Supabase, mails, Google) está en `SUPABASE.md`; las tablas y la seguridad, en `supabase/schema.sql` y `supabase/fidelidad.sql`.

- Las cuentas de clientes son **opcionales**: se puede pedir sin cuenta, como siempre. Se registran con email y contraseña o con Google, en `/mi-tarjeta`.
- Con cuenta, cada pedido se guarda con un código `BMD-####` que viaja en el mensaje de WhatsApp. Los pedidos sin cuenta también se anotan en segundo plano (sin cliente asociado) para poder avisar por mail; ver `supabase/avisos.sql`.
- Los sellos **solo los suma una persona del equipo** desde `/admin` (al marcar el pedido como señado o pagado, o si no, al entregarlo; solo si llega a la compra mínima y una sola vez por pedido) o a mano. La única excepción es el sello de bienvenida, que se puede apagar en Ajustes.
- **Avisos por mail** (pedido nuevo y cuenta nueva) a las direcciones que se configuren, por Brevo; se instalan con `supabase/avisos.sql` y la sección "Avisos por mail" de `SUPABASE.md`. La clave de Brevo vive solo en la base.
- Los premios ganados aparecen al armar el pedido y la clienta decide si los suma gratis (queda en el detalle del pedido y en el mensaje de WhatsApp). También se pueden entregar aparte y marcar como canjeados desde `/admin`.
- **Códigos promocionales** (ej. `LANZAMIENTO` = 10%): se crean en `/admin` → Ajustes; los clientes con cuenta los escriben al pedir y el descuento se aplica al total (y a la seña). Una vez por cuenta. Lo valida la base (`crear_pedido`, `validar_codigo`), no la página.
- Si falla el guardado del pedido o Supabase se cae, el pedido sale igual por WhatsApp.
- La cuenta de un cliente se borra a pedido (ver `SUPABASE.md`); sus pedidos quedan anónimos.
- El repositorio es público: en el código solo hay la clave pública de Supabase. Las claves `service_role`, el secreto de Google y la contraseña SMTP **nunca** van al repo.
- La seña es del 50% por transferencia, obligatoria para confirmar (se cambia con `seniaPorcentaje`).
- `pedidoMinimo: 0` no muestra nada sobre pedido mínimo.
- Los precios del carrito se toman siempre del catálogo actual: si cambiás un precio, se actualiza también en los carritos guardados.
