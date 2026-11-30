'use client';

import {
  CICLOS_PROGRAMA,
  errorCiclos,
  ESTRUCTURAS_PROGRAMA,
  MAX_SEMESTRES,
  NIVELES_FORMACION,
  ORDEN_CICLOS,
  type CicloDatos,
  type EstructuraPrograma,
  type NivelFormacion,
  type TipoCiclo,
} from '@rae/shared';
import { useState, type FormEvent } from 'react';
import type { Programa } from '@/components/programas/tipos';
import { api } from '@/lib/api';
import { CamposCiclos } from './CamposCiclos';

/** Reparte los semestres entre los ciclos elegidos, conservando lo ya escrito. */
function repartir(tipos: TipoCiclo[], semestres: number, previos: CicloDatos[]): CicloDatos[] {
  const porCiclo = Math.max(1, Math.floor(semestres / tipos.length));
  return tipos.map((tipo, i) => ({
    tipo,
    nombre: previos.find((p) => p.tipo === tipo)?.nombre ?? '',
    desde: i * porCiclo + 1,
    hasta: i === tipos.length - 1 ? semestres : (i + 1) * porCiclo,
  }));
}

/** Crea o edita un programa: nivel, semestres y, si es propedéutico, sus ciclos. */
export function FormPrograma({
  facultades,
  facultadId,
  programa,
  onListo,
}: {
  facultades: { id: number; nombre: string }[];
  facultadId?: number;
  programa?: Programa;
  onListo: (id: number) => void | Promise<void>;
}) {
  const [nombre, setNombre] = useState(programa?.nombre ?? '');
  const [facultad, setFacultad] = useState(
    programa?.facultadId ?? facultadId ?? facultades[0]?.id ?? 0,
  );
  const [nivel, setNivel] = useState<NivelFormacion>(programa?.nivel ?? 'PREGRADO');
  const [estructura, setEstructura] = useState<EstructuraPrograma>(
    programa?.estructura ?? 'COMPLETO',
  );
  const [semestres, setSemestres] = useState(programa?.semestres ?? 10);
  const [ciclos, setCiclos] = useState<CicloDatos[]>(
    programa?.ciclos.map((c) => ({
      tipo: c.tipo,
      nombre: c.oferta.nombre,
      desde: c.desde,
      hasta: c.hasta,
    })) ?? [],
  );
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const porCiclos = estructura === 'PROPEDEUTICO';
  const datos = { nombre, nivel, estructura, semestres, ciclos: porCiclos ? ciclos : [] };
  const pendiente = porCiclos ? errorCiclos(datos) : null;

  const cambiarNivel = (n: NivelFormacion) => {
    setNivel(n);
    if (n === 'POSGRADO') setEstructura('COMPLETO');
    if (!programa) setSemestres(n === 'POSGRADO' ? 2 : 10);
  };
  const cambiarEstructura = (e: EstructuraPrograma) => {
    setEstructura(e);
    if (e === 'PROPEDEUTICO' && !ciclos.length) {
      setCiclos(repartir(['TECNOLOGICO', 'PROFESIONAL'], semestres, []));
    }
  };
  const cambiarSemestres = (n: number) => {
    setSemestres(n);
    // El último ciclo siempre termina con el programa.
    setCiclos(ciclos.map((c, i) => (i === ciclos.length - 1 ? { ...c, hasta: n } : c)));
  };
  const alternarCiclo = (t: TipoCiclo) => {
    const tipos = ORDEN_CICLOS.filter((x) => ciclos.some((c) => c.tipo === x) !== (x === t));
    setCiclos(repartir(tipos, semestres, ciclos));
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setOcupado(true);
    try {
      const r = await api<{ id: number }>(
        programa ? `/programas/${programa.id}` : '/programas',
        programa ? 'PUT' : 'POST',
        { ...datos, facultadId: facultad },
      );
      await onListo(r.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Nombre del programa
          <input
            className="input mt-1 font-normal uppercase"
            required
            minLength={3}
            maxLength={120}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
          <span className="text-xs font-normal text-faint">
            Escríbelo como aparece en el consolidado de matrículas.
          </span>
        </label>
        <label className="text-sm font-semibold">
          Facultad
          <select
            className="input mt-1 font-normal"
            value={facultad}
            onChange={(e) => setFacultad(Number(e.target.value))}
          >
            {facultades.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold">
          Nivel
          <select
            className="input mt-1 font-normal"
            value={nivel}
            onChange={(e) => cambiarNivel(e.target.value as NivelFormacion)}
          >
            {Object.entries(NIVELES_FORMACION).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Tipo de programa
          <select
            className="input mt-1 font-normal"
            value={estructura}
            disabled={nivel === 'POSGRADO'}
            onChange={(e) => cambiarEstructura(e.target.value as EstructuraPrograma)}
          >
            {Object.entries(ESTRUCTURAS_PROGRAMA).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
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
      </div>
      {programa && programa.mallas.length > 1 && (
        <p className="text-sm text-muted">
          Los semestres y los rangos de los ciclos son los de la malla vigente más reciente. Para
          cambiar otra versión, usa «Mallas y materias».
        </p>
      )}
      {porCiclos && (
        <fieldset className="space-y-3 rounded-lg border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Ciclos propedéuticos</legend>
          <div className="flex flex-wrap gap-4">
            {ORDEN_CICLOS.map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={ciclos.some((c) => c.tipo === t)}
                  onChange={() => alternarCiclo(t)}
                />
                {CICLOS_PROGRAMA[t]}
              </label>
            ))}
          </div>
          <CamposCiclos
            ciclos={ciclos}
            semestres={semestres}
            nombrePrograma={nombre}
            onCambio={setCiclos}
          />
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={ocupado || !!pendiente}>
          {programa ? 'Guardar cambios' : 'Crear programa'}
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
