import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { programaSchema, Rol, type ProgramaDatos } from '@rae/shared';
import { z } from 'zod';
import { Permiso, Roles } from '../../common/sesion';
import { ZodPipe } from '../../common/zod.pipe';
import { esquemasFacultad as ef, FacultadesService } from './facultades.service';
import { esquemasPersonas as ep, PersonasProgramaService } from './personas.service';
import { ProgramasService } from './programas.service';

type F<K extends keyof typeof ef> = z.output<(typeof ef)[K]>;
type P<K extends keyof typeof ep> = z.output<(typeof ep)[K]>;
const estado = z.object({ activo: z.boolean() });

@Roles(Rol.ADMIN)
@Permiso('facultades')
@Controller('facultades')
export class FacultadesController {
  constructor(private readonly servicio: FacultadesService) {}

  @Get()
  listar() {
    return this.servicio.listar();
  }

  @Post()
  crear(@Body(new ZodPipe(ef.crear)) d: F<'crear'>) {
    return this.servicio.crear(d);
  }

  @Patch(':id')
  editar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(ef.editar)) d: F<'editar'>) {
    return this.servicio.editar(id, d);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminar(id);
  }
}

/** Programas de una facultad y las personas vinculadas a cada uno. */
@Roles(Rol.ADMIN)
@Permiso('facultades')
@Controller('programas')
export class ProgramasController {
  constructor(
    private readonly programas: ProgramasService,
    private readonly personas: PersonasProgramaService,
  ) {}

  @Post()
  crear(@Body(new ZodPipe(programaSchema)) d: ProgramaDatos) {
    return this.programas.crear(d);
  }

  @Get(':id')
  uno(@Param('id', ParseIntPipe) id: number) {
    return this.programas.uno(id);
  }

  @Put(':id')
  editar(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(programaSchema)) d: ProgramaDatos,
  ) {
    return this.programas.editar(id, d);
  }

  @Patch(':id/estado')
  cambiarEstado(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(estado)) d: z.output<typeof estado>,
  ) {
    return this.programas.cambiarEstado(id, d.activo);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.programas.eliminar(id);
  }

  @Get(':id/personas')
  listar(@Param('id', ParseIntPipe) id: number, @Query(new ZodPipe(ep.filtro)) f: P<'filtro'>) {
    return this.personas.listar(id, f);
  }

  @Get(':id/candidatos')
  @Permiso('facultades.vincular')
  candidatos(
    @Param('id', ParseIntPipe) id: number,
    @Query(new ZodPipe(ep.candidatos)) f: P<'candidatos'>,
  ) {
    return this.personas.candidatos(id, f);
  }

  @Post(':id/personas')
  @Permiso('facultades.vincular')
  vincular(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(ep.vincular)) d: P<'vincular'>,
  ) {
    return this.personas.vincular(id, d);
  }

  @Patch(':id/personas/:usuarioId')
  @Permiso('facultades.vincular')
  editarPersona(
    @Param('id', ParseIntPipe) id: number,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodPipe(ep.editar)) d: P<'editar'>,
  ) {
    return this.personas.editar(id, usuarioId, d);
  }

  @Delete(':id/personas/:usuarioId')
  @Permiso('facultades.vincular')
  desvincular(
    @Param('id', ParseIntPipe) id: number,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.personas.desvincular(id, usuarioId);
  }
}

@Module({
  controllers: [FacultadesController, ProgramasController],
  providers: [FacultadesService, ProgramasService, PersonasProgramaService],
})
export class FacultadesModule {}
