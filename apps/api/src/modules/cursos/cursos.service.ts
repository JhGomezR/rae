import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { principalDe, vincularPersonas } from '../facultades/programas.consultas';
import type { DatosCurso as D } from './cursos.esquemas';

const DUPLICADO =
  'Ya existe un curso con esa unidad, grupo, sede, programa y docente en el periodo.';

@Injectable()
export class CursosService {
  constructor(private readonly prisma: PrismaService) {}

  async opciones() {
    const [periodos, sedes, programas, unidades, docentes] = await Promise.all([
      this.prisma.periodo.findMany({ orderBy: [{ anio: 'desc' }, { numero: 'desc' }] }),
      this.prisma.sede.findMany({ orderBy: { codigo: 'asc' } }),
      this.prisma.programa.findMany({
        where: { activo: true, facultadId: { not: null } },
        select: {
          id: true,
          nombre: true,
          semestres: true,
          cicloDe: { select: { programaId: true, programa: { select: { nombre: true } } } },
        },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.unidadFormacion.findMany({
        where: { activo: true, programa: { activo: true } },
        select: { id: true, nombre: true, semestre: true, programaId: true },
        orderBy: [{ semestre: 'asc' }, { nombre: 'asc' }],
      }),
      this.prisma.usuario.findMany({
        where: { rol: 'DOCENTE', activo: true },
        select: {
          id: true,
          nombreCompleto: true,
          documento: true,
          programas: { select: { programaId: true } },
        },
        orderBy: { nombreCompleto: 'asc' },
      }),
    ]);
    return {
      periodos,
      sedes,
      programas: programas.map(({ cicloDe, ...p }) => ({
        ...p,
        // Las unidades y los docentes vinculados son los del programa principal.
        principalId: principalDe({ id: p.id, cicloDe }),
        principal: cicloDe?.programa.nombre ?? p.nombre,
      })),
      unidades,
      docentes: docentes.map(({ programas: v, ...d }) => ({
        ...d,
        programas: v.map((x) => x.programaId),
      })),
    };
  }

  async listar(f: D<'filtro'>) {
    const where: Prisma.CursoWhereInput = {
      ...(f.periodoId ? { periodoId: f.periodoId } : { periodo: { activo: true } }),
      ...(f.programaId ? { unidad: { programaId: f.programaId } } : {}),
      ...(f.estado === 'activos'
        ? { activo: true }
        : f.estado === 'inactivos'
          ? { activo: false }
          : {}),
      ...(f.q
        ? {
            OR: [
              { unidad: { nombre: { contains: f.q, mode: 'insensitive' } } },
              { docente: { nombreCompleto: { contains: f.q, mode: 'insensitive' } } },
              { grupo: { equals: f.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [datos, total] = await Promise.all([
      this.prisma.curso.findMany({
        where,
        include: {
          unidad: { select: { id: true, nombre: true, activo: true } },
          sede: { select: { codigo: true } },
          programa: { select: { nombre: true } },
          docente: { select: { id: true, nombreCompleto: true } },
          periodo: { select: { codigo: true } },
          _count: { select: { inscripciones: { where: { activa: true } }, encuestas: true } },
        },
        orderBy: [{ unidad: { semestre: 'asc' } }, { unidadId: 'asc' }, { grupo: 'asc' }],
        skip: (f.pagina - 1) * f.tamano,
        take: f.tamano,
      }),
      this.prisma.curso.count({ where }),
    ]);
    return { datos, total, pagina: f.pagina, tamano: f.tamano };
  }

  private async referencias(d: {
    sede?: string;
    programa?: string;
    docenteId?: number;
    unidadId?: number;
  }) {
    if (d.docenteId !== undefined) {
      const doc = await this.prisma.usuario.findFirst({
        where: { id: d.docenteId, rol: 'DOCENTE' },
      });
      if (!doc) throw new NotFoundException('El docente no existe.');
    }
    if (
      d.unidadId !== undefined &&
      !(await this.prisma.unidadFormacion.findUnique({ where: { id: d.unidadId } }))
    ) {
      throw new NotFoundException('La unidad no existe.');
    }
    const sede = d.sede
      ? await this.prisma.sede.upsert({
          where: { codigo: d.sede.toUpperCase() },
          update: {},
          create: { codigo: d.sede.toUpperCase() },
        })
      : undefined;
    const programa = d.programa
      ? await this.prisma.programa.findUnique({ where: { nombre: d.programa.toUpperCase() } })
      : undefined;
    if (programa === null) {
      throw new NotFoundException('El programa no existe. Créalo primero en Facultades.');
    }
    return { sedeId: sede?.id, programaId: programa?.id };
  }

  /** La unidad debe ser de la base de conocimiento del programa y el semestre, existir en él. */
  private async programaPrincipal(programaId: number, unidadId: number, semestre: number) {
    const [programa, unidad] = await Promise.all([
      this.prisma.programa.findUniqueOrThrow({
        where: { id: programaId },
        select: {
          id: true,
          semestres: true,
          cicloDe: { select: { programaId: true, programa: { select: { semestres: true } } } },
        },
      }),
      this.prisma.unidadFormacion.findUniqueOrThrow({ where: { id: unidadId } }),
    ]);
    const principal = principalDe(programa);
    if (unidad.programaId !== principal) {
      throw new BadRequestException('La unidad no es de la base de conocimiento de ese programa.');
    }
    const semestres = programa.cicloDe?.programa.semestres ?? programa.semestres;
    if (semestre > semestres) {
      throw new BadRequestException(`El programa tiene ${semestres} semestres.`);
    }
    return principal;
  }

  private async guardar<T>(accion: () => Promise<T>): Promise<T> {
    try {
      return await accion();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(DUPLICADO);
      }
      throw e;
    }
  }

  async crear(d: D<'crear'>) {
    if (!(await this.prisma.periodo.findUnique({ where: { id: d.periodoId } }))) {
      throw new NotFoundException('El periodo no existe.');
    }
    const ref = await this.referencias(d);
    const sedeId = ref.sedeId as number;
    const programaId = ref.programaId as number;
    const principal = await this.programaPrincipal(programaId, d.unidadId, d.semestreOferta);
    return this.guardar(() =>
      this.prisma.$transaction(async (tx) => {
        const curso = await tx.curso.create({
          data: {
            periodoId: d.periodoId,
            unidadId: d.unidadId,
            docenteId: d.docenteId,
            grupo: d.grupo,
            semestreOferta: d.semestreOferta,
            sedeId,
            programaId,
          },
        });
        await vincularPersonas(tx, [{ programaId: principal, usuarioId: d.docenteId }]);
        return curso;
      }),
    );
  }

  async editar(id: number, d: D<'editar'>) {
    const curso = await this.prisma.curso.findUnique({
      where: { id },
      include: { _count: { select: { encuestas: true } } },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado.');
    if (d.unidadId !== undefined && d.unidadId !== curso.unidadId && curso._count.encuestas > 0) {
      throw new ConflictException(
        'El curso ya tiene encuestas: no se puede cambiar su unidad. Desactívalo y crea uno nuevo.',
      );
    }
    const { sede, programa, ...resto } = d;
    const ref = await this.referencias({
      sede,
      programa,
      docenteId: d.docenteId,
      unidadId: d.unidadId,
    });
    const programaId = ref.programaId ?? curso.programaId;
    const unidadId = d.unidadId ?? curso.unidadId;
    const semestre = d.semestreOferta ?? curso.semestreOferta;
    const cambia =
      programaId !== curso.programaId ||
      unidadId !== curso.unidadId ||
      semestre !== curso.semestreOferta;
    if (cambia) await this.programaPrincipal(programaId, unidadId, semestre);
    return this.guardar(() =>
      this.prisma.$transaction(async (tx) => {
        const nuevo = await tx.curso.update({
          where: { id },
          data: { ...resto, ...(ref.sedeId ? { sedeId: ref.sedeId } : {}), programaId },
          include: { unidad: { select: { programaId: true } } },
        });
        if (d.docenteId !== undefined) {
          await vincularPersonas(tx, [
            { programaId: nuevo.unidad.programaId, usuarioId: d.docenteId },
          ]);
        }
        return nuevo;
      }),
    );
  }

  async inscripciones(cursoId: number) {
    await this.curso(cursoId);
    return this.prisma.inscripcion.findMany({
      where: { cursoId },
      include: { estudiante: { select: { documento: true, nombreCompleto: true } } },
      orderBy: { estudiante: { nombreCompleto: 'asc' } },
    });
  }

  async inscribir(cursoId: number, documento: string) {
    const curso = await this.curso(cursoId);
    const est = await this.prisma.usuario.findUnique({ where: { documento } });
    if (!est || est.rol !== 'ESTUDIANTE') {
      throw new NotFoundException(
        'No hay un estudiante con ese documento. Créalo primero en Usuarios.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const { programaId } = await tx.unidadFormacion.findUniqueOrThrow({
        where: { id: curso.unidadId },
        select: { programaId: true },
      });
      // Queda en el programa; su semestre no cambia por inscribirse a un curso suelto.
      await vincularPersonas(tx, [{ programaId, usuarioId: est.id }]);
      return tx.inscripcion.upsert({
        where: { cursoId_estudianteId: { cursoId, estudianteId: est.id } },
        create: { cursoId, estudianteId: est.id, semestreEstudiante: curso.semestreOferta },
        update: { activa: true },
      });
    });
  }

  async cambiarInscripcion(cursoId: number, id: number, activa: boolean) {
    const i = await this.prisma.inscripcion.findFirst({ where: { id, cursoId } });
    if (!i) throw new NotFoundException('Inscripción no encontrada.');
    return this.prisma.inscripcion.update({ where: { id }, data: { activa } });
  }

  private async curso(id: number) {
    const c = await this.prisma.curso.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Curso no encontrado.');
    return c;
  }
}
