'use client';

import { CICLOS_PROGRAMA, errorRangos, MAX_SEMESTRES } from '@rae/shared';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { MallaConConteo, Programa } from '../tipos';

/** Nombre, acto, número de semestres y en qué semestre termina cada ciclo de la versión. */
export function DatosMalla({
  malla,
  programa,
  onListo,
}: {
  malla: MallaConConteo;
  programa: Programa;
  onListo: (texto: string) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(malla.nombre);
  const [acto, setActo] = useState(malla.acto);
  const [semestres, setSemestres] = useState(malla.semestres);
  const [ciclos, setCiclos] = useState(malla.ciclos);
  const [error, setError] = useState('');
  const ultimo = ciclos.length - 1;
  const pendiente = errorRangos(
    programa.ciclos.map((c) => c.tipo),
    semestres,
    ciclos,
  );

  const cambiarSemestres = (n: number) => {
    setSemestres(n);
    // El último ciclo siempre termina con la malla.
    setCiclos(ciclos.map((c, i) => (i === ultimo ? { ...c, hasta: n } : c)));
  };
  const cambiarHasta = (i: number, hasta: number) =>
    setCiclos(
      ciclos.map((c, k) =>
        k === i ? { ...c, hasta } : k === i + 1 ? { ...c, desde: hasta + 1 } : c,
      ),
    );
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/mallas/${malla.id}`, 'PUT', { nombre, acto, semestres, ciclos });
      await onListo('Versión actualizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  return (
    <form
      onSubmit={(e) => void guardar(e)}
      className="grid items-end gap-3 rounded-lg border border-line p-4 sm:grid-cols-3"
    >
      <label className="text-sm font-semibold">
        Nombre de la versión
        <input
          className="input mt-1 font-normal"
          required
          minLength={3}
          maxLength={80}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>
      <label className="text-sm font-semibold">
        Acuerdo o resolución
        <input
          className="input mt-1 font-normal"
          maxLength={200}
          value={acto}
          onChange={(e) => setActo(e.target.value)}
        />
      </label>
      <label className="text-sm font-semibold">
        Número de semestres
        <select
          className="input mt-1 font-normal"
          value={semestres}
          onChange={(e) => cambiarSemestres(Number(e.target.value))}
        >
          {Array.from({ length: MAX_SEMESTRES }, (_, i) => (
            <option key={i + 1}>{i + 1}</option>
          ))}
        </select>
      </label>
      {ciclos.map((c, i) => (
        <label key={c.tipo} className="text-sm font-semibold">
          Ciclo {CICLOS_PROGRAMA[c.tipo].toLowerCase()}: del semestre {c.desde} al
          <select
            className="input mt-1 font-normal"
            disabled={i === ultimo}
            value={c.hasta}
            onChange={(e) => cambiarHasta(i, Number(e.target.value))}
          >
            {Array.from({ length: semestres }, (_, k) => (
              <option key={k + 1}>{k + 1}</option>
            ))}
          </select>
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button className="btn btn-primary" disabled={!!pendiente}>
          Guardar cambios
        </button>
        {pendiente && <span className="text-sm text-[var(--warn)]">{pendiente}</span>}
        {error && (
          <p role="alert" className="text-sm text-err">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
