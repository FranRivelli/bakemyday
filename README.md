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

## Publicarla en GitHub Pages (primera vez)

1. Entrá a <https://github.com/new> con tu usuario **FranRivelli**.
2. Nombre del repositorio: `bakemyday`. Dejalo **Public** y **sin** README, `.gitignore` ni licencia (el proyecto ya los trae). Tocá *Create repository*.
3. En la carpeta del proyecto (si todavía no hiciste el repo local, antes corré `git init -b main`, `git add .` y `git commit -m "Primera versión"`):

```powershell
git remote add origin https://github.com/FranRivelli/bakemyday.git
git branch -M main
git push -u origin main
```

4. En GitHub: **Settings → Pages**. En *Build and deployment* elegí **Source: Deploy from a branch**, **Branch: `main`** y carpeta **`/ (root)`**. Guardá.
5. Esperá 1–2 minutos. La página queda en **<https://franrivelli.github.io/bakemyday/>**. Ese es el link para la bio de Instagram.

## Actualizar la página

1. Editá el archivo (por ejemplo, un precio en `js/productos.js`) y guardalo.
2. Subí el cambio:

```powershell
git add .
git commit -m "Actualizo precios"
git push
```

3. En 1–2 minutos GitHub Pages publica la versión nueva. Si no ves el cambio, refrescá con `Ctrl + F5` (el navegador guarda una copia vieja).

También podés editar los archivos directo desde la web de GitHub (ícono del lápiz → *Commit changes*), sin usar la terminal.

## Reglas del negocio implementadas

- Envío: nunca se calcula un costo; siempre dice "a coordinar (Uber/Rappi, se suma al total)".
- La dirección del retiro no aparece en la página.
- La fecha del pedido va desde "ahora + 24 h" (según la hora de Córdoba) hasta la fecha límite.
- Si hoy es posterior a la fecha límite, o ya no alcanza la anticipación mínima para llegar a esa fecha (por ejemplo, el 23/12), se muestra "Ya cerramos los pedidos" y se desactiva el botón de enviar.
- `pedidoMinimo: 0` no muestra nada sobre pedido mínimo.
- Los precios del carrito se toman siempre del catálogo actual: si cambiás un precio, se actualiza también en los carritos guardados.
