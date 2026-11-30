'use client';

import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { MallaConConteo } from '../tipos';

/** Crea una versión en borrador: copia de otra (con todo su syllabus) o vacía. */
export function NuevaMalla({
  programaId,
  mallas,
  onListo,
}: {
  programaId: number;
  mallas: MallaConConteo[];
  onListo: (id: number) => Promise<void>;
}) {
  const siguiente = Math.max(0, ...mallas.map((m) => m.version)) + 1;
  const [nombre, setNombre] = useState(`Versión ${siguiente}`);
  const [acto, setActo] = useState('');
  const [copiarDeId, setCopiarDeId] = useState(
    String(mallas.find((m) => m.referencia && m.materias)?.id ?? ''),
  );
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setOcupado(true);
    try {
      const r = await api<{ id: number }>('/mallas', 'POST', {
        programaId,
        nombre,
        acto,
        ...(copiarDeId ? { copiarDeId: Number(copiarDeId) } : {}),
      });
      await onListo(r.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear.');
      setOcupado(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void crear(e)}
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
        Acuerdo o resolución (opcional)
        <input
          className="input mt-1 font-normal"
          maxLength={200}
          value={acto}
          onChange={(e) => setActo(e.target.value)}
        />
      </label>
      <label className="text-sm font-semibold">
        Empezar con
        <select
          className="input mt-1 font-normal"
          value={copiarDeId}
          onChange={(e) => setCopiarDeId(e.target.value)}
        >
          <option value="">Una malla vacía</option>
          {mallas
            .filter((m) => m.materias)
            .map((m) => (
              <option key={m.id} value={m.id}>
                Copia de {m.nombre} ({m.materias} materias con su syllabus)
              </option>
            ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button className="btn btn-primary" disabled={ocupado}>
          {ocupado ? 'Creando…' : 'Crear borrador'}
        </button>
        <span className="text-sm text-muted">
          No afecta cursos ni resultados hasta que la pongas en vigencia.
        </span>
        {error && (
          <p role="alert" className="w-full text-sm text-err">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
