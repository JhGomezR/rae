import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { errorRangos, indicePeriodo, mallaSchema, periodoCodigoSchema } from '@rae/shared';
import { z } from 'zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ES_PRINCIPAL } from '../facultades/programas.consultas';
import { compararMallas } from './comparar-mallas';
import { borrarMaterias, copiarMaterias } from './copiar-malla';
import {
  aplicarEstructura,
  asignarMallas,
  leerRangos,
  mallaDeReferencia,
  RESUMEN_MALLA,
  sincronizarPrograma,
} from './mallas.consultas';

const id = z.number().int().positive();
export const esquemas = {
  filtro: z.object({ programaId: z.coerce.number().int().positive() }),
  crear: z.object({
    programaId: id,
    nombre: mallaSchema.shape.nombre,
    acto: mallaSchema.shape.acto,
    /** Malla de la que se copian las materias; sin ella, la nueva empieza vacía. */
    copiarDeId: id.optional(),
  }),
  editar: mallaSchema,
  vigencia: z.object({
    desde: periodoCodigoSchema,
    aplicacion: z.enum(['COHORTES', 'TODOS']),
  }),
  cerrar: z.object({ hasta: periodoCodigoSchema }),
  comparar: z.object({ con: z.coerce.number().int().positive() }),
};
type D<K extends keyof typeof esquemas> = z.output<(typeof esquemas)[K]>;

/** Copiar una malla escribe miles de filas; el límite normal (5 s) puede no alcanzar. */
const COPIA = { timeout: 60_000, maxWait: 10_000 };

/** Versiones de la malla curricular de un programa y su ciclo de vida. */
@Injectable()
export class MallasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar({ programaId }: D<'filtro'>) {
    const mallas = await this.prisma.mallaCurricular.findMany({
      where: { programaId },
      orderBy: { version: 'desc' },
      select: {
        ...RESUMEN_MALLA,
        base: { select: { nombre: true } },
        unidades: { where: { activo: true }, select: { creditos: true } },
        _count: { select: { personas: true } },
      },
    });
    const referencia = mallaDeReferencia(mallas);
    return mallas.map(({ unidades, _count, ...m }) => ({
      ...m,
      referencia: m.id === referencia?.id,
      materias: unidades.length,
      creditos: unidades.reduce((t, u) => t + (u.creditos ?? 0), 0),
      estudiantes: _count.personas,
    }));
  }

  async crear(d: D<'crear'>) {
    return this.prisma.$transaction(async (tx) => {
      const programa = await tx.programa.findFirst({
        where: { id: d.programaId, ...ES_PRINCIPAL },
        select: { mallas: { select: RESUMEN_MALLA } },
      });
      if (!programa) throw new NotFoundException('Programa no encontrado.');
      const base = d.copiarDeId
        ? programa.mallas.find((m) => m.id === d.copiarDeId)
        : mallaDeReferencia(programa.mallas);
      if (!base) throw new NotFoundException('La malla de origen no es de este programa.');
      const malla = await tx.mallaCurricular.create({
        data: {
          programaId: d.programaId,
          version: Math.max(0, ...programa.mallas.map((m) => m.version)) + 1,
          nombre: d.nombre,
          acto: d.acto,
          semestres: base.semestres,
          ciclos: leerRangos(base.ciclos),
          baseId: d.copiarDeId ?? null,
        },
      });
      if (d.copiarDeId) await copiarMaterias(tx, d.copiarDeId, malla.id);
      return { id: malla.id };
    }, COPIA);
  }

  async editar(mallaId: number, d: D<'editar'>) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.malla(tx, mallaId);
      if (m.estado === 'CERRADA') {
        throw new ConflictException('Una malla cerrada no se puede modificar.');
      }
      const tipos = m.programa.ciclos.map((c) => c.tipo);
      const error = errorRangos(tipos, d.semestres, d.ciclos);
      if (error) throw new BadRequestException(error);
      await tx.mallaCurricular.update({
        where: { id: mallaId },
        data: { nombre: d.nombre, acto: d.acto },
      });
      await aplicarEstructura(tx, mallaId, d.semestres, d.ciclos);
      await sincronizarPrograma(tx, m.programaId);
      return { ok: true };
    });
  }

  /** Pone en vigencia un borrador, o corrige desde cuándo y a quiénes rige una malla vigente. */
  async ponerEnVigencia(mallaId: number, d: D<'vigencia'>) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.malla(tx, mallaId);
      if (m.estado === 'CERRADA') throw new ConflictException('La malla está cerrada.');
      if (m.estado === 'VIGENTE' && !m.desde) {
        throw new ConflictException('La malla original rige desde siempre.');
      }
      if (!(await tx.unidadFormacion.count({ where: { mallaId, activo: true } }))) {
        throw new ConflictException(
          'Agrega las materias de la malla antes de ponerla en vigencia.',
        );
      }
      const repetida = await tx.mallaCurricular.count({
        where: { programaId: m.programaId, desde: d.desde, id: { not: mallaId } },
      });
      if (repetida) {
        throw new ConflictException(`Ya hay otra malla que rige desde ${d.desde}.`);
      }
      await tx.mallaCurricular.update({
        where: { id: mallaId },
        data: { estado: 'VIGENTE', desde: d.desde, aplicacion: d.aplicacion },
      });
      const pasaATodos =
        d.aplicacion === 'TODOS' && (m.estado === 'BORRADOR' || m.aplicacion === 'COHORTES');
      if (pasaATodos) {
        await tx.programaUsuario.updateMany({
          where: { programaId: m.programaId, usuario: { rol: 'ESTUDIANTE' } },
          data: { mallaId },
        });
      } else {
        await asignarMallas(tx, m.programaId);
      }
      await sincronizarPrograma(tx, m.programaId);
      return { ok: true };
    });
  }

  /** Deja de regir después de un periodo; su historia y sus resultados se conservan. */
  async cerrar(mallaId: number, d: D<'cerrar'>) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.malla(tx, mallaId);
      if (m.estado !== 'VIGENTE') throw new ConflictException('Solo se cierra una malla vigente.');
      if (m.desde && indicePeriodo(d.hasta) < indicePeriodo(m.desde)) {
        throw new BadRequestException(`La malla rige desde ${m.desde}: ciérrala después.`);
      }
      // Cerrada ya no admite cursos: no se puede cerrar mientras le falten periodos por regir.
      const activo = await tx.periodo.findFirst({ where: { activo: true } });
      if (activo && indicePeriodo(d.hasta) > indicePeriodo(activo.codigo)) {
        throw new BadRequestException(
          `Todavía regiría después de ${activo.codigo}, el periodo activo: ciérrala cuando termine.`,
        );
      }
      const otras = await tx.mallaCurricular.count({
        where: { programaId: m.programaId, estado: 'VIGENTE', id: { not: mallaId } },
      });
      if (!otras) {
        throw new ConflictException('El programa debe conservar al menos una malla vigente.');
      }
      const cursos = await tx.curso.count({
        where: { activo: true, unidad: { mallaId }, periodo: { codigo: { gt: d.hasta } } },
      });
      if (cursos) {
        throw new ConflictException(`La malla tiene ${cursos} curso(s) después de ${d.hasta}.`);
      }
      await tx.mallaCurricular.update({
        where: { id: mallaId },
        data: { estado: 'CERRADA', hasta: d.hasta },
      });
      await sincronizarPrograma(tx, m.programaId);
      return { ok: true };
    });
  }

  async reabrir(mallaId: number) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.malla(tx, mallaId);
      if (m.estado !== 'CERRADA') throw new ConflictException('La malla no está cerrada.');
      // Los ciclos del programa pudieron cambiar mientras estaba cerrada.
      const rangos = leerRangos(m.ciclos);
      const error = errorRangos(
        m.programa.ciclos.map((c) => c.tipo),
        m.semestres,
        rangos,
      );
      if (error) throw new ConflictException(error);
      await tx.mallaCurricular.update({
        where: { id: mallaId },
        data: { estado: 'VIGENTE', hasta: null },
      });
      await sincronizarPrograma(tx, m.programaId);
      return { ok: true };
    });
  }

  async eliminar(mallaId: number) {
    return this.prisma.$transaction(async (tx) => {
      const m = await this.malla(tx, mallaId);
      if (m.estado !== 'BORRADOR') {
        throw new ConflictException('Solo se elimina una malla en borrador.');
      }
      await borrarMaterias(tx, mallaId);
      await tx.mallaCurricular.delete({ where: { id: mallaId } });
      return { ok: true };
    }, COPIA);
  }

  async comparar(mallaId: number, { con }: D<'comparar'>) {
    const [despues, antes] = await Promise.all([
      this.malla(this.prisma, mallaId),
      this.malla(this.prisma, con),
    ]);
    if (antes.programaId !== despues.programaId) {
      throw new BadRequestException('Las mallas son de programas distintos.');
    }
    const materias = (de: number) =>
      this.prisma.unidadFormacion.findMany({
        where: { mallaId: de, activo: true },
        select: {
          id: true,
          origenId: true,
          nombre: true,
          nombreClave: true,
          semestre: true,
          creditos: true,
          horasSemana: true,
        },
        orderBy: [{ semestre: 'asc' }, { nombre: 'asc' }],
      });
    const [a, b] = await Promise.all([materias(con), materias(mallaId)]);
    return { antes: antes.nombre, despues: despues.nombre, ...compararMallas(a, b) };
  }

  private async malla(tx: Prisma.TransactionClient, mallaId: number) {
    const m = await tx.mallaCurricular.findUnique({
      where: { id: mallaId },
      include: { programa: { select: { ciclos: { select: { tipo: true } } } } },
    });
    if (!m) throw new NotFoundException('Malla no encontrada.');
    return m;
  }
}
