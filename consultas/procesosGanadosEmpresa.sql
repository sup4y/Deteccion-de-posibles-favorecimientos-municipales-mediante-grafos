USE ContratacionesMunicipales;
GO

-- Procesos que una empresa ganó en municipalidades en un año, con la municipalidad, lo contratado y el monto.
CREATE OR ALTER FUNCTION dbo.procesosGanadosEmpresa
(
    @anio int,
    @ruc  varchar(11)
)
RETURNS TABLE
AS
RETURN
    WITH ganadores AS (
        SELECT COALESCE(mc.rucMiembro, a.codigoParticipante) AS ruc,
               a.codigoParticipante,
               a.codigoConvocatoria,
               a.nItem,
               a.montoAdjudicado / COUNT(*) OVER (PARTITION BY a.idAdjudicacion) AS monto
        FROM adjudicaciones a
        JOIN items i ON i.codigoConvocatoria = a.codigoConvocatoria AND i.nItem = a.nItem
        JOIN procesos p ON p.codigoConvocatoria = a.codigoConvocatoria
        JOIN entidades e ON e.codigoEntidad = p.codigoEntidad
        LEFT JOIN miembrosConsorcio mc ON mc.codigoConsorcio = a.codigoParticipante
        WHERE YEAR(p.fechaConvocatoria) = @anio
          AND e.tipoEntidad = N'GOBIERNO LOCAL'
          AND e.nombre LIKE N'MUNICIPALIDAD%'
          AND i.moneda IN (N'Soles', N'Nuevos Soles')
          AND a.codigoParticipante IS NOT NULL
    ),
    porGanador AS (
        SELECT codigoConvocatoria,
               codigoParticipante,
               COUNT(DISTINCT nItem) AS items,
               SUM(monto) AS monto
        FROM ganadores
        WHERE ruc = @ruc
        GROUP BY codigoConvocatoria, codigoParticipante
    ),
    porProceso AS (
        SELECT g.codigoConvocatoria,
               SUM(g.items) AS itemsGanados,
               SUM(g.monto) AS montoGanado,
               STRING_AGG(CASE WHEN g.codigoParticipante <> @ruc THEN c.nombre END, N' / ') AS consorcio
        FROM porGanador g
        JOIN participantes c ON c.codigoParticipante = g.codigoParticipante
        GROUP BY g.codigoConvocatoria
    )
    SELECT e.departamento,
           e.nombre AS municipalidad,
           p.codigoConvocatoria,
           p.nomenclatura,
           p.objetoContractual,
           p.descripcion,
           p.fechaConvocatoria,
           pp.itemsGanados,
           CAST(pp.montoGanado AS decimal(18,2)) AS montoGanado,
           pp.consorcio
    FROM porProceso pp
    JOIN procesos p ON p.codigoConvocatoria = pp.codigoConvocatoria
    JOIN entidades e ON e.codigoEntidad = p.codigoEntidad;
GO

SELECT *
FROM dbo.procesosGanadosEmpresa(2023, '20511037001')
ORDER BY municipalidad, fechaConvocatoria;

SELECT t.empresa,
       d.departamento,
       d.municipalidad,
       COUNT(*) AS procesos,
       SUM(d.montoGanado) AS montoGanado
FROM dbo.topGanadoresPais(2023) t
CROSS APPLY dbo.procesosGanadosEmpresa(2023, t.ruc) d
GROUP BY t.vecesGanadas, t.empresa, d.departamento, d.municipalidad
ORDER BY t.vecesGanadas DESC, procesos DESC;
