import { z } from 'zod';
import { CICLOS_PROGRAMA, MAX_SEMESTRES, ORDEN_CICLOS, type TipoCiclo } from './programas';

/** Versiones de la malla curricular de un programa. Cada una tiene sus propias materias. */
export const ESTADOS_MALLA = {
  BORRADOR: 'Borrador',
  VIGENTE: 'Vigente',
  CERRADA: 'Cerrada',
} as const;
export type EstadoMalla = keyof typeof ESTADOS_MALLA;

export const APLICACIONES_MALLA = {
  COHORTES: 'Solo a las cohortes nuevas (transición)',
  TODOS: 'A todos los estudiantes',
} as const;
export type AplicacionMalla = keyof typeof APLICACIONES_MALLA;

const semestre = z.number().int().min(1).max(MAX_SEMESTRES);
export const rangosCicloSchema = z
  .array(
    z.object({
      tipo: z.enum(['TECNICO', 'TECNOLOGICO', 'PROFESIONAL']),
      desde: semestre,
      hasta: semestre,
    }),
  )
  .max(3);
export type RangoCiclo = { tipo: TipoCiclo; desde: number; hasta: number };

/** Los ciclos de la malla deben ser los del programa, en orden y cubrir todos los semestres. */
export function errorRangos(
  tipos: TipoCiclo[],
  semestres: number,
  rangos: RangoCiclo[],
): string | null {
  const esperados = ORDEN_CICLOS.filter((t) => tipos.includes(t));
  if (rangos.map((r) => r.tipo).join() !== esperados.join()) {
    return 'Los ciclos de la malla deben ser los del programa.';
  }
  let siguiente = 1;
  for (const r of rangos) {
    if (r.desde !== siguiente || r.hasta < r.desde) {
      return `El ciclo ${CICLOS_PROGRAMA[r.tipo].toLowerCase()} debe empezar en el semestre ${siguiente} y terminar después.`;
    }
    siguiente = r.hasta + 1;
  }
  return !rangos.length || siguiente - 1 === semestres
    ? null
    : `Los ciclos deben terminar en el semestre ${semestres}.`;
}

const PERIODO = /^\d{4}-[12]$/;
export const periodoCodigoSchema = z.string().trim().regex(PERIODO, 'Usa el formato 2027-1.');

/** Posición de un periodo en el tiempo: 2026-1, 2026-2, 2027-1… son consecutivos. */
export const indicePeriodo = (codigo: string): number => {
  const [anio = 0, numero = 1] = codigo.split('-').map(Number);
  return anio * 2 + numero - 1;
};

export interface VigenciaMalla {
  version: number;
  aplicacion: AplicacionMalla;
  /** Primer periodo en que aplica; vacío = desde siempre (la malla original). */
  desde: string | null;
  /** Último periodo en que aplica (al cerrarla). */
  hasta: string | null;
}

/** La más reciente primero. */
export const ordenarMallas = <T extends VigenciaMalla>(mallas: T[]): T[] =>
  [...mallas].sort(
    (a, b) =>
      (b.desde ? indicePeriodo(b.desde) : 0) - (a.desde ? indicePeriodo(a.desde) : 0) ||
      b.version - a.version,
  );

const cerradaEn = (m: VigenciaMalla, periodo: string) =>
  !!m.hasta && indicePeriodo(periodo) > indicePeriodo(m.hasta);

/**
 * Si la malla rige un semestre en un periodo. Por cohortes, rige cuando quienes cursan ese
 * semestre ingresaron desde el inicio de la malla: en 2028-1, el semestre 3 ingresó en 2027-1.
 */
export function mallaAplica(m: VigenciaMalla, periodo: string, n: number): boolean {
  if (cerradaEn(m, periodo)) return false;
  if (!m.desde) return true;
  const ingreso = indicePeriodo(periodo) - (m.aplicacion === 'COHORTES' ? n - 1 : 0);
  return ingreso >= indicePeriodo(m.desde);
}

/** Malla que rige un semestre en un periodo: la más reciente que aplica. */
export const mallaDelSemestre = <T extends VigenciaMalla>(
  mallas: T[],
  periodo: string,
  n: number,
): T | null => ordenarMallas(mallas).find((m) => mallaAplica(m, periodo, n)) ?? null;

/**
 * Entre materias equivalentes de varias mallas, la que corresponde al periodo. Decide el semestre
 * de la materia (no el del estudiante), para no partir un mismo grupo entre dos mallas. Si
 * ninguna rige ese semestre (por ejemplo, alguien que se adelanta), se usa la más antigua abierta.
 */
export function elegirMateria<T extends { semestre: number; malla: VigenciaMalla }>(
  materias: T[],
  periodo: string,
): T | null {
  const abiertas = materias.filter((x) => !cerradaEn(x.malla, periodo));
  const orden = ordenarMallas(abiertas.map((x) => x.malla));
  const enOrden = [...abiertas].sort((a, b) => orden.indexOf(a.malla) - orden.indexOf(b.malla));
  return enOrden.find((x) => mallaAplica(x.malla, periodo, x.semestre)) ?? enOrden.at(-1) ?? null;
}

export const mallaSchema = z.object({
  nombre: z.string().trim().min(3, 'Escribe el nombre de la versión.').max(80),
  /** Acuerdo o resolución que la aprueba. */
  acto: z.string().trim().max(200).default(''),
  semestres: semestre,
  ciclos: rangosCicloSchema.default([]),
});
export type MallaDatos = z.output<typeof mallaSchema>;
