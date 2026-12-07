from flask import Flask, abort, jsonify, render_template, request

import grafo

app = Flask(__name__)
conexiones = grafo.cargarConexiones()


@app.get("/")
def inicio():
    """Muestra la página principal con la lista de departamentos."""
    departamentos = sorted(conexiones["departamento"].unique())
    return render_template("index.html", departamentos=departamentos, inicial="CUSCO")


@app.get("/api/municipalidades")
def municipalidades():
    """Devuelve las municipalidades de un departamento."""
    df = conexiones[conexiones["departamento"] == request.args.get("departamento")]
    lista = [
        {"codigo": codigo, "nombre": grafo.nombreCorto(nombre)}
        for codigo, nombre in df[["codMuni", "municipalidad"]].drop_duplicates().itertuples(index=False)
    ]
    return jsonify(sorted(lista, key=lambda m: m["nombre"]))


@app.get("/api/grafo")
def datosGrafo():
    """Devuelve el grafo según departamento, municipalidad y procesos ganados."""
    municipalidad = request.args.get("municipalidad")
    minimo = request.args.get("minimo", default=3, type=int)
    df = conexiones[
        (conexiones["departamento"] == request.args.get("departamento"))
        & (conexiones["procesos"] >= minimo)
    ]
    if municipalidad:
        df = df[df["codMuni"] == municipalidad]
    return jsonify(grafo.aCytoscape(grafo.construir(df)))


@app.get("/api/nodo/<nodo>")
def detalleNodo(nodo):
    """Devuelve todas las conexiones de un nodo para la barra derecha."""
    esMuni = nodo.startswith("m")
    df = conexiones[conexiones["codMuni" if esMuni else "ruc"] == nodo[1:]]
    if df.empty:
        abort(404)
    df = df.sort_values("monto", ascending=False)
    primero = df.iloc[0]
    return jsonify(
        tipo="Municipalidad" if esMuni else "Proveedor",
        nombre=primero["municipalidad"] if esMuni else primero["proveedor"],
        codigo=f"Código SEACE {nodo[1:]}" if esMuni else f"RUC {nodo[1:]}",
        monto=float(df["monto"].sum()),
        conexiones=[
            {
                "nombre": c.proveedor if esMuni else grafo.nombreCorto(c.municipalidad),
                "detalle": f"RUC {c.ruc}" if esMuni else c.departamento,
                "monto": c.monto,
                "procesos": c.procesos,
                "procesosConsorcio": c.procesosConsorcio,
            }
            for c in df.itertuples()
        ],
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
