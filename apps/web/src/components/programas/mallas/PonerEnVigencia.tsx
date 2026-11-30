'use client';

import { APLICACIONES_MALLA, type AplicacionMalla } from '@rae/shared';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { MallaConConteo } from '../tipos';

/** Desde qué periodo y a quiénes rige la versión. */
export function PonerEnVigencia({
  malla,
  mallas,
  onListo,
}: {
  malla: MallaConConteo;
  /** Todas las versiones, para saber cuántos estudiantes cambiarían de malla. */
  mallas: MallaConConteo[];
  onListo: (texto: string) => Promise<void>;
}) {
  const [desde, setDesde] = useState(malla.desde ?? '');
  const [aplicacion, setAplicacion] = useState<AplicacionMalla>(malla.aplicacion);
  const [error, setError] = useState('');
  const cambian = mallas
    .filter((m) => m.id !== malla.id)
    .reduce((total, m) => total + m.estudiantes, 0);
  const todos = aplicacion === 'TODOS';

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (
      todos &&
      cambian > 0 &&
      !window.confirm(
        `${cambian} estudiante(s) pasarán a ${malla.nombre} ahora mismo, aunque rija desde ${desde}. ¿Continuar?`,
      )
    )
      return;
    try {
      await api(`/mallas/${malla.id}/vigencia`, 'POST', { desde, aplicacion });
      await onListo(`${malla.nombre} rige desde ${desde}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} className="space-y-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap gap-4">
        <label className="block w-44 text-sm font-semibold">
          Rige desde el periodo
          <input
            className="input mt-1 font-normal"
            placeholder="2027-1"
            pattern="\d{4}-[12]"
            title="Usa el formato 2027-1"
            required
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
          />
        </label>
        <fieldset className="space-y-1 text-sm">
          <legend className="font-semibold">¿A quiénes se aplica?</legend>
          {(Object.keys(APLICACIONES_MALLA) as AplicacionMalla[]).map((a) => (
            <label key={a} className="flex items-center gap-2">
              <input
                type="radio"
                name="aplicacion"
                checked={aplicacion === a}
                onChange={() => setAplicacion(a)}
              />
              {APLICACIONES_MALLA[a]}
            </label>
          ))}
        </fieldset>
      </div>
      <p className="text-sm text-muted">
        {todos
          ? 'Desde ese periodo, todos los semestres usan esta versión y los estudiantes vinculados pasan a ella.'
          : 'Avanza un semestre por periodo: el semestre 1 usa esta versión desde ese periodo, el 2 desde el siguiente, y así. Los demás terminan con la versión anterior.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary">
          {malla.estado === 'BORRADOR' ? 'Poner en vigencia' : 'Guardar vigencia'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-err">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
