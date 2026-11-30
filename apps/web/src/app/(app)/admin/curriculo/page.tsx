'use client';

import { NIVELES_FORMACION } from '@rae/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { MallasPrograma } from '@/components/programas/mallas/MallasPrograma';
import type { Programa } from '@/components/programas/tipos';
import { Encabezado, Estado, SinDatos } from '@/components/ui';
import { useDatos } from '@/lib/api';

type ProgramaBase = Programa & { _count: { unidades: number } };

function BaseDeConocimiento() {
  const router = useRouter();
  const consulta = useSearchParams();
  const pedido = consulta?.get('programa');
  const { datos, error, cargando, recargar } = useDatos<ProgramaBase[]>('/curriculo/programas');
  // Sin programa en la dirección se abre el que tiene más unidades.
  const programa =
    datos?.find((p) => String(p.id) === pedido) ??
    [...(datos ?? [])].sort((a, b) => b._count.unidades - a._count.unidades)[0];
  return (
    <>
      <Encabezado
        titulo="Base de conocimiento"
        texto="Mallas curriculares de cada programa, por versiones: sus materias por semestre con objetivos, competencias, resultados y preguntas."
      />
      <Estado cargando={cargando && !datos} error={error}>
        {!programa ? (
          <div className="card">
            <SinDatos />
          </div>
        ) : (
          <>
            <label className="mb-4 block max-w-xl text-sm font-semibold">
              Programa
              <select
                className="input mt-1 font-normal"
                value={programa.id}
                onChange={(e) => router.replace(`/admin/curriculo?programa=${e.target.value}`)}
              >
                {datos?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} · {NIVELES_FORMACION[p.nivel]} · {p.semestres} semestres
                    {p.activo ? '' : ' (inactivo)'}
                  </option>
                ))}
              </select>
            </label>
            <MallasPrograma
              key={programa.id}
              programa={programa}
              inicial={Number(consulta?.get('malla')) || undefined}
              onCambio={recargar}
            />
          </>
        )}
      </Estado>
    </>
  );
}

export default function CurriculoPage() {
  return (
    <Suspense>
      <BaseDeConocimiento />
    </Suspense>
  );
}
