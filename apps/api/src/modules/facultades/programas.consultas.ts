import type { Prisma } from '@prisma/client';
import { asignarMallas } from '../mallas/mallas.consultas';

type Cliente = Prisma.TransactionClient;

/** Clave de configuración con el programa de los datos semilla y los informes del plan. */
export const CLAVE_PROGRAMA_BASE = 'programa.base';

/** Programas principales: todos menos los ciclos intermedios de un programa propedéutico. */
export const ES_PRINCIPAL = {
  OR: [{ cicloDe: null }, { ciclos: { some: {} } }],
} satisfies Prisma.ProgramaWhereInput;

/** Programa dueño de la base de conocimiento (para un ciclo, su programa propedéutico). */
export const principalDe = (p: { id: number; cicloDe: { programaId: number } | null }): number =>
  p.cicloDe?.programaId ?? p.id;

export async function programaBaseId(tx: Cliente): Promise<number> {
  const c = await tx.configuracion.findUnique({ where: { clave: CLAVE_PROGRAMA_BASE } });
  return Number(c?.valor ?? 0);
}

/** Vincula personas a un programa; si ya lo estaban, solo actualiza el semestre indicado. */
export async function vincularPersonas(
  tx: Cliente,
  filas: { programaId: number; usuarioId: number; semestre?: number | null }[],
): Promise<number> {
  const { count } = await tx.programaUsuario.createMany({
    data: filas.map((f) => ({ ...f, semestre: f.semestre ?? null })),
    skipDuplicates: true,
  });
  // Un solo UPDATE por programa y semestre, aunque el archivo traiga miles de personas.
  const grupos = new Map<string, { programaId: number; semestre: number; ids: number[] }>();
  for (const f of filas) {
    if (!f.semestre) continue;
    const k = `${f.programaId}|${f.semestre}`;
    const g = grupos.get(k) ?? { programaId: f.programaId, semestre: f.semestre, ids: [] };
    g.ids.push(f.usuarioId);
    grupos.set(k, g);
  }
  for (const g of grupos.values()) {
    await tx.programaUsuario.updateMany({
      where: { programaId: g.programaId, usuarioId: { in: g.ids } },
      data: { semestre: g.semestre },
    });
  }
  for (const id of new Set(filas.map((f) => f.programaId))) await asignarMallas(tx, id);
  return count;
}
