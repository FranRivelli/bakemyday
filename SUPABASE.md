# Abrir y cerrar los pedidos desde la página (Supabase)

Con esto, Fran y Abril entran a `tu-sitio/admin`, tocan un interruptor y los pedidos se abren o se cierran **sin tocar código**.

- La página pública lee de Supabase si los pedidos están abiertos o cerrados.
- Si Supabase no responde, la página funciona igual, **como si estuvieran abiertos**.
- Solo los emails que estén en la tabla `admins` pueden modificar (lo garantiza la base de datos, no el navegador).

Todo es gratis (plan Free de Supabase).

---

## Paso 1 · Crear el proyecto en Supabase

1. Entrá a <https://supabase.com> → **Start your project** → ingresá con GitHub o con un email.
2. **New project** (si te pide una organización, creá una: el nombre da igual).
3. Completá:
   - **Name:** `bakemyday`
   - **Database Password:** inventá una contraseña larga y guardala en tu gestor de contraseñas. (No la vas a usar en la página.)
   - **Region:** `South America (São Paulo)`
   - **Plan:** Free
4. **Create new project** y esperá 1 o 2 minutos hasta que termine de prepararse.

## Paso 2 · Correr el SQL (crea las tablas y la seguridad)

1. En el menú de la izquierda: **SQL Editor** → **New query**.
2. Abrí el archivo [`supabase/schema.sql`](supabase/schema.sql) de este proyecto y **copiá todo su contenido**.
3. **Antes de pegarlo**, buscá la parte final `-- 6) Admins` y cambiá los dos emails de ejemplo por los reales de Fran y Abril, **en minúsculas** (tienen que ser los mismos con los que vas a crear los usuarios en el Paso 3):
   ```sql
   insert into public.admins (email) values
     ('email-de-fran@ejemplo.com'),
     ('email-de-abril@ejemplo.com')
   ```
4. Pegalo en el editor y tocá **Run** (abajo a la derecha). Tiene que decir **Success. No rows returned**.
5. Verificación: menú **Table Editor** → tiene que haber dos tablas, `ajustes` (con 1 fila: `pedidos_abiertos = true`) y `admins` (con los dos emails).

Si te equivocaste de email, corré esto en el SQL Editor:
```sql
delete from public.admins where email = 'el-email-mal@ejemplo.com';
insert into public.admins (email) values ('el-email-bien@ejemplo.com');
```

## Paso 3 · Crear los usuarios (Fran y Abril)

1. Menú **Authentication** → **Users** → **Add user** → **Create new user**.
2. Poné el **email** (el mismo que cargaste en `admins`) y una **contraseña** (mínimo 8 caracteres, mejor larga).
3. Tildá **Auto Confirm User** (así no necesita confirmar por mail).
4. **Create user**. Repetí para la otra persona.
5. Cada uno puede cambiar su contraseña más adelante desde el mismo menú (**…** → **Send password recovery**).

**Muy importante: cerrar el registro público.** Si no, cualquiera podría crearse una cuenta:

1. **Authentication** → **Sign In / Providers** (en algunas versiones: **Providers** → **Email**).
2. Desactivá **Allow new users to sign up**.
3. Guardá (**Save**).

(Aunque alguien se registrara, no podría modificar nada si su email no está en `admins`. Pero conviene cerrarlo igual.)

## Paso 4 · Copiar las claves y pegarlas en la página

1. Menú **Project Settings** (engranaje) → **API** (o **Data API** / **API Keys**, según la versión del panel).
2. Copiá dos datos:
   - **Project URL** → algo como `https://abcdefghijkl.supabase.co`
   - **Clave pública**: la que dice **`anon` `public`** (o **Publishable key**, que empieza con `sb_publishable_…`).
3. Abrí [`js/supabase-config.js`](js/supabase-config.js) y pegalos entre las comillas:
   ```js
   const SUPABASE_CONFIG = {
     url: "https://abcdefghijkl.supabase.co",
     anonKey: "eyJhbGciOi..."   // o "sb_publishable_..."
   };
   ```

⚠️ **Nunca pegues la clave `service_role` ni la `secret`.** Esas dan control total de la base. Tienen que quedar solo en Supabase. La clave `anon`/publishable sí es segura de publicar: lo que protege la base son las reglas de seguridad (RLS) del Paso 2.

## Paso 5 · Publicar

Guardá el archivo, y desde la carpeta del proyecto:

```powershell
git add .
git commit -m "Conecto Supabase para abrir y cerrar pedidos"
git push
```

En 1 o 2 minutos queda online.

## Paso 6 · Usarlo

1. Entrá a `https://bakemyday-cba.vercel.app/admin` (escribiendo la dirección: no hay ningún botón ni enlace en la página pública).
2. Ingresá con tu email y contraseña.
3. Tocá el **interruptor grande** para abrir o cerrar los pedidos (al cerrar te pide confirmar).
4. Editá el **mensaje** que ven los clientes cuando está cerrado y tocá **Guardar mensaje**.

Cuando está **cerrado**: los clientes ven un aviso rojo arriba con tu mensaje, el catálogo (fotos y precios) sigue visible, pero los botones "Agregar" y "Enviar pedido por WhatsApp" quedan desactivados. El cambio se ve apenas recargan la página (o al volver a la pestaña después de 30 segundos).

---

## Si algo no anda

| Pasa esto | Qué revisar |
|---|---|
| `/admin` dice "Falta conectar Supabase" | No pegaste la URL y la clave en `js/supabase-config.js`, o no hiciste `git push`. |
| "Email o contraseña incorrectos" | Revisá el usuario en Authentication → Users (¿tiene el tilde Auto Confirm?). Podés mandarte un "password recovery". |
| "Sin permiso" después de ingresar | El email del usuario no está en la tabla `admins` (Table Editor → `admins`) o está escrito distinto. |
| "No se guardó: tu cuenta no tiene permiso" | Lo mismo: revisá `admins`. Y que hayas corrido todo el SQL del Paso 2. |
| El proyecto se "pausó" | En el plan gratis, Supabase pausa los proyectos tras 1 semana sin actividad. Entrá al panel de Supabase y tocá **Restore**. Mientras tanto, la página pública sigue funcionando con los pedidos abiertos. |

## Cómo funciona la seguridad (por si te lo preguntan)

- La página y el panel usan solo la clave pública. Con ella **cualquiera puede leer** la tabla `ajustes` (es solo "abierto/cerrado" y un mensaje).
- **Modificar** exige estar logueado **y** que tu email esté en `admins`. Esa regla la aplica la base de datos (Row Level Security), así que no se puede saltear tocando la página.
- Nadie puede agregar ni borrar filas de `ajustes`, ni modificar la lista `admins` desde la web: eso solo se hace desde el SQL Editor de Supabase.
- `/admin` no se indexa en Google (`noindex` en la página y en la cabecera `X-Robots-Tag`).
