'use client';

import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import type { MallaConConteo } from '../tipos';

/** Cierra una versión: no admite cursos nuevos y queda de solo lectura. */
export function CerrarMalla({
  malla,
  onListo,
}: {
  malla: MallaConConteo;
  onListo: (texto: string) => Promise<void>;
}) {
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState('');

  const cerrar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/mallas/${malla.id}/cerrar`, 'POST', { hasta });
      await onListo(`${malla.nombre} quedó cerrada; rigió hasta ${hasta}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar.');
    }
  };

  return (
    <form
      onSubmit={(e) => void cerrar(e)}
      className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-4"
    >
      <label className="block w-56 text-sm font-semibold">
        Último periodo en que rige
        <input
          className="input mt-1 font-normal"
          placeholder="2026-2"
          pattern="\d{4}-[12]"
          title="Usa el formato 2026-2"
          required
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
        />
      </label>
      <button className="btn btn-primary">Cerrar versión</button>
      <p className="w-full text-sm text-muted">
        Ciérrala cuando ya no le queden cohortes: puede ser hasta el periodo activo, no después.
        Desde ahora no se podrá usar en cursos nuevos ni modificar. Sus cursos y resultados se
        conservan.
        {malla.estudiantes > 0 &&
          ` Tiene ${malla.estudiantes} estudiante(s): si siguen activos, cámbiales la malla en la pestaña Estudiantes del programa.`}
      </p>
      {error && (
        <p role="alert" className="w-full text-sm text-err">
          {error}
        </p>
      )}
    </form>
  );
}
