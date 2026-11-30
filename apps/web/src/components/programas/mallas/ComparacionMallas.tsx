'use client';

import { useState } from 'react';
import { Estado } from '@/components/ui';
import { useDatos } from '@/lib/api';
import type { MallaConConteo } from '../tipos';

interface Materia {
  nombre: string;
  semestre: number;
  creditos: number | null;
  horasSemana: number | null;
}
interface Comparacion {
  antes: string;
  despues: string;
  nuevas: Materia[];
  retiradas: Materia[];
  cambian: { antes: Materia; despues: Materia }[];
  iguales: number;
}

/** «semestre 3 → 4, créditos 2 → 3» */
function diferencias({ antes, despues }: Comparacion['cambian'][number]): string {
  const campos: [string, keyof Materia][] = [
    ['antes se llamaba', 'nombre'],
    ['semestre', 'semestre'],
    ['créditos', 'creditos'],
    ['horas', 'horasSemana'],
  ];
  return campos
    .filter(([, k]) => antes[k] !== despues[k])
    .map(([t, k]) =>
      k === 'nombre' ? `${t} «${antes.nombre}»` : `${t} ${antes[k] ?? '—'} → ${despues[k] ?? '—'}`,
    )
    .join(', ');
}

function Lista({ titulo, materias }: { titulo: string; materias: Materia[] }) {
  return (
    <div>
      <h3 className="font-sans text-sm font-semibold">
        {titulo} ({materias.length})
      </h3>
      <ul className="mt-1 space-y-0.5 text-sm text-muted">
        {materias.map((m) => (
          <li key={m.nombre}>
            {m.nombre} · semestre {m.semestre}
          </li>
        ))}
        {!materias.length && <li>Ninguna</li>}
      </ul>
    </div>
  );
}

/** Qué cambia en las materias de una versión frente a otra. */
export function ComparacionMallas({
  malla,
  mallas,
}: {
  malla: MallaConConteo;
  mallas: MallaConConteo[];
}) {
  const otras = mallas.filter((m) => m.id !== malla.id);
  // Por defecto, con la versión anterior.
  const previa = otras.find((m) => m.version < malla.version) ?? otras[0];
  const [con, setCon] = useState(previa?.id);
  const { datos, error, cargando } = useDatos<Comparacion>(
    con ? `/mallas/${malla.id}/comparar?con=${con}` : null,
  );
  return (
    <div className="space-y-4 rounded-lg border border-line p-4">
      <label className="block max-w-sm text-sm font-semibold">
        {malla.nombre} frente a
        <select
          className="input mt-1 font-normal"
          value={con}
          onChange={(e) => setCon(Number(e.target.value))}
        >
          {otras.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </label>
      <Estado cargando={cargando && !datos} error={error}>
        {datos && (
          <>
            <div className="grid gap-4 lg:grid-cols-3">
              <Lista titulo="Materias nuevas" materias={datos.nuevas} />
              <Lista titulo="Materias retiradas" materias={datos.retiradas} />
              <div>
                <h3 className="font-sans text-sm font-semibold">
                  Materias que cambian ({datos.cambian.length})
                </h3>
                <ul className="mt-1 space-y-0.5 text-sm text-muted">
                  {datos.cambian.map((c) => (
                    <li key={c.despues.nombre}>
                      {c.despues.nombre}: {diferencias(c)}
                    </li>
                  ))}
                  {!datos.cambian.length && <li>Ninguna</li>}
                </ul>
              </div>
            </div>
            <p className="text-sm text-faint">
              {datos.iguales} materias conservan nombre, semestre, créditos y horas. La comparación
              no revisa el contenido del syllabus.
            </p>
          </>
        )}
      </Estado>
    </div>
  );
}
