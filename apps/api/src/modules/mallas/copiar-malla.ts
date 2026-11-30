import type { Prisma } from '@prisma/client';
import { ITEM_VIGENTE } from '../../common/vigencia';
import { siguienteIdUnidad } from './mallas.consultas';

type Tx = Prisma.TransactionClient;

/**
 * Copia las materias activas de una malla a otra con todo su syllabus: competencias, ítems,
 * preguntas y alias. Son filas nuevas: editarlas no toca la malla de origen ni sus respuestas.
 */
export async function copiarMaterias(tx: Tx, origenId: number, destinoId: number): Promise<void> {
  const unidades = await tx.unidadFormacion.findMany({
    where: { mallaId: origenId, activo: true },
    orderBy: { id: 'asc' },
    include: {
      competencias: { where: { activo: true } },
      items: { where: ITEM_VIGENTE, include: { preguntas: { where: { activa: true } } } },
      alias: true,
    },
  });
  const primero = await siguienteIdUnidad(tx);
  const copias = unidades.map((u, i) => ({ u, id: primero + i }));

  await tx.unidadFormacion.createMany({
    data: copias.map(({ u, id }) => ({
      id,
      origenId: u.id,
      programaId: u.programaId,
      mallaId: destinoId,
      nombre: u.nombre,
      nombreClave: u.nombreClave,
      semestre: u.semestre,
      ciclo: u.ciclo,
      creditos: u.creditos,
      horasSemana: u.horasSemana,
      archivosSyllabus: u.archivosSyllabus as Prisma.InputJsonValue,
    })),
  });
  await tx.aliasUnidad.createMany({
    data: copias.flatMap(({ u, id }) =>
      u.alias.map((a) => ({ mallaId: destinoId, alias: a.alias, unidadId: id })),
    ),
  });

  // Las claves son únicas dentro de cada materia: con ellas se enlazan las filas nuevas.
  const clave = (x: { unidadId: number; clave: string }) => `${x.unidadId}|${x.clave}`;
  const nuevas = { unidadId: { in: copias.map((c) => c.id) } };
  await tx.competenciaUnidad.createMany({
    data: copias.flatMap(({ u, id }) =>
      u.competencias.map((c) => ({
        unidadId: id,
        clave: c.clave,
        codigo: c.codigo,
        tipo: c.tipo,
        texto: c.texto,
        tituloCorto: c.tituloCorto,
        orden: c.orden,
      })),
    ),
  });
  const competencias = new Map(
    (await tx.competenciaUnidad.findMany({ where: nuevas })).map((c) => [clave(c), c.id]),
  );
  const claveOriginal = new Map(
    unidades.flatMap((u) => u.competencias.map((c) => [c.id, c.clave] as const)),
  );
  await tx.itemEvaluable.createMany({
    data: copias.flatMap(({ u, id }) =>
      u.items.map((i) => {
        const c = i.competenciaUnidadId ? claveOriginal.get(i.competenciaUnidadId) : undefined;
        return {
          unidadId: id,
          clave: i.clave,
          seccion: i.seccion,
          tipo: i.tipo,
          competenciaUnidadId: c
            ? (competencias.get(clave({ unidadId: id, clave: c })) ?? null)
            : null,
          texto: i.texto,
          capacidad: i.capacidad,
          orden: i.orden,
        };
      }),
    ),
  });
  const items = new Map(
    (
      await tx.itemEvaluable.findMany({
        where: nuevas,
        select: { id: true, unidadId: true, clave: true },
      })
    ).map((i) => [clave(i), i.id]),
  );
  await tx.preguntaPractica.createMany({
    data: copias.flatMap(({ u, id }) =>
      u.items.flatMap((i) =>
        i.preguntas.map((p) => ({
          itemId: items.get(clave({ unidadId: id, clave: i.clave })) as number,
          nivel: p.nivel,
          enunciado: p.enunciado,
          opciones: p.opciones as Prisma.InputJsonValue,
          indiceCorrecta: p.indiceCorrecta,
        })),
      ),
    ),
  });
}

/** Borra las materias de un borrador: nunca tuvo cursos ni respuestas. */
export async function borrarMaterias(tx: Tx, mallaId: number): Promise<void> {
  const deMalla = { unidad: { mallaId } };
  await tx.preguntaPractica.deleteMany({ where: { item: deMalla } });
  await tx.itemEvaluable.deleteMany({ where: deMalla });
  await tx.unidadFormacion.deleteMany({ where: { mallaId } });
}
