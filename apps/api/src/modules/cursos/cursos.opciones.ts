import type { PrismaClient } from '@prisma/client';
import { principalDe } from '../facultades/programas.consultas';

/** Lo que se puede elegir al crear o editar un curso. */
export async function opcionesCurso(prisma: PrismaClient) {
  const [periodos, sedes, programas, unidades, docentes] = await Promise.all([
    prisma.periodo.findMany({ orderBy: [{ anio: 'desc' }, { numero: 'desc' }] }),
    prisma.sede.findMany({ orderBy: { codigo: 'asc' } }),
    prisma.programa.findMany({
      where: { activo: true, facultadId: { not: null } },
      select: {
        id: true,
        nombre: true,
        semestres: true,
        cicloDe: { select: { programaId: true, programa: { select: { nombre: true } } } },
      },
      orderBy: { nombre: 'asc' },
    }),
    prisma.unidadFormacion.findMany({
      // Un curso nuevo solo usa materias de una malla vigente.
      where: { activo: true, programa: { activo: true }, malla: { estado: 'VIGENTE' } },
      select: {
        id: true,
        nombre: true,
        semestre: true,
        programaId: true,
        malla: { select: { id: true, nombre: true, semestres: true } },
      },
      orderBy: [{ malla: { version: 'desc' } }, { semestre: 'asc' }, { nombre: 'asc' }],
    }),
    prisma.usuario.findMany({
      where: { rol: 'DOCENTE', activo: true },
      select: {
        id: true,
        nombreCompleto: true,
        documento: true,
        programas: { select: { programaId: true } },
      },
      orderBy: { nombreCompleto: 'asc' },
    }),
  ]);
  return {
    periodos,
    sedes,
    programas: programas.map(({ cicloDe, ...p }) => ({
      ...p,
      // Las unidades y los docentes vinculados son los del programa principal.
      principalId: principalDe({ id: p.id, cicloDe }),
      principal: cicloDe?.programa.nombre ?? p.nombre,
    })),
    unidades,
    docentes: docentes.map(({ programas: v, ...d }) => ({
      ...d,
      programas: v.map((x) => x.programaId),
    })),
  };
}
