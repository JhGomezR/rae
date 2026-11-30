-- Versiones de la malla curricular: cada programa tiene mallas y cada malla, sus materias.
-- Las materias actuales pasan a la «Versión 1» vigente de su programa; nada más cambia.

CREATE TYPE "EstadoMalla" AS ENUM ('BORRADOR', 'VIGENTE', 'CERRADA');
CREATE TYPE "AplicacionMalla" AS ENUM ('COHORTES', 'TODOS');

CREATE TABLE "MallaCurricular" (
    "id" SERIAL NOT NULL,
    "programaId" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "acto" VARCHAR(200) NOT NULL DEFAULT '',
    "estado" "EstadoMalla" NOT NULL DEFAULT 'BORRADOR',
    "aplicacion" "AplicacionMalla" NOT NULL DEFAULT 'COHORTES',
    "desde" VARCHAR(10),
    "hasta" VARCHAR(10),
    "semestres" INTEGER NOT NULL,
    "ciclos" JSONB NOT NULL DEFAULT '[]',
    "baseId" INTEGER,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MallaCurricular_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MallaCurricular_programaId_version_key"
    ON "MallaCurricular"("programaId", "version");
ALTER TABLE "MallaCurricular" ADD CONSTRAINT "MallaCurricular_programaId_fkey"
    FOREIGN KEY ("programaId") REFERENCES "Programa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MallaCurricular" ADD CONSTRAINT "MallaCurricular_baseId_fkey"
    FOREIGN KEY ("baseId") REFERENCES "MallaCurricular"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MallaCurricular" ENABLE ROW LEVEL SECURITY;

-- Versión 1 de cada programa principal (los ciclos intermedios usan la malla de su programa).
INSERT INTO "MallaCurricular"
    ("programaId", "version", "nombre", "estado", "aplicacion", "semestres", "ciclos")
SELECT p."id", 1, 'Versión 1', 'VIGENTE'::"EstadoMalla", 'TODOS'::"AplicacionMalla",
    p."semestres",
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object('tipo', c."tipo", 'desde', c."desde", 'hasta', c."hasta")
                ORDER BY c."desde"
            )
            FROM "CicloPrograma" c
            WHERE c."programaId" = p."id"
        ),
        '[]'::jsonb
    )
FROM "Programa" p
WHERE NOT EXISTS (
    SELECT 1 FROM "CicloPrograma" c WHERE c."ofertaId" = p."id" AND c."programaId" <> p."id"
);

ALTER TABLE "UnidadFormacion"
    ADD COLUMN "mallaId" INTEGER,
    ADD COLUMN "origenId" INTEGER,
    ADD COLUMN "creditos" INTEGER,
    ADD COLUMN "horasSemana" INTEGER;
UPDATE "UnidadFormacion" u
SET "mallaId" = m."id" FROM "MallaCurricular" m WHERE m."programaId" = u."programaId";
ALTER TABLE "UnidadFormacion" ALTER COLUMN "mallaId" SET NOT NULL;
DROP INDEX "UnidadFormacion_programaId_nombreClave_key";
CREATE INDEX "UnidadFormacion_programaId_idx" ON "UnidadFormacion"("programaId");
CREATE INDEX "UnidadFormacion_origenId_idx" ON "UnidadFormacion"("origenId");
CREATE UNIQUE INDEX "UnidadFormacion_mallaId_nombreClave_key"
    ON "UnidadFormacion"("mallaId", "nombreClave");
ALTER TABLE "UnidadFormacion" ADD CONSTRAINT "UnidadFormacion_mallaId_fkey"
    FOREIGN KEY ("mallaId") REFERENCES "MallaCurricular"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UnidadFormacion" ADD CONSTRAINT "UnidadFormacion_origenId_fkey"
    FOREIGN KEY ("origenId") REFERENCES "UnidadFormacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Los alias son de una materia, así que siguen a su malla.
ALTER TABLE "AliasUnidad" ADD COLUMN "mallaId" INTEGER;
UPDATE "AliasUnidad" a
SET "mallaId" = u."mallaId" FROM "UnidadFormacion" u WHERE u."id" = a."unidadId";
ALTER TABLE "AliasUnidad" ALTER COLUMN "mallaId" SET NOT NULL;
ALTER TABLE "AliasUnidad" DROP CONSTRAINT "AliasUnidad_programaId_fkey";
DROP INDEX "AliasUnidad_programaId_alias_key";
ALTER TABLE "AliasUnidad" DROP COLUMN "programaId";
CREATE UNIQUE INDEX "AliasUnidad_mallaId_alias_key" ON "AliasUnidad"("mallaId", "alias");
ALTER TABLE "AliasUnidad" ADD CONSTRAINT "AliasUnidad_mallaId_fkey"
    FOREIGN KEY ("mallaId") REFERENCES "MallaCurricular"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Malla de cada estudiante vinculado.
ALTER TABLE "ProgramaUsuario" ADD COLUMN "mallaId" INTEGER;
UPDATE "ProgramaUsuario" v
SET "mallaId" = m."id"
FROM "MallaCurricular" m, "Usuario" u
WHERE m."programaId" = v."programaId" AND u."id" = v."usuarioId" AND u."rol" = 'ESTUDIANTE';
CREATE INDEX "ProgramaUsuario_mallaId_idx" ON "ProgramaUsuario"("mallaId");
ALTER TABLE "ProgramaUsuario" ADD CONSTRAINT "ProgramaUsuario_mallaId_fkey"
    FOREIGN KEY ("mallaId") REFERENCES "MallaCurricular"("id") ON DELETE SET NULL ON UPDATE CASCADE;
