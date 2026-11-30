'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import type { MallaConConteo, Programa } from '../tipos';
import { CerrarMalla } from './CerrarMalla';
import { ComparacionMallas } from './ComparacionMallas';
import { DatosMalla } from './DatosMalla';
import { PonerEnVigencia } from './PonerEnVigencia';

type Panel = 'datos' | 'vigencia' | 'cerrar' | 'comparar';

/** Lo que se puede hacer con una versión según su estado y los permisos del rol. */
export function AccionesMalla({
  malla,
  mallas,
  programa,
  onListo,
  onError,
}: {
  malla: MallaConConteo;
  mallas: MallaConConteo[];
  programa: Programa;
  onListo: (texto: string) => Promise<void>;
  onError: (texto: string) => void;
}) {
  const { puede } = usePermisos();
  const [panel, setPanel] = useState<Panel | null>(null);
  const borrador = malla.estado === 'BORRADOR';
  const vigente = malla.estado === 'VIGENTE';
  const cerrada = malla.estado === 'CERRADA';
  const vigencia = puede('curriculo.vigencia');
  const otrasVigentes = mallas.some((m) => m.estado === 'VIGENTE' && m.id !== malla.id);
  const botones: [Panel, string, boolean][] = [
    ['datos', 'Editar datos y semestres', !cerrada && puede('curriculo.editar')],
    ['vigencia', 'Poner en vigencia', borrador && vigencia],
    ['vigencia', 'Cambiar vigencia', vigente && !!malla.desde && vigencia],
    ['cerrar', 'Cerrar versión', vigente && otrasVigentes && vigencia],
    ['comparar', 'Comparar versiones', mallas.length > 1],
  ];
  const listo = async (texto: string) => {
    setPanel(null);
    await onListo(texto);
  };
  const ejecutar = async (f: () => Promise<unknown>, texto: string) => {
    try {
      await f();
      await listo(texto);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudo completar.');
    }
  };

  return (
    <div className="space-y-3 border-t border-line pt-3">
      {(malla.acto || malla.base || cerrada) && (
        <p className="text-sm text-muted">
          {[
            malla.acto,
            malla.base && `Creada a partir de ${malla.base.nombre}`,
            cerrada && 'Está cerrada: se puede consultar, pero no modificar',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {botones
          .filter(([, , visible]) => visible)
          .map(([p, texto]) => (
            <button
              key={texto}
              className={`btn ${texto === 'Poner en vigencia' ? 'btn-primary' : ''}`}
              aria-expanded={panel === p}
              onClick={() => setPanel(panel === p ? null : p)}
            >
              {texto}
            </button>
          ))}
        {cerrada && vigencia && (
          <button
            className="btn"
            onClick={() =>
              void ejecutar(
                () => api(`/mallas/${malla.id}/reabrir`, 'POST'),
                `${malla.nombre} volvió a estar vigente.`,
              )
            }
          >
            Reabrir
          </button>
        )}
        {borrador && puede('curriculo.eliminar') && (
          <button
            className="btn text-err"
            onClick={() => {
              if (
                window.confirm(
                  `¿Eliminar ${malla.nombre} con sus ${malla.materias} materias? No se puede deshacer.`,
                )
              )
                void ejecutar(
                  () => api(`/mallas/${malla.id}`, 'DELETE'),
                  `${malla.nombre} se eliminó.`,
                );
            }}
          >
            Eliminar borrador
          </button>
        )}
      </div>
      {panel === 'datos' && <DatosMalla malla={malla} programa={programa} onListo={listo} />}
      {panel === 'vigencia' && <PonerEnVigencia malla={malla} mallas={mallas} onListo={listo} />}
      {panel === 'cerrar' && <CerrarMalla malla={malla} onListo={listo} />}
      {panel === 'comparar' && <ComparacionMallas malla={malla} mallas={mallas} />}
    </div>
  );
}
