'use client';

import { MAX_SEMESTRES } from '@rae/shared';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';

export interface Opciones {
  periodos: { id: number; codigo: string; activo: boolean }[];
  sedes: { id: number; codigo: string }[];
  programas: {
    id: number;
    nombre: string;
    semestres: number;
    /** Programa dueño de la base de conocimiento (para un ciclo, el propedéutico). */
    principalId: number;
    principal: string;
  }[];
  /** Materias de las mallas vigentes. */
  unidades: MateriaCurso[];
  docentes: { id: number; nombreCompleto: string; documento: string; programas: number[] }[];
}
export interface MateriaCurso {
  id: number;
  nombre: string;
  semestre: number;
  programaId: number;
  malla: { id: number; nombre: string; semestres: number };
}
export interface ValoresCurso {
  periodoId: number;
  unidadId: number;
  docenteId: number;
  sede: string;
  programa: string;
  grupo: string;
  semestreOferta: number;
}

/** Crea un curso o edita uno existente (sin cambiar su periodo). */
export function FormCurso({
  opciones,
  inicial,
  actual,
  cursoId,
  onListo,
}: {
  opciones: Opciones;
  inicial?: ValoresCurso;
  /** Materia que ya tiene el curso; puede ser de una malla cerrada. */
  actual?: { id: number; nombre: string; semestre: number; malla: { nombre: string } };
  cursoId?: number;
  onListo: () => Promise<void>;
}) {
  const activo = opciones.periodos.find((p) => p.activo) ?? opciones.periodos[0];
  // Para un curso nuevo se parte de un programa que ya tenga unidades.
  const conUnidades =
    opciones.programas.find((p) => opciones.unidades.some((u) => u.programaId === p.principalId)) ??
    opciones.programas[0];
  const primera = opciones.unidades.find((u) => u.programaId === conUnidades?.principalId);
  const [v, setV] = useState<ValoresCurso>(
    inicial ?? {
      periodoId: activo?.id ?? 0,
      unidadId: primera?.id ?? 0,
      docenteId: opciones.docentes[0]?.id ?? 0,
      sede: opciones.sedes[0]?.codigo ?? '',
      programa: conUnidades?.nombre ?? '',
      grupo: 'A',
      semestreOferta: primera?.semestre ?? 1,
    },
  );
  const [error, setError] = useState('');
  const programa = opciones.programas.find((p) => p.nombre === v.programa);
  const unidadesDe = (principalId?: number) =>
    opciones.unidades.filter((u) => u.programaId === principalId);
  const unidades = unidadesDe(programa?.principalId);
  const mallas = [...new Map(unidades.map((u) => [u.malla.id, u.malla])).values()];
  const deOtraMalla = actual && !opciones.unidades.some((u) => u.id === actual.id);
  const semestres = unidades.find((u) => u.id === v.unidadId)?.malla.semestres ?? MAX_SEMESTRES;
  const esVinculado = (d: Opciones['docentes'][number]) =>
    !!programa && d.programas.includes(programa.principalId);
  const docentes = [
    ['Vinculados al programa', opciones.docentes.filter(esVinculado)],
    ['Otros docentes', opciones.docentes.filter((d) => !esVinculado(d))],
  ] as const;
  /** Al pasar a otro programa, la unidad debe ser de su base de conocimiento. */
  const cambiarPrograma = (nombre: string) => {
    const nuevo = opciones.programas.find((p) => p.nombre === nombre);
    if (nuevo?.principalId === programa?.principalId) {
      setV({ ...v, programa: nombre });
      return;
    }
    const u = unidadesDe(nuevo?.principalId)[0];
    setV({ ...v, programa: nombre, unidadId: u?.id ?? 0, semestreOferta: u?.semestre ?? 1 });
  };
  const cambiar = <K extends keyof ValoresCurso>(k: K, valor: ValoresCurso[K]) =>
    setV({ ...v, [k]: valor });

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (cursoId) {
        const { periodoId: _p, ...resto } = v;
        void _p;
        await api(`/cursos/${cursoId}`, 'PATCH', resto);
      } else {
        await api('/cursos', 'POST', v);
      }
      await onListo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {!cursoId && (
        <label className="text-sm font-semibold">
          Periodo
          <select
            className="input mt-1 font-normal"
            value={v.periodoId}
            onChange={(e) => cambiar('periodoId', Number(e.target.value))}
          >
            {opciones.periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.codigo}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="text-sm font-semibold sm:col-span-2">
        Programa o ciclo
        <select
          className="input mt-1 font-normal"
          value={v.programa}
          onChange={(e) => cambiarPrograma(e.target.value)}
        >
          {!programa && <option value={v.programa}>{v.programa || 'Selecciona'}</option>}
          {opciones.programas.map((p) => (
            <option key={p.id} value={p.nombre}>
              {p.nombre}
              {p.principal === p.nombre ? '' : ` (ciclo de ${p.principal})`}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold sm:col-span-2">
        Unidad de formación
        <select
          className="input mt-1 font-normal"
          value={v.unidadId}
          onChange={(e) => {
            const u = opciones.unidades.find((x) => x.id === Number(e.target.value));
            setV({
              ...v,
              unidadId: Number(e.target.value),
              semestreOferta: u?.semestre ?? v.semestreOferta,
            });
          }}
        >
          {!unidades.length && !deOtraMalla && (
            <option value={0}>Este programa aún no tiene materias en una malla vigente</option>
          )}
          {deOtraMalla && (
            <option value={actual.id}>
              {actual.semestre} · {actual.nombre} ({actual.malla.nombre})
            </option>
          )}
          {mallas.map((m) => (
            <optgroup key={m.id} label={m.nombre}>
              {unidades
                .filter((u) => u.malla.id === m.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.semestre} · {u.nombre}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold sm:col-span-2">
        Docente
        <select
          className="input mt-1 font-normal"
          value={v.docenteId}
          onChange={(e) => cambiar('docenteId', Number(e.target.value))}
        >
          {docentes.map(
            ([grupo, lista]) =>
              lista.length > 0 && (
                <optgroup key={grupo} label={grupo}>
                  {lista.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nombreCompleto} · {d.documento}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
      <label className="text-sm font-semibold">
        Grupo
        <input
          className="input mt-1 font-normal"
          required
          maxLength={5}
          value={v.grupo}
          onChange={(e) => cambiar('grupo', e.target.value.toUpperCase())}
        />
      </label>
      <label className="text-sm font-semibold">
        Sede
        <input
          className="input mt-1 font-normal"
          list="sedes"
          required
          minLength={2}
          maxLength={40}
          value={v.sede}
          onChange={(e) => cambiar('sede', e.target.value)}
        />
        <datalist id="sedes">
          {opciones.sedes.map((s) => (
            <option key={s.id} value={s.codigo} />
          ))}
        </datalist>
      </label>
      <label className="text-sm font-semibold">
        Semestre de oferta
        <select
          className="input mt-1 font-normal"
          value={v.semestreOferta}
          onChange={(e) => cambiar('semestreOferta', Number(e.target.value))}
        >
          {Array.from({ length: semestres }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end sm:col-span-2 lg:col-span-3">
        <button className="btn btn-primary" disabled={!v.unidadId || !programa}>
          {cursoId ? 'Guardar cambios' : 'Crear curso'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-err sm:col-span-2 lg:col-span-3">
          {error}
        </p>
      )}
    </form>
  );
}
