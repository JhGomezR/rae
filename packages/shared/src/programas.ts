import { z } from 'zod';
import { normalizarNombreUnidad } from './unidades';

/** Facultades y programas: pregrado o posgrado, por ciclos propedéuticos o completos. */
export const NIVELES_FORMACION = { PREGRADO: 'Pregrado', POSGRADO: 'Posgrado' } as const;
export type NivelFormacion = keyof typeof NIVELES_FORMACION;

export const ESTRUCTURAS_PROGRAMA = {
  COMPLETO: 'Completo (sin ciclos)',
  PROPEDEUTICO: 'Por ciclos propedéuticos',
} as const;
export type EstructuraPrograma = keyof typeof ESTRUCTURAS_PROGRAMA;

/** En orden: cada ciclo habilita para el siguiente. */
export const CICLOS_PROGRAMA = {
  TECNICO: 'Técnico profesional',
  TECNOLOGICO: 'Tecnológico',
  PROFESIONAL: 'Profesional',
} as const;
export type TipoCiclo = keyof typeof CICLOS_PROGRAMA;
export const ORDEN_CICLOS = Object.keys(CICLOS_PROGRAMA) as TipoCiclo[];

export const MAX_SEMESTRES = 14;
const semestre = z.number().int().min(1).max(MAX_SEMESTRES);

export const cicloProgramaSchema = z.object({
  tipo: z.enum(['TECNICO', 'TECNOLOGICO', 'PROFESIONAL']),
  /** Nombre del ciclo como aparece en el consolidado; el del último es el del programa. */
  nombre: z.string().trim().max(120).default(''),
  desde: semestre,
  hasta: semestre,
});
export type CicloDatos = z.output<typeof cicloProgramaSchema>;

/** Primer problema de los ciclos, o `null` si cubren todos los semestres en orden. */
export function errorCiclos(p: {
  nombre: string;
  nivel: NivelFormacion;
  estructura: EstructuraPrograma;
  semestres: number;
  ciclos: CicloDatos[];
}): string | null {
  if (p.estructura === 'COMPLETO') {
    return p.ciclos.length ? 'Un programa completo no tiene ciclos.' : null;
  }
  if (p.nivel !== 'PREGRADO') return 'Solo los programas de pregrado pueden ser por ciclos.';
  if (p.ciclos.length < 2) return 'Un programa por ciclos necesita al menos dos ciclos.';
  const nombres = new Set<string>();
  let siguiente = 1;
  let orden = -1;
  for (const [i, c] of p.ciclos.entries()) {
    const ultimo = i === p.ciclos.length - 1;
    const etiqueta = CICLOS_PROGRAMA[c.tipo].toLowerCase();
    if (ORDEN_CICLOS.indexOf(c.tipo) <= orden) {
      return 'Los ciclos van en orden: técnico profesional, tecnológico y profesional.';
    }
    orden = ORDEN_CICLOS.indexOf(c.tipo);
    if (c.desde !== siguiente || c.hasta < c.desde) {
      return `El ciclo ${etiqueta} debe empezar en el semestre ${siguiente} y terminar después.`;
    }
    siguiente = c.hasta + 1;
    const nombre = normalizarNombreUnidad(ultimo ? p.nombre : c.nombre);
    if (nombre.length < 3) return `Escribe el nombre del ciclo ${etiqueta}.`;
    if (nombres.has(nombre)) return 'Cada ciclo debe tener un nombre distinto.';
    nombres.add(nombre);
  }
  return siguiente - 1 === p.semestres
    ? null
    : `Los ciclos deben terminar en el semestre ${p.semestres}.`;
}

export const programaSchema = z
  .object({
    nombre: z.string().trim().min(3, 'Escribe el nombre del programa.').max(120),
    facultadId: z.number().int().positive(),
    nivel: z.enum(['PREGRADO', 'POSGRADO']),
    estructura: z.enum(['COMPLETO', 'PROPEDEUTICO']),
    semestres: semestre,
    ciclos: z.array(cicloProgramaSchema).max(3).default([]),
  })
  .superRefine((p, ctx) => {
    const error = errorCiclos(p);
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: ['ciclos'] });
  });
export type ProgramaDatos = z.output<typeof programaSchema>;

/** Ciclo al que pertenece un semestre; `null` si el programa no tiene ciclos. */
export const cicloDeSemestre = <T extends { desde: number; hasta: number }>(
  ciclos: T[],
  n: number,
): T | null => ciclos.find((c) => n >= c.desde && n <= c.hasta) ?? null;

const ORDINALES = [
  'PRIMER',
  'SEGUNDO',
  'TERCER',
  'CUARTO',
  'QUINTO',
  'SEXTO',
  'SEPTIMO',
  'OCTAVO',
  'NOVENO',
  'DECIMO',
];

/** «3», «PRIMER SEMESTRE», «Séptimo» o «UNDÉCIMO» → número; 0 si no se reconoce. */
export function leerSemestre(texto: string): number {
  const t = texto.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().trim();
  const n = /\d+/.exec(t);
  if (n) return Number(n[0]);
  if (/^(UNDECIMO|DECIMO ?PRIMER)/.test(t)) return 11;
  if (/^(DUODECIMO|DECIMO ?SEGUNDO)/.test(t)) return 12;
  if (/^DECIMO ?TERCER/.test(t)) return 13;
  if (/^DECIMO ?CUARTO/.test(t)) return 14;
  return ORDINALES.findIndex((o) => t.startsWith(o)) + 1;
}
