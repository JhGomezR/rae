import type { EstructuraPrograma, NivelFormacion, TipoCiclo } from '@rae/shared';

export interface Ciclo {
  tipo: TipoCiclo;
  desde: number;
  hasta: number;
  oferta: { nombre: string };
}
export interface Programa {
  id: number;
  nombre: string;
  nivel: NivelFormacion;
  estructura: EstructuraPrograma;
  semestres: number;
  activo: boolean;
  facultadId: number | null;
  ciclos: Ciclo[];
}
export interface ProgramaConConteo extends Programa {
  conteo: { unidades: number; docentes: number; estudiantes: number };
}
export interface Facultad {
  id: number;
  nombre: string;
  activo: boolean;
  programas: ProgramaConConteo[];
}
