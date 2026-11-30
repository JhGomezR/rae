'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Facultad, ProgramaConConteo } from '@/components/programas/tipos';
import { Encabezado, Estado, SinDatos } from '@/components/ui';
import { api, useDatos } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { SeccionFacultad } from './SeccionFacultad';
import { TarjetaPrograma } from './TarjetaPrograma';

export default function FacultadesPage() {
  const router = useRouter();
  const { puede } = usePermisos();
  const { datos, error, cargando, recargar } = useDatos<{
    facultades: Facultad[];
    sinFacultad: ProgramaConConteo[];
  }>('/facultades');
  const [nombre, setNombre] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);

  const accion = async (f: () => Promise<unknown>, ok: string): Promise<boolean> => {
    try {
      await f();
      setAviso({ texto: ok });
      await recargar();
      return true;
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : 'No se pudo completar.', error: true });
      return false;
    }
  };
  const crear = async (e: FormEvent) => {
    e.preventDefault();
    if (await accion(() => api('/facultades', 'POST', { nombre }), 'Facultad creada.')) {
      setNombre('');
    }
  };

  return (
    <>
      <Encabezado
        titulo="Facultades y programas"
        texto="Cada facultad reúne sus programas de pregrado y posgrado. Abre un programa para ver su base de conocimiento por semestres y vincular docentes y estudiantes."
      />
      {puede('facultades.crear') && (
        <form onSubmit={(e) => void crear(e)} className="card mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Nueva facultad
            <input
              className="input mt-1 font-normal"
              required
              minLength={3}
              maxLength={200}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </label>
          <button className="btn btn-primary">Crear facultad</button>
        </form>
      )}
      {aviso && (
        <p
          role={aviso.error ? 'alert' : 'status'}
          className={`mb-3 text-sm ${aviso.error ? 'text-err' : 'text-muted'}`}
        >
          {aviso.texto}
        </p>
      )}
      <Estado cargando={cargando && !datos} error={error}>
        <div className="space-y-4">
          {!datos?.facultades.length && (
            <div className="card">
              <SinDatos />
            </div>
          )}
          {datos?.facultades.map((f) => (
            <SeccionFacultad
              key={f.id}
              f={f}
              facultades={datos.facultades}
              accion={accion}
              onPrograma={(id) => router.push(`/admin/facultades/programas/${id}`)}
            />
          ))}
          {datos && datos.sinFacultad.length > 0 && (
            <section className="card space-y-3">
              <div>
                <h2>Programas sin facultad</h2>
                <p className="text-sm text-muted">
                  Llegaron en un consolidado anterior. Ábrelos para asignarles facultad, o usa su
                  nombre como ciclo de un programa propedéutico. Mientras tanto no se ofrecen para
                  cursos ni importaciones.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {datos.sinFacultad.map((p) => (
                  <TarjetaPrograma key={p.id} p={p} />
                ))}
              </div>
            </section>
          )}
        </div>
      </Estado>
    </>
  );
}
