from pathlib import Path
import pandas as pd

RAIZ = Path(__file__).parent
CRUDOS = RAIZ / "data" / "raw"
SALIDA = RAIZ / "data" / "processed" / "conexiones.csv"
ANIOS = [2023, 2024, 2025, 2026]

COLUMNAS = [
    "CODIGOENTIDAD", "ENTIDAD", "TIPOENTIDAD", "ENTIDAD_DEPARTAMENTO",
    "CODIGOCONVOCATORIA", "N_ITEM", "MONTO_ADJUDICADO_ITEM_SOLES", "MONEDA",
    "RUC PROVEEDOR", "PROVEEDOR", "TIPO_PROVEEDOR",
]


def leerAdjudicaciones(anio):
    """Lee el Excel de un año y deja solo las adjudicaciones de municipalidades en soles."""
    archivo = CRUDOS / str(anio) / f"ADJUDICACIONES{anio}_0.xlsx"
    df = pd.read_excel(archivo, usecols=COLUMNAS, dtype=str)
    df = df[
        (df["TIPOENTIDAD"] == "GOBIERNO LOCAL")
        & df["ENTIDAD"].str.startswith("MUNICIPALIDAD")
        & df["MONEDA"].isin(["Soles", "Nuevos Soles"])
    ].reset_index(drop=True)
    df["monto"] = pd.to_numeric(df["MONTO_ADJUDICADO_ITEM_SOLES"])
    return quitarRepetidas(df)


def quitarRepetidas(df):
    """Si un mismo ganador se repite en un ítem, deja solo la fila de menor monto."""
    llave = ["CODIGOCONVOCATORIA", "N_ITEM", "RUC PROVEEDOR"]
    return df.sort_values("monto").drop_duplicates(llave).sort_index().reset_index(drop=True)


def leerConsorcios(anio):
    """Lee los miembros de cada consorcio de un año."""
    archivo = CRUDOS / str(anio) / f"CONSORCIO{anio}_0.xlsx"
    df = pd.read_excel(archivo, dtype=str, usecols=["RUC_CONSORCIO", "RUC_MIEMBRO", "MIEMBRO"])
    return df.drop_duplicates(["RUC_CONSORCIO", "RUC_MIEMBRO"])


def repartirConsorcios(adjudicaciones, consorcios):
    """Cambia cada consorcio por sus miembros y divide el monto en partes iguales."""
    df = adjudicaciones.rename_axis("fila").reset_index()
    df = df.merge(consorcios, left_on="RUC PROVEEDOR", right_on="RUC_CONSORCIO", how="left")
    df["viaConsorcio"] = df["RUC_MIEMBRO"].notna()
    df["ruc"] = df["RUC_MIEMBRO"].fillna(df["RUC PROVEEDOR"])
    df["proveedor"] = df["MIEMBRO"].fillna(df["PROVEEDOR"]).str.strip()
    df["monto"] = df["monto"] / df.groupby("fila")["fila"].transform("size")
    return df


def agruparConexiones(df):
    """Junta las filas en una sola conexión por cada par municipalidad - proveedor."""
    llave = ["CODIGOENTIDAD", "ruc"]
    conexiones = df.groupby(llave).agg(
        departamento=("ENTIDAD_DEPARTAMENTO", "first"),
        municipalidad=("ENTIDAD", "first"),
        proveedor=("proveedor", "first"),
        monto=("monto", "sum"),
        procesos=("CODIGOCONVOCATORIA", "nunique"),
    )
    enConsorcio = df[df["viaConsorcio"]].groupby(llave)["CODIGOCONVOCATORIA"].nunique()
    conexiones["procesosConsorcio"] = enConsorcio.reindex(conexiones.index, fill_value=0)
    conexiones["monto"] = conexiones["monto"].round(2)
    return conexiones.reset_index().rename(columns={"CODIGOENTIDAD": "codMuni"})


def main():
    """Procesa cada año y guarda todas las conexiones en conexiones.csv."""
    print("Leyendo los Excel de cada año (puede tardar unos minutos)...")
    partes = []
    for anio in ANIOS:
        conexiones = agruparConexiones(repartirConsorcios(leerAdjudicaciones(anio), leerConsorcios(anio)))
        conexiones.insert(0, "anio", anio)
        partes.append(conexiones)
        print(
            f"{anio}: {conexiones['codMuni'].nunique()} municipalidades, "
            f"{conexiones['ruc'].nunique()} proveedores, {len(conexiones)} conexiones, "
            f"S/ {conexiones['monto'].sum():,.0f}"
        )

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    pd.concat(partes).to_csv(SALIDA, index=False, encoding="utf-8")
    print(f"Listo: guardado en {SALIDA}")


if __name__ == "__main__":
    main()
