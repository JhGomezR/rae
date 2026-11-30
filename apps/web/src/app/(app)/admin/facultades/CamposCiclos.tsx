'use client';

import { CICLOS_PROGRAMA, type CicloDatos } from '@rae/shared';

/**
 * Nombre y último semestre de cada ciclo. Cada uno empieza donde termina el anterior, y el
 * último lleva el nombre del programa y termina con él.
 */
export function CamposCiclos({
  ciclos,
  semestres,
  nombrePrograma,
  onCambio,
}: {
  ciclos: CicloDatos[];
  semestres: number;
  nombrePrograma: string;
  onCambio: (c: CicloDatos[]) => void;
}) {
  const cambiarHasta = (i: number, hasta: number) =>
    onCambio(
      ciclos.map((c, k) =>
        k === i ? { ...c, hasta } : k === i + 1 ? { ...c, desde: hasta + 1 } : c,
      ),
    );
  return (
    <ol className="space-y-3">
      {ciclos.map((c, i) => {
        const ultimo = i === ciclos.length - 1;
        return (
          <li
            key={c.tipo}
            className="grid items-end gap-3 rounded-lg bg-surface-2 p-3 sm:grid-cols-[1fr_auto]"
          >
            <label className="text-sm font-semibold">
              Ciclo {CICLOS_PROGRAMA[c.tipo].toLowerCase()}
              <input
                className="input mt-1 font-normal uppercase"
                maxLength={120}
                readOnly={ultimo}
                required={!ultimo}
                placeholder="Nombre del ciclo, como aparece en el consolidado"
                value={ultimo ? nombrePrograma : c.nombre}
                onChange={(e) =>
                  onCambio(ciclos.map((x, k) => (k === i ? { ...x, nombre: e.target.value } : x)))
                }
              />
            </label>
            <div className="flex items-end gap-2 text-sm">
              <span className="py-2 whitespace-nowrap">Del semestre {c.desde} al</span>
              {ultimo ? (
                <span className="py-2 font-semibold">{semestres}</span>
              ) : (
                <select
                  className="input"
                  aria-label={`Último semestre del ciclo ${CICLOS_PROGRAMA[c.tipo]}`}
                  value={c.hasta}
                  onChange={(e) => cambiarHasta(i, Number(e.target.value))}
                >
                  {Array.from({ length: semestres }, (_, k) => (
                    <option key={k + 1}>{k + 1}</option>
                  ))}
                </select>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
