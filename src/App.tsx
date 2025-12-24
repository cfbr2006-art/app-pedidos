import React, { useEffect, useMemo, useState } from "react";

const PRODUCTS = [
  "Bermuda",
  "Chaqueta",
  "Delantal",
  "Gorro",
  "Pantalón",
  "Remera",
  "Servilleta",
  "Vincha",
] as const;

type ProductName = (typeof PRODUCTS)[number];
type DiscountMode = "monto" | "porcentaje";
type OrderStatus =
  | "Pendiente"
  | "En proceso"
  | "Listo para retirar"
  | "Entregado"
  | "Cancelado"
  | "Otro";
type PaymentMethod =
  | "Efectivo"
  | "Transferencia"
  | "Débito"
  | "Crédito"
  | "Mercado Pago"
  | "Otro";

type EmbroideryType = "Logo" | "Nombre" | "Bandera";
type EmbroideryPlacement = "Pecho" | "Manga" | "Cuello";

type Embroidery = {
  id: string;
  tipo: EmbroideryType;
  ubicacion: EmbroideryPlacement;
  precio: number;
};

type OrderItem = {
  id: string;
  producto: ProductName | "";
  detalleProducto: string;
  telaColor: string;
  talle: string;
  cantidad: number;
  precioUnidad: number;
  descuentoValor: number;
  descuentoModo: DiscountMode;
  bordados: Embroidery[];
};

type Order = {
  id: string;
  numeroPedido: string;
  fecha: string;
  fechaEntrega: string;
  cliente: string;
  telefono: string;
  direccionEnvio: string;
  rut: string;
  contacto: string;
  estado: OrderStatus;
  estadoOtro: string;
  metodoPago: PaymentMethod;
  metodoPagoOtro: string;
  notas: string;
  sena: number;
  descuentoPedidoValor: number;
  descuentoPedidoModo: DiscountMode;
  items: OrderItem[];
  createdAt: number;
};

const STORAGE_KEY = "tienda_pedidos_v2_react_puro";
const STORAGE_NEXT_NUMBER_KEY = "tienda_pedidos_next_number_v2";

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}
function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function clampNumber(n: number) {
  return Number.isFinite(n) ? n : 0;
}
function money(n: number) {
  return new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
    maximumFractionDigits: 0,
  }).format(clampNumber(n));
}
function calcItemSubtotal(item: OrderItem) {
  return clampNumber(item.cantidad) * clampNumber(item.precioUnidad);
}
function calcItemDiscount(item: OrderItem) {
  const base = calcItemSubtotal(item);
  const raw = clampNumber(item.descuentoValor);
  if (raw <= 0) return 0;
  if (item.descuentoModo === "porcentaje") {
    const pct = Math.min(Math.max(raw, 0), 100);
    return (base * pct) / 100;
  }
  return Math.min(raw, base);
}
function calcEmbroideryTotal(item: OrderItem) {
  return (item.bordados || []).reduce((acc, b) => acc + clampNumber(b.precio), 0);
}
function calcItemTotal(item: OrderItem) {
  const subtotal = calcItemSubtotal(item);
  const disc = calcItemDiscount(item);
  const emb = calcEmbroideryTotal(item);
  return Math.max(0, subtotal - disc + emb);
}
function calcOrderDiscountAmount(order: Pick<Order, "descuentoPedidoModo" | "descuentoPedidoValor" | "items">) {
  const base = order.items.reduce((acc, it) => acc + calcItemTotal(it), 0);
  const raw = clampNumber(order.descuentoPedidoValor);
  if (raw <= 0) return 0;
  if (order.descuentoPedidoModo === "porcentaje") {
    const pct = Math.min(Math.max(raw, 0), 100);
    return (base * pct) / 100;
  }
  return Math.min(raw, base);
}
function calcOrderTotal(order: Pick<Order, "descuentoPedidoModo" | "descuentoPedidoValor" | "items">) {
  const base = order.items.reduce((acc, it) => acc + calcItemTotal(it), 0);
  const disc = calcOrderDiscountAmount(order);
  return Math.max(0, base - disc);
}
function calcSaldo(total: number, sena: number) {
  return Math.max(0, clampNumber(total) - Math.max(0, clampNumber(sena)));
}

function emptyEmbroidery(): Embroidery {
  return { id: uid("bordado"), tipo: "Logo", ubicacion: "Pecho", precio: 0 };
}
function emptyItem(): OrderItem {
  return {
    id: uid("item"),
    producto: "",
    detalleProducto: "",
    telaColor: "",
    talle: "",
    cantidad: 1,
    precioUnidad: 0,
    descuentoValor: 0,
    descuentoModo: "monto",
    bordados: [],
  };
}
function emptyOrder(): Order {
  return {
    id: uid("pedido"),
    numeroPedido: "",
    fecha: todayISO(),
    fechaEntrega: "",
    cliente: "",
    telefono: "",
    direccionEnvio: "",
    rut: "",
    contacto: "",
    estado: "Pendiente",
    estadoOtro: "",
    metodoPago: "Efectivo",
    metodoPagoOtro: "",
    notas: "",
    sena: 0,
    descuentoPedidoValor: 0,
    descuentoPedidoModo: "monto",
    items: [emptyItem()],
    createdAt: Date.now(),
  };
}

function parseOrderNumber(n: string) {
  const digits = String(n || "").replace(/[^0-9]+/g, "");
  const v = parseInt(digits || "", 10);
  return Number.isFinite(v) ? v : NaN;
}

function loadOrders(): Order[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data as Order[];
  } catch {
    return [];
  }
}
function saveOrders(orders: Order[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
}
function loadNextOrderNumber(orders: Order[]) {
  const raw = localStorage.getItem(STORAGE_NEXT_NUMBER_KEY);
  const stored = raw ? parseInt(raw, 10) : NaN;

  const maxFromOrders = orders
    .map((o) => parseOrderNumber(o.numeroPedido))
    .filter((v) => Number.isFinite(v))
    .reduce((m, v) => Math.max(m, v), 0);

  const base = Math.max(Number.isFinite(stored) ? stored : 1, maxFromOrders + 1);
  localStorage.setItem(STORAGE_NEXT_NUMBER_KEY, String(base));
  return base;
}
function bumpNextOrderNumber(next: number) {
  const v = Math.max(1, Math.floor(next));
  localStorage.setItem(STORAGE_NEXT_NUMBER_KEY, String(v));
}

function toCsvCell(value: unknown) {
  const s = String(value ?? "");
  const escaped = s.replace(/"/g, '""');
  return `"${escaped}"`;
}
function embroideriesToText(bordados: Embroidery[]) {
  if (!bordados?.length) return "";
  return bordados.map((b) => `${b.tipo}@${b.ubicacion}:${clampNumber(b.precio)}`).join("; ");
}
function buildOrdersCSV(orders: Order[]) {
  const headers = [
    "pedido_id",
    "numero_pedido",
    "fecha",
    "fecha_entrega",
    "cliente",
    "telefono",
    "contacto",
    "direccion_envio",
    "rut",
    "estado",
    "metodo_pago",
    "sena",
    "saldo",
    "producto",
    "detalle_producto",
    "tela_color",
    "talle",
    "cantidad",
    "precio_unidad",
    "descuento_item_modo",
    "descuento_item_valor",
    "bordados_detalle",
    "bordados_total",
    "subtotal_item",
    "total_item",
    "descuento_pedido_modo",
    "descuento_pedido_valor",
    "descuento_pedido_importe",
    "total_pedido",
    "notas",
  ];

  const lines: string[] = [headers.map(toCsvCell).join(",")];

  for (const o of orders) {
    const totalPedido = calcOrderTotal(o);
    const descPedido = calcOrderDiscountAmount(o);
    const saldo = calcSaldo(totalPedido, o.sena);
    const estado = o.estado === "Otro" ? o.estadoOtro || "Otro" : o.estado;
    const metodo = o.metodoPago === "Otro" ? o.metodoPagoOtro || "Otro" : o.metodoPago;

    for (const it of o.items) {
      const bordadosTotal = calcEmbroideryTotal(it);
      const row = [
        o.id,
        o.numeroPedido,
        o.fecha,
        o.fechaEntrega,
        o.cliente,
        o.telefono,
        o.contacto,
        o.direccionEnvio,
        o.rut,
        estado,
        metodo,
        o.sena,
        saldo,
        it.producto,
        it.detalleProducto,
        it.telaColor,
        it.talle,
        it.cantidad,
        it.precioUnidad,
        it.descuentoModo,
        it.descuentoValor,
        embroideriesToText(it.bordados),
        bordadosTotal,
        calcItemSubtotal(it),
        calcItemTotal(it),
        o.descuentoPedidoModo,
        o.descuentoPedidoValor,
        descPedido,
        totalPedido,
        o.notas,
      ];
      lines.push(row.map(toCsvCell).join(","));
    }
  }

  return lines.join("\n");
}

export default function App() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [draft, setDraft] = useState<Order>(() => emptyOrder());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [nextNumber, setNextNumber] = useState(1);

  useEffect(() => {
    const initial = loadOrders().sort((a, b) => b.createdAt - a.createdAt);
    setOrders(initial);
    setNextNumber(loadNextOrderNumber(initial));
  }, []);

  useEffect(() => {
    saveOrders(orders);
  }, [orders]);

  const draftTotals = useMemo(() => {
    const subtotal = draft.items.reduce((acc, it) => acc + calcItemSubtotal(it), 0);
    const totalAntesDescPedido = draft.items.reduce((acc, it) => acc + calcItemTotal(it), 0);
    const descPedido = calcOrderDiscountAmount(draft);
    const total = Math.max(0, totalAntesDescPedido - descPedido);
    const saldo = calcSaldo(total, draft.sena);
    return { subtotal, totalAntesDescPedido, descPedido, total, saldo };
  }, [draft]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => {
      const estado = (o.estado === "Otro" ? o.estadoOtro : o.estado) || "";
      const metodo = (o.metodoPago === "Otro" ? o.metodoPagoOtro : o.metodoPago) || "";
      if (String(o.numeroPedido).toLowerCase().includes(q)) return true;
      if (String(o.cliente || "").toLowerCase().includes(q)) return true;
      if (String(o.telefono || "").toLowerCase().includes(q)) return true;
      if (String(o.direccionEnvio || "").toLowerCase().includes(q)) return true;
      if (String(o.fecha || "").includes(q)) return true;
      if (String(o.fechaEntrega || "").includes(q)) return true;
      if (estado.toLowerCase().includes(q)) return true;
      if (metodo.toLowerCase().includes(q)) return true;
      if (o.items.some((it) => String(it.producto || "").toLowerCase().includes(q))) return true;
      if (
        o.items.some((it) =>
          (it.bordados || []).some((b) => `${b.tipo} ${b.ubicacion}`.toLowerCase().includes(q))
        )
      ) return true;
      return false;
    });
  }, [orders, search]);

  const selectedOrder = useMemo(() => {
    if (!selectedId) return null;
    return orders.find((o) => o.id === selectedId) ?? null;
  }, [orders, selectedId]);

  function updateDraft<K extends keyof Order>(key: K, value: Order[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function updateItem(itemId: string, patch: Partial<OrderItem>) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    }));
  }

  function addItem() {
    setDraft((d) => ({ ...d, items: [...d.items, emptyItem()] }));
  }
  function removeItem(itemId: string) {
    setDraft((d) => {
      const next = d.items.filter((it) => it.id !== itemId);
      return { ...d, items: next.length ? next : [emptyItem()] };
    });
  }

  function addEmbroidery(itemId: string) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it) =>
        it.id === itemId ? { ...it, bordados: [...it.bordados, emptyEmbroidery()] } : it
      ),
    }));
  }
  function updateEmbroidery(itemId: string, embId: string, patch: Partial<Embroidery>) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it) => {
        if (it.id !== itemId) return it;
        return { ...it, bordados: it.bordados.map((b) => (b.id === embId ? { ...b, ...patch } : b)) };
      }),
    }));
  }
  function removeEmbroidery(itemId: string, embId: string) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it) => {
        if (it.id !== itemId) return it;
        return { ...it, bordados: it.bordados.filter((b) => b.id !== embId) };
      }),
    }));
  }

  function validateDraft() {
    const errors: string[] = [];
    if (!draft.fecha) errors.push("Falta la fecha.");
    if (!draft.cliente.trim()) errors.push("Falta el nombre del cliente.");
    if (draft.estado === "Otro" && !draft.estadoOtro.trim()) errors.push("Estado: completá cuál.");
    if (draft.metodoPago === "Otro" && !draft.metodoPagoOtro.trim()) errors.push("Método de pago: completá cuál.");

    if (draft.descuentoPedidoModo === "porcentaje" && draft.descuentoPedidoValor > 100) {
      errors.push("Descuento general: el % no puede superar 100.");
    }

    const total = calcOrderTotal(draft);
    if (draft.sena < 0) errors.push("Seña: no puede ser negativa.");
    if (draft.sena > total) errors.push("Seña: no puede ser mayor al total.");

    draft.items.forEach((it, i) => {
      const n = i + 1;
      if (!it.producto) errors.push(`Ítem ${n}: elegí el producto.`);
      if (it.cantidad <= 0) errors.push(`Ítem ${n}: la cantidad debe ser mayor a 0.`);
      if (it.precioUnidad < 0) errors.push(`Ítem ${n}: el precio por unidad no puede ser negativo.`);
      if (it.descuentoModo === "porcentaje" && it.descuentoValor > 100) errors.push(`Ítem ${n}: descuento % no puede superar 100.`);
      if (it.descuentoValor < 0) errors.push(`Ítem ${n}: descuento no puede ser negativo.`);
      it.bordados.forEach((b, j) => {
        if (b.precio < 0) errors.push(`Ítem ${n} · Bordado ${j + 1}: precio no puede ser negativo.`);
      });
    });

    return errors;
  }

  function saveDraftAsOrder() {
    const errs = validateDraft();
    if (errs.length) {
      alert(errs.join("\n"));
      return;
    }

    const numero = draft.numeroPedido.trim() || String(nextNumber);
    const order: Order = { ...draft, id: uid("pedido"), numeroPedido: numero, createdAt: Date.now() };

    setOrders((prev) => [order, ...prev]);

    const next = nextNumber + 1;
    setNextNumber(next);
    bumpNextOrderNumber(next);

    setDraft(emptyOrder());
  }

  function deleteOrder(orderId: string) {
    if (!confirm("¿Eliminar este pedido?")) return;
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    if (selectedId === orderId) setSelectedId(null);
  }

  function duplicateOrder(o: Order) {
    const cloned: Order = {
      ...o,
      id: uid("pedido"),
      numeroPedido: "",
      createdAt: Date.now(),
      items: o.items.map((it) => ({
        ...it,
        id: uid("item"),
        bordados: it.bordados.map((b) => ({ ...b, id: uid("bordado") })),
      })),
    };
    setDraft(cloned);
    setSelectedId(null);
  }

  function exportCSV() {
    const csv = buildOrdersCSV(orders);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const styles: Record<string, React.CSSProperties> = {
    page: { fontFamily: "system-ui, Arial", padding: 16, maxWidth: 1200, margin: "0 auto" },
    header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
    h1: { margin: 0 },
    grid: { display: "grid", gridTemplateColumns: "1fr", gap: 16 },
    card: { border: "1px solid #ddd", borderRadius: 12, padding: 12, background: "white" },
    row: { display: "grid", gridTemplateColumns: "1fr", gap: 10 },
    row2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 },
    row3: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 },
    label: { fontSize: 12, color: "#444", display: "block", marginBottom: 4 },
    input: { width: "100%", padding: 8, borderRadius: 8, border: "1px solid #ccc" },
    select: { width: "100%", padding: 8, borderRadius: 8, border: "1px solid #ccc", background: "white" },
    textarea: { width: "100%", padding: 8, borderRadius: 8, border: "1px solid #ccc", minHeight: 70 },
    btn: { padding: "8px 12px", borderRadius: 10, border: "1px solid #bbb", background: "#f5f5f5", cursor: "pointer" },
    btnPrimary: { padding: "8px 12px", borderRadius: 10, border: "1px solid #111", background: "#111", color: "white", cursor: "pointer" },
    btnDanger: { padding: "8px 12px", borderRadius: 10, border: "1px solid #b00020", background: "#b00020", color: "white", cursor: "pointer" },
    table: { width: "100%", borderCollapse: "collapse" as const },
    th: { textAlign: "left" as const, borderBottom: "1px solid #ddd", padding: 8, fontSize: 12, color: "#333" },
    td: { borderBottom: "1px solid #eee", padding: 8, verticalAlign: "top" as const },
    small: { fontSize: 12, color: "#666" },
    right: { textAlign: "right" as const },
    sep: { height: 1, background: "#eee", margin: "12px 0" },
    itemBox: { border: "1px solid #eee", borderRadius: 12, padding: 10, background: "#fafafa" },
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.h1}>Ingreso de pedidos</h1>
          <div style={styles.small}>Se guarda en este navegador (local). Podés exportar CSV.</div>
        </div>
        <button style={styles.btn} onClick={exportCSV}>Exportar CSV</button>
      </div>

      <div style={{ ...styles.grid, gridTemplateColumns: "1fr", marginTop: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 16 }}>
          <div style={styles.card}>
            <h2 style={{ marginTop: 0 }}>Nuevo pedido</h2>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>N° de pedido (si vacío: auto {nextNumber})</label>
                <input style={styles.input} value={draft.numeroPedido} onChange={(e) => updateDraft("numeroPedido", e.target.value)} />
              </div>
              <div>
                <label style={styles.label}>Fecha</label>
                <input style={styles.input} type="date" value={draft.fecha} onChange={(e) => updateDraft("fecha", e.target.value)} />
              </div>
            </div>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>Fecha de entrega</label>
                <input style={styles.input} type="date" value={draft.fechaEntrega} onChange={(e) => updateDraft("fechaEntrega", e.target.value)} />
              </div>
              <div>
                <label style={styles.label}>Teléfono</label>
                <input style={styles.input} value={draft.telefono} onChange={(e) => updateDraft("telefono", e.target.value)} />
              </div>
            </div>

            <div style={styles.row}>
              <div>
                <label style={styles.label}>Nombre de cliente</label>
                <input style={styles.input} value={draft.cliente} onChange={(e) => updateDraft("cliente", e.target.value)} />
              </div>
            </div>

            <div style={styles.row}>
              <div>
                <label style={styles.label}>Dirección de envío</label>
                <input style={styles.input} value={draft.direccionEnvio} onChange={(e) => updateDraft("direccionEnvio", e.target.value)} />
              </div>
            </div>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>RUT (si tiene)</label>
                <input style={styles.input} value={draft.rut} onChange={(e) => updateDraft("rut", e.target.value)} />
              </div>
              <div>
                <label style={styles.label}>Contacto (si hay)</label>
                <input style={styles.input} value={draft.contacto} onChange={(e) => updateDraft("contacto", e.target.value)} />
              </div>
            </div>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>Estado</label>
                <select style={styles.select} value={draft.estado} onChange={(e) => updateDraft("estado", e.target.value as OrderStatus)}>
                  <option value="Pendiente">Pendiente</option>
                  <option value="En proceso">En proceso</option>
                  <option value="Listo para retirar">Listo para retirar</option>
                  <option value="Entregado">Entregado</option>
                  <option value="Cancelado">Cancelado</option>
                  <option value="Otro">Otro</option>
                </select>
                {draft.estado === "Otro" && (
                  <input style={{ ...styles.input, marginTop: 6 }} placeholder="¿Cuál?" value={draft.estadoOtro} onChange={(e) => updateDraft("estadoOtro", e.target.value)} />
                )}
              </div>

              <div>
                <label style={styles.label}>Método de pago</label>
                <select style={styles.select} value={draft.metodoPago} onChange={(e) => updateDraft("metodoPago", e.target.value as PaymentMethod)}>
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia</option>
                  <option value="Débito">Débito</option>
                  <option value="Crédito">Crédito</option>
                  <option value="Mercado Pago">Mercado Pago</option>
                  <option value="Otro">Otro</option>
                </select>
                {draft.metodoPago === "Otro" && (
                  <input style={{ ...styles.input, marginTop: 6 }} placeholder="¿Cuál?" value={draft.metodoPagoOtro} onChange={(e) => updateDraft("metodoPagoOtro", e.target.value)} />
                )}
              </div>
            </div>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>Seña</label>
                <input style={styles.input} type="number" min={0} value={draft.sena} onChange={(e) => updateDraft("sena", Math.max(0, Number(e.target.value || 0)))} />
              </div>
              <div>
                <label style={styles.label}>Saldo (automático)</label>
                <input style={styles.input} readOnly value={money(draftTotals.saldo)} />
              </div>
            </div>

            <div style={styles.row}>
              <div>
                <label style={styles.label}>Notas</label>
                <textarea style={styles.textarea} value={draft.notas} onChange={(e) => updateDraft("notas", e.target.value)} />
              </div>
            </div>

            <div style={styles.sep} />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>Ítems</h3>
              <button style={styles.btn} onClick={addItem}>+ Agregar ítem</button>
            </div>

            {draft.items.map((it, idx) => {
              const subtotal = calcItemSubtotal(it);
              const bordadosTotal = calcEmbroideryTotal(it);
              const total = calcItemTotal(it);
              return (
                <div key={it.id} style={{ ...styles.itemBox, marginTop: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div>
                      <b>Ítem {idx + 1}</b>{" "}
                      <span style={styles.small}>
                        · Subtotal {money(subtotal)} · Bordados {money(bordadosTotal)} · Total {money(total)}
                      </span>
                    </div>
                    <button style={styles.btnDanger} onClick={() => removeItem(it.id)}>Eliminar ítem</button>
                  </div>

                  <div style={{ ...styles.row2, marginTop: 10 }}>
                    <div>
                      <label style={styles.label}>Producto</label>
                      <select
                        style={styles.select}
                        value={it.producto}
                        onChange={(e) => updateItem(it.id, { producto: e.target.value as ProductName })}
                      >
                        <option value="">Elegir…</option>
                        {PRODUCTS.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={styles.label}>Detalle del producto</label>
                      <input style={styles.input} value={it.detalleProducto} onChange={(e) => updateItem(it.id, { detalleProducto: e.target.value })} />
                    </div>
                  </div>

                  <div style={{ ...styles.row3, marginTop: 10 }}>
                    <div>
                      <label style={styles.label}>Tela / Color</label>
                      <input style={styles.input} value={it.telaColor} onChange={(e) => updateItem(it.id, { telaColor: e.target.value })} />
                    </div>
                    <div>
                      <label style={styles.label}>Talle (si corresponde)</label>
                      <input style={styles.input} value={it.talle} onChange={(e) => updateItem(it.id, { talle: e.target.value })} />
                    </div>
                    <div>
                      <label style={styles.label}>Cantidad</label>
                      <input style={styles.input} type="number" min={1} value={it.cantidad} onChange={(e) => updateItem(it.id, { cantidad: Math.max(1, Number(e.target.value || 1)) })} />
                    </div>
                  </div>

                  <div style={{ ...styles.row3, marginTop: 10 }}>
                    <div>
                      <label style={styles.label}>Precio por unidad</label>
                      <input style={styles.input} type="number" min={0} value={it.precioUnidad} onChange={(e) => updateItem(it.id, { precioUnidad: Math.max(0, Number(e.target.value || 0)) })} />
                    </div>
                    <div>
                      <label style={styles.label}>Descuento</label>
                      <input style={styles.input} type="number" min={0} value={it.descuentoValor} onChange={(e) => updateItem(it.id, { descuentoValor: Math.max(0, Number(e.target.value || 0)) })} />
                    </div>
                    <div>
                      <label style={styles.label}>Modo descuento</label>
                      <select style={styles.select} value={it.descuentoModo} onChange={(e) => updateItem(it.id, { descuentoModo: e.target.value as DiscountMode })}>
                        <option value="monto">Monto</option>
                        <option value="porcentaje">%</option>
                      </select>
                    </div>
                  </div>

                  <div style={styles.sep} />

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div>
                      <b>Bordados</b> <span style={styles.small}>(tipo + ubicación + precio)</span>
                    </div>
                    <button style={styles.btn} onClick={() => addEmbroidery(it.id)}>+ Agregar bordado</button>
                  </div>

                  {it.bordados.length === 0 ? (
                    <div style={{ marginTop: 8, ...styles.small }}>Sin bordados.</div>
                  ) : (
                    <table style={{ ...styles.table, marginTop: 8 }}>
                      <thead>
                        <tr>
                          <th style={styles.th}>Tipo</th>
                          <th style={styles.th}>Ubicación</th>
                          <th style={{ ...styles.th, ...styles.right }}>Precio</th>
                          <th style={{ ...styles.th, ...styles.right }}>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {it.bordados.map((b) => (
                          <tr key={b.id}>
                            <td style={styles.td}>
                              <select
                                style={styles.select}
                                value={b.tipo}
                                onChange={(e) => updateEmbroidery(it.id, b.id, { tipo: e.target.value as EmbroideryType })}
                              >
                                <option value="Logo">Logo</option>
                                <option value="Nombre">Nombre</option>
                                <option value="Bandera">Bandera</option>
                              </select>
                            </td>
                            <td style={styles.td}>
                              <select
                                style={styles.select}
                                value={b.ubicacion}
                                onChange={(e) => updateEmbroidery(it.id, b.id, { ubicacion: e.target.value as EmbroideryPlacement })}
                              >
                                <option value="Pecho">Pecho</option>
                                <option value="Manga">Manga</option>
                                <option value="Cuello">Cuello</option>
                              </select>
                            </td>
                            <td style={{ ...styles.td, ...styles.right }}>
                              <input
                                style={styles.input}
                                type="number"
                                min={0}
                                value={b.precio}
                                onChange={(e) => updateEmbroidery(it.id, b.id, { precio: Math.max(0, Number(e.target.value || 0)) })}
                              />
                            </td>
                            <td style={{ ...styles.td, ...styles.right }}>
                              <button style={styles.btnDanger} onClick={() => removeEmbroidery(it.id, b.id)}>Quitar</button>
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td style={styles.td} colSpan={2}><b>Total bordados</b></td>
                          <td style={{ ...styles.td, ...styles.right }}><b>{money(calcEmbroideryTotal(it))}</b></td>
                          <td style={styles.td}></td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}

            <div style={styles.sep} />

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>Descuento general (pedido)</label>
                <input
                  style={styles.input}
                  type="number"
                  min={0}
                  value={draft.descuentoPedidoValor}
                  onChange={(e) => updateDraft("descuentoPedidoValor", Math.max(0, Number(e.target.value || 0)))}
                />
              </div>
              <div>
                <label style={styles.label}>Modo descuento general</label>
                <select
                  style={styles.select}
                  value={draft.descuentoPedidoModo}
                  onChange={(e) => updateDraft("descuentoPedidoModo", e.target.value as DiscountMode)}
                >
                  <option value="monto">Monto</option>
                  <option value="porcentaje">%</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: 10, padding: 10, border: "1px solid #eee", borderRadius: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={styles.small}>Subtotal (sin desc.)</span>
                <b>{money(draftTotals.subtotal)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={styles.small}>Total antes desc. pedido</span>
                <b>{money(draftTotals.totalAntesDescPedido)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={styles.small}>Desc. pedido</span>
                <b>-{money(draftTotals.descPedido)}</b>
              </div>
              <div style={styles.sep} />
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={styles.small}>TOTAL</span>
                <span style={{ fontSize: 22, fontWeight: 800 }}>{money(draftTotals.total)}</span>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
              <button style={styles.btnPrimary} onClick={saveDraftAsOrder}>Guardar pedido</button>
              <button style={styles.btn} onClick={() => setDraft(emptyOrder())}>Limpiar</button>
            </div>
          </div>

          <div style={styles.card}>
            <h2 style={{ marginTop: 0 }}>Pedidos guardados</h2>

            <div style={styles.row2}>
              <div>
                <label style={styles.label}>Buscar</label>
                <input style={styles.input} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="número, cliente, producto, bordado..." />
              </div>
              <div style={{ display: "flex", alignItems: "end", justifyContent: "flex-end", gap: 8 }}>
                <button
                  style={styles.btnDanger}
                  onClick={() => {
                    if (!confirm("¿Borrar TODOS los pedidos guardados en este navegador?")) return;
                    setOrders([]);
                    setSelectedId(null);
                    setNextNumber(1);
                    bumpNextOrderNumber(1);
                  }}
                >
                  Borrar todo
                </button>
              </div>
            </div>

            <table style={{ ...styles.table, marginTop: 10 }}>
              <thead>
                <tr>
                  <th style={styles.th}>N°</th>
                  <th style={styles.th}>Fecha</th>
                  <th style={styles.th}>Cliente</th>
                  <th style={styles.th}>Estado</th>
                  <th style={{ ...styles.th, ...styles.right }}>Total</th>
                  <th style={{ ...styles.th, ...styles.right }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length === 0 ? (
                  <tr><td style={styles.td} colSpan={6}>No hay pedidos.</td></tr>
                ) : (
                  filteredOrders.map((o) => {
                    const total = calcOrderTotal(o);
                    const estado = o.estado === "Otro" ? o.estadoOtro || "Otro" : o.estado;
                    const selected = o.id === selectedId;
                    return (
                      <tr key={o.id} style={{ background: selected ? "#f2f2f2" : "transparent" }}>
                        <td style={styles.td}><b>{o.numeroPedido || "—"}</b></td>
                        <td style={styles.td}>{o.fecha}</td>
                        <td style={styles.td}><b>{o.cliente}</b></td>
                        <td style={styles.td}>{estado}</td>
                        <td style={{ ...styles.td, ...styles.right }}>{money(total)}</td>
                        <td style={{ ...styles.td, ...styles.right }}>
                          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                            <button style={styles.btn} onClick={() => setSelectedId(selected ? null : o.id)}>{selected ? "Ocultar" : "Ver"}</button>
                            <button style={styles.btn} onClick={() => duplicateOrder(o)}>Duplicar</button>
                            <button style={styles.btnDanger} onClick={() => deleteOrder(o.id)}>Eliminar</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {selectedOrder && (
              <>
                <div style={styles.sep} />
                <h3 style={{ marginTop: 0 }}>Detalle</h3>
                <div style={styles.small}><b>Pedido:</b> #{selectedOrder.numeroPedido} — <b>Cliente:</b> {selectedOrder.cliente}</div>
                <div style={styles.small}><b>Tel:</b> {selectedOrder.telefono || "—"} · <b>Contacto:</b> {selectedOrder.contacto || "—"}</div>
                <div style={styles.small}><b>Dirección:</b> {selectedOrder.direccionEnvio || "—"} · <b>RUT:</b> {selectedOrder.rut || "—"}</div>
                <div style={styles.small}><b>Entrega:</b> {selectedOrder.fechaEntrega || "—"}</div>
                <div style={styles.small}><b>Seña:</b> {money(selectedOrder.sena)} · <b>Saldo:</b> {money(saldoSelected)}</div>

                <table style={{ ...styles.table, marginTop: 10 }}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Producto</th>
                      <th style={styles.th}>Detalle</th>
                      <th style={styles.th}>Tela/Color</th>
                      <th style={styles.th}>Talle</th>
                      <th style={{ ...styles.th, ...styles.right }}>Cant.</th>
                      <th style={{ ...styles.th, ...styles.right }}>$ /u</th>
                      <th style={{ ...styles.th, ...styles.right }}>Desc.</th>
                      <th style={{ ...styles.th, ...styles.right }}>Bordados</th>
                      <th style={{ ...styles.th, ...styles.right }}>Subtotal</th>
                      <th style={{ ...styles.th, ...styles.right }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map((it) => {
                      const subtotal = calcItemSubtotal(it);
                      const desc = calcItemDiscount(it);
                      const bordadosTotal = calcEmbroideryTotal(it);
                      const total = calcItemTotal(it);
                      const bordadosTxt = it.bordados.map((b) => `${b.tipo} ${b.ubicacion} (${money(b.precio)})`).join(", ");
                      return (
                        <tr key={it.id}>
                          <td style={styles.td}><b>{it.producto || "—"}</b></td>
                          <td style={styles.td}>{it.detalleProducto}</td>
                          <td style={styles.td}>{it.telaColor}</td>
                          <td style={styles.td}>{it.talle}</td>
                          <td style={{ ...styles.td, ...styles.right }}>{it.cantidad}</td>
                          <td style={{ ...styles.td, ...styles.right }}>{money(it.precioUnidad)}</td>
                          <td style={{ ...styles.td, ...styles.right }}>
                            {it.descuentoValor > 0 ? (it.descuentoModo === "porcentaje" ? `${it.descuentoValor}% (${money(desc)})` : money(desc)) : "—"}
                          </td>
                          <td style={{ ...styles.td, ...styles.right }} title={bordadosTxt}>{bordadosTotal > 0 ? money(bordadosTotal) : "—"}</td>
                          <td style={{ ...styles.td, ...styles.right }}>{money(subtotal)}</td>
                          <td style={{ ...styles.td, ...styles.right }}><b>{money(total)}</b></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div style={{ marginTop: 10, textAlign: "right" }}>
                  <div style={styles.small}>TOTAL</div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{money(totalSelected)}</div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
