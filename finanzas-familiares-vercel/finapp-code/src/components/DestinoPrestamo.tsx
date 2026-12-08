import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import PrimaryButton from "./PrimaryButton";
import { colors, spacing, typography, radius } from "../theme/theme";
import { aNumero } from "../utils/numeros";
import { pesos } from "../utils/amortizacion";
import {
  TipoDestino,
  TIPOS_DESTINO,
  OpcionesDestino,
  DestinoPrestamoRow,
  cargarOpciones,
  cargarDestinos,
  agregarDestino,
  borrarDestino,
  textoDestino,
} from "../utils/destinosPrestamo";

const SIN_OPCIONES: OpcionesDestino = { deudas: [], propiedades: [], vehiculos: [] };

/** Elige el tipo de destino y, si hace falta, cuál crédito / propiedad / vehículo. */
export function ElegirDestino({
  opciones,
  tipo,
  setTipo,
  destinoId,
  setDestinoId,
  excluirDeudaId,
}: {
  opciones: OpcionesDestino;
  tipo: TipoDestino;
  setTipo: (t: TipoDestino) => void;
  destinoId: string | null;
  setDestinoId: (id: string | null) => void;
  excluirDeudaId?: string;
}) {
  const lista =
    tipo === "credito" ? opciones.deudas.filter((d) => d.id !== excluirDeudaId) : tipo === "propiedad" ? opciones.propiedades : tipo === "vehiculo" ? opciones.vehiculos : [];
  return (
    <View>
      <View style={st.chips}>
        {TIPOS_DESTINO.map((t) => (
          <TouchableOpacity
            key={t.tipo}
            onPress={() => {
              setTipo(t.tipo);
              setDestinoId(null);
            }}
            style={[st.chip, tipo === t.tipo && st.chipActivo]}
          >
            <Ionicons name={t.icono as any} size={13} color={tipo === t.tipo ? colors.white : colors.textSecondary} />
            <Text style={[st.chipTxt, tipo === t.tipo && st.chipTxtActivo]}>{t.texto}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {(tipo === "credito" || tipo === "propiedad" || tipo === "vehiculo") && (
        <View style={st.chips}>
          {lista.length === 0 && (
            <Text style={st.ayuda}>
              {tipo === "vehiculo" ? "Aún no hay vehículos: créalo en Vehículos y vuelve aquí." : tipo === "propiedad" ? "Aún no hay propiedades registradas." : "No hay otros créditos."}
            </Text>
          )}
          {lista.map((x) => (
            <TouchableOpacity key={x.id} onPress={() => setDestinoId(x.id)} style={[st.chip, destinoId === x.id && st.chipActivo]}>
              <Text style={[st.chipTxt, destinoId === x.id && st.chipTxtActivo]}>{x.nombre}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

/** Muestra y edita a dónde fue la plata de un préstamo (desembolsoId = null) o de un aumento. */
export default function DestinoPrestamo({
  deudaId,
  desembolsoId,
  total,
  titulo,
  alCambiar,
}: {
  deudaId: string;
  desembolsoId: string | null;
  total: number;
  titulo?: string;
  alCambiar?: () => void;
}) {
  const [opciones, setOpciones] = useState<OpcionesDestino>(SIN_OPCIONES);
  const [filas, setFilas] = useState<DestinoPrestamoRow[]>([]);
  const [faltaSql, setFaltaSql] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState<TipoDestino>("caja");
  const [destinoId, setDestinoId] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const [o, d] = await Promise.all([cargarOpciones(), cargarDestinos({ deudaId })]);
    setOpciones(o);
    setFaltaSql(d.faltaSql);
    setFilas(d.filas.filter((f) => (f.desembolso_id ?? null) === desembolsoId));
  }, [deudaId, desembolsoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const asignado = filas.reduce((s, f) => s + f.valor, 0);
  const sinDestinar = Math.max(0, Math.round(total - asignado));

  function abrir() {
    setAbierto(!abierto);
    setTipo("caja");
    setDestinoId(null);
    setValor(sinDestinar > 0 ? Math.round(sinDestinar).toLocaleString("es-CO") : "");
    setNota("");
  }

  async function guardar() {
    const v = aNumero(valor);
    if (v > sinDestinar + 0.5) return Alert.alert("Valor muy alto", `Solo quedan ${pesos(sinDestinar)} sin destinar de este dinero.`);
    setGuardando(true);
    try {
      await agregarDestino({ deudaId, desembolsoId, tipo, destinoId, valor: v, nota });
      setAbierto(false);
      await cargar();
      alCambiar?.();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  function quitar(f: DestinoPrestamoRow) {
    Alert.alert("Quitar destino", `¿Quitar "${textoDestino(f, opciones)}" por ${pesos(f.valor)}?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Quitar",
        style: "destructive",
        onPress: () =>
          borrarDestino(f.id)
            .then(async () => {
              await cargar();
              alCambiar?.();
            })
            .catch((e) => Alert.alert("Error", e.message)),
      },
    ]);
  }

  return (
    <View style={st.caja}>
      <Text style={st.titulo}>{titulo ?? "¿A dónde va esta plata?"}</Text>
      {faltaSql && <Text style={st.alerta}>Falta correr el archivo supabase_destino_prestamos.sql en Supabase para poder guardar los destinos.</Text>}
      {filas.map((f) => (
        <TouchableOpacity key={f.id} style={st.fila} onPress={() => quitar(f)}>
          <Ionicons name="arrow-forward-circle" size={15} color={colors.primary} />
          <Text style={[st.filaTxt, { flex: 1 }]}>
            {textoDestino(f, opciones)} · <Text style={{ fontWeight: "700" }}>{pesos(f.valor)}</Text>
            {f.nota ? ` · ${f.nota}` : ""}
          </Text>
          <Ionicons name="close-circle-outline" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      ))}
      {total > 0 && (
        <Text style={[st.ayuda, sinDestinar > 0 && { color: colors.warning }]}>
          {sinDestinar > 0 ? `Sin destinar: ${pesos(sinDestinar)} de ${pesos(total)}` : `Todo destinado (${pesos(total)})`}
        </Text>
      )}
      {sinDestinar > 0 && !faltaSql && (
        <TouchableOpacity onPress={abrir} style={{ paddingVertical: 4 }}>
          <Text style={st.enlace}>{abierto ? "Cerrar" : "+ Indicar a dónde va"}</Text>
        </TouchableOpacity>
      )}
      {abierto && (
        <View style={{ marginTop: spacing.xs }}>
          <ElegirDestino opciones={opciones} tipo={tipo} setTipo={setTipo} destinoId={destinoId} setDestinoId={setDestinoId} excluirDeudaId={deudaId} />
          <TextInput style={st.input} placeholder="Valor" placeholderTextColor={colors.textMuted} value={valor} onChangeText={setValor} keyboardType="numeric" />
          <TextInput style={st.input} placeholder="Nota (opcional)" placeholderTextColor={colors.textMuted} value={nota} onChangeText={setNota} />
          <PrimaryButton title="Guardar destino" onPress={guardar} loading={guardando} />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  caja: { backgroundColor: colors.background, borderRadius: radius.sm, padding: spacing.sm, marginTop: spacing.xs, marginBottom: spacing.xs },
  titulo: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginBottom: 4 },
  fila: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  filaTxt: { fontSize: 12, color: colors.textPrimary },
  ayuda: { fontSize: 12, color: colors.textMuted, marginVertical: 2 },
  alerta: { fontSize: 12, color: colors.danger, marginBottom: 4 },
  enlace: { fontSize: 13, fontWeight: "700", color: colors.primary },
  input: { backgroundColor: colors.surface, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, marginBottom: spacing.sm, fontSize: 15, color: colors.textPrimary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.sm },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTxt: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
  chipTxtActivo: { color: colors.white },
});
