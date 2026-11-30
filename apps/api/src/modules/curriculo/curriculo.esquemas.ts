import { MAX_SEMESTRES } from '@rae/shared';
import { z } from 'zod';

const texto = z.string().trim().min(5, 'Escribe un texto más completo.').max(2000);
const capacidad = z.string().trim().min(3, 'Escribe la afirmación.').max(500);
const codigo = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^C[GE]\d{2}$/, 'Usa el formato CG01 o CE01.');

const semestre = z.number().int().min(1).max(MAX_SEMESTRES);
const creditos = z.number().int().min(0).max(30).nullable().optional();
const horasSemana = z.number().int().min(0).max(60).nullable().optional();

export const esquemas = {
  filtro: z.object({ mallaId: z.coerce.number().int().positive().optional() }),
  unidadCrear: z.object({
    mallaId: z.number().int().positive(),
    nombre: z.string().trim().min(3).max(150),
    semestre,
    creditos,
    horasSemana,
  }),
  unidadEditar: z.object({
    nombre: z.string().trim().min(3).max(150).optional(),
    semestre: semestre.optional(),
    creditos,
    horasSemana,
    activo: z.boolean().optional(),
  }),
  competenciaCrear: z.object({
    codigo: codigo.optional(),
    tipo: z.enum(['GENERICA', 'ESPECIFICA']),
    texto,
    tituloCorto: z.string().trim().min(3).max(200),
    capacidad,
  }),
  competenciaEditar: z.object({
    codigo: codigo.nullable().optional(),
    tipo: z.enum(['GENERICA', 'ESPECIFICA']).optional(),
    texto: texto.optional(),
    tituloCorto: z.string().trim().min(3).max(200).optional(),
    activo: z.boolean().optional(),
  }),
  itemCrear: z
    .object({
      tipo: z.enum(['OBJETIVO', 'RA', 'RAE']),
      competenciaUnidadId: z.number().int().optional(),
      texto,
      capacidad,
    })
    .refine((d) => d.tipo !== 'RA' || d.competenciaUnidadId, {
      message: 'Un resultado de aprendizaje necesita su competencia.',
      path: ['competenciaUnidadId'],
    }),
  itemEditar: z.object({
    texto: texto.optional(),
    capacidad: capacidad.optional(),
    activo: z.boolean().optional(),
  }),
  pregunta: z
    .object({
      enunciado: z.string().trim().min(5).max(2000),
      opciones: z.array(z.string().trim().min(1).max(500)).min(2).max(6),
      indiceCorrecta: z.number().int().min(0),
    })
    .refine((p) => p.indiceCorrecta < p.opciones.length, {
      message: 'La respuesta correcta debe ser una de las opciones.',
      path: ['indiceCorrecta'],
    }),
};
export type DatosCurriculo<K extends keyof typeof esquemas> = z.output<(typeof esquemas)[K]>;
