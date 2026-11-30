import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  mallaDelSemestre,
  ordenarMallas,
  rangosCicloSchema,
  type RangoCiclo,
  type VigenciaMalla,
} from '@rae/shared';

type Tx = Prisma.TransactionClient;

/** Identifica el candado con el que se reservan los ids de las materias (no son automáticos). */
const CANDADO_UNIDADES = 7001;

export const RESUMEN_MALLA = {
  id: true,
  programaId: true,
  version: true,
  nombre: true,
  acto: true,
  estado: true,
  aplicacion: true,
  desde: true,
  hasta: true,
  semestres: true,
  ciclos: true,
} satisfies Prisma.MallaCurricularSelect;

export const leerRangos = (ciclos: Prisma.JsonValue): RangoCiclo[] =>
  rangosCicloSchema.parse(ciclos);

/** Malla de referencia del programa: la vigente más reciente o, si no hay, la última versión. */
export function mallaDeReferencia<T extends VigenciaMalla & { estado: string }>(
  mallas: T[],
): T | null {
  const vigentes = mallas.filter((m) => m.estado === 'VIGENTE');
  if (vigentes.length) return ordenarMallas(vigentes)[0] ?? null;
  return [...mallas].sort((a, b) => b.version - a.version)[0] ?? null;
}

/** Siguiente id de materia; el candado dura lo que dura la transacción. */
export async function siguienteIdUnidad(tx: Tx): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CANDADO_UNIDADES})`;
  const { _max } = await tx.unidadFormacion.aggregate({ _max: { id: true } });
  return (_max.id ?? 0) + 1;
}

/** Cambia los semestres y ciclos de una malla y reubica sus materias en los ciclos. */
export async function aplicarEstructura(
  tx: Tx,
  mallaId: number,
  semestres: number,
  ciclos: RangoCiclo[],
): Promise<void> {
  const fuera = await tx.unidadFormacion.count({
    where: { mallaId, activo: true, semestre: { gt: semestres } },
  });
  if (fuera) {
    throw new ConflictException(
      `Hay ${fuera} materia(s) después del semestre ${semestres}: muévelas o elimínalas primero.`,
    );
  }
  await tx.mallaCurricular.update({ where: { id: mallaId }, data: { semestres, ciclos } });
  await tx.unidadFormacion.updateMany({ where: { mallaId }, data: { ciclo: null } });
  for (const c of ciclos) {
    await tx.unidadFormacion.updateMany({
      where: { mallaId, semestre: { gte: c.desde, lte: c.hasta } },
      data: { ciclo: c.tipo },
    });
  }
}

/** El programa y sus ciclos repiten la estructura de su malla de referencia. */
export async function sincronizarPrograma(tx: Tx, programaId: number): Promise<void> {
  const mallas = await tx.mallaCurricular.findMany({
    where: { programaId },
    select: RESUMEN_MALLA,
  });
  const malla = mallaDeReferencia(mallas);
  if (!malla) return;
  const { semestres } = malla;
  await tx.programa.update({ where: { id: programaId }, data: { semestres } });
  for (const { tipo, desde, hasta } of leerRangos(malla.ciclos)) {
    const c = await tx.cicloPrograma.update({
      where: { programaId_tipo: { programaId, tipo } },
      data: { desde, hasta },
    });
    if (c.ofertaId !== programaId) {
      await tx.programa.update({ where: { id: c.ofertaId }, data: { semestres: hasta } });
    }
  }
}

/** Semestres de la malla más larga en uso: hasta ahí puede ir un estudiante del programa. */
export async function maximoSemestres(tx: Tx, programaId: number): Promise<number> {
  const { _max } = await tx.mallaCurricular.aggregate({
    where: { programaId, estado: { not: 'BORRADOR' } },
    _max: { semestres: true },
  });
  return _max.semestres ?? 0;
}

/**
 * Asigna malla a los estudiantes que aún no la tienen, según su semestre en el periodo activo.
 * Con varias mallas vigentes y sin semestre no se puede saber: queda sin definir.
 */
export async function asignarMallas(tx: Tx, programaId: number): Promise<void> {
  const [mallas, periodo] = await Promise.all([
    tx.mallaCurricular.findMany({
      where: { programaId, estado: 'VIGENTE' },
      select: RESUMEN_MALLA,
    }),
    tx.periodo.findFirst({ where: { activo: true } }),
  ]);
  if (!mallas.length) return;
  const sinMalla = {
    programaId,
    mallaId: null,
    usuario: { rol: 'ESTUDIANTE' },
  } satisfies Prisma.ProgramaUsuarioWhereInput;
  const [unica, ...otras] = mallas;
  if (unica && !otras.length) {
    await tx.programaUsuario.updateMany({ where: sinMalla, data: { mallaId: unica.id } });
    return;
  }
  if (!periodo) return;
  const grupos = await tx.programaUsuario.groupBy({
    by: ['semestre'],
    where: { ...sinMalla, semestre: { not: null } },
  });
  for (const { semestre } of grupos) {
    const malla = semestre ? mallaDelSemestre(mallas, periodo.codigo, semestre) : null;
    if (!malla) continue;
    await tx.programaUsuario.updateMany({
      where: { ...sinMalla, semestre },
      data: { mallaId: malla.id },
    });
  }
}

/**
 * Materias que cuentan en un periodo: en cada semestre, las de la malla que lo rige, más las que
 * tuvieron curso (por ejemplo, repitentes de una malla anterior). Los borradores nunca cuentan.
 */
export async function materiasDelPeriodo(
  tx: Tx,
  programaId: number,
  periodo: { id: number; codigo: string },
): Promise<number[]> {
  const [mallas, unidades] = await Promise.all([
    tx.mallaCurricular.findMany({
      where: { programaId, estado: { not: 'BORRADOR' } },
      select: RESUMEN_MALLA,
    }),
    tx.unidadFormacion.findMany({
      where: { programaId, activo: true, malla: { estado: { not: 'BORRADOR' } } },
      select: {
        id: true,
        mallaId: true,
        semestre: true,
        _count: { select: { cursos: { where: { periodoId: periodo.id, activo: true } } } },
      },
    }),
  ]);
  return unidades
    .filter(
      (u) =>
        u._count.cursos > 0 ||
        mallaDelSemestre(mallas, periodo.codigo, u.semestre)?.id === u.mallaId,
    )
    .map((u) => u.id);
}
