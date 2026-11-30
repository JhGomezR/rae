import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MAX_SEMESTRES } from '@rae/shared';
import { z } from 'zod';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { maximoSemestres } from '../mallas/mallas.consultas';
import { vincularPersonas } from './programas.consultas';
import { ProgramasService } from './programas.service';

const rol = z.enum(['DOCENTE', 'ESTUDIANTE']);
const semestre = z.number().int().min(1).max(MAX_SEMESTRES).nullable();
export const esquemasPersonas = {
  filtro: z.object({
    rol,
    q: z.string().trim().max(80).optional(),
    semestre: z.coerce.number().int().min(1).max(MAX_SEMESTRES).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    tamano: z.coerce.number().int().min(1).max(100).default(20),
  }),
  candidatos: z.object({ rol, q: z.string().trim().min(3, 'Escribe al menos 3 letras.').max(80) }),
  vincular: z.object({
    rol,
    documentos: z
      .array(
        z
          .string()
          .trim()
          .regex(/^\d{5,20}$/, 'Hay documentos no válidos.'),
      )
      .min(1, 'Elige o pega al menos un documento.')
      .max(500, 'Vincula máximo 500 personas a la vez.'),
    semestre: semestre.default(null),
  }),
  editar: z.object({
    semestre: semestre.optional(),
    mallaId: z.number().int().positive().optional(),
  }),
};
type D<K extends keyof typeof esquemasPersonas> = z.output<(typeof esquemasPersonas)[K]>;

/** Coincide con el nombre (cada palabra, en cualquier orden) o con el documento. */
const buscar = (q: string): Prisma.UsuarioWhereInput => ({
  OR: [
    { documento: { contains: q } },
    {
      AND: q
        .split(/\s+/)
        .map((p) => ({ nombreCompleto: { contains: p, mode: 'insensitive' as const } })),
    },
  ],
});

/** Docentes y estudiantes vinculados a un programa. */
@Injectable()
export class PersonasProgramaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly programas: ProgramasService,
  ) {}

  async listar(programaId: number, f: D<'filtro'>) {
    await this.programas.uno(programaId);
    const where: Prisma.ProgramaUsuarioWhereInput = {
      programaId,
      ...(f.semestre ? { semestre: f.semestre } : {}),
      usuario: { rol: f.rol, ...(f.q ? buscar(f.q) : {}) },
    };
    const [datos, total] = await Promise.all([
      this.prisma.programaUsuario.findMany({
        where,
        select: {
          semestre: true,
          malla: { select: { id: true, nombre: true } },
          usuario: {
            select: {
              id: true,
              documento: true,
              nombreCompleto: true,
              vinculacion: true,
              activo: true,
            },
          },
        },
        orderBy: [{ usuario: { nombreCompleto: 'asc' } }, { usuarioId: 'asc' }],
        skip: (f.pagina - 1) * f.tamano,
        take: f.tamano,
      }),
      this.prisma.programaUsuario.count({ where }),
    ]);
    return {
      datos: datos.map((d) => ({ ...d.usuario, semestre: d.semestre, malla: d.malla })),
      total,
      pagina: f.pagina,
      tamano: f.tamano,
    };
  }

  /** Cuentas activas que aún no están en el programa. */
  async candidatos(programaId: number, f: D<'candidatos'>) {
    await this.programas.uno(programaId);
    return this.prisma.usuario.findMany({
      where: { rol: f.rol, activo: true, programas: { none: { programaId } }, ...buscar(f.q) },
      select: { id: true, documento: true, nombreCompleto: true },
      orderBy: { nombreCompleto: 'asc' },
      take: 20,
    });
  }

  async vincular(programaId: number, d: D<'vincular'>) {
    const semestre = await this.semestre(programaId, d.rol, d.semestre);
    const documentos = [...new Set(d.documentos)];
    const usuarios = await this.prisma.usuario.findMany({
      where: { documento: { in: documentos }, rol: d.rol, activo: true },
      select: { id: true, documento: true },
    });
    const vinculados = await this.prisma.$transaction((tx) =>
      vincularPersonas(
        tx,
        usuarios.map((u) => ({ programaId, usuarioId: u.id, semestre })),
      ),
    );
    const encontrados = new Set(usuarios.map((u) => u.documento));
    return {
      vinculados,
      yaEstaban: usuarios.length - vinculados,
      noEncontrados: documentos.filter((x) => !encontrados.has(x)),
    };
  }

  async editar(programaId: number, usuarioId: number, d: D<'editar'>) {
    const v = await this.vinculo(programaId, usuarioId);
    if (d.mallaId !== undefined) {
      const malla = await this.prisma.mallaCurricular.count({
        where: { id: d.mallaId, programaId, estado: { not: 'BORRADOR' } },
      });
      if (!malla || v.usuario.rol !== 'ESTUDIANTE') {
        throw new BadRequestException('Elige una malla en uso del programa para un estudiante.');
      }
    }
    await this.prisma.programaUsuario.update({
      where: { programaId_usuarioId: { programaId, usuarioId } },
      data: {
        mallaId: d.mallaId,
        ...(d.semestre !== undefined
          ? { semestre: await this.semestre(programaId, v.usuario.rol, d.semestre) }
          : {}),
      },
    });
    return { ok: true };
  }

  async desvincular(programaId: number, usuarioId: number) {
    await this.vinculo(programaId, usuarioId);
    const cursos = await this.prisma.curso.count({
      where: {
        activo: true,
        periodo: { activo: true },
        unidad: { programaId },
        OR: [
          { docenteId: usuarioId },
          { inscripciones: { some: { estudianteId: usuarioId, activa: true } } },
        ],
      },
    });
    if (cursos) {
      throw new ConflictException(
        `Tiene ${cursos} curso(s) activos de este programa en el periodo actual: retírala primero de esos cursos.`,
      );
    }
    await this.prisma.programaUsuario.delete({
      where: { programaId_usuarioId: { programaId, usuarioId } },
    });
    return { ok: true };
  }

  private async vinculo(programaId: number, usuarioId: number) {
    const v = await this.prisma.programaUsuario.findUnique({
      where: { programaId_usuarioId: { programaId, usuarioId } },
      select: { usuario: { select: { rol: true } } },
    });
    if (!v) throw new NotFoundException('Esa persona no está vinculada al programa.');
    return v;
  }

  /** El semestre es solo de estudiantes y debe existir en el programa. */
  private async semestre(programaId: number, de: string, n: number | null) {
    await this.programas.uno(programaId);
    if (de !== 'ESTUDIANTE') return null;
    const maximo = await maximoSemestres(this.prisma, programaId);
    if (n !== null && n > maximo) {
      throw new BadRequestException(`El programa tiene ${maximo} semestres.`);
    }
    return n;
  }
}
