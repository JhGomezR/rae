-- Facultades, programas (por ciclos o completos), base de conocimiento por programa y personas
-- vinculadas. Los cursos no cambian: conservan el programa (o ciclo) con el que se ofertaron.

ALTER TYPE "Ciclo" ADD VALUE IF NOT EXISTS 'TECNICO' BEFORE 'TECNOLOGICO';
CREATE TYPE "NivelFormacion" AS ENUM ('PREGRADO', 'POSGRADO');
CREATE TYPE "EstructuraPrograma" AS ENUM ('PROPEDEUTICO', 'COMPLETO');

CREATE TABLE "Facultad" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Facultad_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Facultad_nombre_key" ON "Facultad"("nombre");

ALTER TABLE "Programa"
    ALTER COLUMN "ciclo" DROP NOT NULL,
    ADD COLUMN "facultadId" INTEGER,
    ADD COLUMN "nivel" "NivelFormacion" NOT NULL DEFAULT 'PREGRADO',
    ADD COLUMN "estructura" "EstructuraPrograma" NOT NULL DEFAULT 'COMPLETO',
    ADD COLUMN "semestres" INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "Programa_facultadId_idx" ON "Programa"("facultadId");
ALTER TABLE "Programa" ADD CONSTRAINT "Programa_facultadId_fkey"
    FOREIGN KEY ("facultadId") REFERENCES "Facultad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "CicloPrograma" (
    "id" SERIAL NOT NULL,
    "programaId" INTEGER NOT NULL,
    "tipo" "Ciclo" NOT NULL,
    "desde" INTEGER NOT NULL,
    "hasta" INTEGER NOT NULL,
    "ofertaId" INTEGER NOT NULL,

    CONSTRAINT "CicloPrograma_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CicloPrograma_ofertaId_key" ON "CicloPrograma"("ofertaId");
CREATE UNIQUE INDEX "CicloPrograma_programaId_tipo_key" ON "CicloPrograma"("programaId", "tipo");
ALTER TABLE "CicloPrograma" ADD CONSTRAINT "CicloPrograma_programaId_fkey"
    FOREIGN KEY ("programaId") REFERENCES "Programa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CicloPrograma" ADD CONSTRAINT "CicloPrograma_ofertaId_fkey"
    FOREIGN KEY ("ofertaId") REFERENCES "Programa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ProgramaUsuario" (
    "programaId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "semestre" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgramaUsuario_pkey" PRIMARY KEY ("programaId", "usuarioId")
);
CREATE INDEX "ProgramaUsuario_usuarioId_idx" ON "ProgramaUsuario"("usuarioId");
ALTER TABLE "ProgramaUsuario" ADD CONSTRAINT "ProgramaUsuario_programaId_fkey"
    FOREIGN KEY ("programaId") REFERENCES "Programa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProgramaUsuario" ADD CONSTRAINT "ProgramaUsuario_usuarioId_fkey"
    FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tablas solo para el servidor (Supabase publica el esquema public).
ALTER TABLE "Facultad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CicloPrograma" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProgramaUsuario" ENABLE ROW LEVEL SECURITY;

-- Programa que ya usa la plataforma: Ingeniería de Sistemas por ciclos (tecnológico 1–6 y
-- profesional 7–10). Es el dueño de la base de conocimiento actual.
INSERT INTO "Facultad" ("nombre")
VALUES ('Facultad de Tecnologías de la Información y la Comunicación')
ON CONFLICT ("nombre") DO NOTHING;

INSERT INTO "Programa" ("nombre", "ciclo")
VALUES
    ('INGENIERIA DE SISTEMAS', 'PROFESIONAL'),
    ('TECNOLOGIA EN DESARROLLO DE SOFTWARE', 'TECNOLOGICO')
ON CONFLICT ("nombre") DO NOTHING;

UPDATE "Programa" SET
    "facultadId" = (SELECT "id" FROM "Facultad"
        WHERE "nombre" = 'Facultad de Tecnologías de la Información y la Comunicación'),
    "estructura" = CASE WHEN "nombre" = 'INGENIERIA DE SISTEMAS'
        THEN 'PROPEDEUTICO'::"EstructuraPrograma" ELSE 'COMPLETO'::"EstructuraPrograma" END,
    "semestres" = CASE WHEN "nombre" = 'INGENIERIA DE SISTEMAS' THEN 10 ELSE 6 END
WHERE "nombre" IN ('INGENIERIA DE SISTEMAS', 'TECNOLOGIA EN DESARROLLO DE SOFTWARE');

INSERT INTO "CicloPrograma" ("programaId", "tipo", "desde", "hasta", "ofertaId")
SELECT s."id", 'TECNOLOGICO'::"Ciclo", 1, 6, t."id"
FROM "Programa" s, "Programa" t
WHERE s."nombre" = 'INGENIERIA DE SISTEMAS' AND t."nombre" = 'TECNOLOGIA EN DESARROLLO DE SOFTWARE'
UNION ALL
SELECT s."id", 'PROFESIONAL'::"Ciclo", 7, 10, s."id"
FROM "Programa" s
WHERE s."nombre" = 'INGENIERIA DE SISTEMAS';

-- Programa de los datos semilla y de los informes del plan de mejoramiento.
INSERT INTO "Configuracion" ("clave", "valor")
SELECT 'programa.base', "id"::TEXT FROM "Programa" WHERE "nombre" = 'INGENIERIA DE SISTEMAS'
ON CONFLICT ("clave") DO NOTHING;

-- Base de conocimiento por programa: el nombre de la unidad es único dentro del programa.
ALTER TABLE "UnidadFormacion"
    ALTER COLUMN "ciclo" DROP NOT NULL,
    ADD COLUMN "programaId" INTEGER;
UPDATE "UnidadFormacion"
SET "programaId" = (SELECT "id" FROM "Programa" WHERE "nombre" = 'INGENIERIA DE SISTEMAS');
ALTER TABLE "UnidadFormacion" ALTER COLUMN "programaId" SET NOT NULL;
DROP INDEX "UnidadFormacion_nombreClave_key";
CREATE UNIQUE INDEX "UnidadFormacion_programaId_nombreClave_key"
    ON "UnidadFormacion"("programaId", "nombreClave");
ALTER TABLE "UnidadFormacion" ADD CONSTRAINT "UnidadFormacion_programaId_fkey"
    FOREIGN KEY ("programaId") REFERENCES "Programa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AliasUnidad" ADD COLUMN "programaId" INTEGER;
UPDATE "AliasUnidad" a
SET "programaId" = u."programaId" FROM "UnidadFormacion" u WHERE u."id" = a."unidadId";
ALTER TABLE "AliasUnidad" ALTER COLUMN "programaId" SET NOT NULL;
DROP INDEX "AliasUnidad_alias_key";
CREATE UNIQUE INDEX "AliasUnidad_programaId_alias_key" ON "AliasUnidad"("programaId", "alias");
ALTER TABLE "AliasUnidad" ADD CONSTRAINT "AliasUnidad_programaId_fkey"
    FOREIGN KEY ("programaId") REFERENCES "Programa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Personas con cursos en el periodo activo (o el más reciente): quedan vinculadas al programa.
WITH periodo AS (
    SELECT "id" FROM "Periodo" ORDER BY "activo" DESC, "anio" DESC, "numero" DESC LIMIT 1
),
vigentes AS (
    SELECT c."id", c."docenteId", u."programaId", u."semestre"
    FROM "Curso" c
    JOIN periodo p ON p."id" = c."periodoId"
    JOIN "UnidadFormacion" u ON u."id" = c."unidadId"
    JOIN "CicloPrograma" cp ON cp."ofertaId" = c."programaId" AND cp."programaId" = u."programaId"
    WHERE c."activo"
)
INSERT INTO "ProgramaUsuario" ("programaId", "usuarioId", "semestre")
SELECT v."programaId", v."docenteId", NULL::INTEGER
FROM vigentes v
JOIN "Usuario" d ON d."id" = v."docenteId" AND d."rol" = 'DOCENTE'
GROUP BY v."programaId", v."docenteId"
UNION ALL
-- El consolidado dejaba el semestre del estudiante en 0: en ese caso se toma el de la unidad.
SELECT v."programaId", i."estudianteId",
    LEAST(10, MAX(COALESCE(NULLIF(i."semestreEstudiante", 0), v."semestre")))
FROM vigentes v
JOIN "Inscripcion" i ON i."cursoId" = v."id" AND i."activa"
JOIN "Usuario" e ON e."id" = i."estudianteId" AND e."rol" = 'ESTUDIANTE'
GROUP BY v."programaId", i."estudianteId"
ON CONFLICT DO NOTHING;
