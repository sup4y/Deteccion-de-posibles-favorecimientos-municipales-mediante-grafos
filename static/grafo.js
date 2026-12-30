// Busca un elemento de la página por su id.
const $ = (id) => document.getElementById(id);
// Da formato de soles a un número.
const soles = (n) => "S/ " + Math.round(n).toLocaleString("es-PE");
// Escribe una cantidad con su palabra en singular o plural.
const plural = (n, uno, varios) => `${n.toLocaleString("es-PE")} ${n === 1 ? uno : varios}`;
// Corta los textos largos y agrega puntos suspensivos.
const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + "…" : t);
// Escribe un número con un decimal como máximo.
const decimal = (n) => n.toLocaleString("es-PE", { maximumFractionDigits: 1 });
// Escribe una probabilidad pequeña como "1 en N".
const unoEn = (p) => (p * 1e6 < 1 ? "menos de 1 en un millón" : `1 en ${Math.round(1 / p).toLocaleString("es-PE")}`);

const ROJO = "#f85149";
const PALETAS = {
  2023: { muni: "#3fb950", prov: "#56d364", linea: "#2b5236" },
  2024: { muni: "#a371f7", prov: "#bc8cff", linea: "#4b3a70" },
  2025: { muni: "#58a6ff", prov: "#79c0ff", linea: "#3b5878" },
  2026: { muni: "#d29922", prov: "#e3b341", linea: "#6b5320" },
};

let pedido = 0;
let elegido = null;
let alertasActuales = null;

// Arma el estilo de Cytoscape con los colores de un año.
function estilo(colores) {
  return [
    {
      selector: "node",
      style: {
        width: "data(tam)", height: "data(tam)",
        label: "data(etiqueta)", color: "#e6edf3", "font-size": 10,
        "text-wrap": "wrap", "text-valign": "bottom", "text-margin-y": 4,
        "text-outline-color": "#0d1117", "text-outline-width": 2,
        "min-zoomed-font-size": 11,
      },
    },
    { selector: "node[tipo='municipalidad']", style: { "background-color": colores.muni, "font-size": 18, "font-weight": "bold", "min-zoomed-font-size": 8, "z-index": 2 } },
    { selector: "node[tipo='proveedor']", style: { "background-color": "#0d1117", "border-width": 2, "border-color": colores.prov } },
    { selector: "edge", style: { width: "data(grosor)", "line-color": colores.linea, "curve-style": "haystack" } },
    { selector: "node.columna", style: { "text-wrap": "none", "text-valign": "center", "text-margin-y": 0, "font-size": "data(letraCol)", width: "data(tamCol)", height: "data(tamCol)" } },
    { selector: "node.columna[tipo='municipalidad']", style: { "text-halign": "left", "text-margin-x": -10 } },
    { selector: "node.columna[tipo='proveedor']", style: { "text-halign": "right", "text-margin-x": 6 } },
    { selector: "edge.columna", style: { width: "data(grosorCol)" } },
    { selector: ".apagado", style: { opacity: 0.12 } },
    { selector: "node.activo", style: { "min-zoomed-font-size": 0 } },
    { selector: "edge.activo", style: { "line-color": colores.prov } },
    { selector: "edge[?alerta]", style: { "line-color": ROJO, "z-index": 3 } },
    { selector: "node.alerta[tipo='proveedor']", style: { "border-color": ROJO, "border-width": 3 } },
  ];
}

// Prepara la sección de un año: su grafo, sus colores y sus botones de zoom.
function crearGrafico(seccion) {
  const anio = Number(seccion.dataset.anio);
  const colores = PALETAS[anio] ?? PALETAS[2025];
  seccion.style.setProperty("--color", colores.muni);
  const cy = cytoscape({
    container: seccion.querySelector(".grafo"),
    minZoom: 0.01,
    maxZoom: 5,
    wheelSensitivity: 0.35,
    style: estilo(colores),
  });
  cy.on("tap", "node", ({ target }) => elegir(target.id()));
  cy.on("tap", (e) => { if (e.target === cy) limpiarSeleccion(); });
  seccion.querySelector(".acercar").onclick = () => zoom(cy, 1.4);
  seccion.querySelector(".alejar").onclick = () => zoom(cy, 1 / 1.4);
  seccion.querySelector(".ajustar").onclick = () => cy.fit(undefined, 30);
  return { anio, cy, colores, estado: seccion.querySelector(".estado") };
}

// Ubica los nodos como red, o en círculo si hay una sola municipalidad.
function vistaRed(cy) {
  const munis = cy.nodes("[tipo='municipalidad']");
  if (munis.length === 1) {
    return { name: "concentric", concentric: (n) => (n.same(munis[0]) ? 2 : 1), levelWidth: () => 1, minNodeSpacing: 14, animate: false };
  }
  return { name: "fcose", animate: false, randomize: true, quality: "default", nodeSeparation: 90, idealEdgeLength: 80, nodeRepulsion: 9000 };
}

// Ubica las municipalidades a la izquierda y los proveedores a la derecha.
function vistaColumnas(cy) {
  const munis = cy.nodes("[tipo='municipalidad']").sort((a, b) => b.data("monto") - a.data("monto"));
  const orden = new Map(munis.map((n, i) => [n.id(), i]));
  const altura = (n) => {
    const vecinos = n.neighborhood("node").map((v) => orden.get(v.id()));
    return vecinos.reduce((a, b) => a + b, 0) / vecinos.length;
  };
  const alturas = new Map(cy.nodes("[tipo='proveedor']").map((n) => [n.id(), altura(n)]));
  const provs = cy.nodes("[tipo='proveedor']").sort((a, b) => alturas.get(a.id()) - alturas.get(b.id()));

  const alto = Math.max(munis.length * 64, provs.length * 26);
  const ancho = Math.min(Math.max(500, alto), 4000);
  munis.forEach((n) => { n.data({ tamCol: n.data("tam"), letraCol: Math.min(48, (alto / munis.length) * 0.6) }); });
  provs.forEach((n) => { n.data({ tamCol: 10 + n.data("tam") / 5, letraCol: 14 }); });
  cy.edges().forEach((e) => { e.data("grosorCol", e.data("grosor") * 2); });
  const posiciones = {};
  munis.forEach((n, i) => { posiciones[n.id()] = { x: 0, y: ((i + 0.5) * alto) / munis.length }; });
  provs.forEach((n, i) => { posiciones[n.id()] = { x: ancho, y: ((i + 0.5) * alto) / provs.length }; });
  return { name: "preset", positions: posiciones };
}

// Aplica la vista elegida a un grafo y lo ajusta a su sección.
function ordenar({ cy }) {
  if (cy.nodes().empty()) return;
  const columnas = $("vista").value === "columnas";
  const layout = columnas ? vistaColumnas(cy) : vistaRed(cy);
  cy.elements().toggleClass("columna", columnas);
  cy.layout({ ...layout, fit: true, padding: 30 }).run();
}

// Pide datos al servidor y avisa si hay un error.
async function pedir(url) {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`El servidor respondió ${respuesta.status}`);
  return respuesta.json();
}

// Calcula tamaños, etiquetas y grosores con la misma escala para todos los años.
function preparar(anios) {
  const nodos = anios.flatMap((a) => a.nodes);
  const mayor = nodos.reduce((m, n) => Math.max(m, n.data.monto), 1);
  for (const { data } of nodos) {
    data.tam = 14 + 46 * Math.sqrt(data.monto / mayor);
    data.etiqueta = data.ruc ? `${recortar(data.nombre, 28)}\n${data.ruc}` : data.nombre;
  }
  for (const { data } of anios.flatMap((a) => a.edges)) data.grosor = Math.min(1 + (data.procesos - 1) * 0.8, 10);
  return anios;
}

// Dibuja el grafo de un año y escribe cuántos nodos y conexiones tiene.
function dibujar(g, datos) {
  g.cy.elements().remove();
  g.cy.add({ nodes: datos?.nodes ?? [], edges: datos?.edges ?? [] });
  const conAlerta = g.cy.edges("[?alerta]");
  conAlerta.connectedNodes().addClass("alerta");
  ordenar(g);
  const munis = g.cy.nodes("[tipo='municipalidad']").length;
  g.estado.textContent = munis
    ? [
        plural(munis, "municipalidad", "municipalidades"),
        plural(g.cy.nodes().length - munis, "proveedor", "proveedores"),
        plural(g.cy.edges().length, "conexión", "conexiones"),
        ...(conAlerta.length ? [plural(conAlerta.length, "alerta", "alertas")] : []),
      ].join(" · ")
    : "Sin conexiones con este filtro.";
}

// Pide los grafos de todos los años según los filtros y los dibuja.
async function cargarGrafos() {
  const actual = ++pedido;
  const departamento = $("departamento").value;
  const municipalidad = $("municipalidad").value;
  const lugar = municipalidad ? $("municipalidad").selectedOptions[0].text : departamento;
  const filtros = { departamento, municipalidad, minimo: $("minimo").value };
  $("resumen").textContent = "Dibujando…";
  try {
    const [grafos, alertas] = await Promise.all([
      pedir("/api/grafo?" + new URLSearchParams(filtros)),
      pedir("/api/alertas?" + new URLSearchParams({ departamento, municipalidad })),
    ]);
    if (actual !== pedido) return;
    const anios = preparar(grafos);
    for (const g of graficos) dibujar(g, anios.find((a) => a.anio === g.anio));
    $("resumen").textContent = `${lugar} · procesos ganados por año: ${$("minimo").selectedOptions[0].text}`;
    alertasActuales = { ...alertas, lugar };
    if (municipalidad) elegir(`m${municipalidad}`);
    else mostrarAlertas();
  } catch (error) {
    if (actual === pedido) $("resumen").textContent = `No se pudo cargar el grafo. ${error.message}`;
  }
}

// Llena la lista de municipalidades del departamento elegido, sin dibujar.
async function cambiarDepartamento() {
  const departamento = $("departamento").value;
  $("municipalidad").replaceChildren(new Option("Todas", ""));
  try {
    const lista = await pedir("/api/municipalidades?" + new URLSearchParams({ departamento }));
    if (departamento !== $("departamento").value) return;
    $("municipalidad").replaceChildren(new Option("Todas", ""), ...lista.map((m) => new Option(m.nombre, m.codigo)));
  } catch (error) {
    $("resumen").textContent = `No se pudo cargar la lista de municipalidades. ${error.message}`;
  }
}

// Crea un elemento HTML con texto y clase.
function elemento(etiqueta, texto, clase = "") {
  const e = document.createElement(etiqueta);
  e.textContent = texto;
  e.className = clase;
  return e;
}

// Muestra un dato por año, cada uno con el color de su año.
function fichas(valores, formato) {
  const caja = elemento("span", "", "fichas");
  for (const { anio, colores } of graficos) {
    const valor = valores[anio] ?? 0;
    const ficha = elemento("span", `${anio}: ${valor ? formato(valor) : "–"}`, valor ? "ficha" : "ficha cero");
    ficha.style.setProperty("--color", colores.prov);
    caja.append(ficha);
  }
  return caja;
}

// Resume en una línea por qué un par municipalidad–proveedor es una alerta.
function textoAlerta(a) {
  return `Ganó ${a.ganados} de ${plural(a.items, "ítem", "ítems")} (${a.itemsCompetencia} con competencia). ` +
    `Por sorteo se esperaban ${decimal(a.esperado)}; según cómo gana en el resto de ${a.departamento}, ${decimal(a.esperadoAjustado)}. ` +
    `Probabilidad por azar: ${unoEn(a.valorP)}.`;
}

// Llena la barra derecha con el ranking de alertas del filtro actual.
function mostrarAlertas() {
  const d = alertasActuales;
  if (!d) return;
  const lista = document.createElement("ul");
  for (const a of d.lista) {
    const contenido = [
      elemento("strong", a.proveedor),
      elemento("small", `${a.municipalidad} · RUC ${a.ruc}`),
      elemento("small", textoAlerta(a), "alerta"),
      elemento("small", "Ítems ganados por año:"),
      fichas(a.porAnio, String),
    ];
    const li = document.createElement("li");
    if (a.enRed) {
      const boton = elemento("button", "", "botonAlerta");
      boton.title = "Ver este proveedor en los grafos";
      boton.append(...contenido);
      boton.onclick = () => elegir(`e${a.ruc}`);
      li.append(boton);
    } else {
      li.append(...contenido, elemento("small", "Es un consorcio: en los grafos aparece separado en sus miembros."));
    }
    lista.append(li);
  }
  $("panel").replaceChildren(
    elemento("span", "Alertas estadísticas", "tipo"),
    elemento("h2", d.lugar),
    elemento("p", d.total ? plural(d.total, "posible caso", "posibles casos") : "Sin alertas en este filtro.", "monto"),
    elemento("small", "Proveedores que ganan en una municipalidad más ítems de los que les tocarían por sorteo y más de lo que ganan en el resto de su departamento, sumando todos los años. Las líneas rojas los marcan en los grafos."),
    elemento("small", "Son posibles casos para revisar, no pruebas.", "alerta"),
    lista,
    ...(d.total > d.lista.length ? [elemento("small", `Se muestran ${d.lista.length} de ${d.total}. Elige una municipalidad para ver solo las suyas.`)] : []),
    elemento("small", `En todo el país se evaluaron ${d.evaluados.toLocaleString("es-PE")} pares con al menos 3 ítems con competencia; ${plural(d.alertasPais, "salió alerta", "salieron alerta")} después de la corrección de Benjamini-Hochberg al 5 %.`, "pie"),
  );
  $("panel").scrollTop = 0;
}

// Llena la barra derecha con los datos del nodo elegido en todos los años.
async function mostrarDetalle(id) {
  const d = await pedir(`/api/nodo/${encodeURIComponent(id)}`);
  if (id !== elegido) return;
  const esMuni = d.tipo === "Municipalidad";
  const cantidad = esMuni
    ? plural(d.conexiones.length, "proveedor", "proveedores")
    : plural(d.conexiones.length, "municipalidad", "municipalidades");
  const conexiones = [...d.conexiones].sort((a, b) => Boolean(b.alerta) - Boolean(a.alerta));
  const alertas = conexiones.filter((c) => c.alerta).length;
  const lista = document.createElement("ul");
  for (const c of conexiones) {
    const li = elemento("li", c.nombre, c.alerta ? "conAlerta" : "");
    const consorcio = c.procesosConsorcio ? ` (${c.procesosConsorcio} en consorcio, monto estimado)` : "";
    li.append(
      elemento("small", c.detalle),
      elemento("small", `${soles(c.monto)} · ${plural(c.procesos, "proceso", "procesos")}${consorcio}`, "monto"),
      fichas(c.porAnio, String),
      ...(c.alerta ? [elemento("small", `Alerta: ${textoAlerta(c.alerta)}`, "alerta")] : []),
    );
    lista.append(li);
  }
  $("panel").replaceChildren(
    elemento("span", d.tipo, "tipo"),
    elemento("h2", d.nombre),
    elemento("p", d.codigo, "ayuda"),
    elemento("p", `${soles(d.monto)} · ${cantidad}`, "monto"),
    fichas(d.montoPorAnio, soles),
    ...(alertas ? [elemento("p", plural(alertas, "alerta estadística", "alertas estadísticas"), "alerta")] : []),
    elemento("small", "Suma todos los años, sin los filtros de la pantalla. Debajo de cada nombre: procesos ganados por año."),
    lista,
  );
  $("panel").scrollTop = 0;
}

// Resalta el mismo nodo en todos los años y muestra su detalle.
function elegir(id) {
  elegido = id;
  for (const { cy } of graficos) {
    cy.elements().removeClass("apagado activo");
    const cercanos = cy.getElementById(id).closedNeighborhood();
    cy.elements().not(cercanos).addClass("apagado");
    cercanos.addClass("activo");
  }
  mostrarDetalle(id).catch((e) => $("panel").replaceChildren(elemento("p", `No se pudo cargar el detalle. ${e.message}`)));
}

// Quita el resaltado de todos los años y vuelve a mostrar las alertas.
function limpiarSeleccion() {
  elegido = null;
  for (const { cy } of graficos) cy.elements().removeClass("apagado activo");
  mostrarAlertas();
}

// Acerca o aleja un grafo desde el centro de su sección.
const zoom = (cy, factor) => cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });

const graficos = [...document.querySelectorAll(".anio")].map(crearGrafico);
$("departamento").onchange = cambiarDepartamento;
$("filtros").onsubmit = (e) => { e.preventDefault(); cargarGrafos(); };
$("vista").onchange = () => graficos.forEach(ordenar);

cambiarDepartamento();
