USE ContratacionesMunicipales;
GO

SET NOCOUNT ON;

DECLARE @codigoEntidad char(6) = '001342';
DECLARE @ruc varchar(11) = '20416167509';
DECLARE @departamento nvarchar(20) = (SELECT departamento FROM entidades WHERE codigoEntidad = @codigoEntidad);

-- Paso 1: cada ítem municipal del departamento donde se presentó el RUC, con postores n, ganadores k y p = k / n.
WITH itemsDepartamento AS (
    SELECT DISTINCT i.codigoConvocatoria, i.nItem, p.codigoEntidad
    FROM items i
    JOIN procesos p ON p.codigoConvocatoria = i.codigoConvocatoria
    JOIN entidades e ON e.codigoEntidad = p.codigoEntidad
    JOIN adjudicaciones a ON a.codigoConvocatoria = i.codigoConvocatoria AND a.nItem = i.nItem
    WHERE e.departamento = @departamento
      AND e.tipoEntidad = N'GOBIERNO LOCAL'
      AND e.nombre LIKE N'MUNICIPALIDAD%'
      AND i.moneda IN (N'Soles', N'Nuevos Soles')
      AND a.codigoParticipante IS NOT NULL
),
participantes AS (
    SELECT codigoConvocatoria, nItem, codigoParticipante FROM postulaciones
    UNION
    SELECT codigoConvocatoria, nItem, codigoParticipante FROM adjudicaciones WHERE codigoParticipante IS NOT NULL
),
marcados AS (
    SELECT d.codigoConvocatoria, d.nItem, d.codigoEntidad, pa.codigoParticipante,
           CASE WHEN a.codigoParticipante IS NULL THEN 0 ELSE 1 END AS gano
    FROM itemsDepartamento d
    JOIN participantes pa ON pa.codigoConvocatoria = d.codigoConvocatoria AND pa.nItem = d.nItem
    LEFT JOIN adjudicaciones a ON a.codigoConvocatoria = pa.codigoConvocatoria AND a.nItem = pa.nItem
                              AND a.codigoParticipante = pa.codigoParticipante
),
conteos AS (
    SELECT *,
           COUNT(*) OVER (PARTITION BY codigoConvocatoria, nItem) AS n,
           SUM(gano) OVER (PARTITION BY codigoConvocatoria, nItem) AS k
    FROM marcados
)
SELECT codigoConvocatoria, nItem, codigoEntidad, gano, n, k, CAST(k AS float) / n AS p
INTO #itemsDelRuc
FROM conteos
WHERE codigoParticipante = @ruc;

-- Paso 3: fuerza del RUC en el resto del departamento, F = máx(1, (G_fuera + 1) / (E_fuera + 1)).
DECLARE @ganadosFuera float = (SELECT ISNULL(SUM(gano), 0) FROM #itemsDelRuc WHERE codigoEntidad <> @codigoEntidad);
DECLARE @esperadoFuera float = (SELECT ISNULL(SUM(p), 0) FROM #itemsDelRuc WHERE codigoEntidad <> @codigoEntidad);
DECLARE @fuerza float = (SELECT MAX(v) FROM (VALUES (1.0), ((@ganadosFuera + 1) / (@esperadoFuera + 1))) AS t(v));

-- Detalle: un renglón por ítem en esta municipalidad, con su probabilidad por sorteo y la ajustada.
SELECT YEAR(pr.fechaConvocatoria) AS anio,
       x.codigoConvocatoria,
       x.nItem,
       LEFT(pr.descripcion, 70) AS proceso,
       x.n AS postores,
       x.k AS ganadores,
       CAST(x.p AS decimal(9,4)) AS p,
       CAST(CASE WHEN @fuerza * x.p > 1 THEN 1 ELSE @fuerza * x.p END AS decimal(9,4)) AS pAjustada,
       x.gano
FROM #itemsDelRuc x
JOIN procesos pr ON pr.codigoConvocatoria = x.codigoConvocatoria
WHERE x.codigoEntidad = @codigoEntidad
ORDER BY anio, x.codigoConvocatoria, x.nItem;

-- Resumen: pasos 2, 3, 4 y 5 para el par municipalidad–RUC.
SELECT COUNT(*) AS items,
       SUM(CASE WHEN n > k THEN 1 ELSE 0 END) AS itemsCompetencia,
       SUM(gano) AS ganados,
       CAST(SUM(p) AS decimal(9,4)) AS esperado,
       CAST(@ganadosFuera AS int) AS ganadosFuera,
       CAST(@esperadoFuera AS decimal(9,4)) AS esperadoFuera,
       CAST(@fuerza AS decimal(9,4)) AS fuerza,
       CAST(SUM(CASE WHEN @fuerza * p > 1 THEN 1 ELSE @fuerza * p END) AS decimal(9,4)) AS esperadoAjustado,
       CASE WHEN SUM(gano) = COUNT(*) THEN EXP(SUM(LOG(CASE WHEN @fuerza * p > 1 THEN 1 ELSE @fuerza * p END))) END AS valorP,
       CASE WHEN SUM(gano) = COUNT(*) THEN CAST(ROUND(1 / EXP(SUM(LOG(CASE WHEN @fuerza * p > 1 THEN 1 ELSE @fuerza * p END))), 0) AS bigint) END AS unoEn
FROM #itemsDelRuc
WHERE codigoEntidad = @codigoEntidad;

DROP TABLE #itemsDelRuc;
