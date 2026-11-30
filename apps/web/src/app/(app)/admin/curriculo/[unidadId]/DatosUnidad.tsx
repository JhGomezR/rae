'use client';

import type { EstadoMalla } from '@rae/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { usePermisos } from '@/lib/permisos';
import type { Competencia, Item } from './editores';

export interface Unidad {
  id: number;
  nombre: string;
  semestre: number;
  creditos: number | null;
  horasSemana: number | null;
  programa: { id: number; nombre: string };
  malla: { id: number; nombre: string; estado: EstadoMalla; semestres: number };
  editado: boolean;
  activo: boolean;
  competencias: Competencia[];
  items: Item[];
}

/** Nombre, semestre, créditos y horas de la materia. */
export function DatosUnidad({
  u,
  onAviso,
  onCambio,
}: {
  u: Unidad;
  onAviso: (t: string) => void;
  onCambio: () => Promise<void>;
}) {
  const [nombre, setNombre] = useState(u.nombre);
  const [semestre, setSemestre] = useState(String(u.semestre));
  const [creditos, setCreditos] = useState(String(u.creditos ?? ''));
  const [horas, setHoras] = useState(String(u.horasSemana ?? ''));
  const { puede } = usePermisos();
  const guardar = async (cambio: Record<string, unknown>, ok: string) => {
    try {
      await api(`/curriculo/unidades/${u.id}`, 'PATCH', cambio);
      onAviso(ok);
      await onCambio();
    } catch (e) {
      onAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  const restaurar = async () => {
    if (
      !window.confirm(
        '¿Volver esta unidad al contenido original del syllabus? Se perderán sus ediciones.',
      )
    )
      return;
    try {
      await api(`/curriculo/unidades/${u.id}/restaurar`, 'POST');
      onAviso('Unidad restaurada.');
      await onCambio();
    } catch (e) {
      onAviso(e instanceof Error ? e.message : 'No se pudo restaurar.');
    }
  };
  if (!puede('curriculo.editar')) return null;
  return (
    <details className="card mb-4">
      <summary className="cursor-pointer font-semibold">Datos de la unidad</summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-sm font-semibold">
          Nombre
          <input
            className="input mt-1 font-normal"
            maxLength={150}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <label className="text-sm font-semibold">
          Semestre
          <select
            className="input mt-1 font-normal"
            value={semestre}
            onChange={(e) => setSemestre(e.target.value)}
          >
            {Array.from({ length: u.malla.semestres }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label className="w-28 text-sm font-semibold">
          Créditos
          <input
            className="input mt-1 font-normal"
            type="number"
            min={0}
            max={30}
            value={creditos}
            onChange={(e) => setCreditos(e.target.value)}
          />
        </label>
        <label className="w-28 text-sm font-semibold">
          Horas/semana
          <input
            className="input mt-1 font-normal"
            type="number"
            min={0}
            max={60}
            value={horas}
            onChange={(e) => setHoras(e.target.value)}
          />
        </label>
        <button
          className="btn btn-primary"
          onClick={() =>
            void guardar(
              {
                nombre,
                semestre: Number(semestre),
                creditos: creditos === '' ? null : Number(creditos),
                horasSemana: horas === '' ? null : Number(horas),
              },
              'Materia guardada.',
            )
          }
        >
          Guardar
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        {u.activo ? (
          <button
            className="btn"
            onClick={() => {
              if (
                window.confirm(
                  '¿Eliminar esta unidad? Sus cursos dejarán de aparecer en encuestas y estadísticas; nada se borra.',
                )
              )
                void guardar({ activo: false }, 'Unidad eliminada.');
            }}
          >
            Eliminar unidad
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={() => void guardar({ activo: true }, 'Unidad restaurada.')}
          >
            Restaurar unidad
          </button>
        )}
        {u.editado && (
          <button className="btn" onClick={() => void restaurar()}>
            Volver al syllabus original
          </button>
        )}
      </div>
    </details>
  );
}
