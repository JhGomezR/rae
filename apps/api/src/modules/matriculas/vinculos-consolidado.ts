import type { Curso, Prisma } from '@prisma/client';
import { vincularPersonas } from '../facultades/programas.consultas';
import type { FilaConsolidado } from './lector-consolidado';

type Tx = Prisma.TransactionClient;
const LOTE = 500;

/** Programa dueño de la base de conocimiento de cada nombre del archivo. */
export type Principales = Map<string, { id: number; semestres: number }>;

/**
 * Vincula al programa a quienes aparecen en el archivo, con su semestre más reciente.
 * Un consolidado de un periodo anterior al activo no cambia los vínculos actuales.
 */
export async function vincularDelConsolidado(
  tx: Tx,
  filas: FilaConsolidado[],
  principales: Principales,
  usuarios: Map<string, number>,
): Promise<void> {
  const activo = await tx.periodo.findFirst({ where: { activo: true } });
  const vinculos = new Map<
    string,
    { programaId: number; usuarioId: number; semestre: number | null; periodo: string }
  >();
  for (const f of filas) {
    const programa = principales.get(f.programa);
    const docenteId = usuarios.get(f.idDocente);
    const usuarioId = usuarios.get(f.idEstudiante);
    if (!programa || !docenteId || !usuarioId) continue;
    if (activo && f.periodo < activo.codigo) continue;
    const { id: programaId } = programa;
    const { periodo } = f;
    vinculos.set(`${programaId}|${docenteId}`, {
      programaId,
      usuarioId: docenteId,
      semestre: null,
      periodo,
    });
    const semestre = f.semestre >= 1 && f.semestre <= programa.semestres ? f.semestre : null;
    const k = `${programaId}|${usuarioId}`;
    const v = vinculos.get(k);
    const mayor = v?.periodo === periodo && (semestre ?? 0) > (v.semestre ?? 0);
    if (!v || periodo > v.periodo || mayor) {
      vinculos.set(k, { programaId, usuarioId, semestre, periodo });
    }
  }
  const lista = [...vinculos.values()].map(({ programaId, usuarioId, semestre }) => ({
    programaId,
    usuarioId,
    semestre,
  }));
  for (let i = 0; i < lista.length; i += LOTE) {
    await vincularPersonas(tx, lista.slice(i, i + LOTE));
  }
}

/** Antes el semestre en letras («PRIMER SEMESTRE») quedaba en 0: se completa al reimportar. */
export async function corregirSemestres(
  tx: Tx,
  cursos: Curso[],
  semestreDe: (c: Curso) => number | undefined,
): Promise<void> {
  for (const c of cursos.filter((x) => x.semestreOferta === 0)) {
    const semestreOferta = semestreDe(c);
    if (semestreOferta) await tx.curso.update({ where: { id: c.id }, data: { semestreOferta } });
  }
}
