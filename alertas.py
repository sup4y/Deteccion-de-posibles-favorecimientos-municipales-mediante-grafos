import time

import numpy as np
import pandas as pd

from prepararDatos import ANIOS, CRUDOS, RAIZ, leerAdjudicaciones

SALIDA = RAIZ / "data" / "processed" / "alertas.csv"
ITEM = ["CODIGOCONVOCATORIA", "N_ITEM"]
PAR = ["codMuni", "ruc"]
MINIMO_COMPETENCIA = 3
Q = 0.05


def leerPostores(anio):
    """Lee quiénes se presentaron a cada ítem en un año."""
    archivo = CRUDOS / str(anio) / f"POSTOR{anio}_0.xlsx"
    df = pd.read_excel(archivo, dtype=str, usecols=["CODIGO_CONVOCATORIA", "N_ITEM", "RUC_CODIGO_POSTOR", "POSTOR"])
    df = df.apply(lambda columna: columna.str.strip())
    return df.rename(columns={"CODIGO_CONVOCATORIA": "CODIGOCONVOCATORIA", "RUC_CODIGO_POSTOR": "ruc", "POSTOR": "nombre"})


def armarItems(anio):
    """Paso 1: arma una fila por ítem y participante con su probabilidad por sorteo pᵢ = kᵢ / nᵢ y si ganó."""
    adjudicaciones = leerAdjudicaciones(anio).dropna(subset="RUC PROVEEDOR")
    ganadores = adjudicaciones.rename(columns={"RUC PROVEEDOR": "ruc", "PROVEEDOR": "nombre"})[ITEM + ["ruc", "nombre"]]
    postores = leerPostores(anio).merge(ganadores[ITEM].drop_duplicates(), on=ITEM)
    filas = pd.concat([ganadores, postores]).drop_duplicates(ITEM + ["ruc"])
    gano = ganadores[ITEM + ["ruc"]].drop_duplicates().assign(gano=1)
    filas = filas.merge(gano, on=ITEM + ["ruc"], how="left").fillna({"gano": 0})
    filas["n"] = filas.groupby(ITEM)["ruc"].transform("size")
    filas["k"] = filas.groupby(ITEM)["gano"].transform("sum")
    filas["p"] = filas["k"] / filas["n"]
    filas["competencia"] = filas["n"] > filas["k"]
    entidades = adjudicaciones.drop_duplicates(ITEM)[ITEM + ["CODIGOENTIDAD", "ENTIDAD", "ENTIDAD_DEPARTAMENTO"]]
    filas = filas.merge(entidades, on=ITEM).rename(
        columns={"CODIGOENTIDAD": "codMuni", "ENTIDAD": "municipalidad", "ENTIDAD_DEPARTAMENTO": "departamento"}
    )
    return filas.assign(anio=anio)


def sumarPorPar(items):
    """Paso 2: suma por par municipalidad–RUC lo observado G y lo esperado E."""
    return items.groupby(PAR).agg(
        departamento=("departamento", "last"),
        municipalidad=("municipalidad", "last"),
        proveedor=("nombre", "last"),
        items=("gano", "size"),
        itemsCompetencia=("competencia", "sum"),
        ganados=("gano", "sum"),
        esperado=("p", "sum"),
    ).reset_index()


def fuerzaEnDepartamento(pares):
    """Paso 3: F = máx(1, (G_fuera + 1) / (E_fuera + 1)) en las otras municipalidades del mismo departamento."""
    totales = pares.groupby(["ruc", "departamento"])[["ganados", "esperado"]].transform("sum")
    fuerza = (totales["ganados"] - pares["ganados"] + 1) / (totales["esperado"] - pares["esperado"] + 1)
    return np.maximum(1.0, fuerza)


def valorPExacto(probabilidades, ganados):
    """Paso 5: probabilidad de ganar al menos G ítems por azar con la Poisson-binomial por programación dinámica."""
    distribucion = np.array([1.0])
    for p in probabilidades:
        distribucion = np.append(distribucion * (1 - p), 0) + np.insert(distribucion * p, 0, 0)
    return min(1.0, float(distribucion[int(ganados):].sum()))


def corregirBenjaminiHochberg(valoresP):
    """Paso 6: marca las alertas que pasan la corrección de Benjamini-Hochberg con q = 0,05."""
    orden = np.sort(valoresP)
    pasan = orden <= np.arange(1, len(orden) + 1) / len(orden) * Q
    umbral = orden[pasan].max() if pasan.any() else -1.0
    return valoresP <= umbral


def calcularAlertas():
    """Sigue el diagrama completo y devuelve los pares evaluados, de la alerta más fuerte a la más débil."""
    items = pd.concat([armarItems(anio) for anio in ANIOS], ignore_index=True)
    pares = sumarPorPar(items)
    pares["fuerza"] = fuerzaEnDepartamento(pares)
    pares = pares[pares["itemsCompetencia"] >= MINIMO_COMPETENCIA]
    items = items.merge(pares[PAR + ["fuerza"]], on=PAR)
    items["pAjustada"] = (items["p"] * items["fuerza"]).clip(upper=1)
    items["varianza"] = items["pAjustada"] * (1 - items["pAjustada"])
    ajustes = items.groupby(PAR).agg(esperadoAjustado=("pAjustada", "sum"), varianza=("varianza", "sum"))
    pares = pares.join(ajustes, on=PAR)
    pares["z"] = (pares["ganados"] - pares["esperadoAjustado"]) / np.sqrt(pares["varianza"].where(pares["varianza"] > 0))
    probabilidades = {par: grupo.to_numpy() for par, grupo in items.groupby(PAR)["pAjustada"]}
    pares["valorP"] = [valorPExacto(probabilidades[(m, r)], g) for m, r, g in pares[PAR + ["ganados"]].itertuples(index=False)]
    pares["alerta"] = corregirBenjaminiHochberg(pares["valorP"].to_numpy())
    porAnio = items.pivot_table(index=PAR, columns="anio", values="gano", aggfunc="sum", fill_value=0)
    pares = pares.join(porAnio.rename(columns=lambda anio: f"ganados{anio}").astype(int), on=PAR)
    columnas = ["esperado", "fuerza", "esperadoAjustado", "z"]
    pares[columnas] = pares[columnas].round(4)
    return pares.drop(columns="varianza").sort_values(["valorP", "z"], ascending=[True, False])


def cargarAlertas():
    """Lee alertas.csv y lo genera primero si no existe."""
    if not SALIDA.exists():
        main()
    return pd.read_csv(SALIDA, dtype={"codMuni": str, "ruc": str})


def main():
    """Calcula las alertas de todos los años y las guarda en alertas.csv."""
    inicio = time.time()
    print("Calculando alertas (lee los Excel de adjudicaciones y postores, puede tardar unos minutos)...")
    pares = calcularAlertas()
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    pares.to_csv(SALIDA, index=False, encoding="utf-8")
    umbral = pares.loc[pares["alerta"], "valorP"].max()
    print(f"{len(pares):,} pares evaluados, {int(pares['alerta'].sum()):,} alertas (valor p <= {umbral:.2e}).")
    print(f"Listo en {time.time() - inicio:.0f} s: guardado en {SALIDA}")


if __name__ == "__main__":
    main()
