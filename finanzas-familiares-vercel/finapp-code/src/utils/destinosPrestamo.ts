// A dónde va la plata de un préstamo (o de un aumento): caja, otro crédito, una propiedad, un vehículo u otro.
import { supabase } from "../config/supabase";
import { nombreUsuarioActual } from "./pagosDeuda";

export type TipoDestino = "caja" | "credito" | "propiedad" | "vehiculo" | "otro";

export const TIPOS_DESTINO: { tipo: TipoDestino; texto: string; icono: string }[] = [
  { tipo: "caja", texto: "Caja de la casa", icono: "wallet" },
  { tipo: "credito", texto: "Pagar un crédito", icono: "card" },
  { tipo: "propiedad", texto: "Apartamento / propiedad", icono: "home" },
  { tipo: "vehiculo", texto: "Vehículo", icono: "car-sport" },
  { tipo: "otro", texto: "Otro", icono: "ellipsis-horizontal-circle" },
];

export interface DestinoPrestamoRow {
  id: string;
  deuda_id: string;
  desembolso_id: string | null; // null = el préstamo inicial
  tipo: TipoDestino;
  destino_id: string | null;
  valor: number;
  nota: string | null;
  fecha: string | null;
}

export interface OpcionesDestino {
  deudas: { id: string; nombre: string }[];
  propiedades: { id: string; nombre: string }[];
  vehiculos: { id: string; nombre: string }[];
}

export async function cargarOpciones(): Promise<OpcionesDestino> {
  const [rD, rP, rV] = await Promise.all([
    supabase.from("deudas").select("id, nombre").order("nombre"),
    supabase.from("propiedades").select("id, nombre").order("nombre"),
    supabase.from("vehiculos").select("id, nombre").order("nombre"),
  ]);
  const f = (r: any) => ((r.error ? [] : r.data ?? []) as any[]).map((x) => ({ id: String(x.id), nombre: String(x.nombre) }));
  return { deudas: f(rD), propiedades: f(rP), vehiculos: f(rV) };
}

/** Destinos registrados. Si falta correr el SQL devuelve faltaSql = true. */
export async function cargarDestinos(filtro: { deudaId?: string; vehiculoId?: string } = {}): Promise<{ filas: DestinoPrestamoRow[]; faltaSql: boolean }> {
  let q = supabase.from("destinos_prestamo").select("*").order("creado_en", { ascending: true });
  if (filtro.deudaId) q = q.eq("deuda_id", filtro.deudaId);
  if (filtro.vehiculoId) q = q.eq("tipo", "vehiculo").eq("destino_id", filtro.vehiculoId);
  const { data, error } = await q;
  if (error) return { filas: [], faltaSql: true };
  return { filas: (data ?? []).map((x: any) => ({ ...x, deuda_id: String(x.deuda_id), desembolso_id: x.desembolso_id ? String(x.desembolso_id) : null, valor: Number(x.valor) })), faltaSql: false };
}

export async function agregarDestino(d: { deudaId: string; desembolsoId: string | null; tipo: TipoDestino; destinoId: string | null; valor: number; nota?: string; fecha?: string }) {
  if (!(d.valor > 0)) throw new Error("Escribe un valor mayor que cero.");
  if ((d.tipo === "credito" || d.tipo === "propiedad" || d.tipo === "vehiculo") && !d.destinoId) throw new Error("Elige cuál es el destino.");
  const yo = await nombreUsuarioActual();
  const { error } = await supabase.from("destinos_prestamo").insert({
    deuda_id: d.deudaId,
    desembolso_id: d.desembolsoId,
    tipo: d.tipo,
    destino_id: d.destinoId,
    valor: Math.round(d.valor),
    nota: d.nota?.trim() || null,
    fecha: d.fecha ?? null,
    registrado_por: yo.nombre,
  });
  if (error) throw new Error(error.message.includes("destinos_prestamo") ? "Falta correr el archivo supabase_destino_prestamos.sql en Supabase." : error.message);
}

export async function borrarDestino(id: string) {
  const { error } = await supabase.from("destinos_prestamo").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export function textoDestino(f: Pick<DestinoPrestamoRow, "tipo" | "destino_id">, o: OpcionesDestino): string {
  const nombre = (lista: { id: string; nombre: string }[]) => lista.find((x) => x.id === f.destino_id)?.nombre ?? "";
  switch (f.tipo) {
    case "caja":
      return "Caja de la casa";
    case "credito":
      return `Crédito ${nombre(o.deudas)}`.trim();
    case "propiedad":
      return `Propiedad ${nombre(o.propiedades)}`.trim();
    case "vehiculo":
      return `Vehículo ${nombre(o.vehiculos)}`.trim();
    default:
      return "Otro";
  }
}

/** Tipos de destino que NO cuentan como ingreso del mes: el dinero fue a un vehículo, una propiedad o a pagar otro crédito. */
const NO_ES_INGRESO: TipoDestino[] = ["vehiculo", "propiedad", "credito"];

/** Cuánto de un aumento de préstamo cuenta como ingreso (lo destinado a caja, a "otro" o sin destinar). */
export function valorComoIngreso(desembolsoId: string, valor: number, destinos: { desembolso_id: string | null; tipo: string; valor: number }[]): { cuenta: number; aActivos: number } {
  const aActivos = destinos
    .filter((d) => d.desembolso_id === String(desembolsoId) && NO_ES_INGRESO.includes(d.tipo as TipoDestino))
    .reduce((s, d) => s + Number(d.valor), 0);
  const noCuenta = Math.min(valor, aActivos);
  return { cuenta: Math.max(0, valor - noCuenta), aActivos: noCuenta };
}

/** Todos los destinos (vacío si todavía no se corrió el SQL). */
export async function todosLosDestinos(): Promise<DestinoPrestamoRow[]> {
  return (await cargarDestinos()).filas;
}
