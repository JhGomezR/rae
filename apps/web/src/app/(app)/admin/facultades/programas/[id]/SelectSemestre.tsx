'use client';

/** Semestre del estudiante, con la opción de dejarlo sin definir. */
export function SelectSemestre({
  semestres,
  valor,
  etiqueta,
  vacio,
  onCambio,
}: {
  semestres: number;
  valor: number | null;
  etiqueta: string;
  vacio: string;
  onCambio: (n: number | null) => void;
}) {
  return (
    <select
      className="input w-auto font-normal"
      aria-label={etiqueta}
      value={valor ?? ''}
      onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">{vacio}</option>
      {Array.from({ length: semestres }, (_, i) => (
        <option key={i + 1} value={i + 1}>
          Semestre {i + 1}
        </option>
      ))}
    </select>
  );
}
