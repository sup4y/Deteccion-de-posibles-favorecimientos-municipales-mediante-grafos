from pathlib import Path
import pandas as pd

RAIZ = Path(__file__).parent
CRUDOS = RAIZ / "data" / "raw"
SALIDA = RAIZ / "data" / "processed" / "conexiones.csv"

COLUMNAS = [
    "CODIGOENTIDAD", "ENTIDAD", "TIPOENTIDAD", "ENTIDAD_DEPARTAMENTO",
    "CODIGOCONVOCATORIA", "MONTO_ADJUDICADO_ITEM_SOLES", "MONEDA",
    "RUC PROVEEDOR", "PROVEEDOR", "TIPO_PROVEEDOR",
]


def leerAdjudicaciones():
    """Lee el Excel y deja solo las adjudicaciones de municipalidades en soles."""
    df = pd.read_excel(CRUDOS / "ADJUDICACIONES2025_0.xlsx", usecols=COLUMNAS, dtype=str)
    df = df[
        (df["TIPOENTIDAD"] == "GOBIERNO LOCAL")
        & df["ENTIDAD"].str.startswith("MUNICIPALIDAD")
        & df["MONEDA"].isin(["Soles", "Nuevos Soles"])
    ].reset_index(drop=True)
    df["monto"] = pd.to_numeric(df["MONTO_ADJUDICADO_ITEM_SOLES"])
    return df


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
    """Ejecuta los pasos en orden y guarda el resultado en conexiones.csv."""
    print("Leyendo los Excel (puede tardar cerca de un minuto)...")
    adjudicaciones = leerAdjudicaciones()
    consorcios = pd.read_excel(
        CRUDOS / "CONSORCIO2025_0.xlsx", dtype=str,
        usecols=["RUC_CONSORCIO", "RUC_MIEMBRO", "MIEMBRO"],
    ).drop_duplicates(["RUC_CONSORCIO", "RUC_MIEMBRO"])

    conexiones = agruparConexiones(repartirConsorcios(adjudicaciones, consorcios))

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    conexiones.to_csv(SALIDA, index=False, encoding="utf-8")
    print(
        f"Listo: {conexiones['codMuni'].nunique()} municipalidades, "
        f"{conexiones['ruc'].nunique()} proveedores, {len(conexiones)} conexiones, "
        f"S/ {conexiones['monto'].sum():,.0f}"
    )


if __name__ == "__main__":
    main()
