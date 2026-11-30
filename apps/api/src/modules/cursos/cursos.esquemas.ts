import { MAX_SEMESTRES } from '@rae/shared';
import { z } from 'zod';

const semestreOferta = z.number().int().min(1).max(MAX_SEMESTRES);
const grupo = z.string().trim().min(1).max(5).toUpperCase();
export const esquemas = {
  filtro: z.object({
    periodoId: z.coerce.number().int().optional(),
    programaId: z.coerce.number().int().optional(),
    q: z.string().trim().max(80).optional(),
    estado: z.enum(['activos', 'inactivos', 'todos']).default('todos'),
    pagina: z.coerce.number().int().min(1).default(1),
    tamano: z.coerce.number().int().min(1).max(100).default(20),
  }),
  crear: z.object({
    periodoId: z.number().int(),
    unidadId: z.number().int(),
    docenteId: z.number().int(),
    sede: z.string().trim().min(2).max(40),
    programa: z.string().trim().min(3).max(120),
    grupo,
    semestreOferta,
  }),
  editar: z.object({
    unidadId: z.number().int().optional(),
    docenteId: z.number().int().optional(),
    sede: z.string().trim().min(2).max(40).optional(),
    programa: z.string().trim().min(3).max(120).optional(),
    grupo: grupo.optional(),
    semestreOferta: semestreOferta.optional(),
    activo: z.boolean().optional(),
  }),
  inscribir: z.object({
    documento: z
      .string()
      .trim()
      .regex(/^\d{5,20}$/, 'Documento no válido.'),
  }),
  inscripcion: z.object({ activa: z.boolean() }),
};
export type DatosCurso<K extends keyof typeof esquemas> = z.output<(typeof esquemas)[K]>;
