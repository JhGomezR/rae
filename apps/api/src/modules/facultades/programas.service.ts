import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { normalizarNombreUnidad, type CicloDatos, type ProgramaDatos } from '@rae/shared';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  aplicarEstructura,
  mallaDeReferencia,
  RESUMEN_MALLA,
  sincronizarPrograma,
} from '../mallas/mallas.consultas';
import { RESUMEN_PROGRAMA } from './facultades.service';
import { ES_PRINCIPAL, programaBaseId } from './programas.consultas';

type Tx = Prisma.TransactionClient;
const mayusculas = (t: string) => t.trim().replace(/\s+/g, ' ').toUpperCase();

@Injectable()
export class ProgramasService {
  constructor(private readonly prisma: PrismaService) {}

  async uno(id: number) {
    const p = await this.prisma.programa.findFirst({
      where: { id, ...ES_PRINCIPAL },
      select: { ...RESUMEN_PROGRAMA, facultad: { select: { nombre: true } } },
    });
    if (!p) throw new NotFoundException('Programa no encontrado.');
    return p;
  }

  async crear(d: ProgramaDatos) {
    return this.prisma.$transaction(async (tx) => {
      await this.exigirFacultad(tx, d.facultadId);
      const nombre = mayusculas(d.nombre);
      if (await this.conNombre(tx, nombre)) {
        throw new ConflictException('Ya existe un programa o ciclo con ese nombre.');
      }
      const { id } = await tx.programa.create({ data: this.campos(d, nombre) });
      await this.guardarCiclos(tx, id, d);
      // Todo programa empieza con su primera malla; las siguientes nacen como borrador.
      await tx.mallaCurricular.create({
        data: {
          programaId: id,
          version: 1,
          nombre: 'Versión 1',
          estado: 'VIGENTE',
          aplicacion: 'TODOS',
          semestres: d.semestres,
          ciclos: this.rangos(d),
        },
      });
      return { id };
    });
  }

  /** Los semestres y ciclos que se editan aquí son los de la malla de referencia. */
  async editar(id: number, d: ProgramaDatos) {
    await this.uno(id);
    return this.prisma.$transaction(async (tx) => {
      await this.exigirFacultad(tx, d.facultadId);
      const nombre = mayusculas(d.nombre);
      const otro = await this.conNombre(tx, nombre);
      if (otro && otro.id !== id) {
        throw new ConflictException('Ya existe un programa o ciclo con ese nombre.');
      }
      const mallas = await tx.mallaCurricular.findMany({
        where: { programaId: id },
        select: RESUMEN_MALLA,
      });
      const malla = mallaDeReferencia(mallas);
      if (!malla) throw new NotFoundException('El programa no tiene malla curricular.');
      const ciclos = await tx.cicloPrograma.findMany({ where: { programaId: id } });
      const tipos = (lista: { tipo: string }[]) =>
        lista
          .map((c) => c.tipo)
          .sort()
          .join();
      if (mallas.length > 1 && tipos(ciclos) !== tipos(d.ciclos)) {
        throw new ConflictException(
          'El programa ya tiene varias versiones de malla: no se pueden agregar ni quitar ciclos.',
        );
      }
      await tx.programa.update({ where: { id }, data: this.campos(d, nombre) });
      await this.guardarCiclos(tx, id, d);
      await aplicarEstructura(tx, malla.id, d.semestres, this.rangos(d));
      await tx.programaUsuario.updateMany({
        where: { mallaId: malla.id, semestre: { gt: d.semestres } },
        data: { semestre: null },
      });
      await sincronizarPrograma(tx, id);
      return { id };
    });
  }

  /** Los ciclos siguen el estado de su programa. */
  async cambiarEstado(id: number, activo: boolean) {
    await this.uno(id);
    if (!activo && id === (await programaBaseId(this.prisma))) {
      throw new ConflictException(
        'Es el programa de los informes del plan de mejoramiento: no se puede inactivar.',
      );
    }
    await this.prisma.programa.updateMany({
      where: { OR: [{ id }, { cicloDe: { programaId: id } }] },
      data: { activo },
    });
    return { ok: true };
  }

  async eliminar(id: number) {
    await this.uno(id);
    await this.prisma.$transaction(async (tx) => {
      const [unidades, cursos, personas, base] = await Promise.all([
        tx.unidadFormacion.count({ where: { programaId: id } }),
        tx.curso.count({
          where: { programa: { OR: [{ id }, { cicloDe: { programaId: id } }] } },
        }),
        tx.programaUsuario.count({ where: { programaId: id } }),
        programaBaseId(tx),
      ]);
      if (unidades + cursos + personas > 0 || id === base) {
        throw new ConflictException(
          'El programa tiene unidades, cursos o personas vinculadas: inactívalo en lugar de eliminarlo.',
        );
      }
      const ciclos = await tx.cicloPrograma.findMany({ where: { programaId: id } });
      await tx.cicloPrograma.deleteMany({ where: { programaId: id } });
      await tx.programa.deleteMany({
        where: { id: { in: [id, ...ciclos.map((c) => c.ofertaId)] } },
      });
    });
    return { ok: true };
  }

  private rangos = (d: ProgramaDatos) =>
    d.ciclos.map(({ tipo, desde, hasta }) => ({ tipo, desde, hasta }));

  private campos(d: ProgramaDatos, nombre: string) {
    return {
      nombre,
      facultadId: d.facultadId,
      nivel: d.nivel,
      estructura: d.estructura,
      semestres: d.semestres,
      ciclo: d.ciclos.at(-1)?.tipo ?? null,
    };
  }

  /**
   * Deja los ciclos como los pide el formulario. El último es el propio programa; los demás
   * tienen su fila de oferta, que se conserva (con sus cursos) aunque cambie de nombre.
   */
  private async guardarCiclos(tx: Tx, programaId: number, d: ProgramaDatos): Promise<void> {
    const actuales = await tx.cicloPrograma.findMany({ where: { programaId } });
    const intermedios = d.ciclos.slice(0, -1);
    const ultimo = d.ciclos.at(-1);
    const ofertas = new Map<string, number>();
    for (const c of actuales) {
      if (c.ofertaId !== programaId) ofertas.set(c.tipo, c.ofertaId);
    }
    await tx.cicloPrograma.deleteMany({ where: { programaId } });
    // Primero se quitan los ciclos que ya no están, para liberar sus nombres.
    for (const [tipo, ofertaId] of ofertas) {
      if (intermedios.some((c) => c.tipo === tipo)) continue;
      if (await tx.curso.count({ where: { programaId: ofertaId } })) {
        throw new ConflictException('No se puede quitar un ciclo que ya tiene cursos.');
      }
      await tx.programa.delete({ where: { id: ofertaId } });
    }
    const { activo } = await tx.programa.findUniqueOrThrow({ where: { id: programaId } });
    for (const c of intermedios) {
      const ofertaId = await this.oferta(tx, programaId, c, ofertas.get(c.tipo));
      await tx.programa.update({
        where: { id: ofertaId },
        data: {
          facultadId: d.facultadId,
          nivel: d.nivel,
          estructura: 'COMPLETO',
          ciclo: c.tipo,
          semestres: c.hasta,
          activo,
        },
      });
      await tx.cicloPrograma.create({
        data: { programaId, tipo: c.tipo, desde: c.desde, hasta: c.hasta, ofertaId },
      });
    }
    if (ultimo) {
      const { tipo, desde, hasta } = ultimo;
      await tx.cicloPrograma.create({
        data: { programaId, tipo, desde, hasta, ofertaId: programaId },
      });
    }
  }

  private async oferta(tx: Tx, programaId: number, c: CicloDatos, actual?: number) {
    const nombre = mayusculas(c.nombre);
    const existente = await this.conNombre(tx, nombre);
    if (actual) {
      if (existente && existente.id !== actual) {
        throw new ConflictException(`Ya existe un programa o ciclo llamado ${nombre}.`);
      }
      await tx.programa.update({ where: { id: actual }, data: { nombre } });
      return actual;
    }
    if (!existente) return (await tx.programa.create({ data: { nombre } })).id;
    // Solo se adopta un nombre que llegó del consolidado y aún no se ha organizado.
    const libre = await tx.programa.findFirst({
      where: {
        id: existente.id,
        facultadId: null,
        cicloDe: null,
        ciclos: { none: {} },
        unidades: { none: {} },
        personas: { none: {} },
        cursos: { every: { unidad: { programaId } } },
      },
    });
    if (!libre) throw new ConflictException(`Ya existe un programa o ciclo llamado ${nombre}.`);
    // Como ciclo usa la malla del programa, no la suya (que está vacía).
    await tx.mallaCurricular.deleteMany({ where: { programaId: libre.id } });
    return libre.id;
  }

  /** Busca sin distinguir tildes ni mayúsculas, igual que el consolidado. */
  private async conNombre(tx: Tx, nombre: string) {
    const clave = normalizarNombreUnidad(nombre);
    const todos = await tx.programa.findMany({ select: { id: true, nombre: true } });
    return todos.find((p) => normalizarNombreUnidad(p.nombre) === clave) ?? null;
  }

  private async exigirFacultad(tx: Tx, id: number) {
    const f = await tx.facultad.findUnique({ where: { id } });
    if (!f) throw new BadRequestException('La facultad no existe.');
  }
}
