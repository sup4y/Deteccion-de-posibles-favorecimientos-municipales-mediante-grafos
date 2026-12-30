USE ContratacionesMunicipales;
GO

-- Las 5 empresas que más procesos ganaron en municipalidades de todo el país en un año.
CREATE OR ALTER FUNCTION dbo.topGanadoresPais
(
    @anio int
)
RETURNS TABLE
AS
RETURN
    WITH ganadores AS (
        SELECT COALESCE(mc.rucMiembro, a.codigoParticipante) AS ruc,
               a.codigoConvocatoria,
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
    )
    SELECT TOP 5
           pa.nombre AS empresa,
           g.ruc,
           COUNT(DISTINCT g.codigoConvocatoria) AS vecesGanadas
    FROM ganadores g
    JOIN participantes pa ON pa.codigoParticipante = g.ruc
    GROUP BY g.ruc, pa.nombre
    ORDER BY vecesGanadas DESC, SUM(g.monto) DESC;
GO

SELECT *
FROM dbo.topGanadoresPais(2025)
ORDER BY vecesGanadas DESC;
