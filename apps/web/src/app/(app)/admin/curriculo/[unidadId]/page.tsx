'use client';

import { DatosUnidad, type Unidad } from './DatosUnidad';
import { SIN_DATOS } from '@rae/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Encabezado, Estado } from '@/components/ui';
import { useDatos } from '@/lib/api';
import { SoloLectura } from '@/lib/permisos';
import { EditorCompetencia, EditorItem, NuevaCompetencia, NuevoItem } from './editores';

export default function UnidadPage() {
  const { unidadId } = useParams<{ unidadId: string }>() as { unidadId: string };
  const {
    datos: u,
    error,
    cargando,
    recargar,
  } = useDatos<Unidad>(`/curriculo/unidades/${unidadId}`);
  const [aviso, setAviso] = useState('');
  const [eliminados, setEliminados] = useState(false);

  return (
    <Estado cargando={cargando && !u} error={error}>
      {u && (
        <div>
          <Link
            href={`/admin/curriculo?programa=${u.programa.id}&malla=${u.malla.id}`}
            className="text-sm text-primary"
          >
            ← {u.programa.nombre} · {u.malla.nombre}
          </Link>
          <Encabezado
            titulo={u.nombre}
            texto={`Semestre ${u.semestre}${u.activo ? '' : ' · Eliminada'}`}
          >
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={eliminados}
                onChange={(e) => setEliminados(e.target.checked)}
              />
              Mostrar eliminados
            </label>
          </Encabezado>
          {aviso && (
            <p
              role="status"
              className="sticky top-14 z-10 mb-3 rounded-lg bg-primary-soft px-3 py-2 text-sm text-primary lg:top-2"
            >
              {aviso}
            </p>
          )}
          {u.malla.estado === 'CERRADA' && (
            <p className="card mb-4 text-sm text-muted">
              Esta malla está cerrada: puedes consultar el syllabus, pero no modificarlo.
            </p>
          )}
          <SoloLectura activa={u.malla.estado === 'CERRADA'}>
            <DatosUnidad
              key={`${u.nombre}-${u.activo}`}
              u={u}
              onAviso={setAviso}
              onCambio={recargar}
            />
            <div className="space-y-4">
              {(['OBJETIVO', 'GENERICA', 'ESPECIFICA', 'RAE'] as const).map((s) => {
                const titulo = {
                  OBJETIVO: 'Objetivos',
                  GENERICA: 'Competencias genéricas',
                  ESPECIFICA: 'Competencias específicas',
                  RAE: 'Resultados del programa',
                }[s];
                const visibles = u.items.filter((i) => i.seccion === s && (eliminados || i.activo));
                const comps = u.competencias.filter(
                  (c) => c.tipo === s && (eliminados || c.activo),
                );
                const esCompetencia = s === 'GENERICA' || s === 'ESPECIFICA';
                return (
                  <section key={s} className="card">
                    <h2 className="mb-2">{titulo}</h2>
                    {!esCompetencia && (
                      <>
                        {!visibles.length && <p className="text-muted">{SIN_DATOS}</p>}
                        {visibles.map((i) => (
                          <EditorItem
                            key={`${i.id}-${i.activo}`}
                            item={i}
                            onAviso={setAviso}
                            onCambio={recargar}
                          />
                        ))}
                        <NuevoItem
                          unidadId={u.id}
                          tipo={s === 'RAE' ? 'RAE' : 'OBJETIVO'}
                          etiqueta={
                            s === 'RAE' ? 'Agregar resultado del programa' : 'Agregar objetivo'
                          }
                          onAviso={setAviso}
                          onCambio={recargar}
                        />
                      </>
                    )}
                    {esCompetencia && (
                      <>
                        {!comps.length && <p className="text-muted">{SIN_DATOS}</p>}
                        {comps.map((c) => (
                          <div
                            key={c.id}
                            className={`mt-4 first:mt-0 ${c.activo ? '' : 'opacity-60'}`}
                          >
                            <h3 className="mb-1 flex flex-wrap items-center gap-2">
                              {c.codigo && <span className="chip">{c.codigo}</span>}
                              {c.tituloCorto}
                              {!c.activo && <span className="chip chip-nivel lv1">Eliminada</span>}
                            </h3>
                            <EditorCompetencia
                              key={`${c.id}-${c.activo}`}
                              c={c}
                              onAviso={setAviso}
                              onCambio={recargar}
                            />
                            {visibles
                              .filter((i) => i.competenciaUnidadId === c.id)
                              .map((i) => (
                                <EditorItem
                                  key={`${i.id}-${i.activo}`}
                                  item={i}
                                  onAviso={setAviso}
                                  onCambio={recargar}
                                />
                              ))}
                            {c.activo && (
                              <NuevoItem
                                unidadId={u.id}
                                tipo="RA"
                                competenciaId={c.id}
                                etiqueta="Agregar resultado de aprendizaje"
                                onAviso={setAviso}
                                onCambio={recargar}
                              />
                            )}
                          </div>
                        ))}
                        <NuevaCompetencia
                          unidadId={u.id}
                          tipo={s}
                          onAviso={setAviso}
                          onCambio={recargar}
                        />
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          </SoloLectura>
        </div>
      )}
    </Estado>
  );
}
