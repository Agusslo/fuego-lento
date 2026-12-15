# Fuego Lento

Plantilla web para pizzerías y restaurantes de la costa. La demo es un local inventado: una pizzería a la piedra en Villa Gesell.

El cliente arma su pizza en una pizza 3D hecha con código: elige el gusto (o mitad y mitad) y el tamaño, y los toppings caen sobre la masa. Suma empanadas, minutas, hamburguesas, postres y bebidas de la carta, y el pedido completo sale por WhatsApp.

Demo: https://agusslo.github.io/fuego-lento/

![Portada en compu](docs/compu.webp)

| Mitad y mitad | La carta | Celular |
|---|---|---|
| ![Mitad y mitad](docs/mitad.webp) | ![La carta](docs/carta.webp) | ![Celular](docs/celu.webp) |
| **Datos del pedido** | **Pedido en el celu** | |
| ![Datos del pedido](docs/pedido.webp) | ![Pedido en el celu](docs/celu-pedido.webp) | |

## Qué tiene

- **Pizza 3D sin archivos**: masa con el borde irregular y manchas de horno, salsa, queso derretido y toppings (muzzarella gratinada, tomate, jamón, morrón, cebolla, aceitunas y rúcula) instanciados con `InstancedMesh`. Se gira con el dedo o el mouse (y con los botones, desde el teclado).
- **Mitad y mitad**: cada mitad con su gusto y sus toppings. Se cobra la mitad más cara.
- **Tamaños configurables**: grande, chica, media y porción; en 3D la media y la porción se ven cortadas.
- **Carta por categorías** con precio, precio por docena y "sin stock".
- **Pedido por WhatsApp**: ítems, aclaraciones, nombre, retiro / delivery (dirección y ubicación del celu) / comer en el local, horario, forma de pago, envío y total.
- **Cartel "Abierto ahora / Cerrado · abre a las…"** con varios turnos por día, días cerrados y feriados, en la hora del local.
- Precios, descripciones y stock desde una **Google Sheet** (opcional), botón **Cómo llegar**, datos para buscadores (JSON-LD `Restaurant`) e imagen al compartir el link.

## Stack

- **[Vite](https://vite.dev)**: dev server y build. Un plugin pre-renderiza en el HTML la primera pizza y toda la carta (`src/render.js`).
- **[three.js](https://threejs.org)**: la pizza (`src/pizza.js`, `src/toppings.js`). No baja modelos, texturas ni HDRI: la luz es un `RoomEnvironment` generado en el navegador.
- **[GSAP](https://gsap.com)**: la caída de los toppings, el título letra por letra (SplitText) y la marquesina (ScrollTrigger).
- **[Lenis](https://lenis.darkroom.engineering)**: scroll suave con la rueda del mouse.

Sin framework de UI. Mientras carga el 3D se ve una foto (WebP) de la pizza en la misma pose; si el navegador no tiene WebGL queda esa foto. Respeta `prefers-reduced-motion`: sin chispas, sin giro solo y sin animaciones.

## Cómo correrlo

Necesitás Node 20.19 o más nuevo (o 22.12+).

```bash
npm install
npm run dev
```

Abrí http://localhost:5173.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo, también accesible desde el celu en la misma red. |
| `npm run build` | Build de producción en `dist/`. |
| `npm run preview` | Sirve `dist/` para probar el build. |
| `npm test` | Prueba el control de `config.js`, los horarios, la planilla, el carrito y el mensaje del pedido. |

## Usarlo para otra pizzería: `src/config.js`

Todo lo del local está en [`src/config.js`](src/config.js); el resto del código lee de ahí. Si algo está mal escrito, `npm run dev` y `npm run build` frenan y dicen qué y dónde.

| Clave | Qué es |
|---|---|
| `demo` | `true` muestra "Sitio de demostración" en el pie y "precios de ejemplo". Para un local real, `false`. |
| `nombre`, `descripcion`, `url` | Pestaña, buscadores y vista previa al compartir. `url` es la dirección final, con `/` al final. |
| `logo` | Texto, ícono SVG opcional y el dibujo del favicon. |
| `colores` | `carbon` (fondo oscuro), `crema` (fondo claro), `brasa` (botones; va con texto blanco, que sea oscuro) y `ambar` (detalles). |
| `whatsapp` | Número con código de país, sin `+` ni espacios: 54 9 + área sin 0 + número sin 15 (ej. `5492255123456`). Vacío = WhatsApp le pregunta al cliente a quién mandarlo. |
| `direccion`, `redes` | Dirección para "Cómo llegar" y los links del pie. |
| `apertura` | Un turno por línea: `{ dias: ['mar', 'mie'], abre: '20:00', cierra: '00:30' }`. Dos turnos el mismo día = dos líneas. El día que no aparece, está cerrado. Si cierra pasada la medianoche, poné la hora igual. `meses` opcional para horarios de temporada. |
| `cerrado` | Fechas que no abre ningún año, `'MM-DD'` (`'12-25'`). El turno que cruza la medianoche cuenta para el día que abre. |
| `horarios` | El texto de horarios que se lee en la página. Si cambiás `apertura`, cambiá esto también. |
| `pedido` | Textos de retiro / delivery / comer en el local (vacío = esa opción no está), costo de `envio` y formas de pago. |
| `tamanos` | Tamaños de pizza: `id` (el que usan los precios y la planilla), nombre, detalle, si se puede mitad y mitad, `vista` en 3D (`entera`, `media` o `porcion`) y `escala`. |
| `pizzas` | Nombre, descripción, `precios` por tamaño (el que falta no se vende), `toppings` que se ven en 3D (`salsa`, `muzzarella`, `aceitunas`, `jamon`, `morron`, `cebolla`, `rucula`, `tomate`) y `sinStock`. |
| `carta` | Categorías con sus ítems: nombre, descripción opcional, `precio`, `docena` (si se vende por docena) y `sinStock`. |
| `textos` | Bajada, marquesina, títulos y párrafos de la carta y del local, pie. |
| `analytics` | GoatCounter o Cloudflare Web Analytics (gratis, sin cookies). Vacío = nada. |

Después de cambiar pizzas, colores o logo, regenerá las imágenes: con `npm run dev` corriendo abrí http://localhost:5173/?posters y esperá a que la pestaña diga "Posters listos". Guarda en `public/` la foto de carga de cada pizza, `favicon.ico`, `apple-touch-icon.png` y `share.jpg`. `favicon.svg` y `site.webmanifest` salen solos de la config.

## Precios y stock desde una Google Sheet (opcional)

Para que el local cambie precios, descripciones y stock sin tocar código:

1. Armá una planilla con una fila de títulos. La única columna obligatoria es `nombre`; las demás van si las necesitás, en cualquier orden:

   | nombre | grande | chica | media | porcion | precio | docena | descripcion | stock |
   |---|---|---|---|---|---|---|---|---|
   | Muzzarella | 13500 | 10000 | 7500 | 2200 | | | | |
   | Carne cortada a cuchillo | | | | | 1600 | 17000 | | |
   | Caprese | | | | | | | | no |

   - **nombre**: igual que en `config.js` (no importan mayúsculas ni tildes).
   - **grande, chica, media, porcion**: precios de las pizzas (los `id` de `tamanos`). **precio** y **docena**: el resto de la carta. `$` y puntos se ignoran (`$ 4.500` = 4500). Celda vacía = queda el precio de `config.js`.
   - **stock**: `no` o `sin` = sin stock; `si` = vuelve a estar. Vacía = lo que diga `config.js`.
2. **Archivo → Compartir → Publicar en la Web**: elegí la hoja, formato **Valores separados por comas (.csv)** y **Publicar**. Copiá el link (termina en `output=csv`).
3. Pegalo en `cartaCsv` de `config.js` y publicá el sitio.

La planilla se lee cada vez que alguien abre la página (Google puede tardar unos minutos en mostrar un cambio). Si no carga, quedan los datos de `config.js`. Solo cambia lo que ya está en `config.js`: un producto nuevo se agrega ahí.

## Publicarlo

Es un sitio estático: `npm run build` deja todo en `dist/`, sin servidor.

### La demo: GitHub Pages

Se publica sola con cada push a `main` ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)): instala, corre `npm run build -- --base=/<repo>/` y sube `dist/`. En un repo nuevo hay que elegir una vez **Settings → Pages → Source: GitHub Actions**. GitHub Pages no es para sitios comerciales, así que es solo para la demo.

### El sitio de cada pizzería: Cloudflare Pages (gratis)

1. Pasá los datos del local a `src/config.js` (con `demo: false` y `url` con su dominio) y regenerá las imágenes con `?posters`.
2. Subí el repo a GitHub o GitLab.
3. En Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**, elegí el repo y completá:
   - Framework preset: **Vite** (o ninguno)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Variable de entorno `NODE_VERSION` = `22`
4. Cada push a la rama elegida vuelve a publicar. Queda en `<proyecto>.pages.dev` hasta que conectes el dominio.

Cloudflare sirve el sitio en la raíz del dominio: no hace falta `--base`.

#### Dominio .com.ar propio

El dominio va a nombre del local: así es suyo aunque cambie de proveedor. Los menús pueden cambiar de nombre; los pasos son estos.

1. **Registrar el dominio en [nic.ar](https://nic.ar).** Se entra con la Clave Fiscal de ARCA (nivel 2 o más). El titular es quien inicia sesión: lo hace el dueño del local, o te suma como representante desde el **Administrador de Relaciones** de ARCA (servicio de NIC Argentina). Buscá el nombre, registralo y pagá el arancel anual.
2. **Sumarlo a Cloudflare.** **Add a domain** → `tupizzeria.com.ar` → plan **Free**. Seguí sin agregar registros DNS. Al final te da **dos nameservers** (`nombre.ns.cloudflare.com`).
3. **Delegarlo.** En NIC Argentina, en el dominio, opción **Delegar**: cargá los dos nameservers de Cloudflare tal cual y confirmá. Tarda de minutos a unas horas (hasta 48 h); Cloudflare avisa por mail cuando queda **Active**.
4. **Conectarlo al sitio.** **Workers & Pages** → el proyecto → **Custom domains** → **Set up a custom domain** → `tupizzeria.com.ar` → **Activate domain**. Cloudflare crea el registro DNS y el certificado. Repetí con `www.tupizzeria.com.ar`.
5. **Una sola dirección.** **Rules → Redirect Rules** → plantilla **Redirect from WWW to root**.
6. **https.** En **SSL/TLS → Edge Certificates**, activá **Always Use HTTPS**.
7. **Avisarle al sitio su dirección.** En `config.js`, `url: 'https://tupizzeria.com.ar/'` y push: la usan la imagen al compartir y los datos para buscadores.
8. **Probar.** Abrí `https://tupizzeria.com.ar` y `http://www.tupizzeria.com.ar` (tiene que terminar en la primera, con candado) y compartí el link por WhatsApp para ver la imagen.

Los `.com.ar` se renuevan cada año en NIC Argentina, que avisa por mail antes del vencimiento.

## Estructura

```
index.html          página (la primera pizza y la carta se pre-renderizan en el build)
public/             posters WebP de cada pizza e íconos (los genera ?posters)
src/config.js       todo lo personalizable del local
src/main.js         panel "Armá tu pizza", carta, carrito y pedido
src/pizza.js        escena three.js: masa, salsa, queso, vistas y loop de render
src/toppings.js     toppings instanciados y su caída
src/menu.js         precios, mitad y mitad, carrito y planilla
src/render.js       marcado, meta tags, JSON-LD y favicon a partir de la config
src/hours.js        abierto/cerrado con turnos y feriados
src/order.js        el mensaje de WhatsApp
src/styles.css      estilos
```

## Créditos

- Tipografías **Fraunces** y **Bricolage Grotesque**, de [Google Fonts](https://fonts.google.com) (OFL).
- Base de la arquitectura: Marea Helados.
