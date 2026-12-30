from datetime import date

from flask import Flask, abort, jsonify, render_template, request

import alertas
import grafo

app = Flask(__name__)
conexiones = grafo.cargarConexiones()
anios = sorted(int(a) for a in conexiones["anio"].unique())
evaluados = alertas.cargarAlertas()
conAlerta = evaluados[evaluados["alerta"]]
alertaPorPar = {(f.codMuni, f.ruc): f for f in conAlerta.itertuples()}
paresEnRed = set(zip(conexiones["codMuni"], conexiones["ruc"]))
LIMITE_ALERTAS = 30


def datosAlerta(f):
    """Convierte una fila de alertas.csv en los datos que muestra la barra derecha."""
    return {
        "codMuni": f.codMuni, "municipalidad": grafo.nombreCorto(f.municipalidad), "departamento": f.departamento,
        "ruc": f.ruc, "proveedor": f.proveedor, "items": int(f.items), "itemsCompetencia": int(f.itemsCompetencia),
        "ganados": int(f.ganados), "esperado": float(f.esperado), "esperadoAjustado": float(f.esperadoAjustado),
        "fuerza": float(f.fuerza), "valorP": float(f.valorP),
        "porAnio": {anio: int(getattr(f, f"ganados{anio}", 0)) for anio in anios},
        "enRed": (f.codMuni, f.ruc) in paresEnRed,
    }


@app.get("/")
def inicio():
    """Muestra la página principal con los departamentos y una sección por año."""
    departamentos = sorted(conexiones["departamento"].unique())
    return render_template(
        "index.html", departamentos=departamentos, inicial="CUSCO",
        anios=anios, anioActual=date.today().year,
    )
 

@app.get("/api/municipalidades")
def municipalidades():
    """Devuelve las municipalidades de un departamento."""
    df = conexiones[conexiones["departamento"] == request.args.get("departamento")]
    df = df.drop_duplicates("codMuni", keep="last")
    lista = [
        {"codigo": codigo, "nombre": grafo.nombreCorto(nombre)}
        for codigo, nombre in df[["codMuni", "municipalidad"]].itertuples(index=False)
    ]
    return jsonify(sorted(lista, key=lambda m: m["nombre"]))


@app.get("/api/grafo")
def datosGrafo():
    """Devuelve un grafo por año según departamento, municipalidad y procesos ganados."""
    municipalidad = request.args.get("municipalidad")
    minimo = request.args.get("minimo", default=3, type=int)
    df = conexiones[
        (conexiones["departamento"] == request.args.get("departamento"))
        & (conexiones["procesos"] >= minimo)
    ]
    if municipalidad:
        df = df[df["codMuni"] == municipalidad]
    df = df.assign(alerta=[par in alertaPorPar for par in zip(df["codMuni"], df["ruc"])])
    return jsonify([
        {"anio": anio, **grafo.aCytoscape(grafo.construir(df[df["anio"] == anio]))}
        for anio in anios
    ])


@app.get("/api/alertas")
def listaAlertas():
    """Devuelve las alertas del departamento o de la municipalidad, de la más fuerte a la más débil."""
    df = conAlerta[conAlerta["departamento"] == request.args.get("departamento")]
    municipalidad = request.args.get("municipalidad")
    if municipalidad:
        df = df[df["codMuni"] == municipalidad]
    return jsonify(
        total=len(df),
        evaluados=len(evaluados),
        alertasPais=len(conAlerta),
        lista=[datosAlerta(f) for f in df.head(LIMITE_ALERTAS).itertuples()],
    )


@app.get("/api/nodo/<nodo>")
def detalleNodo(nodo):
    """Devuelve las conexiones de un nodo en todos los años para la barra derecha."""
    esMuni = nodo.startswith("m")
    df = conexiones[conexiones["codMuni" if esMuni else "ruc"] == nodo[1:]]
    if df.empty:
        abort(404)
    otro = "ruc" if esMuni else "codMuni"
    grupos = df.groupby(otro).agg(
        nombre=("proveedor" if esMuni else "municipalidad", "last"),
        departamento=("departamento", "last"),
        monto=("monto", "sum"),
        procesos=("procesos", "sum"),
        procesosConsorcio=("procesosConsorcio", "sum"),
    ).sort_values("monto", ascending=False)
    porAnio = df.pivot_table(index=otro, columns="anio", values="procesos", aggfunc="sum", fill_value=0)
    ultimo = df.iloc[-1]
    return jsonify(
        tipo="Municipalidad" if esMuni else "Proveedor",
        nombre=ultimo["municipalidad"] if esMuni else ultimo["proveedor"],
        codigo=f"Código SEACE {nodo[1:]}" if esMuni else f"RUC {nodo[1:]}",
        monto=float(df["monto"].sum()),
        montoPorAnio={int(a): float(m) for a, m in df.groupby("anio")["monto"].sum().items()},
        conexiones=[
            {
                "nombre": c.nombre if esMuni else grafo.nombreCorto(c.nombre),
                "detalle": f"RUC {c.Index}" if esMuni else c.departamento,
                "monto": float(c.monto),
                "procesos": int(c.procesos),
                "procesosConsorcio": int(c.procesosConsorcio),
                "porAnio": {int(a): int(n) for a, n in porAnio.loc[c.Index].items()},
                "alerta": datosAlerta(f) if (f := alertaPorPar.get((nodo[1:], c.Index) if esMuni else (c.Index, nodo[1:]))) else None,
            }
            for c in grupos.itertuples()
        ],
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
