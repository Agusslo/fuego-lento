// Todo lo personalizable del sitio. El resto del código lee de acá: no hace falta tocar nada más.
//
// Después de cambiar pizzas, colores o logo, regenerá las imágenes:
//   npm run dev  →  abrí http://localhost:5173/?posters  →  esperá a que la pestaña diga "Posters listos"
// Eso guarda en public/ la foto de carga de cada pizza, favicon.ico, apple-touch-icon.png y share.jpg
// (la imagen al compartir el link). Si algo está mal escrito, `npm run dev` y `npm run build` avisan qué.

export default {
  // true: muestra "Sitio de demostración" en el pie y la aclaración de precios de ejemplo
  demo: true,

  nombre: 'Fuego Lento', // pestaña del navegador, al compartir y en el manifiesto
  descripcion: 'Pizza a la piedra y empanadas de horno de barro, a dos cuadras del mar. Armá tu pizza y pedí por WhatsApp.',
  // Dirección publicada, terminada en /. WhatsApp necesita la URL completa para mostrar la imagen al compartir
  url: 'https://agusslo.github.io/fuego-lento/',

  logo: {
    texto: 'Fuego Lento', // en la barra, en el pie gigante y en la imagen al compartir
    // Ícono opcional (SVG con viewBox y sin width/height; pintá con currentColor). '' = solo texto
    icono: '<svg viewBox="0 0 24 30"><path d="M12 2c1.6 4.6 7.5 8.4 7.5 15.2A7.5 7.5 0 0 1 4.5 17.2c0-3.4 1.6-5.6 3.4-7.6.3 2.4 1.3 3.9 2.8 4.6C10.2 9.6 10.6 5.6 12 2z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    // Dibujo del favicon sobre un círculo de color, en una grilla de 32×32. '' = usa el ícono
    favicon: '<path d="M16 5c1.4 4 6.4 7.2 6.4 13A6.4 6.4 0 0 1 9.6 18c0-2.9 1.4-4.8 2.9-6.5.3 2 1.1 3.3 2.4 3.9C14.4 11.5 14.8 8 16 5z" fill="currentColor"/>',
  },

  // Colores de la página. brasa: botones y detalles (con texto blanco encima: que sea oscuro como para leerse)
  colores: { carbon: '#17110e', crema: '#f6ecdc', brasa: '#b8401a', ambar: '#f2a03d' },
  moneda: { simbolo: '$', idioma: 'es-AR' }, // idioma: separador de miles (es-AR → 4.500)

  // Con código de país, sin + ni espacios (Argentina: 54 9 + área sin 0 + número sin 15 → 5492255123456).
  // '' = WhatsApp le pide al cliente que elija a quién mandarlo
  whatsapp: '',
  saludoWhatsapp: '¡Hola Fuego Lento! Quiero hacer un pedido:',
  // Se muestra en "El local" con el botón "Cómo llegar" (abre Google Maps) y va en los datos para buscadores. '' = no se muestra
  direccion: 'Villa Gesell, Buenos Aires',
  redes: [], // ej. [{ nombre: 'Instagram', url: 'https://instagram.com/fuegolento' }]

  // Cuándo abre: calcula el cartel "Abierto ahora / Cerrado · abre a las…" y va en los datos para buscadores.
  // Un turno por línea: varios turnos el mismo día = varias líneas. dias: 'todos' o lista de 'lun' 'mar' 'mie'
  // 'jue' 'vie' 'sab' 'dom' (el día que no aparece, cerrado). abre y cierra: 'HH:MM' (si cierra después de
  // medianoche, poné la hora igual: '20:00' a '00:30'). meses: 1 a 12, opcional (sin meses = todo el año).
  apertura: [
    { dias: ['mar', 'mie', 'jue', 'vie', 'sab', 'dom'], abre: '12:00', cierra: '15:00' },
    { dias: ['mar', 'mie', 'jue', 'dom'], abre: '20:00', cierra: '00:30' },
    { dias: ['vie', 'sab'], abre: '20:00', cierra: '01:30' },
  ],
  // Fechas sin abrir todos los años, 'MM-DD' (feriados, vacaciones). El turno que cruza la medianoche es del día que abre
  cerrado: ['12-25', '01-01'],
  zonaHoraria: 'America/Argentina/Buenos_Aires', // la del local: el cartel no depende de dónde esté el cliente
  // Lo que se lee en "El local y horarios" (texto libre)
  horarios: [
    ['Martes a domingo', '12 a 15 h'],
    ['Martes a jueves y domingo', '20 a 0:30 h'],
    ['Viernes y sábado', '20 a 1:30 h'],
    ['Lunes', 'Cerrado'],
  ],

  // Antes de mandar el pedido por WhatsApp se piden nombre, entrega, horario y forma de pago
  pedido: {
    retiro: 'Retiro en el local', // '' = sin esa opción
    delivery: 'Delivery', // con delivery se pide la dirección (y se puede mandar la ubicación del celu)
    salon: 'Comer en el local',
    envio: 1500, // costo del delivery que se suma al total (0 = sin cargo)
    pagos: ['Efectivo', 'Transferencia', 'Mercado Pago'],
  },

  // Precios, descripciones y stock desde una Google Sheet publicada como CSV (ver README). '' = los de acá.
  // Si la planilla no carga, también se usan los de acá.
  cartaCsv: '',

  // Estadísticas de visitas gratis, sin cookies. '' = desactivado
  analytics: {
    goatcounter: '', // el código de tu sitio: si tu panel es https://fuegolento.goatcounter.com, es 'fuegolento'
    cloudflare: '', // el token de Cloudflare Web Analytics (32 letras y números)
  },

  textos: {
    bajada: 'Pizzería a la piedra · Villa Gesell',
    marquesina: ['Masa madre de 48 horas', 'Horno a leña', 'Muzzarella que estira'],
    carta: { titulo: 'La carta', bajada: 'Todo sale del mismo horno, del mediodía a la madrugada.' },
    local: {
      titulo: 'Un horno de barro a dos cuadras del mar',
      parrafos: [
        'Prendemos el horno a las diez de la mañana y no lo apagamos hasta el último pedido. La masa fermenta dos días; la muzzarella la cortamos en el momento.',
        'Si pedís por la web, el pedido llega directo a nuestro WhatsApp con el detalle y el total.',
      ],
    },
    pie: 'Pizzería a la piedra · Costa Atlántica',
  },

  // Tamaños de pizza. id: el nombre corto que usan los precios de cada pizza y la planilla.
  // mitades: se puede pedir mitad y mitad. vista: cómo se ve en 3D (entera, media o porcion). escala: tamaño en 3D
  tamanos: [
    { id: 'grande', nombre: 'Grande', detalle: '8 porciones', mitades: true, vista: 'entera', escala: 1 },
    { id: 'chica', nombre: 'Chica', detalle: '6 porciones', mitades: true, vista: 'entera', escala: 0.8 },
    { id: 'media', nombre: 'Media', detalle: 'media grande', mitades: false, vista: 'media', escala: 1 },
    { id: 'porcion', nombre: 'Porción', detalle: 'una porción', mitades: false, vista: 'porcion', escala: 1 },
  ],

  // Pizzas: precios por tamaño (el tamaño que falta no se vende en esa pizza). toppings: lo que se ve en 3D,
  // en orden: salsa, muzzarella, aceitunas, jamon, crudo, morron, cebolla, rucula, tomate. sinStock: true = no se puede pedir
  pizzas: [
    { nombre: 'Muzzarella', descripcion: 'Salsa de tomate perita, muzzarella en hebras y aceitunas verdes. La de siempre, bien hecha.', precios: { grande: 13500, chica: 10000, media: 7500, porcion: 2200 }, toppings: ['salsa', 'muzzarella', 'aceitunas'] },
    { nombre: 'Napolitana', descripcion: 'Muzzarella, rodajas de tomate, ajo laminado y orégano. Se pide con el pan en la mano.', precios: { grande: 15000, chica: 11000, media: 8300, porcion: 2500 }, toppings: ['salsa', 'muzzarella', 'tomate', 'aceitunas'] },
    { nombre: 'Especial', descripcion: 'Jamón cocido natural, morrón asado en el horno y aceitunas sobre la muzzarella.', precios: { grande: 16500, chica: 12000, media: 9000, porcion: 2700 }, toppings: ['salsa', 'muzzarella', 'jamon', 'morron', 'aceitunas'] },
    { nombre: 'Fugazzeta', descripcion: 'Cebolla blanca en pluma sobre muzzarella, sin salsa. Dorada de abajo, jugosa arriba.', precios: { grande: 15000, chica: 11000, media: 8300, porcion: 2500 }, toppings: ['muzzarella', 'cebolla', 'aceitunas'] },
    { nombre: 'Rúcula y crudo', descripcion: 'Sale del horno con muzzarella y le ponemos jamón crudo y rúcula fresca encima.', precios: { grande: 18500, chica: 13500, media: 10000 }, toppings: ['salsa', 'muzzarella', 'crudo', 'rucula'] },
    { nombre: 'Fugazza', descripcion: 'La original: masa, cebolla, aceitunas y aceite de oliva. Sin queso y sin vueltas.', precios: { grande: 11000, chica: 8500, porcion: 1800 }, toppings: ['cebolla', 'aceitunas'] },
  ],

  // El resto de la carta, por categorías (el orden de acá es el de la página). Cada ítem: nombre, descripcion
  // (opcional), precio y, si se vende así, docena (precio de la docena). sinStock: true = se ve pero no se pide.
  //
  // Una categoría con `modelo` se arma en 3D en el hero, al lado de la pizza (el selector de arriba del panel):
  //   modelo: 'empanada' | 'pancho' | 'hamburguesa' | 'papas'. armar: el título del panel.
  //   aderezos: [{ nombre, color }] sin cargo, se eligen varios (el color es el de la línea en 3D).
  //   extras: [{ nombre, precio, capas }] con cargo; capas: lo que suma en 3D (ver abajo).
  //   tamanos: [{ id, nombre }]: los ítems llevan precios: { id: precio } en vez de precio (como las pizzas).
  // Lo que cada modelo sabe dibujar, en cada ítem:
  //   empanada: repulgue 'trenza' | 'pellizco' | 'tenedor' y tono (color de la masa, '#rrggbb'): así se distingue el gusto.
  //     marca (opcional): de 1 a 3 letras de masa arriba de la empanada, como en la pizzería ('CC', 'JyQ', 'H').
  //   pancho: largo (1 = normal, hasta 1,4). Capa de extra: 'papaspay'.
  //   hamburguesa: capas de 'carne', 'queso', 'lechuga', 'tomate', 'cebolla', 'panceta' (se apilan en ese orden de abajo arriba).
  //   papas: cheddar: true. La cantidad de papas en 3D crece con el tamaño.
  carta: [
    {
      categoria: 'Empanadas',
      nota: 'Al horno de barro. La docena sale más barata.',
      modelo: 'empanada',
      armar: 'Elegí tus empanadas',
      items: [
        { nombre: 'Carne cortada a cuchillo', descripcion: 'Con huevo, aceituna y comino.', precio: 1600, docena: 17000, repulgue: 'trenza', tono: '#d6a35f', marca: 'CC' },
        { nombre: 'Jamón y queso', descripcion: 'Jamón cocido y muzzarella que se estira.', precio: 1500, docena: 16000, repulgue: 'tenedor', tono: '#e0b26a', marca: 'JyQ' },
        { nombre: 'Humita', descripcion: 'Choclo cremoso con zapallo.', precio: 1500, docena: 16000, repulgue: 'pellizco', tono: '#e8c47c', marca: 'H' },
        { nombre: 'Caprese', descripcion: 'Tomate, muzzarella y albahaca.', precio: 1500, docena: 16000, repulgue: 'pellizco', tono: '#dcab66', marca: 'C', sinStock: true },
      ],
    },
    {
      categoria: 'Panchos',
      nota: 'Pan de viena tostado en la plancha.',
      modelo: 'pancho',
      armar: 'Armá tu pancho',
      aderezos: [{ nombre: 'Mostaza', color: '#d9a21b' }, { nombre: 'Ketchup', color: '#b3261e' }, { nombre: 'Mayonesa', color: '#efe3b8' }],
      extras: [{ nombre: 'Papas pay', precio: 800, capas: ['papaspay'] }],
      items: [
        { nombre: 'Pancho clásico', descripcion: 'Salchicha de viena en pan tostado.', precio: 3500 },
        { nombre: 'Super pancho', descripcion: 'Salchicha alemana larga, para dos manos.', precio: 4800, largo: 1.3 },
      ],
    },
    {
      categoria: 'Hamburguesas',
      nota: 'Carne picada en el día, pan con sésamo.',
      modelo: 'hamburguesa',
      armar: 'Armá tu hamburguesa',
      extras: [{ nombre: 'Doble carne', precio: 3500, capas: ['carne', 'queso'] }, { nombre: 'Panceta', precio: 1500, capas: ['panceta'] }],
      items: [
        { nombre: 'Clásica', descripcion: 'Carne, cheddar, lechuga y tomate.', precio: 11500, capas: ['carne', 'queso', 'lechuga', 'tomate'] },
        { nombre: 'Del horno', descripcion: 'Provoleta, cebolla caramelizada y panceta crocante.', precio: 13500, capas: ['carne', 'queso', 'cebolla', 'panceta'] },
      ],
    },
    {
      categoria: 'Papas',
      nota: 'Cortadas en el día, en caja de cartón.',
      modelo: 'papas',
      armar: 'Pedí tus papas',
      tamanos: [{ id: 'chica', nombre: 'Chica' }, { id: 'mediana', nombre: 'Mediana' }, { id: 'grande', nombre: 'Grande' }],
      items: [
        { nombre: 'Papas fritas', descripcion: 'Doradas, con sal gruesa.', precios: { chica: 3500, mediana: 5000, grande: 6500 } },
        { nombre: 'Papas con cheddar', descripcion: 'Con cheddar fundido por encima.', precios: { chica: 4800, mediana: 6500, grande: 8000 }, cheddar: true },
      ],
    },
    {
      categoria: 'Minutas',
      items: [
        { nombre: 'Milanesa napolitana con fritas', descripcion: 'De nalga, para dos si tenés poca hambre.', precio: 16500 },
        { nombre: 'Tortilla de papas', descripcion: 'Babé o cocida, avisá en las aclaraciones.', precio: 9500 },
        { nombre: 'Fainá', descripcion: 'Para ponerle arriba a la porción.', precio: 1200 },
      ],
    },
    {
      categoria: 'Postres',
      items: [
        { nombre: 'Flan casero', descripcion: 'Con dulce de leche o crema.', precio: 5500 },
        { nombre: 'Panqueque de dulce de leche', descripcion: 'Quemado con azúcar al momento.', precio: 6000 },
      ],
    },
    {
      categoria: 'Bebidas',
      items: [
        { nombre: 'Gaseosa 1,5 L', precio: 4500 },
        { nombre: 'Agua sin gas 500 ml', precio: 2000 },
        { nombre: 'Cerveza artesanal 1 L', descripcion: 'Rubia o roja, de una cervecería de la zona.', precio: 7500 },
        { nombre: 'Vino tinto de la casa', descripcion: 'Malbec, botella.', precio: 9000 },
      ],
    },
  ],
};
