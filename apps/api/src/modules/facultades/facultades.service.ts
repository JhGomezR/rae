import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { mallaDeReferencia, RESUMEN_MALLA } from '../mallas/mallas.consultas';
import { ES_PRINCIPAL } from './programas.consultas';

const nombre = z.string().trim().min(3, 'Escribe el nombre de la facultad.').max(200);
export const esquemasFacultad = {
  crear: z.object({ nombre }),
  editar: z.object({ nombre: nombre.optional(), activo: z.boolean().optional() }),
};
type D<K extends keyof typeof esquemasFacultad> = z.output<(typeof esquemasFacultad)[K]>;

export const RESUMEN_PROGRAMA = {
  id: true,
  nombre: true,
  nivel: true,
  estructura: true,
  semestres: true,
  activo: true,
  facultadId: true,
  ciclos: {
    orderBy: { desde: 'asc' },
    select: { tipo: true, desde: true, hasta: true, oferta: { select: { nombre: true } } },
  },
  mallas: { orderBy: { version: 'desc' }, select: RESUMEN_MALLA },
} satisfies Prisma.ProgramaSelect;

@Injectable()
export class FacultadesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Facultades con sus programas; los programas sin facultad van aparte para asignarlos. */
  async listar() {
    const [facultades, programas, unidades, personas] = await Promise.all([
      this.prisma.facultad.findMany({ orderBy: { nombre: 'asc' } }),
      this.prisma.programa.findMany({
        where: ES_PRINCIPAL,
        select: RESUMEN_PROGRAMA,
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.unidadFormacion.groupBy({
        by: ['mallaId'],
        where: { activo: true },
        _count: { _all: true },
      }),
      this.prisma.programaUsuario.findMany({
        where: { usuario: { activo: true } },
        select: { programaId: true, usuario: { select: { rol: true } } },
      }),
    ]);
    const conteo = (id: number, mallaId?: number) => {
      const propias = personas.filter((p) => p.programaId === id);
      return {
        unidades: unidades.find((u) => u.mallaId === mallaId)?._count._all ?? 0,
        docentes: propias.filter((p) => p.usuario.rol === 'DOCENTE').length,
        estudiantes: propias.filter((p) => p.usuario.rol === 'ESTUDIANTE').length,
      };
    };
    // Las materias que se muestran son las de la malla de referencia, no la suma de versiones.
    const filas = programas.map((p) => ({
      ...p,
      conteo: conteo(p.id, mallaDeReferencia(p.mallas)?.id),
    }));
    return {
      facultades: facultades.map((f) => ({
        ...f,
        programas: filas.filter((p) => p.facultadId === f.id),
      })),
      sinFacultad: filas.filter((p) => p.facultadId === null),
    };
  }

  crear(d: D<'crear'>) {
    return this.unica(() => this.prisma.facultad.create({ data: d }));
  }

  async editar(id: number, d: D<'editar'>) {
    await this.exigir(id);
    return this.unica(() => this.prisma.facultad.update({ where: { id }, data: d }));
  }

  async eliminar(id: number) {
    await this.exigir(id);
    if (await this.prisma.programa.count({ where: { facultadId: id } })) {
      throw new ConflictException(
        'La facultad tiene programas: inactívala en lugar de eliminarla.',
      );
    }
    await this.prisma.facultad.delete({ where: { id } });
    return { ok: true };
  }

  private async exigir(id: number) {
    const f = await this.prisma.facultad.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('Facultad no encontrada.');
  }

  private async unica<T>(accion: () => Promise<T>): Promise<T> {
    try {
      return await accion();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ya existe una facultad con ese nombre.');
      }
      throw e;
    }
  }
}
