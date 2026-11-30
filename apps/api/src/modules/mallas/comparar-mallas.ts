export interface MateriaMalla {
  id: number;
  origenId: number | null;
  nombre: string;
  nombreClave: string;
  semestre: number;
  creditos: number | null;
  horasSemana: number | null;
}

const datos = (m: MateriaMalla) => ({
  nombre: m.nombre,
  semestre: m.semestre,
  creditos: m.creditos,
  horasSemana: m.horasSemana,
});

/**
 * Cambios de una malla a otra. Una materia es la misma si una se copió de la otra (aunque
 * cambie de nombre) o si se llaman igual.
 */
export function compararMallas(antes: MateriaMalla[], despues: MateriaMalla[]) {
  const libres = new Map(antes.map((m) => [m.id, m]));
  const parejas = new Map<number, MateriaMalla>();
  const emparejar = (igual: (a: MateriaMalla, d: MateriaMalla) => boolean) => {
    for (const d of despues) {
      if (parejas.has(d.id)) continue;
      const a = [...libres.values()].find((x) => igual(x, d));
      if (!a) continue;
      parejas.set(d.id, a);
      libres.delete(a.id);
    }
  };
  // Primero por origen: es seguro. Después por nombre, con las que sobran.
  emparejar((a, d) => a.id === d.origenId || d.id === a.origenId);
  emparejar((a, d) => a.nombreClave === d.nombreClave);

  const cambian = [];
  let iguales = 0;
  for (const d of despues) {
    const a = parejas.get(d.id);
    if (!a) continue;
    const par = { antes: datos(a), despues: datos(d) };
    if (JSON.stringify(par.antes) === JSON.stringify(par.despues)) iguales++;
    else cambian.push(par);
  }
  return {
    nuevas: despues.filter((d) => !parejas.has(d.id)).map(datos),
    retiradas: [...libres.values()].map(datos),
    cambian,
    iguales,
  };
}
