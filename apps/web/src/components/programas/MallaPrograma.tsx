'use client';

import { CICLOS_PROGRAMA } from '@rae/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Estado } from '@/components/ui';
import { useDatos } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { NuevaUnidad } from './NuevaUnidad';
import type { Malla, Programa } from './tipos';

interface Unidad {
  id: number;
  nombre: string;
  semestre: number;
  editado: boolean;
  activo: boolean;
  creditos: number | null;
  horasSemana: number | null;
  conteo: { objetivos: number; genericas: number; especificas: number; rae: number };
}

const clave = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function TarjetasUnidad({ unidades }: { unidades: Unidad[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {unidades.map((u) => (
        <Link
          key={u.id}
          href={`/admin/curriculo/${u.id}`}
          className={`card block hover:border-primary ${u.activo ? '' : 'opacity-60'}`}
        >
          <p className="font-semibold">{u.nombre}</p>
          {(u.creditos !== null || u.horasSemana !== null) && (
            <p className="mt-1 text-sm">
              {[
                u.creditos !== null && `${u.creditos} créditos`,
                u.horasSemana !== null && `${u.horasSemana} h/semana`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="mt-1 text-sm text-muted">
            {u.conteo.objetivos} objetivos · {u.conteo.genericas} genéricas · {u.conteo.especificas}{' '}
            específicas · {u.conteo.rae} RAE
          </p>
          <span className="mt-2 flex gap-2">
            {!u.activo && <span className="chip chip-nivel lv1">Eliminada</span>}
            {u.editado && <span className="chip">Editada</span>}
          </span>
        </Link>
      ))}
    </div>
  );
}

/**
 * Materias (con su syllabus) de una versión de la malla, semestre a semestre y agrupadas por
 * ciclo si el programa es propedéutico. Los semestres sin unidades también aparecen, para llenarlos.
 */
export function MallaPrograma({ programa, malla }: { programa: Programa; malla: Malla }) {
  const { puede } = usePermisos();
  const { datos, error, cargando } = useDatos<Unidad[]>(`/curriculo/unidades?mallaId=${malla.id}`);
  const [q, setQ] = useState('');
  const [inactivas, setInactivas] = useState(false);
  const todas = datos ?? [];
  const activas = todas.filter((u) => u.activo);
  const lista = todas.filter((u) => (inactivas || u.activo) && clave(u.nombre).includes(clave(q)));
  const nombreCiclo = (tipo: string) =>
    programa.ciclos.find((c) => c.tipo === tipo)?.oferta.nombre ?? programa.nombre;
  const tramos = malla.ciclos.length
    ? malla.ciclos.map((c) => ({
        titulo: `Ciclo ${CICLOS_PROGRAMA[c.tipo].toLowerCase()} · ${nombreCiclo(c.tipo)}`,
        desde: c.desde,
        hasta: c.hasta,
      }))
    : [{ titulo: '', desde: 1, hasta: malla.semestres }];
  // Una unidad eliminada puede ser de un semestre que la malla ya no tiene.
  const fuera = lista.filter((u) => u.semestre > malla.semestres);
  const conUnidades = new Set(activas.map((u) => u.semestre)).size;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <label className="block max-w-sm min-w-0 flex-1 text-sm font-semibold">
          Buscar materia
          <input
            className="input mt-1 font-normal"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={inactivas}
            onChange={(e) => setInactivas(e.target.checked)}
          />
          Mostrar eliminadas ({todas.length - activas.length})
        </label>
        {datos && (
          <span className="chip ml-auto text-sm">
            {activas.length} materia(s) en {conUnidades} de {malla.semestres} semestres
          </span>
        )}
      </div>
      <Estado cargando={cargando && !datos} error={error}>
        {tramos.map((t) => (
          <div key={t.desde} className={t.titulo ? 'mb-8 border-l-2 border-primary pl-4' : ''}>
            {t.titulo && (
              <p className="mb-3 font-semibold text-primary">
                {t.titulo}{' '}
                <span className="font-normal text-muted">
                  (semestres {t.desde} a {t.hasta})
                </span>
              </p>
            )}
            {Array.from({ length: t.hasta - t.desde + 1 }, (_, i) => t.desde + i).map((s) => {
              const unidades = lista.filter((u) => u.semestre === s);
              if (q && !unidades.length) return null;
              return (
                <section key={s} className="mb-6">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2>Semestre {s}</h2>
                    {puede('curriculo.crear') && !q && (
                      <NuevaUnidad mallaId={malla.id} semestre={s} />
                    )}
                  </div>
                  {unidades.length ? (
                    <TarjetasUnidad unidades={unidades} />
                  ) : (
                    <p className="text-sm text-muted">Sin materias todavía.</p>
                  )}
                </section>
              );
            })}
          </div>
        ))}
        {fuera.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-3">Fuera de los semestres de la malla</h2>
            <TarjetasUnidad unidades={fuera} />
          </section>
        )}
        {q && !lista.length && (
          <p className="card text-muted">Ninguna materia coincide con la búsqueda.</p>
        )}
      </Estado>
    </>
  );
}
