# Supabase: pedidos abiertos/cerrados + tarjeta de sellos

Supabase es la base de datos y el sistema de cuentas de la página. Es gratis (plan Free). Con esto funciona:

- **Abrir y cerrar los pedidos** desde `/admin`, sin tocar código.
- **Tarjeta de sellos:** los clientes pueden crear una cuenta (con email y contraseña, o con Google), ver su tarjeta en `/mi-tarjeta` y sumar sellos con cada pedido señado o pagado.
- **Panel `/admin`:** Fran y Abril ven los pedidos pendientes, los marcan como señados o pagados (suma el sello), les avisan por WhatsApp que están listos y los marcan como entregados, ajustan sellos a mano, entregan premios y cambian la configuración.

Reglas que garantiza la base de datos (no el navegador):

- Cada cliente ve **solo sus propios datos**. Las y los admins ven todo.
- Los sellos **solo se suman desde `/admin`** (más el sello de bienvenida, que se puede apagar).
- Pedir **sin cuenta sigue siendo posible**. Si Supabase se cae, la página sigue funcionando y los pedidos salen por WhatsApp igual.

> **Si ya tenías funcionando el interruptor de pedidos** (Pasos 1 a 4 de la versión anterior de esta guía), no repitas nada: ya corriste `schema.sql` y `fidelidad.sql`, y las claves ya están en `js/supabase-config.js`. Empezá directamente en el **Paso 5**.

---

## Paso 1 · Crear el proyecto en Supabase

1. Entrá a <https://supabase.com> → **Start your project** → ingresá con GitHub o con un email.
2. **New project** (si te pide una organización, creá una: el nombre da igual).
3. Completá:
   - **Name:** `bakemyday`
   - **Database Password:** inventá una contraseña larga y guardala en tu gestor de contraseñas. (No se usa en la página.)
   - **Region:** `South America (São Paulo)`
   - **Plan:** Free
4. **Create new project** y esperá 1 o 2 minutos.

## Paso 2 · Correr el SQL (tablas y seguridad)

Son **dos archivos, en este orden**. Para cada uno: menú **SQL Editor** → **New query** → pegar todo el contenido → **Run**. Tiene que decir **Success**.

1. [`supabase/schema.sql`](supabase/schema.sql): crea `ajustes` (abierto/cerrado) y `admins`.
   **Antes de pegarlo**, buscá la parte final `-- 6) Admins` y cambiá los emails de ejemplo por los reales de Fran y Abril, **en minúsculas**:
   ```sql
   insert into public.admins (email) values
     ('email-de-fran@ejemplo.com'),
     ('email-de-abril@ejemplo.com')
   ```
2. [`supabase/fidelidad.sql`](supabase/fidelidad.sql): crea la tarjeta de sellos (configuración, perfiles, pedidos, tarjetas, movimientos y premios), las reglas de seguridad y las funciones que usa `/admin`.

Verificación: **Table Editor** → tienen que estar `ajustes`, `admins`, `fidelidad_config`, `perfiles`, `pedidos`, `tarjetas`, `movimientos_sellos` y `premios`.

## Paso 3 · Cuentas de las y los admins

Un admin es una cuenta cuyo email está en la tabla `admins` **y** tiene el email confirmado. Las dos condiciones son obligatorias: sin email confirmado, nadie puede hacerse pasar por admin.

1. Menú **Authentication** → **Users** → **Add user** → **Create new user**.
2. Poné el email (el mismo que está en `admins`) y una contraseña larga.
3. Tildá **Auto Confirm User** → **Create user**. Repetí para la otra persona.

Para agregar o quitar a alguien más después (SQL Editor):

```sql
insert into public.admins (email) values ('nuevo@ejemplo.com');
delete from public.admins where email = 'viejo@ejemplo.com';
```

> Ya no hay que "cerrar el registro público" como decía la versión anterior: ahora los clientes **necesitan** poder registrarse (Paso 5). Es seguro igual, porque ser cliente no da ningún permiso de admin.

## Paso 4 · Claves en la página

1. **Project Settings** (engranaje) → **API** (o **API Keys**).
2. Copiá la **Project URL** y la clave pública (**anon public** o **Publishable key**, `sb_publishable_…`).
3. Pegalas en [`js/supabase-config.js`](js/supabase-config.js):
   ```js
   const SUPABASE_CONFIG = {
     url: "https://abcdefghijkl.supabase.co",
     anonKey: "sb_publishable_..."
   };
   ```

⚠️ **Nunca pegues la clave `service_role` ni la `secret`** (ni en el código, ni en un mensaje, ni en el repo, que es público). Dan control total de la base. La clave pública sí es segura de publicar: lo que protege los datos son las reglas de seguridad (RLS) de los dos archivos SQL.

---

## Paso 5 · Permitir que los clientes se registren

1. **Authentication** → **Sign In / Providers** (en algunas versiones: **Providers**) → **Email**.
2. Dejá activados:
   - **Enable Email provider**
   - **Allow new users to sign up** (acá se activa el registro; si estaba desactivado por la guía vieja, **activalo**)
   - **Confirm email** (el cliente tiene que confirmar su email; así nadie suma sellos con emails falsos o ajenos)
3. En la misma pantalla, **Minimum password length: 8** (la página ya pide 8 como mínimo).
4. **Save**.

## Paso 6 · Direcciones (URL) a las que Supabase puede volver

Los mails de confirmación y de recuperar contraseña, y el ingreso con Google, vuelven a la página `/mi-tarjeta/`. Supabase solo vuelve a direcciones que estén en su lista.

1. **Authentication** → **URL Configuration**.
2. **Site URL:** `https://bakemyday-cba.vercel.app`
3. **Redirect URLs** → **Add URL**, una por una:
   - `https://bakemyday-cba.vercel.app/mi-tarjeta/`
   - *(solo si querés probar en tu computadora)* `http://localhost:8000/mi-tarjeta/`
4. **Save**.

Ojo con la barra final (`/mi-tarjeta/`): tiene que estar escrita igual. Si falta una dirección, los links de los mails llevan a la página principal en vez de a "Mi tarjeta" y parece que "no pasó nada".

## Paso 7 · Que los mails lleguen a los clientes (importante)

Por defecto, Supabase manda los mails de confirmación con su propio servicio de prueba, y ese servicio **solo entrega a los emails del equipo del proyecto** (los de la organización) y tiene un límite muy bajo por hora (hoy 2). Es decir: con la configuración por defecto, **un cliente real no recibe el mail de confirmación** y no puede terminar de registrarse. Según [la documentación de Supabase](https://supabase.com/docs/guides/auth/auth-smtp), ese servicio es solo para probar y recomiendan configurar tu propio servidor de correo (SMTP) para uso real.

Pasos:

1. **Recomendado: Brevo** (<https://www.brevo.com>), gratis hasta 300 mails por día y sin tarjeta. Creá la cuenta y verificá el email desde el que van a salir los mails (por ejemplo, el Gmail de Bake My Day). Alternativas gratuitas: Resend, o el SMTP de una cuenta de Google con "contraseña de aplicación".
2. En Brevo: **SMTP & API** → **SMTP**. Ahí están los cuatro datos: **servidor (host)**, **puerto**, **usuario (login)** y **contraseña SMTP** (se genera con *Generate a new SMTP key*).
3. En Supabase: **Authentication** → **Emails** → **SMTP Settings** (en algunas versiones: **Project Settings** → **Authentication** → **SMTP Settings**) → **Enable custom SMTP**.
4. Completá: **Sender email** (el email verificado), **Sender name** `Bake My Day`, host, puerto, usuario y contraseña. **Save**.
5. **Authentication** → **Rate Limits**: subí el límite de mails por hora a algo razonable (por ejemplo 30 o más).

La contraseña SMTP es un secreto: se pega **solo en Supabase**, nunca en el código.

⚠️ **Las claves SMTP de Brevo caducan** al año y también si pasan **90 días sin usarse**. Si un cliente dice que no le llega el mail de confirmación y todo lo demás está bien, lo primero que hay que hacer es generar una clave nueva en Brevo (**SMTP & API** → **Generar una nueva clave SMTP**) y pegarla en Supabase (**Authentication → Emails → SMTP Settings → Password**).

**Textos en español (opcional pero recomendado):** en **Authentication** → **Emails** → **Templates** editá *Confirm signup* y *Reset password*. Dejá siempre el enlace `{{ .ConfirmationURL }}`. Por ejemplo, para confirmar la cuenta:

- **Asunto:** `Confirmá tu cuenta de Bake My Day`
- **Cuerpo:**
  ```html
  <h2>¡Hola!</h2>
  <p>Tocá el botón para confirmar tu cuenta de Bake My Day y activar tu tarjeta de sellos:</p>
  <p><a href="{{ .ConfirmationURL }}">Confirmar mi cuenta</a></p>
  <p>Si no creaste una cuenta, ignorá este mail.</p>
  ```

Y para recuperar contraseña (*Reset password*), asunto `Cambiá tu contraseña de Bake My Day`, mismo estilo con el botón "Elegir una contraseña nueva".

## Paso 8 · Ingresar con Google

Es opcional. Hay que crear una "aplicación" en Google y conectarla a Supabase. Google se va a ver como *"Ir a mbuycwfuhjiiazcqhary.supabase.co"* en la pantalla de permisos: es normal con el plan gratis.

**En Google Cloud** (<https://console.cloud.google.com>, con la cuenta de Google que quieras usar para esto):

1. Arriba, selector de proyectos → **Proyecto nuevo** → nombre `bakemyday` → **Crear**.
2. Menú → **APIs y servicios** → **Pantalla de consentimiento de OAuth** (o **Google Auth Platform**) → **Comenzar**:
   - **Nombre de la app:** `Bake My Day`
   - **Correo de asistencia:** tu email
   - **Público:** **Externo**
   - **Datos de contacto:** tu email → aceptar → **Crear**
3. En esa misma sección, **Público** (Audience) → **Publicar la app** (pasar de "En pruebas" a **"En producción"**). Si queda en pruebas, solo pueden ingresar los emails que cargues como "usuarios de prueba". Como solo se piden email y perfil básico, no requiere verificación de Google.
4. **Credenciales** (Clients) → **Crear credenciales** → **ID de cliente de OAuth** → tipo **Aplicación web** → nombre `Bake My Day web`:
   - **Orígenes autorizados de JavaScript:** `https://bakemyday-cba.vercel.app`
   - **URI de redireccionamiento autorizados:** `https://mbuycwfuhjiiazcqhary.supabase.co/auth/v1/callback`
   - **Crear**.
5. Google muestra el **ID de cliente** y el **Secreto del cliente**. Copiá los dos.

**En Supabase:**

1. **Authentication** → **Sign In / Providers** → **Google**.
2. Activá **Enable Sign in with Google**, pegá el **Client ID** y el **Client Secret** → **Save**.

El secreto de cliente es una contraseña: se pega **solo en Supabase**. Si se filtra, se genera uno nuevo en Google Cloud.

Notas:

- Quien ingresa con Google ya tiene el email verificado: recibe el sello de bienvenida al instante y la página le pide nombre y WhatsApp.
- Google **no deja ingresar desde el navegador interno de Instagram o Facebook**. La página lo detecta y avisa que abran el link en Chrome o Safari; con email y contraseña no hay problema.
- Si Google dice "redirect_uri_mismatch", la dirección del paso 4 no coincide **exactamente** con la del callback de Supabase (copiala desde **Authentication → Providers → Google → Callback URL**).

## Paso 9 · Prueba completa (con un email tuyo que no sea admin)

1. En una ventana privada abrí `https://bakemyday-cba.vercel.app/mi-tarjeta/` y creá una cuenta con tu email.
2. Te tiene que llegar el mail de confirmación (mirá también Spam). Tocá el enlace: tiene que abrir "Mi tarjeta" con **1 sello** de bienvenida.
3. En la página principal, armá un pedido y enviá: arriba del formulario dice "Estás pidiendo con tu cuenta", y el mensaje de WhatsApp trae un código `BMD-####`.
4. En `/admin` → **Pedidos** tiene que aparecer pendiente. Tocá **Señado** o **Pagado completo**: el cliente suma el sello (si el pedido supera la compra mínima). Después podés tocar **Entregado**: no suma un segundo sello.
5. En "Mi tarjeta" (botón **Actualizar**) tiene que aparecer el sello nuevo.
6. Probá también **Ingresar con Google** desde Chrome y **Olvidé mi contraseña**.
7. Para limpiar la prueba: **Authentication** → **Users** → buscá tu cuenta de prueba → **⋯** → **Delete user**.

## Paso 10 · Usar el panel `/admin`

Entrá escribiendo `https://bakemyday-cba.vercel.app/admin` (no hay ningún enlace desde la página pública) con tu email y contraseña de admin.

- **Pedidos:** lista de pedidos pendientes, con o sin cuenta. En cada uno:
  - **Señado / Pagado completo:** marcá cuando llegó la plata. Si el cliente tiene cuenta y el total llega a la compra mínima, **ahí se le suma el sello** (una sola vez por pedido, aunque después pase de señado a pagado y lo entregues). Se pide confirmación antes. **Antes de marcar, controlá el detalle, el total y que el dinero haya llegado**: el total lo manda el navegador del cliente, así que esa revisión es lo que evita sellos de más.
  - **Efectivo:** en el formulario el efectivo solo se puede elegir si el cliente retira (con envío el saldo es por transferencia). Si elige efectivo, tiene que escribir con cuánto paga, y el pedido muestra "Paga en efectivo con: $X (vuelto a preparar: $Y)" para tener el cambio listo.
  - **Pedido listo:** abre WhatsApp con el cliente y un mensaje armado para avisarle que ya puede retirarlo o que se coordina el envío.
  - **Entregado:** cierra el pedido. Si todavía no se había sumado el sello (nunca se marcó el pago), se suma en ese momento. Avisa si el pedido no figura como señado ni pagado.
  - **Cancelar** descarta el pedido. Si ya se le había sumado el sello, no se resta solo: restalo a mano desde **Clientes**.
  - Si ves "Falta actualizar la base de datos", corré otra vez [`supabase/fidelidad.sql`](supabase/fidelidad.sql) completo en el SQL Editor (no borra datos).
- **Premios:** los clientes con cuenta que ganaron un premio lo ven al armar su pedido ("¡Ganaste un premio!") y deciden si lo suman gratis a ese pedido. Si lo suman, queda anotado en el detalle del pedido (por ejemplo "Premio: Bolsita de galletitas x6 (gratis)") y el premio pasa a canjeado solo. Si el pedido se cancela, el premio vuelve a quedar disponible. Esta pestaña muestra los premios que todavía **no** usaron (códigos `PRM-####`) por si se lo querés entregar aparte (tocá "Canjeado"), y los últimos canjeados.
- **Códigos promocionales** (en **Ajustes**): creás códigos como `LANZAMIENTO` con un descuento en porcentaje o en pesos, y opcionalmente un pedido mínimo, una fecha de vencimiento y un máximo de usos en total. Los clientes **con cuenta** lo escriben al armar el pedido ("¿Tenés un código promocional?"), la base lo valida y el descuento se aplica al total (la seña también se calcula sobre el total con descuento). **Cada persona puede usar un código una sola vez**; si el pedido se cancela, el código vuelve a poder usarse. Podés pausar o borrar un código cuando quieras, y ver cuántas veces se usó. Los pedidos guardan el código y el descuento. El sello de la tarjeta se calcula sobre el total **ya con descuento**. Quien pide sin cuenta no puede usar códigos (se le invita a ingresar).
- **Aviso arriba de la página** (en **Ajustes**): una franja verde arriba de todo para avisar fechas de cierre, vacaciones o novedades. Escribís el texto, tildás "Mostrar el aviso" y guardás; cuando ya no haga falta, lo destildás. No bloquea los pedidos (eso es el interruptor "Pedidos abiertos"). **Se activa una sola vez** corriendo [`supabase/aviso-pagina.sql`](supabase/aviso-pagina.sql) en el SQL Editor (no borra datos); ese archivo deja cargado el aviso del cierre de fin de año.
- **Cierre automático** (en **Ajustes**): elegís un día y una hora y desde ese momento la página deja de tomar pedidos sola (muestra el mensaje de pedidos cerrados), aunque alguien la tenga abierta. Para volver a abrir, usá el interruptor "Pedidos abiertos" (borra el cierre vencido). Se activa una sola vez corriendo [`supabase/cierre-programado.sql`](supabase/cierre-programado.sql); ese archivo deja programado el cierre del 21/12/2026 a las 12:00. Ojo: el cierre es de la página (igual que el interruptor): no frena a quien arme el pedido a mano por fuera de la web.
- **Productos de la página** (en **Ajustes**): lista con todos los productos y una tilde en cada uno. Si destildás uno y tocás "Guardar productos", desaparece de la página y nadie lo puede pedir (si alguien lo tenía en el pedido, se le saca solo); cuando lo volvés a tildar, reaparece. Es distinto de "Agotado" (`disponible: false` en `js/productos.js`), que deja el producto a la vista pero sin poder pedirlo. **Se activa una sola vez** corriendo [`supabase/productos-ocultos.sql`](supabase/productos-ocultos.sql) en el SQL Editor (no borra datos). Los cambios se ven en la página al abrirla o actualizarla.
- **Dónde retira (pedido listo):** en los pedidos para retirar aparece un selector "Retira en:" con las dos direcciones (Bv. San Juan 550 y 27 de Abril 359). El mensaje de WhatsApp de "Pedido listo" sale con la dirección elegida y el link de Google Maps de esa dirección; la última que elegiste queda como la de siempre en el panel. Las direcciones están en la lista `RETIROS` de `admin/admin.js`.
- **Ajustes:** interruptor de pedidos abiertos/cerrados con su mensaje; y la configuración de la tarjeta (cantidad de sellos, compra mínima, sello de bienvenida y premios por sello). Los cambios valen para los sellos que se sumen desde ese momento.

## Borrar la cuenta de un cliente (si lo pide)

Los clientes lo piden por WhatsApp desde el link que tiene "Mi tarjeta". Para hacerlo:

1. En `/admin` → **Clientes** → abrí al cliente → al final de la ficha, **Borrar la cuenta de este cliente**. Te pide escribir `BORRAR` para confirmar.
2. Se borran su perfil, su tarjeta, sus sellos y sus premios. Sus pedidos **quedan guardados pero sin cuenta asociada**. Ojo: el texto del pedido incluye el nombre, teléfono y dirección que cargó. Si pide que también los borremos (el aviso de privacidad lo ofrece, y vale igual para quienes pidieron sin cuenta), borrá esas filas en **Table Editor** → `pedidos`.

El botón no deja borrar cuentas de admin ni la tuya. Si hace falta, también se puede borrar desde Supabase: **Authentication** → **Users** → buscá el email → **⋯** → **Delete user**.

> Si el botón dice "Falta actualizar la base de datos", corré otra vez [`supabase/fidelidad.sql`](supabase/fidelidad.sql) completo en el SQL Editor (se puede volver a correr sin perder datos) o solo la función `borrar_cliente` que está cerca del final de la sección de funciones.

⚠️ No borres a las cuentas de admin por error desde Supabase.

## Avisos por mail: pedido nuevo y cuenta nueva

Cada vez que entra un pedido (con o sin cuenta) o alguien confirma una cuenta, la base le manda un mail a las direcciones que elijas (por ejemplo, Fran y Abril). Usa **Brevo**, el mismo servicio de los mails de confirmación, gratis hasta 300 mails por día.

Con este aviso, **los pedidos sin cuenta también se guardan** en la base y aparecen en `/admin` (sin cliente asociado, por lo que no suman sello). El pedido sigue saliendo por WhatsApp como siempre. Para evitar abusos, se aceptan como máximo 30 pedidos sin cuenta por hora.

**1. Instalar** (una sola vez): en Supabase → **SQL Editor** → **New query**, pegá todo [`supabase/avisos.sql`](supabase/avisos.sql) → **Run**. Tiene que decir "Success". Se puede volver a correr sin problema.

**2. Crear la clave de Brevo para enviar mails:**
1. En Brevo, arriba a la derecha tocá tu nombre → **SMTP & API** → pestaña **API Keys** (no la de SMTP, que sirve para otra cosa).
2. **Generate a new API key**, ponele de nombre `avisos` y copiala (empieza con `xkeysib-`). Brevo la muestra una sola vez.
3. No actives ninguna restricción de IPs: las direcciones de Supabase cambian.

**3. Cargar los datos en Supabase:** en el **SQL Editor** pegá esto, **cambiando los tres datos entre comillas**, y tocá **Run**:

```sql
update public.avisos_config set
  brevo_api_key   = 'PEGÁ_ACÁ_LA_CLAVE_xkeysib',
  remitente_email = 'el-mail-con-el-que-se-envian-los-mails-de-la-web@ejemplo.com',
  destinatarios   = array['mail-de-fran@ejemplo.com', 'mail-de-abril@ejemplo.com']
where id = 1;
```

- `remitente_email` tiene que ser un remitente **verificado en Brevo** (**Senders, Domains & Dedicated IPs** → **Senders**). Usá el mismo que pusiste como remitente en Supabase (Paso 7).
- Esa clave queda guardada solo dentro de la base; nadie la puede leer desde la web. **No la pegues en el repositorio ni en el chat.**

**4. Probar:** corré `select public.probar_aviso();`. Si falta algo, te lo dice en el resultado. Si está todo bien, en 1 o 2 minutos llega un mail de prueba (mirá también **Correo no deseado** y avisá a Abril que lo haga).

**Cambiar o apagar los avisos**
- Cambiar los mails que reciben: volvé a correr el bloque del punto 3 solo con `destinatarios`.
- Apagarlos un tiempo: `update public.avisos_config set activo = false where id = 1;` (y `true` para volver a prenderlos).

**Si no llega ningún mail:** los envíos quedan registrados. En Supabase → **Logs** → **Postgres** se ven los errores (empiezan con "aviso por mail"). En Brevo, **Transactional** → **Logs** muestra cada mail enviado o rechazado. Lo más común: el remitente no está verificado en Brevo, o la clave está mal copiada.

---

## Si algo no anda

| Pasa esto | Qué revisar |
|---|---|
| `/admin` dice "Falta conectar Supabase" | Falta la URL o la clave en `js/supabase-config.js`, o falta el `git push`. |
| `/admin`: "Sin permiso" | El email no está en `admins` (Table Editor), está escrito distinto, o no está confirmado (Authentication → Users). |
| `/admin` avisa "falta instalar" la tarjeta | No corriste `supabase/fidelidad.sql` (Paso 2). |
| El cliente no recibe el mail de confirmación | Es el Paso 7: sin SMTP propio, Supabase solo entrega a emails del equipo. Revisá también Spam y el límite por hora. |
| El link del mail abre la página principal y no "Mi tarjeta" | Falta la dirección en **URL Configuration → Redirect URLs** (Paso 6), o está escrita distinto. |
| El link del mail dice "vencido" | Los links duran poco y sirven una sola vez. En "Mi tarjeta" hay un botón para reenviar el mail. |
| "User already registered" / el email ya existe | Esa persona ya tiene cuenta (quizá con Google). Que use **Ingresar** o **Olvidé mi contraseña**. |
| Google: "access blocked" o solo entran algunos | Falta **publicar** la app en Google (Paso 8, punto 3). |
| Google: "redirect_uri_mismatch" | La URI de redirección en Google Cloud no es idéntica al callback de Supabase. |
| El pedido de un cliente no aparece en `/admin` | Puede haber pedido con la sesión vencida (el aviso se lo dice en la página): igual se anota, pero sin cliente. Sumá el sello a mano desde **Clientes**. |
| No llegan los avisos de pedidos o cuentas nuevas | Revisá la sección "Avisos por mail": corré `select public.probar_aviso();` y mirá los logs de Brevo. |
| El proyecto se "pausó" | El plan gratis pausa los proyectos tras 1 semana sin actividad. Entrá a Supabase y tocá **Restore**. Mientras, la página pública sigue funcionando y los pedidos salen por WhatsApp. |

## Cómo funciona la seguridad (por si te lo preguntan)

- **El repositorio de GitHub es público.** Por eso el código solo tiene la URL del proyecto y la clave pública, que están pensadas para ser públicas. La seguridad la dan el inicio de sesión y las reglas de la base (RLS), no esconder esos datos.
- Cada cliente puede leer solo **su** perfil, tarjeta, pedidos, movimientos y premios; y crear pedidos **solo a su nombre**. Quien no tiene cuenta solo puede anotar un pedido por una función de la base que valida el tamaño y limita a 30 por hora. No puede sumarse sellos, ni entregarse premios, ni tocar datos de otros.
- Sumar sellos, entregar pedidos, canjear premios y cambiar la configuración exige ser admin (email en `admins` **y** confirmado). Lo aplica la base de datos, así que no se puede saltear tocando la página.
- El panel y la página usan solo la clave pública y la sesión de quien ingresó; **nunca** la clave `service_role`.
- Las contraseñas no las ve nadie del equipo: las guarda Supabase (cifradas).
- `/admin` y `/mi-tarjeta` no se indexan en Google (`noindex`) ni se guardan en caché.
- Datos que se guardan de cada cliente con cuenta: nombre, WhatsApp, email, su tarjeta y sus pedidos. Se usan solo para la tarjeta de sellos y se borran cuando el cliente lo pide.
