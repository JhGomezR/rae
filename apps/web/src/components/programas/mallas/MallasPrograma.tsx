'use client';

import { ESTADOS_MALLA } from '@rae/shared';
import { useState } from 'react';
import { Estado } from '@/components/ui';
import { useDatos } from '@/lib/api';
import { SoloLectura, usePermisos } from '@/lib/permisos';
import { MallaPrograma } from '../MallaPrograma';
import type { MallaConConteo, Programa } from '../tipos';
import { AccionesMalla } from './AccionesMalla';
import { NuevaMalla } from './NuevaMalla';
import { vigenciaTexto } from './vigencia';

const CHIP = { BORRADOR: 'chip chip-nivel lv2', VIGENTE: 'chip chip-nivel lv3', CERRADA: 'chip' };

/** Versiones de la malla de un programa y las materias de la versión elegida. */
export function MallasPrograma({
  programa,
  inicial,
  onCambio,
}: {
  programa: Programa;
  /** Malla que se abre primero; si no, la de referencia. */
  inicial?: number;
  /** Para refrescar el programa: repite los semestres y ciclos de su malla de referencia. */
  onCambio?: () => Promise<void>;
}) {
  const { puede } = usePermisos();
  const { datos, error, cargando, recargar } = useDatos<MallaConConteo[]>(
    `/mallas?programaId=${programa.id}`,
  );
  const [elegida, setElegida] = useState(inicial);
  const [nueva, setNueva] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const mallas = datos ?? [];
  const malla =
    mallas.find((m) => m.id === elegida) ?? mallas.find((m) => m.referencia) ?? mallas[0];

  const refrescar = async (texto: string, id?: number) => {
    setAviso({ texto });
    if (id) setElegida(id);
    await Promise.all([recargar(), onCambio?.()]);
  };

  return (
    <Estado cargando={cargando && !datos} error={error}>
      <section className="card mb-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2>Versiones de la malla curricular</h2>
            <p className="text-sm text-muted">
              Cada versión tiene sus propias materias. Cambiar una no altera las demás ni sus
              resultados.
            </p>
          </div>
          {puede('curriculo.crear') && (
            <button
              className="btn btn-primary"
              aria-expanded={nueva}
              onClick={() => setNueva(!nueva)}
            >
              + Nueva versión
            </button>
          )}
        </div>
        {nueva && (
          <NuevaMalla
            programaId={programa.id}
            mallas={mallas}
            onListo={async (id) => {
              setNueva(false);
              await refrescar('Versión creada en borrador. Ajusta sus materias.', id);
            }}
          />
        )}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Versiones de la malla">
          {mallas.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={m.id === malla?.id}
              onClick={() => {
                setElegida(m.id);
                setAviso(null);
              }}
              className={`min-w-48 rounded-lg border p-3 text-left ${
                m.id === malla?.id
                  ? 'border-primary bg-primary-soft'
                  : 'border-line hover:border-primary'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{m.nombre}</span>
                <span className={`${CHIP[m.estado]} text-xs`}>{ESTADOS_MALLA[m.estado]}</span>
              </span>
              <span className="mt-1 block text-xs text-muted">{vigenciaTexto(m)}</span>
              <span className="block text-xs text-faint">
                {m.materias} materias · {m.semestres} semestres
                {m.creditos > 0 && ` · ${m.creditos} créditos`}
              </span>
              <span className="block text-xs text-faint">{m.estudiantes} estudiante(s)</span>
            </button>
          ))}
        </div>
        {aviso && (
          <p
            role={aviso.error ? 'alert' : 'status'}
            className={`text-sm ${aviso.error ? 'text-err' : 'text-muted'}`}
          >
            {aviso.texto}
          </p>
        )}
        {malla && (
          <AccionesMalla
            key={malla.id}
            malla={malla}
            mallas={mallas}
            programa={programa}
            onListo={refrescar}
            onError={(texto) => setAviso({ texto, error: true })}
          />
        )}
      </section>
      {malla && (
        <SoloLectura activa={malla.estado === 'CERRADA'}>
          <MallaPrograma key={malla.id} programa={programa} malla={malla} />
        </SoloLectura>
      )}
    </Estado>
  );
}
