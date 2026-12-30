IF DB_ID(N'ContratacionesMunicipales') IS NULL
    CREATE DATABASE ContratacionesMunicipales;
GO

USE ContratacionesMunicipales;
GO

SET QUOTED_IDENTIFIER ON;
GO

-- Entidades del Estado que contratan.
CREATE TABLE entidades (
    codigoEntidad  char(6)       NOT NULL,
    ruc            char(11)      NOT NULL,
    nombre         nvarchar(150) NOT NULL,
    tipoEntidad    nvarchar(20)  NOT NULL,
    departamento   nvarchar(20)  NOT NULL,
    CONSTRAINT pkEntidades PRIMARY KEY (codigoEntidad),
    CONSTRAINT uqEntidadesRuc UNIQUE (ruc)
);

-- Procesos convocados por cada entidad.
CREATE TABLE procesos (
    codigoConvocatoria int           NOT NULL,
    codigoEntidad      char(6)       NULL,
    nomenclatura       nvarchar(80)  NULL,
    descripcion        nvarchar(600) NULL,
    objetoContractual  nvarchar(20)  NULL,
    tipoProceso        nvarchar(100) NULL,
    fechaConvocatoria  date          NOT NULL,
    CONSTRAINT pkProcesos PRIMARY KEY (codigoConvocatoria),
    CONSTRAINT fkProcesosEntidades FOREIGN KEY (codigoEntidad) REFERENCES entidades (codigoEntidad)
);

-- Partes en que se divide cada proceso.
CREATE TABLE items (
    codigoConvocatoria int           NOT NULL,
    nItem              int           NOT NULL,
    descripcion        nvarchar(500) NULL,
    unidadMedida       nvarchar(20)  NULL,
    departamento       nvarchar(20)  NULL,
    moneda             nvarchar(20)  NULL,
    montoReferencial   decimal(18,5) NULL,
    estado             nvarchar(20)  NULL,
    fechaBuenaPro      date          NULL,
    fechaConsentimiento date         NULL,
    CONSTRAINT pkItems PRIMARY KEY (codigoConvocatoria, nItem),
    CONSTRAINT fkItemsProcesos FOREIGN KEY (codigoConvocatoria) REFERENCES procesos (codigoConvocatoria)
);

-- Empresas, personas y consorcios que compiten o ganan.
CREATE TABLE participantes (
    codigoParticipante varchar(11)   NOT NULL,
    nombre             nvarchar(200) NOT NULL,
    tipoParticipante   nvarchar(30)  NULL,
    CONSTRAINT pkParticipantes PRIMARY KEY (codigoParticipante)
);

-- Participantes que son consorcios, con el periodo en que se registraron.
CREATE TABLE consorcios (
    codigoConsorcio varchar(11) NOT NULL,
    anio            smallint    NOT NULL,
    CONSTRAINT pkConsorcios PRIMARY KEY (codigoConsorcio),
    CONSTRAINT fkConsorciosParticipantes FOREIGN KEY (codigoConsorcio) REFERENCES participantes (codigoParticipante)
);

-- Miembros reales de cada consorcio.
CREATE TABLE miembrosConsorcio (
    codigoConsorcio varchar(11) NOT NULL,
    rucMiembro      varchar(11) NOT NULL,
    CONSTRAINT pkMiembrosConsorcio PRIMARY KEY (codigoConsorcio, rucMiembro),
    CONSTRAINT fkMiembrosConsorcios FOREIGN KEY (codigoConsorcio) REFERENCES consorcios (codigoConsorcio),
    CONSTRAINT fkMiembrosParticipantes FOREIGN KEY (rucMiembro) REFERENCES participantes (codigoParticipante)
);

-- Participantes que se presentaron a competir.
CREATE TABLE postulaciones (
    codigoConvocatoria int         NOT NULL,
    nItem              int         NOT NULL,
    codigoParticipante varchar(11) NOT NULL,
    fechaPropuesta     date        NULL,
    CONSTRAINT pkPostulaciones PRIMARY KEY (codigoConvocatoria, nItem, codigoParticipante),
    CONSTRAINT fkPostulacionesItems FOREIGN KEY (codigoConvocatoria, nItem) REFERENCES items (codigoConvocatoria, nItem),
    CONSTRAINT fkPostulacionesParticipantes FOREIGN KEY (codigoParticipante) REFERENCES participantes (codigoParticipante)
);

-- Ganadores y montos adjudicados.
CREATE TABLE adjudicaciones (
    idAdjudicacion     int IDENTITY(1,1) NOT NULL,
    codigoConvocatoria int               NOT NULL,
    nItem              int               NOT NULL,
    codigoParticipante varchar(11)       NULL,
    cantidad           decimal(18,2)     NOT NULL,
    montoAdjudicado    decimal(18,2)     NOT NULL,
    CONSTRAINT pkAdjudicaciones PRIMARY KEY (idAdjudicacion),
    CONSTRAINT fkAdjudicacionesItems FOREIGN KEY (codigoConvocatoria, nItem) REFERENCES items (codigoConvocatoria, nItem),
    CONSTRAINT fkAdjudicacionesParticipantes FOREIGN KEY (codigoParticipante) REFERENCES participantes (codigoParticipante)
);
GO

CREATE UNIQUE INDEX uqAdjudicacionesGanador ON adjudicaciones (codigoConvocatoria, nItem, codigoParticipante)
    WHERE codigoParticipante IS NOT NULL;
CREATE INDEX ixProcesosEntidad ON procesos (codigoEntidad);
CREATE INDEX ixPostulacionesParticipante ON postulaciones (codigoParticipante);
CREATE INDEX ixAdjudicacionesParticipante ON adjudicaciones (codigoParticipante);
CREATE INDEX ixMiembrosRuc ON miembrosConsorcio (rucMiembro);
GO
