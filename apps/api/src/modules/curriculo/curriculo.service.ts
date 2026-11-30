import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MallaCurricular, Prisma } from '@prisma/client';
import { cicloDeSemestre, NivelPregunta, normalizarNombreUnidad } from '@rae/shared';
import { ITEM_VIGENTE } from '../../common/vigencia';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RESUMEN_PROGRAMA } from '../facultades/facultades.service';
import { ES_PRINCIPAL } from '../facultades/programas.consultas';
import { leerRangos, siguienteIdUnidad } from '../mallas/mallas.consultas';
import type { DatosCurriculo as Datos } from './curriculo.esquemas';
import { restaurarUnidad } from './sembrar-curriculo';

/** CG → genérica y CE → específica, siempre; sin código manda lo que elija el administrador. */
const tipoPorCodigo = (c: string | null | undefined, tipo: 'GENERICA' | 'ESPECIFICA') =>
  c?.startsWith('CG') ? 'GENERICA' : c?.startsWith('CE') ? 'ESPECIFICA' : tipo;
const claveNueva = (prefijo: string) =>
  `${prefijo}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

@Injectable()
export class CurriculoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Programas con base de conocimiento (los ciclos comparten la de su programa). */
  programas() {
    return this.prisma.programa.findMany({
      where: ES_PRINCIPAL,
      select: {
        ...RESUMEN_PROGRAMA,
        _count: { select: { unidades: { where: { activo: true } } } },
      },
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });
  }

  async listar(f: Datos<'filtro'> = {}) {
    const unidades = await this.prisma.unidadFormacion.findMany({
      where: f.mallaId ? { mallaId: f.mallaId } : {},
      orderBy: [{ semestre: 'asc' }, { id: 'asc' }],
      include: {
        items: { where: ITEM_VIGENTE, select: { seccion: true } },
        malla: { select: { nombre: true, estado: true } },
      },
    });
    return unidades.map(({ items, ...u }) => ({
      ...u,
      conteo: {
        objetivos: items.filter((i) => i.seccion === 'OBJETIVO').length,
        genericas: items.filter((i) => i.seccion === 'GENERICA').length,
        especificas: items.filter((i) => i.seccion === 'ESPECIFICA').length,
        rae: items.filter((i) => i.seccion === 'RAE').length,
      },
    }));
  }

  async detalle(id: number) {
    const u = await this.prisma.unidadFormacion.findUnique({
      where: { id },
      include: {
        programa: { select: { id: true, nombre: true } },
        malla: { select: { id: true, nombre: true, estado: true, semestres: true } },
        competencias: { orderBy: { orden: 'asc' } },
        items: { orderBy: { orden: 'asc' }, include: { preguntas: true } },
      },
    });
    if (!u) throw new NotFoundException('Unidad no encontrada.');
    return u;
  }

  private async nombreLibre(mallaId: number, nombre: string, excepto?: number) {
    const nombreClave = normalizarNombreUnidad(nombre);
    const otra = await this.prisma.unidadFormacion.findUnique({
      where: { mallaId_nombreClave: { mallaId, nombreClave } },
    });
    if (otra && otra.id !== excepto) {
      throw new ConflictException('Ya existe una materia con ese nombre en esta malla.');
    }
    return nombreClave;
  }

  private async mallaEditable(id: number) {
    const m = await this.prisma.mallaCurricular.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Malla no encontrada.');
    if (m.estado === 'CERRADA') {
      throw new ConflictException(
        'La malla está cerrada y es de solo lectura: crea una nueva versión para hacer cambios.',
      );
    }
    return m;
  }

  /** El semestre debe existir en la malla; de él sale el ciclo (si el programa los tiene). */
  private cicloPara(malla: MallaCurricular, n: number) {
    if (n > malla.semestres) {
      throw new BadRequestException(`La malla tiene ${malla.semestres} semestres.`);
    }
    return cicloDeSemestre(leerRangos(malla.ciclos), n)?.tipo ?? null;
  }

  async crearUnidad(d: Datos<'unidadCrear'>) {
    const malla = await this.mallaEditable(d.mallaId);
    const ciclo = this.cicloPara(malla, d.semestre);
    const nombreClave = await this.nombreLibre(malla.id, d.nombre);
    return this.prisma.$transaction(async (tx) =>
      tx.unidadFormacion.create({
        data: {
          ...d,
          id: await siguienteIdUnidad(tx),
          programaId: malla.programaId,
          nombreClave,
          ciclo,
          archivosSyllabus: [],
          editado: true,
        },
      }),
    );
  }

  async editarUnidad(id: number, d: Datos<'unidadEditar'>) {
    const { unidad: u, malla } = await this.editable(id);
    const nombreClave = d.nombre ? await this.nombreLibre(malla.id, d.nombre, id) : undefined;
    // También al restaurar: la malla pudo quedar con menos semestres.
    const ciclo =
      d.semestre !== undefined || d.activo
        ? { ciclo: this.cicloPara(malla, d.semestre ?? u.semestre) }
        : {};
    return this.prisma.unidadFormacion.update({
      where: { id },
      data: { ...d, ...ciclo, ...(nombreClave ? { nombreClave } : {}), editado: true },
    });
  }

  async crearCompetencia(unidadId: number, d: Datos<'competenciaCrear'>) {
    await this.editable(unidadId);
    const tipo = tipoPorCodigo(d.codigo, d.tipo);
    const orden = await this.prisma.competenciaUnidad.aggregate({
      where: { unidadId },
      _max: { orden: true },
    });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.competenciaUnidad.create({
        data: {
          unidadId,
          clave: claveNueva('c').slice(0, 10),
          codigo: d.codigo ?? null,
          tipo,
          texto: d.texto,
          tituloCorto: d.tituloCorto,
          orden: (orden._max.orden ?? 0) + 1,
        },
      });
      // Sin resultados propios, la competencia se pregunta con su propia afirmación.
      await this.nuevoItem(tx, unidadId, {
        seccion: tipo,
        tipo: 'COMPETENCIA',
        competenciaUnidadId: c.id,
        texto: d.texto,
        capacidad: d.capacidad,
      });
      await tx.unidadFormacion.update({ where: { id: unidadId }, data: { editado: true } });
      return c;
    });
  }

  async editarCompetencia(id: number, d: Datos<'competenciaEditar'>) {
    const actual = await this.prisma.competenciaUnidad.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException('Competencia no encontrada.');
    await this.editable(actual.unidadId);
    const nuevoCodigo = d.codigo === undefined ? actual.codigo : d.codigo;
    const tipo = tipoPorCodigo(nuevoCodigo, d.tipo ?? actual.tipo);
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.competenciaUnidad.update({
        where: { id },
        data: { ...d, codigo: nuevoCodigo, tipo },
      });
      await tx.itemEvaluable.updateMany({
        where: { competenciaUnidadId: id },
        data: { seccion: tipo },
      });
      await tx.unidadFormacion.update({ where: { id: actual.unidadId }, data: { editado: true } });
      return c;
    });
  }

  async crearItem(unidadId: number, d: Datos<'itemCrear'>) {
    await this.editable(unidadId);
    let seccion: 'OBJETIVO' | 'RAE' | 'GENERICA' | 'ESPECIFICA' =
      d.tipo === 'RAE' ? 'RAE' : 'OBJETIVO';
    if (d.tipo === 'RA') {
      const c = await this.prisma.competenciaUnidad.findFirst({
        where: { id: d.competenciaUnidadId, unidadId },
      });
      if (!c) throw new NotFoundException('Competencia no encontrada en esta unidad.');
      seccion = c.tipo;
    }
    return this.prisma.$transaction(async (tx) => {
      if (d.tipo === 'RA') {
        // Con resultados propios ya no se pregunta la competencia completa.
        await tx.itemEvaluable.updateMany({
          where: { competenciaUnidadId: d.competenciaUnidadId, tipo: 'COMPETENCIA' },
          data: { activo: false },
        });
      }
      const item = await this.nuevoItem(tx, unidadId, {
        seccion,
        tipo: d.tipo,
        competenciaUnidadId: d.tipo === 'RA' ? (d.competenciaUnidadId ?? null) : null,
        texto: d.texto,
        capacidad: d.capacidad,
      });
      await tx.unidadFormacion.update({ where: { id: unidadId }, data: { editado: true } });
      return item;
    });
  }

  private async nuevoItem(
    tx: Prisma.TransactionClient,
    unidadId: number,
    d: Omit<Prisma.ItemEvaluableUncheckedCreateInput, 'unidadId' | 'clave' | 'orden'>,
  ) {
    const orden = await tx.itemEvaluable.aggregate({ where: { unidadId }, _max: { orden: true } });
    return tx.itemEvaluable.create({
      data: { ...d, unidadId, clave: claveNueva('n'), orden: (orden._max.orden ?? 0) + 1 },
    });
  }

  async editarItem(id: number, d: Datos<'itemEditar'>) {
    const actual = await this.prisma.itemEvaluable.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException('Ítem no encontrado.');
    await this.editable(actual.unidadId);
    const [fila] = await this.prisma.$transaction([
      this.prisma.itemEvaluable.update({ where: { id }, data: d }),
      this.prisma.unidadFormacion.update({
        where: { id: actual.unidadId },
        data: { editado: true },
      }),
    ]);
    return fila;
  }

  async editarPregunta(itemId: number, nivel: NivelPregunta, d: Datos<'pregunta'>) {
    const actual = await this.prisma.itemEvaluable.findUnique({ where: { id: itemId } });
    if (!actual) throw new NotFoundException('Ítem no encontrado.');
    await this.editable(actual.unidadId);
    const [fila] = await this.prisma.$transaction([
      this.prisma.preguntaPractica.upsert({
        where: { itemId_nivel: { itemId, nivel } },
        create: { itemId, nivel, ...d },
        update: { ...d, activa: true },
      }),
      this.prisma.unidadFormacion.update({
        where: { id: actual.unidadId },
        data: { editado: true },
      }),
    ]);
    return fila;
  }

  async restaurar(id: number): Promise<void> {
    await this.editable(id);
    if (!(await restaurarUnidad(this.prisma, id))) {
      throw new NotFoundException(
        'Esta unidad fue creada en la plataforma: no tiene contenido original.',
      );
    }
  }

  /** Materia y su malla, si todavía se puede modificar. */
  private async editable(id: number) {
    const unidad = await this.prisma.unidadFormacion.findUnique({ where: { id } });
    if (!unidad) throw new NotFoundException('Unidad no encontrada.');
    return { unidad, malla: await this.mallaEditable(unidad.mallaId) };
  }
}
