'use client';

import { VINCULACIONES, type Vinculacion } from '@rae/shared';
import { useState } from 'react';
import type { Programa } from '@/components/programas/tipos';
import { Estado, Paginador, SinDatos } from '@/components/ui';
import { api, useDatos } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { SelectSemestre } from './SelectSemestre';
import { VincularPersonas } from './VincularPersonas';

interface Persona {
  id: number;
  documento: string;
  nombreCompleto: string;
  vinculacion: Vinculacion | null;
  activo: boolean;
  semestre: number | null;
  malla: { id: number; nombre: string } | null;
}

/** Docentes o estudiantes vinculados al programa. */
export function Personas({ programa, rol }: { programa: Programa; rol: 'DOCENTE' | 'ESTUDIANTE' }) {
  const { puede } = usePermisos();
  const estudiantes = rol === 'ESTUDIANTE';
  const enUso = programa.mallas.filter((m) => m.estado !== 'BORRADOR');
  const semestres = Math.max(programa.semestres, ...enUso.map((m) => m.semestres));
  const [q, setQ] = useState('');
  const [semestre, setSemestre] = useState<number | null>(null);
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const params = new URLSearchParams({
    rol,
    pagina: String(pagina),
    ...(q ? { q } : {}),
    ...(semestre ? { semestre: String(semestre) } : {}),
  });
  const base = `/programas/${programa.id}/personas`;
  const { datos, error, cargando, recargar } = useDatos<{
    datos: Persona[];
    total: number;
    tamano: number;
  }>(`${base}?${params}`);
  const vincular = puede('facultades.vincular');

  const accion = async (f: () => Promise<unknown>, ok: string) => {
    try {
      await f();
      setAviso({ texto: ok });
      await recargar();
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : 'No se pudo completar.', error: true });
    }
  };
  const quitar = (p: Persona) => {
    if (window.confirm(`¿Desvincular a ${p.nombreCompleto} del programa? Su cuenta no cambia.`)) {
      // Si era la última de la página, se vuelve a la anterior.
      if (datos?.datos.length === 1 && pagina > 1) setPagina(pagina - 1);
      void accion(() => api(`${base}/${p.id}`, 'DELETE'), 'Persona desvinculada.');
    }
  };

  return (
    <div className="space-y-4">
      {vincular && (
        <VincularPersonas
          programa={programa}
          rol={rol}
          onListo={async (texto) => {
            setAviso({ texto });
            await recargar();
          }}
        />
      )}
      {aviso && (
        <p
          role={aviso.error ? 'alert' : 'status'}
          className={`text-sm ${aviso.error ? 'text-err' : 'text-muted'}`}
        >
          {aviso.texto}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-sm font-semibold sm:max-w-sm">
          Buscar por nombre o documento
          <input
            className="input mt-1 font-normal"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPagina(1);
            }}
          />
        </label>
        {estudiantes && (
          <SelectSemestre
            semestres={semestres}
            valor={semestre}
            etiqueta="Filtrar por semestre"
            vacio="Todos los semestres"
            onCambio={(n) => {
              setSemestre(n);
              setPagina(1);
            }}
          />
        )}
        {datos && <span className="chip ml-auto text-sm">{datos.total} vinculados</span>}
      </div>
      <Estado cargando={cargando && !datos} error={error}>
        {!datos?.datos.length ? (
          <div className="card">
            <SinDatos />
          </div>
        ) : (
          <>
            <div className="tabla-wrap">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>{estudiantes ? 'Estudiante' : 'Docente'}</th>
                    <th>Documento</th>
                    <th>{estudiantes ? 'Semestre' : 'Vinculación laboral'}</th>
                    {estudiantes && <th>Malla</th>}
                    {vincular && <th className="text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {datos.datos.map((p) => (
                    <tr key={p.id}>
                      <td className="min-w-56">
                        {p.nombreCompleto}
                        {!p.activo && (
                          <span className="chip chip-nivel lv1 ml-2 text-xs">Cuenta inactiva</span>
                        )}
                      </td>
                      <td>{p.documento}</td>
                      <td>
                        {!estudiantes ? (
                          p.vinculacion ? (
                            VINCULACIONES[p.vinculacion]
                          ) : (
                            'Sin definir'
                          )
                        ) : vincular ? (
                          <SelectSemestre
                            semestres={semestres}
                            valor={p.semestre}
                            etiqueta={`Semestre de ${p.nombreCompleto}`}
                            vacio="Sin definir"
                            onCambio={(n) =>
                              void accion(
                                () => api(`${base}/${p.id}`, 'PATCH', { semestre: n }),
                                'Semestre actualizado.',
                              )
                            }
                          />
                        ) : (
                          (p.semestre ?? 'Sin definir')
                        )}
                      </td>
                      {estudiantes && (
                        <td>
                          {vincular && enUso.length > 1 ? (
                            <select
                              className="input w-auto font-normal"
                              aria-label={`Malla de ${p.nombreCompleto}`}
                              value={p.malla?.id ?? ''}
                              onChange={(e) =>
                                void accion(
                                  () =>
                                    api(`${base}/${p.id}`, 'PATCH', {
                                      mallaId: Number(e.target.value),
                                    }),
                                  'Malla actualizada.',
                                )
                              }
                            >
                              {!p.malla && <option value="">Sin definir</option>}
                              {enUso.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.nombre}
                                </option>
                              ))}
                            </select>
                          ) : (
                            (p.malla?.nombre ?? 'Sin definir')
                          )}
                        </td>
                      )}
                      {vincular && (
                        <td className="text-right">
                          <button className="btn" onClick={() => quitar(p)}>
                            Desvincular
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginador
              pagina={pagina}
              tamano={datos.tamano}
              total={datos.total}
              onCambio={setPagina}
            />
          </>
        )}
      </Estado>
    </div>
  );
}
