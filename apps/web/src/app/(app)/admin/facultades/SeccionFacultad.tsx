'use client';

import { NIVELES_FORMACION, type NivelFormacion } from '@rae/shared';
import { useState, type FormEvent } from 'react';
import { Icono } from '@/components/Iconos';
import type { Facultad } from '@/components/programas/tipos';
import { api } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { FormPrograma } from './FormPrograma';
import { TarjetaPrograma } from './TarjetaPrograma';

/** Una facultad con sus programas de pregrado y posgrado. */
export function SeccionFacultad({
  f,
  facultades,
  accion,
  onPrograma,
}: {
  f: Facultad;
  facultades: Facultad[];
  accion: (f: () => Promise<unknown>, ok: string) => Promise<boolean>;
  onPrograma: (id: number) => void;
}) {
  const { puede } = usePermisos();
  const [panel, setPanel] = useState<'nombre' | 'programa' | null>(null);
  const [nombre, setNombre] = useState(f.nombre);
  const alternar = (p: 'nombre' | 'programa') => setPanel(panel === p ? null : p);

  const renombrar = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await accion(
      () => api(`/facultades/${f.id}`, 'PATCH', { nombre }),
      'Facultad actualizada.',
    );
    if (ok) setPanel(null);
  };

  return (
    <section className={`card space-y-4 ${f.activo ? '' : 'opacity-80'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icono nombre="institucion" className="size-6 text-primary" />
        <h2 className="mr-auto">{f.nombre}</h2>
        {!f.activo && <span className="chip chip-nivel lv1">Inactiva</span>}
        {puede('facultades.crear') && f.activo && (
          <button
            className="btn btn-primary"
            aria-expanded={panel === 'programa'}
            onClick={() => alternar('programa')}
          >
            <Icono nombre="mas" /> Nuevo programa
          </button>
        )}
        {puede('facultades.editar') && (
          <>
            <button
              className="btn px-2"
              title="Cambiar nombre"
              aria-label={`Cambiar nombre de ${f.nombre}`}
              onClick={() => alternar('nombre')}
            >
              <Icono nombre="editar" />
            </button>
            <button
              className="btn px-2"
              title={f.activo ? 'Inactivar' : 'Activar'}
              aria-label={`${f.activo ? 'Inactivar' : 'Activar'} ${f.nombre}`}
              onClick={() =>
                void accion(
                  () => api(`/facultades/${f.id}`, 'PATCH', { activo: !f.activo }),
                  f.activo ? 'Facultad inactivada.' : 'Facultad activada.',
                )
              }
            >
              <Icono nombre={f.activo ? 'pausa' : 'activar'} />
            </button>
          </>
        )}
        {puede('facultades.eliminar') && !f.programas.length && (
          <button
            className="btn px-2 text-err"
            title="Eliminar"
            aria-label={`Eliminar ${f.nombre}`}
            onClick={() => {
              if (window.confirm(`¿Eliminar ${f.nombre}?`))
                void accion(() => api(`/facultades/${f.id}`, 'DELETE'), 'Facultad eliminada.');
            }}
          >
            <Icono nombre="eliminar" />
          </button>
        )}
      </div>
      {panel === 'nombre' && (
        <form onSubmit={(e) => void renombrar(e)} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Nombre
            <input
              className="input mt-1 font-normal"
              required
              minLength={3}
              maxLength={200}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
          <button className="btn btn-primary">Guardar</button>
        </form>
      )}
      {panel === 'programa' && (
        <div className="rounded-lg border border-line p-4">
          <FormPrograma facultades={facultades} facultadId={f.id} onListo={onPrograma} />
        </div>
      )}
      {!f.programas.length && (
        <p className="text-sm text-muted">Esta facultad aún no tiene programas.</p>
      )}
      {(Object.keys(NIVELES_FORMACION) as NivelFormacion[]).map((n) => {
        const programas = f.programas.filter((p) => p.nivel === n);
        return programas.length ? (
          <div key={n}>
            <h3 className="mb-2 font-sans text-sm font-semibold text-muted">
              {NIVELES_FORMACION[n]}
            </h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {programas.map((p) => (
                <TarjetaPrograma key={p.id} p={p} />
              ))}
            </div>
          </div>
        ) : null;
      })}
    </section>
  );
}
