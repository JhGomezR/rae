import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Rol } from '@rae/shared';
import { z } from 'zod';
import { Permiso, Roles } from '../../common/sesion';
import { ZodPipe } from '../../common/zod.pipe';
import { esquemas as e, MallasService } from './mallas.service';

type D<K extends keyof typeof e> = z.output<(typeof e)[K]>;

/** Versiones de la malla curricular; sus materias se gestionan en la base de conocimiento. */
@Roles(Rol.ADMIN)
@Permiso('curriculo')
@Controller('mallas')
export class MallasController {
  constructor(private readonly servicio: MallasService) {}

  @Get()
  listar(@Query(new ZodPipe(e.filtro)) f: D<'filtro'>) {
    return this.servicio.listar(f);
  }

  @Post()
  crear(@Body(new ZodPipe(e.crear)) d: D<'crear'>) {
    return this.servicio.crear(d);
  }

  @Get(':id/comparar')
  comparar(
    @Param('id', ParseIntPipe) id: number,
    @Query(new ZodPipe(e.comparar)) q: D<'comparar'>,
  ) {
    return this.servicio.comparar(id, q);
  }

  @Put(':id')
  editar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(e.editar)) d: D<'editar'>) {
    return this.servicio.editar(id, d);
  }

  @Post(':id/vigencia')
  @HttpCode(200)
  @Permiso('curriculo.vigencia')
  ponerEnVigencia(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(e.vigencia)) d: D<'vigencia'>,
  ) {
    return this.servicio.ponerEnVigencia(id, d);
  }

  @Post(':id/cerrar')
  @HttpCode(200)
  @Permiso('curriculo.vigencia')
  cerrar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(e.cerrar)) d: D<'cerrar'>) {
    return this.servicio.cerrar(id, d);
  }

  @Post(':id/reabrir')
  @HttpCode(200)
  @Permiso('curriculo.vigencia')
  reabrir(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.reabrir(id);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminar(id);
  }
}

@Module({ controllers: [MallasController], providers: [MallasService] })
export class MallasModule {}
