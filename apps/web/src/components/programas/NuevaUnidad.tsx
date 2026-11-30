'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

/** Agrega una unidad de formación a un semestre y abre su contenido. */
export function NuevaUnidad({ programaId, semestre }: { programaId: number; semestre: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState('');

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const u = await api<{ id: number }>('/curriculo/unidades', 'POST', {
        programaId,
        nombre,
        semestre,
      });
      router.push(`/admin/curriculo/${u.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear.');
    }
  };

  if (!abierto) {
    return (
      <button
        type="button"
        className="btn"
        aria-label={`Agregar unidad al semestre ${semestre}`}
        onClick={() => setAbierto(true)}
      >
        + Agregar unidad
      </button>
    );
  }
  return (
    <form onSubmit={(e) => void crear(e)} className="card flex w-full flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-sm font-semibold">
        Nueva unidad del semestre {semestre}
        <input
          className="input mt-1 font-normal"
          autoFocus
          required
          minLength={3}
          maxLength={150}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>
      <button className="btn btn-primary">Crear</button>
      <button type="button" className="btn" onClick={() => setAbierto(false)}>
        Cancelar
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-err">
          {error}
        </p>
      )}
    </form>
  );
}
