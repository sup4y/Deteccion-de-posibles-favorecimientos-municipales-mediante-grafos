import re

import networkx as nx
import pandas as pd

import prepararDatos


def cargarConexiones():
    """Lee conexiones.csv y lo genera primero si no existe."""
    if not prepararDatos.SALIDA.exists():
        prepararDatos.main()
    return pd.read_csv(prepararDatos.SALIDA, dtype={"codMuni": str, "ruc": str})


def nombreCorto(municipalidad):
    """Acorta el nombre oficial y marca las provinciales con '(prov.)'."""
    corto = re.sub(r"^MUNICIPALIDAD\s+(DISTRITAL|PROVINCIAL)?\s*(DE\s+|DEL\s+)?", "", municipalidad)
    return f"{corto} (prov.)" if " PROVINCIAL " in municipalidad else corto


def construir(conexiones):
    """Crea el grafo bipartito: nodos 'm' municipalidades y nodos 'e' proveedores."""
    g = nx.Graph()
    for c in conexiones.itertuples():
        muni, prov = f"m{c.codMuni}", f"e{c.ruc}"
        g.add_node(muni, bipartite=0, tipo="municipalidad", nombre=nombreCorto(c.municipalidad))
        g.add_node(prov, bipartite=1, tipo="proveedor", nombre=c.proveedor, ruc=c.ruc)
        g.add_edge(muni, prov, monto=c.monto, procesos=c.procesos, alerta=bool(c.alerta))
    return g


def aCytoscape(g):
    """Convierte el grafo al formato que dibuja Cytoscape.js."""
    montos = dict(g.degree(weight="monto"))
    nodos = [
        {"data": {"id": n, "monto": montos[n], **{k: v for k, v in d.items() if k != "bipartite"}}}
        for n, d in g.nodes(data=True)
    ]
    aristas = []
    for a, b, d in g.edges(data=True):
        muni, prov = (a, b) if a.startswith("m") else (b, a)
        aristas.append({"data": {"id": f"{muni}-{prov}", "source": muni, "target": prov, **d}})
    return {"nodes": nodos, "edges": aristas}
