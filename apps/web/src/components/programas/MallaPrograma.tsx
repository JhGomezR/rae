'use client';

import { CICLOS_PROGRAMA } from '@rae/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Estado } from '@/components/ui';
import { useDatos } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import { NuevaUnidad } from './NuevaUnidad';
import type { Programa } from './tipos';

interface Unidad {
  id: number;
  nombre: string;
  semestre: number;
  editado: boolean;
  activo: boolean;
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
 * Base de conocimiento de un programa: sus unidades (syllabus) semestre a semestre, agrupadas
 * por ciclo si es propedéutico. Los semestres sin unidades también aparecen, para llenarlos.
 */
export function MallaPrograma({ programa }: { programa: Programa }) {
  const { puede } = usePermisos();
  const { datos, error, cargando } = useDatos<Unidad[]>(
    `/curriculo/unidades?programaId=${programa.id}`,
  );
  const [q, setQ] = useState('');
  const [inactivas, setInactivas] = useState(false);
  const todas = datos ?? [];
  const activas = todas.filter((u) => u.activo);
  const lista = todas.filter((u) => (inactivas || u.activo) && clave(u.nombre).includes(clave(q)));
  const tramos = programa.ciclos.length
    ? programa.ciclos.map((c) => ({
        titulo: `Ciclo ${CICLOS_PROGRAMA[c.tipo].toLowerCase()} · ${c.oferta.nombre}`,
        desde: c.desde,
        hasta: c.hasta,
      }))
    : [{ titulo: '', desde: 1, hasta: programa.semestres }];
  // Una unidad eliminada puede ser de un semestre que el programa ya no tiene.
  const fuera = lista.filter((u) => u.semestre > programa.semestres);
  const conUnidades = new Set(activas.map((u) => u.semestre)).size;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <label className="block max-w-sm min-w-0 flex-1 text-sm font-semibold">
          Buscar unidad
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
            {activas.length} unidad(es) en {conUnidades} de {programa.semestres} semestres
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
                      <NuevaUnidad programaId={programa.id} semestre={s} />
                    )}
                  </div>
                  {unidades.length ? (
                    <TarjetasUnidad unidades={unidades} />
                  ) : (
                    <p className="text-sm text-muted">Sin unidades de formación todavía.</p>
                  )}
                </section>
              );
            })}
          </div>
        ))}
        {fuera.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-3">Fuera de los semestres del programa</h2>
            <TarjetasUnidad unidades={fuera} />
          </section>
        )}
        {q && !lista.length && (
          <p className="card text-muted">Ninguna unidad coincide con la búsqueda.</p>
        )}
      </Estado>
    </>
  );
}
