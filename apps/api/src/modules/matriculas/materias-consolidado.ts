import type { PrismaClient } from '@prisma/client';
import { normalizarNombreUnidad } from '@rae/shared';
import { principalDe } from '../facultades/programas.consultas';
import { RESUMEN_MALLA } from '../mallas/mallas.consultas';
import type {
  FilaConsolidado,
  MateriaConsolidado,
  ProgramaConsolidado,
} from './lector-consolidado';

/** Programas y ciclos organizados en Facultades, cada uno con las unidades de su base. */
export async function mapaProgramas(
  prisma: PrismaClient,
): Promise<Map<string, ProgramaConsolidado>> {
  const [programas, unidades] = await Promise.all([
    prisma.programa.findMany({
      where: { activo: true, facultadId: { not: null } },
      select: { id: true, nombre: true, cicloDe: { select: { programaId: true } } },
    }),
    prisma.unidadFormacion.findMany({
      // Las cerradas también: un periodo anterior se puede volver a importar.
      where: { activo: true, malla: { estado: { not: 'BORRADOR' } } },
      select: {
        id: true,
        nombreClave: true,
        semestre: true,
        programaId: true,
        malla: { select: RESUMEN_MALLA },
        alias: { select: { alias: true } },
      },
    }),
  ]);
  const bases = new Map<number, ProgramaConsolidado['unidades']>();
  const base = (programaId: number) => {
    const b = bases.get(programaId) ?? new Map<string, MateriaConsolidado[]>();
    bases.set(programaId, b);
    return b;
  };
  /** Una materia por malla y nombre: si ya había otra en esa malla, la reemplaza. */
  const agregar = (u: (typeof unidades)[number], nombre: string) => {
    const b = base(u.programaId);
    const otras = (b.get(nombre) ?? []).filter((x) => x.malla.version !== u.malla.version);
    b.set(nombre, [...otras, u]);
  };
  for (const u of unidades) agregar(u, u.nombreClave);
  // Los alias mandan sobre el nombre.
  for (const u of unidades) for (const a of u.alias) agregar(u, a.alias);
  return new Map(
    programas.map((p) => {
      const principalId = principalDe(p);
      return [
        normalizarNombreUnidad(p.nombre),
        { nombre: p.nombre, principalId, unidades: base(principalId) },
      ];
    }),
  );
}

/** Materias del archivo por malla, para ver en qué versión quedará cada una. */
export async function materiasPorMalla(prisma: PrismaClient, filas: FilaConsolidado[]) {
  const mallas = await prisma.mallaCurricular.findMany({
    where: { unidades: { some: { id: { in: [...new Set(filas.map((f) => f.unidadId))] } } } },
    select: {
      nombre: true,
      programa: { select: { nombre: true } },
      unidades: { select: { id: true } },
    },
    orderBy: [{ programaId: 'asc' }, { version: 'asc' }],
  });
  const usadas = new Set(filas.map((f) => f.unidadId));
  return mallas.map((m) => ({
    malla: m.nombre,
    programa: m.programa.nombre,
    materias: m.unidades.filter((u) => usadas.has(u.id)).length,
  }));
}
