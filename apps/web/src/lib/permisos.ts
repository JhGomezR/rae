'use client';

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api } from './api';

let pedido: Promise<Set<string>> | null = null;
let hasta = 0;

/** Permisos del usuario actual; se piden una vez y se reutilizan unos segundos entre pantallas. */
function cargar(): Promise<Set<string>> {
  if (!pedido || Date.now() > hasta) {
    hasta = Date.now() + 30_000;
    pedido = api<{ permisos: string[] }>('/auth/yo')
      .then((yo) => new Set(yo.permisos))
      .catch(() => {
        pedido = null;
        return new Set<string>();
      });
  }
  return pedido;
}

const Bloqueo = createContext(false);

/** Dentro, si está activa, solo se puede ver: sirve para lo que ya no admite cambios. */
export function SoloLectura({ activa, children }: { activa: boolean; children: ReactNode }) {
  return createElement(Bloqueo.Provider, { value: activa }, children);
}

/**
 * `puede('poa.editar')`: si el rol tiene el permiso. Mientras carga responde que no, así los
 * botones de acciones no aparecen y luego desaparecen. La API sigue validando cada acción.
 */
export function usePermisos() {
  const [permisos, setPermisos] = useState<Set<string> | null>(null);
  useEffect(() => {
    let vivo = true;
    void cargar().then((p) => vivo && setPermisos(p));
    return () => {
      vivo = false;
    };
  }, []);
  const bloqueado = useContext(Bloqueo);
  return {
    puede: (p: string) => !!permisos?.has(p) && (!bloqueado || p.endsWith('.ver')),
    listo: permisos !== null,
  };
}
