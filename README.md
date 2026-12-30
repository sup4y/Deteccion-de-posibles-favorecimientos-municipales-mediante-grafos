Detección de posibles favorecimientos municipales mediante grafos
=================================================================

> Proyecto personal de análisis de contrataciones públicas del Perú con **teoría de grafos** y **estadística**.

![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-000000?style=for-the-badge&logo=flask&logoColor=white)
![pandas](https://img.shields.io/badge/pandas-150458?style=for-the-badge&logo=pandas&logoColor=white)
![NumPy](https://img.shields.io/badge/NumPy-013243?style=for-the-badge&logo=numpy&logoColor=white)
![NetworkX](https://img.shields.io/badge/NetworkX-2C5BB4?style=for-the-badge)
![Cytoscape.js](https://img.shields.io/badge/Cytoscape.js-F7A41D?style=for-the-badge)
![SQL Server](https://img.shields.io/badge/SQL%20Server-CC2927?style=for-the-badge&logo=microsoftsqlserver&logoColor=white)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

Aplicación web que analiza las contrataciones de las municipalidades del Perú entre 2023 y 2026 con los datos abiertos del OECE. Representa a municipalidades y proveedores como un **grafo bipartito** y marca en rojo las parejas en que un proveedor gana **más veces de lo que se esperaría por azar**, según una prueba estadística exacta con control de falsas alarmas.

> **Importante:** una alerta es una señal estadística para decidir qué revisar primero. **No es una prueba** de favorecimiento ni de ninguna irregularidad. Un proveedor puede ganar seguido porque ofrece mejores precios, porque es especialista o porque es el único de la zona. Para llegar a una conclusión hay que revisar los expedientes en el SEACE.

Interfaz
--------

### 1. Filtros
Se elige el **departamento**, opcionalmente una **municipalidad**, y el mínimo de **procesos ganados** (1, 2, 3 o 5 o más) que debe tener una conexión para mostrarse. Los grafos se actualizan al presionar **Aplicar**.

<!-- Captura: imagenes/pasoFiltros.png -->

### 2. Un grafo por año
Se dibuja un grafo por cada año, de 2023 a 2026, cada uno con su propia paleta (verde, morado, azul y ámbar).

- **Nodos:** municipalidades y proveedores. El tamaño depende del monto, con la misma escala en los cuatro años.
- **Aristas:** el proveedor ganó al menos un proceso en esa municipalidad. El grosor depende de cuántos procesos ganó.
- **Vista:** *Red* acomoda los nodos por atracción y repulsión; *Dos columnas* pone las municipalidades a la izquierda y los proveedores a la derecha.
- **Zoom:** botones `+`, `−` y **Ver todo** en cada año.

<!-- Captura: imagenes/pasoGrafo.png -->

### 3. Barra derecha
Al hacer clic en un nodo se muestra el monto total, el monto por año y la lista de sus conexiones, con los procesos ganados en cada año y cuántos fueron en consorcio. Las conexiones con alerta aparecen primero y con borde rojo.

<!-- Captura: imagenes/pasoBarraDerecha.png -->

### 4. Alertas estadísticas
Si no hay ningún nodo elegido, la barra derecha muestra el ranking de alertas del departamento, de la más fuerte a la más débil. Cada alerta se explica en una frase:

> Ganó 5 de 5 ítems (5 con competencia). Por sorteo se esperaban 0.6; según cómo gana en el resto de LIMA, 0.7. Probabilidad por azar: 1 en 26,528.

El botón de cada alerta selecciona al proveedor en el grafo, donde la arista aparece en **rojo**.

<!-- Captura: imagenes/pasoAlertas.png -->

Datos
-----

Los datos provienen del [portal de datos abiertos del OECE](https://www.gob.pe/14272-acceder-al-portal-de-datos-abiertos-del-oece) (antes OSCE). Se descargaron tres archivos por año y se guardaron en `data/raw/<año>/`:

| Archivo | Contenido | Se usa para |
|---|---|---|
| `ADJUDICACIONES<año>_0.xlsx` | Ganador de cada ítem, monto adjudicado y entidad | Grafo y alertas |
| `POSTOR<año>_0.xlsx` | Todos los que se presentaron a cada ítem | Alertas: saber cuántos competían |
| `CONSORCIO<año>_0.xlsx` | Miembros de los consorcios ganadores | Repartir los consorcios en el grafo |

Se conservan solo las entidades de tipo **gobierno local** cuyo nombre empieza con *MUNICIPALIDAD*, y los ítems en **soles**.

| Año | Municipalidades | Proveedores | Conexiones | Monto adjudicado |
|---|---|---|---|---|
| 2023 | 1.587 | 12.903 | 23.835 | S/ 15.555 millones |
| 2024 | 1.657 | 13.981 | 25.919 | S/ 17.887 millones |
| 2025 | 1.783 | 13.850 | 26.673 | S/ 21.489 millones |
| 2026 (en curso) | 1.658 | 12.306 | 23.528 | S/ 19.790 millones |

Explicación del código
----------------------

El proyecto tiene cuatro archivos de Python. Los dos primeros preparan los datos y el tercero calcula las alertas. La primera vez que se ejecuta la aplicación, sus resultados se guardan en `data/processed/` para no volver a leer los Excel:

```
data/raw  ──►  prepararDatos.py  ──►  conexiones.csv  ──►  grafo.py + app.py  ──►  grafos y barra derecha
data/raw  ──►  alertas.py        ──►  alertas.csv     ──►  app.py             ──►  líneas rojas y ranking
```

### prepararDatos.py: de los Excel a las conexiones
Para cada año se siguen cuatro pasos:

1. `leerAdjudicaciones`: filtra municipalidades y soles.
2. `quitarRepetidas`: si un mismo ganador aparece dos veces en un ítem, deja una sola fila.
3. `repartirConsorcios`: cambia cada consorcio por sus miembros y divide el monto en partes iguales.
4. `agruparConexiones`: deja **una fila por municipalidad, proveedor y año**, con el monto y los procesos ganados.

```python
df["ruc"] = df["RUC_MIEMBRO"].fillna(df["RUC PROVEEDOR"])
df["monto"] = df["monto"] / df.groupby("fila")["fila"].transform("size")
```

Si ganó un consorcio de tres empresas, cada una recibe el proceso y un tercio del monto.

### grafo.py: el grafo bipartito
Un grafo es **bipartito** cuando sus nodos se dividen en dos grupos y las aristas solo unen nodos de grupos distintos. Aquí los grupos son las municipalidades (`m` + código) y los proveedores (`e` + RUC):

```python
g.add_node(muni, bipartite=0, tipo="municipalidad", nombre=nombreCorto(c.municipalidad))
g.add_node(prov, bipartite=1, tipo="proveedor", nombre=c.proveedor, ruc=c.ruc)
g.add_edge(muni, prov, monto=c.monto, procesos=c.procesos, alerta=bool(c.alerta))
```

Después `aCytoscape` convierte el grafo de NetworkX al formato que dibuja Cytoscape.js en el navegador.

### alertas.py: ¿gana más de lo normal?
Contar cuántas veces gana un proveedor no basta: no es lo mismo ganar 5 veces compitiendo contra 12 postores que ganar 5 veces siendo el único. Por eso se compara lo que **ganó** con lo que **se esperaría por azar**.

#### 1. Probabilidad por sorteo
En cada ítem se reúnen los ganadores y los postores. Si el ganador se eligiera al azar, la probabilidad de cada participante sería:

$$p_i = \frac{k_i}{n_i} \qquad k_i = \text{ganadores del ítem}, \quad n_i = \text{participantes del ítem}$$

```python
filas["n"] = filas.groupby(ITEM)["ruc"].transform("size")
filas["k"] = filas.groupby(ITEM)["gano"].transform("sum")
filas["p"] = filas["k"] / filas["n"]
```

Los consorcios se evalúan tal como se presentaron, sin repartirlos, porque el archivo de consorcios solo trae los miembros de los que **ganaron**. Repartir solo a esos inflaría las probabilidades de los ganadores.

#### 2. Observado y esperado
Por cada pareja municipalidad–proveedor se suman los ítems ganados $G$ y lo esperado $E = \sum p_i$, juntando los cuatro años.

#### 3. Fuerza en el departamento
Algunos proveedores ganan más porque son mejores o más baratos en general. Para no castigarlos, se mide cómo ganan en las **otras** municipalidades del mismo departamento:

$$F = \max\left(1,\ \frac{G_{\text{fuera}} + 1}{E_{\text{fuera}} + 1}\right)$$

```python
totales = pares.groupby(["ruc", "departamento"])[["ganados", "esperado"]].transform("sum")
fuerza = (totales["ganados"] - pares["ganados"] + 1) / (totales["esperado"] - pares["esperado"] + 1)
return np.maximum(1.0, fuerza)
```

- El **+1** (suavizado de Laplace) evita que unos pocos datos den una fuerza exagerada.
- El **máximo con 1** impide que la fuerza baje la probabilidad: si gana poco en otras partes, eso no lo vuelve más sospechoso aquí.

#### 4. Esperado ajustado
Cada probabilidad se multiplica por la fuerza, $p_i' = \min(1,\ p_i \cdot F)$, y se suma $E' = \sum p_i'$. Solo se evalúan las parejas con **3 o más ítems con competencia**, es decir, ítems con más participantes que ganadores.

#### 5. Valor p exacto
El número de ítems que ganaría por azar sigue una distribución **Poisson-binomial**: una suma de ensayos con probabilidades distintas. Su distribución se calcula exactamente con programación dinámica:

```python
distribucion = np.array([1.0])
for p in probabilidades:
    distribucion = np.append(distribucion * (1 - p), 0) + np.insert(distribucion * p, 0, 0)
return min(1.0, float(distribucion[int(ganados):].sum()))
```

`distribucion[j]` es la probabilidad de haber ganado exactamente `j` ítems. Con cada ítem nuevo, o pierde y sigue en `j`, o gana y pasa a `j + 1`, como en el triángulo de Pascal pero con una probabilidad distinta en cada fila. El valor p es la probabilidad de ganar **al menos** $G$ ítems.

#### 6. Corrección de Benjamini-Hochberg
Al evaluar miles de parejas, algunas saldrían raras por pura suerte. La corrección de Benjamini-Hochberg ordena los valores p y fija un umbral para que, como máximo, el 5 % de las alertas sean falsas alarmas ($q = 0{,}05$):

```python
orden = np.sort(valoresP)
pasan = orden <= np.arange(1, len(orden) + 1) / len(orden) * Q
umbral = orden[pasan].max() if pasan.any() else -1.0
return valoresP <= umbral
```

El $i$-ésimo valor p más pequeño se compara con $\frac{i}{m} \cdot q$. El mayor que pasa define el umbral, y todas las parejas con un valor p menor o igual son alerta.

### app.py: el servidor
Al iniciar, `app.py` carga `conexiones.csv` y `alertas.csv` (si no existen, los genera) y atiende estas rutas:

| Ruta | Devuelve |
|---|---|
| `/` | La página principal |
| `/api/municipalidades?departamento=` | Las municipalidades del departamento para el filtro |
| `/api/grafo?departamento=&municipalidad=&minimo=` | Un grafo por año, con las aristas de alerta marcadas |
| `/api/alertas?departamento=&municipalidad=` | El ranking de alertas, hasta 30 |
| `/api/nodo/<nodo>` | El detalle de un nodo para la barra derecha |

Ejemplo paso a paso: San Miguel y CCODEINGESA
---------------------------------------------

La Municipalidad Distrital de San Miguel (Lima) adjudicó entre 2023 y 2026 cinco ítems a *Constructora Contratistas de Ingeniería S.A. – CCODEINGESA* (RUC 20416167509). En los cinco hubo competencia y la empresa ganó todos:

| Año | Convocatoria | Participantes $n$ | $p = 1/n$ | $p' = p \cdot F$ | Monto (S/) |
|---|---|---|---|---|---|
| 2023 | 897630 | 12 | 0,0833 | 0,0968 | 6.016.521,58 |
| 2024 | 1031564 | 9 | 0,1111 | 0,1291 | 707.911,62 |
| 2024 | 1065856 | 8 | 0,1250 | 0,1452 | 188.369,64 |
| 2025 | 1112831 | 13 | 0,0769 | 0,0894 | 1.228.476,24 |
| 2026 | 1243185 | 5 | 0,2000 | 0,2324 | 474.138,36 |
| **Total** | | | $E = 0{,}5964$ | $E' = 0{,}6929$ | **8.615.417,44** |

**Fuerza.** En el resto de Lima ganó 3 ítems cuando se esperaban 2,4428. Por ejemplo, en Santiago de Surco se presentó a 4 ítems y no ganó ninguno.

$$F = \max\left(1,\ \frac{3 + 1}{2{,}4428 + 1}\right) = 1{,}1618$$

**Valor p.** Como ganó los 5, la probabilidad de ganar al menos 5 es la de ganar todos:

$$0{,}0968 \times 0{,}1291 \times 0{,}1452 \times 0{,}0894 \times 0{,}2324 = 3{,}77 \times 10^{-5} \approx \text{1 en 26.528}$$

**Decisión.** El umbral de Benjamini-Hochberg es $1{,}40 \times 10^{-4}$. Como $3{,}77 \times 10^{-5}$ es menor, la pareja es **alerta**.

El mismo cálculo se repite en SQL Server con [`consultas/verificarAlerta.sql`](consultas/verificarAlerta.sql) y da exactamente los mismos números que la aplicación.

Resultados
----------

| Indicador | Valor |
|---|---|
| Parejas municipalidad–proveedor evaluadas | 17.072 |
| Alertas | **48** |
| Municipalidades con alguna alerta | 41 de 1.003 evaluadas |
| Proveedores con alguna alerta | 48 de 7.643 evaluados |
| Departamentos con alertas | 16 (Cusco 13, Lima 6) |
| Umbral del valor p | $1{,}40 \times 10^{-4}$ |

Ningún proveedor tiene alertas en más de una municipalidad: el patrón es local, no de empresas grandes que ganan en todo el país. Las municipalidades con más de una alerta son Huánuco (provincial, 3), Espinar, Cutervo, Villa El Salvador, Unión Asháninka y Pichari (2 cada una).

Las cinco alertas más fuertes:

| Municipalidad | Proveedor | Ganó | Esperado $E'$ | Probabilidad por azar |
|---|---|---|---|---|
| Cajamarca (Cajamarca) | Constructora Girl Power E.I.R.L. | 28 | 7,97 | 1 en 58.000 millones |
| Leoncio Prado (Huánuco) | Multyservicios Edihca E.I.R.L. | 17 | 9,22 | 1 en 7,4 millones |
| San Marcos (Áncash) | Constructora RCG Servicios Múltiples S.A.C. | 15 | 5,78 | 1 en 3,7 millones |
| Challhuahuacho (Apurímac) | Grupo Qori Consultores E.I.R.L. | 46 | 25,19 | 1 en 2,1 millones |
| Huaylas (Áncash) | Materiales y Servicios para Construcción y Distribución S.A.C. | 15 | 4,93 | 1 en 1,2 millones |

**Contraste con un diagrama de cajas.** Con el exceso $G - E'$ de las 17.072 parejas, el límite de valores atípicos ($Q_3 + 1{,}5 \cdot RIC$) es 2,65. Las 48 alertas quedan por encima. Aun así, el diagrama de cajas no reemplaza al valor p: aplica la misma regla a quien compitió 5 veces que a quien compitió 91, y no controla las falsas alarmas.

Base de datos SQL Server
------------------------

Este paso es **opcional**: la aplicación web no lo necesita. Sirve para consultar y verificar los resultados con SQL. Los datos se normalizaron en 8 tablas:

```mermaid
erDiagram
    entidades ||--o{ procesos : convoca
    procesos ||--|{ items : contiene
    items ||--o{ postulaciones : recibe
    items ||--o{ adjudicaciones : adjudica
    participantes ||--o{ postulaciones : presenta
    participantes ||--o{ adjudicaciones : gana
    participantes ||--o| consorcios : "puede ser"
    consorcios ||--|{ miembrosConsorcio : tiene
    participantes ||--o{ miembrosConsorcio : integra

    entidades {
        char codigoEntidad PK
        char ruc
        nvarchar nombre
        nvarchar tipoEntidad
        nvarchar departamento
    }
    procesos {
        int codigoConvocatoria PK
        char codigoEntidad FK
        nvarchar nomenclatura
        nvarchar descripcion
        nvarchar objetoContractual
        date fechaConvocatoria
    }
    items {
        int codigoConvocatoria PK
        int nItem PK
        nvarchar moneda
        decimal montoReferencial
        date fechaBuenaPro
    }
    participantes {
        varchar codigoParticipante PK
        nvarchar nombre
        nvarchar tipoParticipante
    }
    consorcios {
        varchar codigoConsorcio PK
        smallint anio
    }
    miembrosConsorcio {
        varchar codigoConsorcio PK
        varchar rucMiembro PK
    }
    postulaciones {
        int codigoConvocatoria PK
        int nItem PK
        varchar codigoParticipante PK
        date fechaPropuesta
    }
    adjudicaciones {
        int idAdjudicacion PK
        int codigoConvocatoria FK
        int nItem FK
        varchar codigoParticipante FK
        decimal montoAdjudicado
    }
```

Para crearla:

1. Ejecutar [`sql/crearBaseDatos.sql`](sql/crearBaseDatos.sql) en SQL Server Management Studio.
2. Importar `data/processed/contratacionesNormalizado.xlsx`, que tiene una hoja por tabla, con el **Asistente de importación y exportación de SQL Server de 64 bits**. Las hojas se importan en cuatro vueltas para respetar las llaves foráneas:
   1. `entidades`, `participantes`
   2. `procesos`, `consorcios`
   3. `items`, `miembrosConsorcio`
   4. `postulaciones`, `adjudicaciones`

Si el asistente indica que el proveedor `Microsoft.ACE.OLEDB.12.0` no está registrado, es porque se abrió la versión de 32 bits.

### Consultas

| Archivo | Función | Devuelve |
|---|---|---|
| [`ganadoresMunicipales.sql`](consultas/ganadoresMunicipales.sql) | `dbo.ganadoresMunicipales(@anio, @departamento, @municipalidad, @minimoProcesos)` | Los proveedores que ganaron en un departamento o una municipalidad, con procesos y montos |
| [`topGanadoresPais.sql`](consultas/topGanadoresPais.sql) | `dbo.topGanadoresPais(@anio)` | Las 5 empresas que más procesos municipales ganaron en el país |
| [`procesosGanadosEmpresa.sql`](consultas/procesosGanadosEmpresa.sql) | `dbo.procesosGanadosEmpresa(@anio, @ruc)` | Cada proceso que ganó una empresa: municipalidad, nomenclatura, descripción y monto |
| [`verificarAlerta.sql`](consultas/verificarAlerta.sql) | Script | El cálculo de una alerta paso a paso, para compararlo con la aplicación |

Por ejemplo, los proveedores con 3 o más procesos ganados en San Martín de Porres en 2025:

```sql
SELECT *
FROM dbo.ganadoresMunicipales(2025, N'LIMA', N'SAN MARTIN DE PORRES', 3)
ORDER BY procesosGanados DESC, montoGanado DESC;
```

![Consulta ganadoresMunicipales: San Martín de Porres 2025](imagenes/ganadoresSanMartinDePorres2025.png)

Limitaciones
------------

- **La alerta no explica la causa.** Indica que un proveedor gana más de lo esperado, no por qué.
- **El modelo supone que todos los postores tienen la misma oportunidad.** La fuerza $F$ corrige en parte a los proveedores que ganan en todo el departamento, pero no considera precios ni puntajes técnicos.
- **Solo se evalúan procesos con competencia.** Los ítems con un único postor no entran en la prueba, aunque también son una señal de riesgo.
- **Otras señales no se miden:** sobreprecios, fraccionamiento de compras, descalificaciones o vínculos entre proveedores y funcionarios.
- **2026 está incompleto**, porque el año seguía en curso cuando se descargaron los datos.

Referencias
-----------

- OECE. [Portal de datos abiertos del OECE](https://www.gob.pe/14272-acceder-al-portal-de-datos-abiertos-del-oece).
- Benjamini, Y. y Hochberg, Y. (1995). Controlling the false discovery rate: a practical and powerful approach to multiple testing. *Journal of the Royal Statistical Society: Series B*, 57(1), 289–300.
- Fazekas, M., Tóth, I. J. y King, L. P. (2016). An objective corruption risk index using public procurement data. *European Journal on Criminal Policy and Research*, 22(3), 369–397.
- Hong, Y. (2013). On computing the distribution function for the Poisson binomial distribution. *Computational Statistics & Data Analysis*, 59, 41–51.
- OCDE (2009). *Lineamientos para combatir la colusión entre oferentes en licitaciones públicas*.
