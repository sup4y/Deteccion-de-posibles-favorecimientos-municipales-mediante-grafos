// Busca un elemento de la página por su id.
const $ = (id) => document.getElementById(id);
// Da formato de soles a un número.
const soles = (n) => "S/ " + Math.round(n).toLocaleString("es-PE");
// Escribe una cantidad con su palabra en singular o plural.
const plural = (n, uno, varios) => `${n.toLocaleString("es-PE")} ${n === 1 ? uno : varios}`;
// Corta los textos largos y agrega puntos suspensivos.
const recortar =(t, max) => (t.length > max ? t.slice(0, max - 1) + "…" : t);

const cy = cytoscape({
  container: $("grafo"),
  minZoom: 0.01,
  maxZoom: 5,
  wheelSensitivity: 0.35,
  style: [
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
    { selector: "node[tipo='municipalidad']", style: { "background-color": "#58a6ff", "font-size": 18, "font-weight": "bold", "min-zoomed-font-size": 8, "z-index": 2 } },
    { selector: "node[tipo='proveedor']", style: { "background-color": "#0d1117", "border-width": 2, "border-color": "#79c0ff" } },
    { selector: "edge", style: { width: "data(grosor)", "line-color": "#3b5878", "curve-style": "haystack" } },
    { selector: "node.columna", style: { "text-wrap": "none", "text-valign": "center", "text-margin-y": 0, "font-size": "data(letraCol)", width: "data(tamCol)", height: "data(tamCol)" } },
    { selector: "node.columna[tipo='municipalidad']", style: { "text-halign": "left", "text-margin-x": -10 } },
    { selector: "node.columna[tipo='proveedor']", style: { "text-halign": "right", "text-margin-x": 6 } },
    { selector: "edge.columna", style: { width: "data(grosorCol)" } },
    { selector: ".apagado", style: { opacity: 0.12 } },
    { selector: "node.activo", style: { "min-zoomed-font-size": 0 } },
    { selector: "edge.activo", style: { "line-color": "#79c0ff" } },
  ],
});

// Ubica los nodos como red, o en círculo si hay una sola municipalidad.
function vistaRed() {
  const munis = cy.nodes("[tipo='municipalidad']");
  if (munis.length === 1) {
    return { name: "concentric", concentric: (n) => (n.same(munis[0]) ? 2 : 1), levelWidth: () => 1, minNodeSpacing: 14, animate: false };
  }
  return { name: "fcose", animate: false, randomize: true, quality: "default", nodeSeparation: 90, idealEdgeLength: 80, nodeRepulsion: 9000 };
}

// Ubica las municipalidades a la izquierda y los proveedores a la derecha.
function vistaColumnas() {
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

// Aplica la vista elegida y ajusta el grafo a la pantalla.
function ordenar() {
  if (cy.nodes().empty()) return;
  const columnas = $("vista").value === "columnas";
  const layout = columnas ? vistaColumnas() : vistaRed();
  cy.elements().toggleClass("columna", columnas);
  cy.layout({ ...layout, fit: true, padding: 50 }).run();
}

// Pide datos al servidor y avisa si hay un error.
async function pedir(url) {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`El servidor respondió ${respuesta.status}`);
  return respuesta.json();
}

// Calcula el tamaño de los nodos, sus etiquetas y el grosor de las líneas.
function preparar({ nodes, edges }) {
  const mayor = Math.max(1, ...nodes.map((n) => n.data.monto));
  for (const { data } of nodes) {
    data.tam = 14 + 46 * Math.sqrt(data.monto / mayor);
    data.etiqueta = data.ruc ? `${recortar(data.nombre, 28)}\n${data.ruc}` : data.nombre;
  }
  for (const { data } of edges) data.grosor = Math.min(1 + (data.procesos - 1) * 0.8, 10);
  return { nodes, edges };
}

let pedido = 0;

// Pide el grafo según los filtros y lo dibuja.
async function cargarGrafo() {
  const actual = ++pedido;
  const departamento = $("departamento").value;
  const municipalidad = $("municipalidad").value;
  const lugar = municipalidad ? $("municipalidad").selectedOptions[0].text : departamento;
  const filtros = { departamento, municipalidad, minimo: $("minimo").value };
  $("estado").textContent = "Dibujando…";
  try {
    const datos = preparar(await pedir("/api/grafo?" + new URLSearchParams(filtros)));
    if (actual !== pedido) return;
    cy.elements().remove();
    cy.add(datos);
    ordenar();
    const munis = cy.nodes("[tipo='municipalidad']").length;
    if (municipalidad && munis) elegir(cy.nodes("[tipo='municipalidad']")[0]);
    else $("panel").replaceChildren(elemento("p", munis ? "Haz clic en un círculo para ver sus contratos." : "", "ayuda"));
    $("estado").textContent = cy.nodes().empty()
      ? `${lugar}: no hay conexiones con ese filtro. Prueba con menos procesos ganados.`
      : [
          lugar,
          plural(munis, "municipalidad", "municipalidades"),
          plural(cy.nodes().length - munis, "proveedor", "proveedores"),
          plural(cy.edges().length, "conexión", "conexiones"),
        ].join(" · ");
  } catch (error) {
    if (actual === pedido) $("estado").textContent = `No se pudo cargar el grafo. ${error.message}`;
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
    $("estado").textContent = `No se pudo cargar la lista de municipalidades. ${error.message}`;
  }
}

// Crea un elemento HTML con texto y clase.
function elemento(etiqueta, texto, clase = "") {
  const e = document.createElement(etiqueta);
  e.textContent = texto;
  e.className = clase;
  return e;
}

// Llena la barra derecha con los datos del nodo elegido.
async function mostrarDetalle(nodo) {
  const d = await pedir(`/api/nodo/${encodeURIComponent(nodo.id())}`);
  if (nodo.removed() || !nodo.hasClass("elegido")) return;
  const esMuni = d.tipo === "Municipalidad";
  const cantidad = esMuni
    ? plural(d.conexiones.length, "proveedor", "proveedores")
    : plural(d.conexiones.length, "municipalidad", "municipalidades");
  const lista = document.createElement("ul");
  for (const c of d.conexiones) {
    const li = elemento("li", c.nombre);
    const consorcio = c.procesosConsorcio ? ` (${c.procesosConsorcio} en consorcio, monto estimado)` : "";
    li.append(
      elemento("small", c.detalle),
      elemento("small", `${soles(c.monto)} · ${plural(c.procesos, "proceso", "procesos")}${consorcio}`, "monto"),
    );
    lista.append(li);
  }
  $("panel").replaceChildren(
    elemento("span", d.tipo, "tipo"),
    elemento("h2", d.nombre),
    elemento("p", d.codigo, "ayuda"),
    elemento("p", `${soles(d.monto)} · ${cantidad}`, "monto"),
    elemento("small", "Incluye todo 2025, sin los filtros de la pantalla."),
    lista,
  );
  $("panel").scrollTop = 0;
}

// Quita el resaltado de todo el grafo.
function limpiarSeleccion() {
  cy.elements().removeClass("apagado activo elegido");
}

// Resalta un nodo con sus conexiones y muestra su detalle.
function elegir(nodo) {
  limpiarSeleccion();
  const cercanos = nodo.closedNeighborhood();
  cy.elements().not(cercanos).addClass("apagado");
  cercanos.addClass("activo");
  nodo.addClass("elegido");
  mostrarDetalle(nodo).catch((e) => $("panel").replaceChildren(elemento("p", `No se pudo cargar el detalle. ${e.message}`)));
}

cy.on("tap", "node", ({ target }) => elegir(target));
cy.on("tap", (e) => { if (e.target === cy) limpiarSeleccion(); });

// Acerca o aleja desde el centro de la pantalla.
const zoom = (factor) => cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
$("acercar").onclick = () => zoom(1.4);
$("alejar").onclick = () => zoom(1 / 1.4);
$("ajustar").onclick = () => cy.fit(undefined, 50);
$("departamento").onchange = cambiarDepartamento;
$("filtros").onsubmit = (e) => { e.preventDefault(); cargarGrafo(); };
$("vista").onchange = ordenar;

$("estado").textContent = "Elige los filtros y presiona Aplicar.";
cambiarDepartamento();
