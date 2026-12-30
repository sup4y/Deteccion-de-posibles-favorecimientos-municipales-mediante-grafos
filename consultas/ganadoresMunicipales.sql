USE ContratacionesMunicipales;
GO

-- Proveedores que ganaron en municipalidades de un departamento en un año, con sus procesos y montos.
CREATE OR ALTER FUNCTION dbo.ganadoresMunicipales
(
    @anio           int,
    @departamento   nvarchar(20),
    @municipalidad  nvarchar(150),
    @minimoProcesos int
)
RETURNS TABLE
AS
RETURN
    WITH ganadores AS (
        SELECT e.codigoEntidad,
               e.nombre AS municipalidad,
               COALESCE(mc.rucMiembro, a.codigoParticipante) AS ruc,
               a.codigoConvocatoria,
               a.montoAdjudicado / COUNT(*) OVER (PARTITION BY a.idAdjudicacion) AS monto
        FROM adjudicaciones a
        JOIN items i ON i.codigoConvocatoria = a.codigoConvocatoria AND i.nItem = a.nItem
        JOIN procesos p ON p.codigoConvocatoria = a.codigoConvocatoria
        JOIN entidades e ON e.codigoEntidad = p.codigoEntidad
        LEFT JOIN miembrosConsorcio mc ON mc.codigoConsorcio = a.codigoParticipante
        WHERE YEAR(p.fechaConvocatoria) = @anio
          AND e.departamento = @departamento
          AND (@municipalidad IS NULL OR e.nombre IN (
                   N'MUNICIPALIDAD DISTRITAL DE ' + @municipalidad,
                   N'MUNICIPALIDAD DISTRITAL DEL ' + @municipalidad,
                   N'MUNICIPALIDAD PROVINCIAL DE ' + @municipalidad,
                   N'MUNICIPALIDAD PROVINCIAL DEL ' + @municipalidad,
                   N'MUNICIPALIDAD DISTRITAL ' + @municipalidad,
                   N'MUNICIPALIDAD PROVINCIAL ' + @municipalidad,
                   N'MUNICIPALIDAD ' + @municipalidad))
          AND e.tipoEntidad = N'GOBIERNO LOCAL'
          AND e.nombre LIKE N'MUNICIPALIDAD%'
          AND i.moneda IN (N'Soles', N'Nuevos Soles')
          AND a.codigoParticipante IS NOT NULL
    )
    SELECT g.municipalidad,
           g.ruc,
           pa.nombre AS proveedor,
           COUNT(DISTINCT g.codigoConvocatoria) AS procesosGanados,
           CAST(SUM(g.monto) AS decimal(18,2)) AS montoGanado
    FROM ganadores g
    JOIN participantes pa ON pa.codigoParticipante = g.ruc
    GROUP BY g.codigoEntidad, g.municipalidad, g.ruc, pa.nombre
    HAVING COUNT(DISTINCT g.codigoConvocatoria) >= @minimoProcesos;
GO

SELECT *
FROM dbo.ganadoresMunicipales(2025, N'LIMA', N'SAN MARTIN DE PORRES', 3)
ORDER BY procesosGanados DESC, montoGanado DESC;
