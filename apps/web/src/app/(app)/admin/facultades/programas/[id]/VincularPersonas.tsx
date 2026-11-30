'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Programa } from '@/components/programas/tipos';
import { api, useDatos } from '@/lib/api';
import { SelectSemestre } from './SelectSemestre';

interface Candidato {
  id: number;
  documento: string;
  nombreCompleto: string;
}
interface Resultado {
  vinculados: number;
  yaEstaban: number;
  noEncontrados: string[];
}

const ESPERA_MS = 300;

/** Vincula personas: buscándolas y marcándolas, o pegando una lista de documentos. */
export function VincularPersonas({
  programa,
  rol,
  onListo,
}: {
  programa: Programa;
  rol: 'DOCENTE' | 'ESTUDIANTE';
  onListo: (mensaje: string) => Promise<void>;
}) {
  const estudiantes = rol === 'ESTUDIANTE';
  const nombre = estudiantes ? 'estudiantes' : 'docentes';
  const [q, setQ] = useState('');
  const [consulta, setConsulta] = useState('');
  const [marcados, setMarcados] = useState<Map<string, string>>(new Map());
  const [lista, setLista] = useState('');
  const [semestre, setSemestre] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const candidatos = useDatos<Candidato[]>(
    consulta.length >= 3
      ? `/programas/${programa.id}/candidatos?${new URLSearchParams({ rol, q: consulta })}`
      : null,
  );
  const pegados = lista.split(/[\s,;]+/).filter(Boolean);
  const documentos = [...new Set([...marcados.keys(), ...pegados])];

  useEffect(() => {
    const t = setTimeout(() => setConsulta(q.trim()), ESPERA_MS);
    return () => clearTimeout(t);
  }, [q]);

  const alternar = (c: Candidato) => {
    const n = new Map(marcados);
    if (!n.delete(c.documento)) n.set(c.documento, c.nombreCompleto);
    setMarcados(n);
  };

  const vincular = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setOcupado(true);
    try {
      const r = await api<Resultado>(`/programas/${programa.id}/personas`, 'POST', {
        rol,
        documentos,
        semestre: estudiantes ? semestre : null,
      });
      setMarcados(new Map());
      // Lo que no se encontró queda en la lista para corregirlo.
      setLista(r.noEncontrados.join('\n'));
      setQ('');
      await onListo(
        [
          `${r.vinculados} ${nombre} vinculados.`,
          r.yaEstaban ? `${r.yaEstaban} ya lo estaban.` : '',
          r.noEncontrados.length
            ? `No hay ${nombre} activos con estos documentos: ${r.noEncontrados.join(', ')}. Créalos primero en Usuarios.`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo vincular.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <details className="card">
      <summary className="cursor-pointer font-semibold">Vincular {nombre}</summary>
      <form onSubmit={(e) => void vincular(e)} className="mt-3 space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <label className="block text-sm font-semibold">
              Buscar por nombre o documento
              <input
                className="input mt-1 font-normal"
                placeholder="Al menos 3 letras"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            {candidatos.error && <p className="text-sm text-err">{candidatos.error}</p>}
            {consulta.length >= 3 && candidatos.datos && (
              <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {!candidatos.datos.length && (
                  <li className="p-2 text-sm text-muted">
                    No hay {nombre} sin vincular que coincidan.
                  </li>
                )}
                {candidatos.datos.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-2 p-2 text-sm">
                      <input
                        type="checkbox"
                        checked={marcados.has(c.documento)}
                        onChange={() => alternar(c)}
                      />
                      <span>
                        {c.nombreCompleto}
                        <span className="block text-xs text-faint">{c.documento}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {marcados.size > 0 && (
              <p className="flex flex-wrap gap-1.5">
                {[...marcados].map(([documento, texto]) => (
                  <button
                    key={documento}
                    type="button"
                    className="chip text-xs"
                    title="Quitar de la selección"
                    onClick={() => alternar({ id: 0, documento, nombreCompleto: texto })}
                  >
                    {texto} ✕
                  </button>
                ))}
              </p>
            )}
          </div>
          <label className="block text-sm font-semibold">
            O pega una lista de documentos
            <textarea
              className="input mt-1 min-h-32 font-normal"
              placeholder="Uno por línea, o separados por comas o espacios"
              value={lista}
              onChange={(e) => setLista(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {estudiantes && (
            <SelectSemestre
              semestres={Math.max(
                programa.semestres,
                ...programa.mallas.filter((m) => m.estado !== 'BORRADOR').map((m) => m.semestres),
              )}
              valor={semestre}
              etiqueta="Semestre de los estudiantes"
              vacio="Semestre sin definir"
              onCambio={setSemestre}
            />
          )}
          <button className="btn btn-primary" disabled={ocupado || !documentos.length}>
            Vincular{documentos.length ? ` (${documentos.length})` : ''}
          </button>
          {error && (
            <p role="alert" className="text-sm text-err">
              {error}
            </p>
          )}
        </div>
      </form>
    </details>
  );
}
