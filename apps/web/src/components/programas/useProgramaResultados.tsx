'use client';

import { useState, type ReactNode } from 'react';
import { useDatos } from '@/lib/api';

const CLAVE = 'resultados.programa';

function leer(): string {
  try {
    return window.localStorage.getItem(CLAVE) ?? '';
  } catch {
    return '';
  }
}

/**
 * Programa de las pantallas de resultados (cada programa tiene su malla, no se mezclan).
 * La elección se recuerda entre pantallas; con un solo programa no se muestra el selector.
 */
export function useProgramaResultados(): {
  /** Agrega el programa a la ruta; `null` mientras se cargan los programas. */
  ruta: (r: string) => string | null;
  semestres: number;
  selector: ReactNode;
} {
  const { datos, error } =
    useDatos<{ id: number; nombre: string; semestres: number }[]>('/resultados/programas');
  const [elegido, setElegido] = useState<string | null>(null);
  const programas = datos ?? [];
  const id = elegido ?? (datos ? leer() : '');
  const actual = programas.find((p) => String(p.id) === id) ?? programas[0];
  const elegir = (v: string) => {
    setElegido(v);
    try {
      window.localStorage.setItem(CLAVE, v);
    } catch {
      // Sin almacenamiento (ventana privada) la elección vale solo en esta pantalla.
    }
  };
  return {
    ruta: (r) => {
      if (!datos && !error) return null;
      return actual ? `${r}${r.includes('?') ? '&' : '?'}programaId=${actual.id}` : r;
    },
    semestres: actual?.semestres ?? 10,
    selector:
      programas.length > 1 ? (
        <label className="text-sm font-semibold">
          Programa
          <select
            className="input mt-1 font-normal"
            value={actual?.id}
            onChange={(e) => elegir(e.target.value)}
          >
            {programas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
      ) : null,
  };
}
