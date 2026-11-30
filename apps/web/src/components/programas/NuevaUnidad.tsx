'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

const numero = (v: string) => (v === '' ? null : Number(v));

/** Agrega una materia a un semestre de la malla y abre su syllabus. */
export function NuevaUnidad({ mallaId, semestre }: { mallaId: number; semestre: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const [creditos, setCreditos] = useState('');
  const [horas, setHoras] = useState('');
  const [error, setError] = useState('');

  const crear = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const u = await api<{ id: number }>('/curriculo/unidades', 'POST', {
        mallaId,
        nombre,
        semestre,
        creditos: numero(creditos),
        horasSemana: numero(horas),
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
        aria-label={`Agregar materia al semestre ${semestre}`}
        onClick={() => setAbierto(true)}
      >
        + Agregar materia
      </button>
    );
  }
  return (
    <form onSubmit={(e) => void crear(e)} className="card flex w-full flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-sm font-semibold">
        Nueva materia del semestre {semestre}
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
