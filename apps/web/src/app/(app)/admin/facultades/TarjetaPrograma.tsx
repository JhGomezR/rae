import { CICLOS_PROGRAMA } from '@rae/shared';
import Link from 'next/link';
import type { ProgramaConConteo } from '@/components/programas/tipos';

/** Resumen de un programa: estructura, ciclos y cuántas unidades y personas tiene. */
export function TarjetaPrograma({ p }: { p: ProgramaConConteo }) {
  return (
    <Link
      href={`/admin/facultades/programas/${p.id}`}
      className={`block rounded-lg border border-line p-4 hover:border-primary ${p.activo ? '' : 'opacity-60'}`}
    >
      <p className="font-semibold">{p.nombre}</p>
      <span className="mt-1 flex flex-wrap gap-1.5">
        <span className="chip text-xs">{p.semestres} semestres</span>
        <span className="chip text-xs">
          {p.estructura === 'PROPEDEUTICO' ? 'Por ciclos' : 'Completo'}
        </span>
        {p.mallas.length > 1 && (
          <span className="chip text-xs">{p.mallas.length} versiones de malla</span>
        )}
        {!p.activo && <span className="chip chip-nivel lv1 text-xs">Inactivo</span>}
      </span>
      {p.ciclos.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm text-muted">
          {p.ciclos.map((c) => (
            <li key={c.tipo}>
              {CICLOS_PROGRAMA[c.tipo]} ({c.desde}–{c.hasta}): {c.oferta.nombre}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-faint">
        {p.conteo.unidades} materias · {p.conteo.docentes} docentes · {p.conteo.estudiantes}{' '}
        estudiantes
      </p>
    </Link>
  );
}
