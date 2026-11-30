'use client';

import { CICLOS_PROGRAMA, NIVELES_FORMACION } from '@rae/shared';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { MallasPrograma } from '@/components/programas/mallas/MallasPrograma';
import type { Programa } from '@/components/programas/tipos';
import { Encabezado, Estado } from '@/components/ui';
import { api, useDatos } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { FormPrograma } from '../../FormPrograma';
import { Personas } from './Personas';

type Pestana = 'base' | 'docentes' | 'estudiantes' | 'datos';

export default function ProgramaPage() {
  const id = Number(useParams<{ id: string }>()?.id);
  const router = useRouter();
  const { puede, listo } = usePermisos();
  const {
    datos: p,
    error,
    cargando,
    recargar,
  } = useDatos<Programa & { facultad: { nombre: string } | null }>(id ? `/programas/${id}` : null);
  const facultades = useDatos<{ facultades: { id: number; nombre: string }[] }>(
    listo && puede('facultades.editar') ? '/facultades' : null,
  );
  const [elegida, setElegida] = useState<Pestana | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const pestanas: [Pestana, string, boolean][] = [
    ['base', 'Mallas y materias', puede('curriculo.ver')],
    ['docentes', 'Docentes', true],
    ['estudiantes', 'Estudiantes', true],
    ['datos', 'Datos del programa', puede('facultades.editar')],
  ];
  const visibles = pestanas.filter(([, , si]) => si);
  const actual = elegida ?? visibles[0]?.[0];

  const accion = async (f: () => Promise<unknown>, ok: string, despues = recargar) => {
    try {
      await f();
      setAviso({ texto: ok });
      await despues();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : 'No se pudo completar.', error: true });
    }
  };

  return (
    <Estado cargando={(cargando && !p) || !listo} error={error}>
      {p && (
        <>
          <Encabezado
            titulo={p.nombre}
            texto={[
              p.facultad?.nombre ?? 'Sin facultad',
              NIVELES_FORMACION[p.nivel],
              `${p.semestres} semestres`,
              p.ciclos.length
                ? `por ciclos (${p.ciclos
                    .map((c) => `${CICLOS_PROGRAMA[c.tipo].toLowerCase()} ${c.desde}–${c.hasta}`)
                    .join(', ')})`
                : 'completo',
              ...(p.activo ? [] : ['inactivo']),
            ].join(' · ')}
          >
            <Link className="btn" href="/admin/facultades">
              Volver
            </Link>
          </Encabezado>
          <div role="tablist" className="mb-4 flex flex-wrap gap-2">
            {visibles.map(([k, t]) => (
              <button
                key={k}
                role="tab"
                aria-selected={actual === k}
                className={`btn ${actual === k ? 'btn-primary' : ''}`}
                onClick={() => {
                  setElegida(k);
                  setAviso(null);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {aviso && (
            <p
              role={aviso.error ? 'alert' : 'status'}
              className={`mb-3 text-sm ${aviso.error ? 'text-err' : 'text-muted'}`}
            >
              {aviso.texto}
            </p>
          )}
          {actual === 'base' && <MallasPrograma programa={p} onCambio={recargar} />}
          {actual === 'docentes' && <Personas key="d" programa={p} rol="DOCENTE" />}
          {actual === 'estudiantes' && <Personas key="e" programa={p} rol="ESTUDIANTE" />}
          {actual === 'datos' && facultades.datos && (
            <div className="space-y-4">
              <section className="card">
                <FormPrograma
                  key={JSON.stringify(p)}
                  facultades={facultades.datos.facultades}
                  programa={p}
                  onListo={async () => {
                    setAviso({ texto: 'Programa actualizado.' });
                    await recargar();
                  }}
                />
              </section>
              <section className="card flex flex-wrap items-center gap-3">
                <p className="mr-auto text-sm text-muted">
                  Un programa inactivo conserva su información, pero no se ofrece para cursos ni
                  importaciones.
                </p>
                <button
                  className="btn"
                  onClick={() =>
                    void accion(
                      () => api(`/programas/${p.id}/estado`, 'PATCH', { activo: !p.activo }),
                      p.activo ? 'Programa inactivado.' : 'Programa activado.',
                    )
                  }
                >
                  {p.activo ? 'Inactivar programa' : 'Activar programa'}
                </button>
                {puede('facultades.eliminar') && (
                  <button
                    className="btn text-err"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar el programa ${p.nombre}?`))
                        void accion(
                          () => api(`/programas/${p.id}`, 'DELETE'),
                          'Programa eliminado.',
                          () => Promise.resolve(router.push('/admin/facultades')),
                        );
                    }}
                  >
                    Eliminar programa
                  </button>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </Estado>
  );
}
