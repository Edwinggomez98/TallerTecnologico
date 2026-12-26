import { Injectable } from "@angular/core";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  OrdenServicio,
  MovimientoCaja,
  Moneda,
  MONEDAS,
  METODO_PAGO_LABEL,
  MetodoPago,
  Producto,
  Categoria,
  Venta,
  VentaDetalle,
  Deuda,
  TIPO_DEUDA_LABEL,
  ReportePorFecha,
  ReporteConsolidado,
  DiaReporteCaja,
  MovimientoConUSD,
  SalidasPropietarioDetalle,
  DistribucionUtilidadDetalle,
  RetiroFondoReservaDetalle,
  FlujoCliente,
  ReporteFlujo,
} from "../../shared";
import {
  formatMoney,
  formatMoneySigned,
  formatTasaCambio,
  agruparDeudas,
  MONEDAS_REPORTE,
  esMovimientoEntrada,
  esSalidaDistribucionUtilidad,
} from "../utils/reporte-caja.util";

/** Brand palette */
interface BrandPalette {
  primary: [number, number, number];
  dark: [number, number, number];
  accent: [number, number, number];
  muted: [number, number, number];
  white: [number, number, number];
  lightGray: [number, number, number];
  emerald: [number, number, number];
  red: [number, number, number];
  amber: [number, number, number];
}

const BRAND: BrandPalette = {
  primary: [8, 145, 178],
  dark: [15, 23, 42],
  accent: [6, 182, 212],
  muted: [100, 116, 139],
  white: [255, 255, 255],
  lightGray: [241, 245, 249],
  emerald: [16, 185, 129],
  red: [239, 68, 68],
  amber: [245, 158, 11],
};

const APP_NAME = "Taller Tecnológico";

@Injectable({ providedIn: "root" })
export class PdfService {
  // ─────────────────────────────────────────────
  // PDF #1 — Orden de Servicio / Comprobante
  // ─────────────────────────────────────────────
  generarOrdenServicio(orden: OrdenServicio): void {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(APP_NAME, pageW / 2, y + 7.5, { align: "center" });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text("Comprobante de Servicio Técnico", pageW / 2, y + 13, {
      align: "center",
    });
    y += 24;

    // --- Orden info ---
    doc.setTextColor(...BRAND.dark);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Orden: ${orden.numeroOrden}`, margin, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...BRAND.muted);
    const fecha = new Date(orden.createdAt).toLocaleDateString("es-VE", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    doc.text(`Fecha: ${fecha}`, pageW - margin, y, { align: "right" });
    y += 8;

    // --- Datos del Cliente ---
    y = this.sectionTitle(doc, "DATOS DEL CLIENTE", margin, y, pageW);
    const clienteRows: [string, string][] = [
      ["Nombre", orden.clienteNombre],
      ["Cédula", orden.clienteCedula || "—"],
      ["Teléfono", orden.clienteTelefono],
    ];
    y = this.keyValuePairs(doc, clienteRows, margin, y);
    y += 3;

    // --- Datos del Equipo ---
    y = this.sectionTitle(doc, "DATOS DEL EQUIPO", margin, y, pageW);
    const equipoRows: [string, string][] = [
      ["Tipo", orden.tipoEquipo],
      ["Marca / Modelo", orden.marcaModelo || "—"],
      ["Serial", orden.numeroSerie || "—"],
      ["Clave / Patrón", orden.clavePatron || "—"],
      ["Accesorios", orden.accesorios || "—"],
    ];
    y = this.keyValuePairs(doc, equipoRows, margin, y);
    y += 3;

    // --- Detalle Técnico ---
    y = this.sectionTitle(doc, "DETALLE TÉCNICO", margin, y, pageW);
    const estadoLabel = orden.estado.replace(/_/g, " ");
    const nombreTecnico =
      orden.tecnico?.nombreCompleto || orden.tecnico?.username || "No asignado";
    const tecnicoRows: [string, string][] = [
      ["Falla reportada", orden.fallaReportada],
      ["Diagnóstico", orden.diagnosticoTecnico || "—"],
      ["Estado", estadoLabel],
      ["Técnico", nombreTecnico],
    ];
    y = this.keyValuePairs(doc, tecnicoRows, margin, y);
    y += 3;

    // --- Resumen Financiero ---
    y = this.sectionTitle(doc, "RESUMEN FINANCIERO", margin, y, pageW);
    const saldoPendiente = Math.max(
      0,
      Number(orden.total) - Number(orden.abonoInicial),
    );
    const monedaEstimada = orden.montoEstimadoMoneda || "USD";
    const simb: Record<string, string> = {
      USD: "$",
      COP: "$",
      Bs: "Bs",
      BS: "Bs",
      USDT: "USDT",
    };
    const prefijo = simb[monedaEstimada] ?? monedaEstimada;
    const financieroRows: [string, string][] = [
      ["Estimado", `${prefijo} ${Number(orden.montoEstimado).toFixed(2)}`],
      ["Costo Total", `$${Number(orden.total).toFixed(2)}`],
      ["Monto Abonado", `$${Number(orden.abonoInicial).toFixed(2)}`],
      ["Saldo Pendiente", `$${saldoPendiente.toFixed(2)}`],
    ];

    // Table for financial summary
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [["Concepto", "Monto"]],
      body: financieroRows,
      theme: "grid",
      headStyles: {
        fillColor: BRAND.primary,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 9,
      },
      bodyStyles: { fontSize: 9, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 80 },
        1: { halign: "right" },
      },
    });
    y =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 10;

    // --- Pie de página ---
    const pieY = doc.internal.pageSize.getHeight() - 12;
    doc.setDrawColor(...BRAND.muted);
    doc.setLineWidth(0.3);
    doc.line(margin, pieY - 4, pageW - margin, pieY - 4);
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(
      "Pasados 30 días la tienda no se hace responsable por equipos no retirados. Conserve este comprobante.",
      pageW / 2,
      pieY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(doc, `Orden-${orden.numeroOrden}.pdf`);
  }

  // ─────────────────────────────────────────────
  // PDF #2 — Reporte de Caja
  // ─────────────────────────────────────────────
  generarReporteCaja(
    reporte: ReportePorFecha,
    periodo: "DIARIO" | "SEMANAL" | "MENSUAL" | "COMPLETO",
    desde: string,
    hasta: string,
    deudas: Deuda[] = [],
  ): void {
    const movimientos = reporte.movimientos;
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    const periodoLabel =
      periodo === "COMPLETO"
        ? "Completo"
        : periodo.charAt(0) + periodo.slice(1).toLowerCase();
    const rangoFechas = `${desde} al ${hasta}`;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("Reporte de Flujo de Caja", pageW / 2, y + 7.5, {
      align: "center",
    });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Período: ${periodoLabel}  |  ${rangoFechas}  |  Emisión: ${new Date().toLocaleDateString("es-VE")}`,
      pageW / 2,
      y + 13,
      { align: "center" },
    );
    y += 24;

    // --- Ganancias Totales (nueva sección) ---
    y = this.renderGananciasTotales(doc, reporte, movimientos, margin, y, pageW);
    y += 3;

    // --- Resumen General (totales globales) ---
    y = this.sectionTitle(doc, "RESUMEN GENERAL", margin, y, pageW);
    // Los totales globales del reporte se normalizan en backend a USD.
    const totalIngresos = reporte.totalIngresosUSD;
    const totalEgresos = reporte.totalEgresosUSD;
    const resumenRows: [string, string][] = [
      ["Total de movimientos", `${movimientos.length}`],
      ["Ingresos totales (USD)", `$${formatMoney(totalIngresos, "USD")}`],
      ["Egresos totales (USD)", `$${formatMoney(totalEgresos, "USD")}`],
      ["Saldo neto (USD)", `$${formatMoney(totalIngresos - totalEgresos, "USD")}`],
    ];
    y = this.keyValuePairs(doc, resumenRows, margin, y);
    y += 3;

    // --- Resumen por Moneda (usando datos del backend) ---
    y = this.sectionTitle(
      doc,
      "RESUMEN POR MONEDA",
      margin,
      y,
      pageW,
    );

    const resumenData: [string, string, string, string][] = [];
    for (const moneda of MONEDAS) {
      const native = reporte.porMoneda[moneda] ?? { ingresos: 0, egresos: 0, neto: 0 };
      const usd = reporte.porMonedaUSD[moneda] ?? { ingresos: 0, egresos: 0, neto: 0 };
      resumenData.push([
        moneda,
        `${this.formatMoneda(moneda, native.ingresos)} (${this.formatMoneda("USD", usd.ingresos)} USD)`,
        `${this.formatMoneda(moneda, native.egresos)} (${this.formatMoneda("USD", usd.egresos)} USD)`,
        `${this.formatNeto(moneda, native.neto)} (${this.formatNeto("USD", usd.neto)} USD)`,
      ]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [["Moneda", "Ingresos", "Egresos", "Neto"]],
      body: resumenData,
      theme: "grid",
      headStyles: {
        fillColor: BRAND.primary,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 9,
      },
      bodyStyles: { fontSize: 8, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { fontStyle: "bold" },
        1: { halign: "right" },
        2: { halign: "right" },
        3: { halign: "right", fontStyle: "bold" },
      },
    });
    y =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 8;

    // --- Detalle de Movimientos ---
    const porDia = reporte.porDia ?? [];
    const esAgrupado = periodo === "MENSUAL" || periodo === "COMPLETO";
    const usarAgrupado =
      movimientos.length > 0 && (esAgrupado || porDia.length > 0);

    if (usarAgrupado) {
      // Agrupar por mes → día
      const agrupados = this.agruparMovimientosPorFecha(movimientos);

      for (const [mes, dias] of agrupados) {
        // Título del mes
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...BRAND.dark);
        doc.text(mes, margin, y);
        y += 3;

        for (const [dia, movsDelDia] of dias) {
          // Separador del día
          doc.setFontSize(8.5);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(...BRAND.muted);
          doc.text(dia, margin + 2, y);
          y += 3;

          y = this.tablaMovimientos(doc, movsDelDia, margin, y, pageW);
          y += 2;

          // Total del día por moneda (incluye el saldo inicial heredado).
          const claveDia = this.claveDia(movsDelDia[0].createdAt);
          const resumenDia = porDia.find((d) => d.fecha === claveDia);
          if (resumenDia) {
            y = this.tablaTotalDia(doc, resumenDia, margin, y, pageW);
            y += 3;
          }
        }
        y += 2;
      }
    } else if (movimientos.length > 0) {
      // DIARIO / SEMANAL sin desglose diario: tabla plana
      y = this.sectionTitle(doc, "DETALLE DE MOVIMIENTOS", margin, y, pageW);
      y = this.tablaMovimientos(doc, movimientos, margin, y, pageW);
    }

    // --- Sección de Deudas ---
    if (deudas.length > 0) {
      // Verificar si cabe; si no, nueva página
      if (y > doc.internal.pageSize.getHeight() - 50) {
        doc.addPage();
        y = margin;
      }

      y += 5;
      y = this.sectionTitle(
        doc,
        "DEUDAS DEL PERÍODO",
        margin,
        y,
        pageW,
      );

      // Resumen de deudas: totales por moneda (sin mezclar monedas distintas).
      const {
        totalEntrantePorMoneda,
        totalSalientePorMoneda,
        totalRegistros,
        personasUnicas,
      } = agruparDeudas(deudas);
      const deudaResumen: [string, string][] = [
        ["Total de registros", `${totalRegistros}`],
        ["Personas/clientes únicos", `${personasUnicas}`],
      ];
      for (const moneda of MONEDAS_REPORTE) {
        const entrante = totalEntrantePorMoneda[moneda] ?? 0;
        const saliente = totalSalientePorMoneda[moneda] ?? 0;
        if (entrante === 0 && saliente === 0) continue;
        deudaResumen.push([
          `${moneda} — Le deben a la tienda (Entrante)`,
          this.formatMoneda(moneda, entrante),
        ]);
        deudaResumen.push([
          `${moneda} — La tienda debe (Saliente)`,
          this.formatMoneda(moneda, saliente),
        ]);
      }
      y = this.keyValuePairs(doc, deudaResumen, margin, y);
      y += 3;

      // Tabla de deudas
      const deudaRows: string[][] = deudas.map((d) => [
        d.fecha,
        TIPO_DEUDA_LABEL[d.tipo] || d.tipo,
        d.contraparte,
        d.moneda,
        this.formatMoneda(d.moneda as Moneda, Number(d.monto)),
        d.saldada ? "Sí" : "No",
        d.notas || "—",
      ]);

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [
          ["Fecha", "Tipo", "Contraparte", "Moneda", "Monto", "Saldada", "Notas"],
        ],
        body: deudaRows,
        theme: "striped",
        headStyles: {
          fillColor: BRAND.dark,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 8,
        },
        bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 30 },
          2: { cellWidth: 30 },
          3: { cellWidth: 16 },
          4: { halign: "right", cellWidth: 22 },
          5: { halign: "center", cellWidth: 16 },
          6: { cellWidth: 30 },
        },
        didParseCell(data) {
          if (data.section === "body" && data.column.index === 5) {
            const val = (data.cell.raw as string).toLowerCase();
            if (val === "sí") {
              data.cell.styles.textColor = [16, 185, 129]; // emerald
            } else {
              data.cell.styles.textColor = [245, 158, 11]; // amber
            }
          }
        },
      });
      y =
        (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
          .finalY + 5;
    }

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    const deudaInfo = deudas.length > 0 ? ` + ${deudas.length} deuda(s)` : "";
    doc.text(
      `Reporte generado automáticamente por ${APP_NAME} — ${movimientos.length} movimiento(s) registrado(s)${deudaInfo}.`,
      pageW / 2,
      footerY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(
      doc,
      `Reporte-Caja-${periodo.toLowerCase()}-${hasta}.pdf`,
    );
  }

  // ─────────────────────────────────────────────
  // PDF #2b — Reporte de Caja Consolidado (NUEVO)
  // ─────────────────────────────────────────────
  /**
   * Genera el reporte de caja usando la estructura consolidada del backend.
   * Incluye: totales exactos en USD, desglose de ingresos por moneda original,
   * y tratamiento correcto de salidas Propietario (retiros del propietario).
   * 
   * @param movimientos - Lista opcional de movimientos para listar los gastos/egresos individuales
   */
  generarReporteCajaConsolidado(
    reporte: ReporteConsolidado,
    periodo: "DIARIO" | "SEMANAL" | "MENSUAL" | "COMPLETO",
    desde: string,
    hasta: string,
    deudas: Deuda[] = [],
    movimientos: MovimientoCaja[] = [], // Nuevo: lista de movimientos para detalle de gastos
    porDia: DiaReporteCaja[] = [], // Totales diarios (saldo inicial + ingresos - egresos)
  ): void {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    const periodoLabel =
      periodo === "COMPLETO"
        ? "Completo"
        : periodo.charAt(0) + periodo.slice(1).toLowerCase();
    // Punto 5: UNA sola fuente de fechas en todo el reporte — las del reporte
    // consolidado (lo que el backend realmente consultó), no los params sueltos.
    const rangoDesde = reporte.desde || desde;
    const rangoHasta = reporte.hasta || hasta;
    const rangoFechas = `${rangoDesde} al ${rangoHasta}`;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("Reporte de Flujo de Caja", pageW / 2, y + 7.5, {
      align: "center",
    });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Período: ${periodoLabel}  |  ${rangoFechas}  |  Emisión: ${new Date().toLocaleDateString("es-VE")}`,
      pageW / 2,
      y + 13,
      { align: "center" },
    );
    y += 24;

    // --- RESULTADO DEL PERÍODO (respuesta principal: ganó/perdió y Propietario) ---
    y = this.renderResultadoPeriodoConsolidado(doc, reporte, margin, y, pageW);
    y += 3;

    // --- Desglose por Moneda Original: operación, Propietario, fondo y caja ---
    y = this.sectionTitle(doc, "DESGLOSE POR MONEDA ORIGINAL", margin, y, pageW);

    const thonyResumen = this.resumenPropietario(reporte);
    const fondoResumen = this.resumenFondoReserva(reporte);
    const retirosResumen = this.resumenRetirosFondoReserva(reporte);

    const desgloseHead = [[
      "Moneda",
      "Ingresos oper.",
      "Egresos oper.",
      "Neto negocio",
      "Propietario",
      "Fondo reserva (neto)",
      "Neto caja",
    ]];

    const desgloseData: string[][] = [];
    const netoSignos: number[] = [];
    for (const moneda of MONEDAS_REPORTE) {
      const ingresos = reporte.ingresosPorMonedaOriginal[moneda] ?? 0;
      const egresos = reporte.egresosOperativosPorMonedaOriginal[moneda] ?? 0;
      const neto = reporte.netoPorMonedaOriginal[moneda] ?? 0;
      const thony = thonyResumen.totalPorMonedaOriginal[moneda] ?? 0;
      const fondoAportes = fondoResumen.totalPorMonedaOriginal[moneda] ?? 0;
      const fondoRetiros = retirosResumen.totalPorMonedaOriginal[moneda] ?? 0;
      const fondoNeto = fondoAportes - fondoRetiros;

      // Solo incluir monedas con movimiento para no ensuciar el reporte.
      if (ingresos === 0 && egresos === 0 && thony === 0 && fondoNeto === 0) {
        continue;
      }

      desgloseData.push([
        moneda,
        this.formatMoneda(moneda, ingresos),
        this.formatMoneda(moneda, egresos),
        this.formatNeto(moneda, neto),
        this.formatMoneda(moneda, thony),
        this.formatNeto(moneda, fondoNeto),
        this.formatNeto(moneda, neto - thony - fondoNeto),
      ]);
      netoSignos.push(neto);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: desgloseHead,
      body: desgloseData,
      theme: "grid",
      styles: { cellPadding: 1.5 },
      headStyles: {
        fillColor: BRAND.primary,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 8,
      },
      bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { fontStyle: "bold" },
        1: { halign: "right" },
        2: { halign: "right" },
        3: { halign: "right", fontStyle: "bold" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "right", fontStyle: "bold" },
      },
      didParseCell(data) {
        // Neto del negocio y neto de caja negativos en rojo.
        if (data.section === "body" && (data.column.index === 3 || data.column.index === 6)) {
          const raw = String(data.cell.raw ?? "");
          if (raw.startsWith("-")) data.cell.styles.textColor = [239, 68, 68];
        }
        // La columna Propietario se destaca en ámbar.
        if (data.section === "body" && data.column.index === 4) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = "bold";
        }
      },
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

    // Nota de tasas usadas (configuradas en .env).
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(this.notaTasas(reporte), margin, y, { maxWidth: pageW - margin * 2 });
    y += 8;

    // --- Totales por día (cada día inicia con el cierre del día anterior) ---
    if (porDia.length > 0) {
      y = this.sectionTitle(doc, "TOTALES POR DÍA", margin, y, pageW);
      for (const dia of porDia) {
        y = this.tablaTotalDia(doc, dia, margin, y, pageW);
        y += 6;
      }
    }

    // --- Detalle de distribución de utilidad (Propietario / Fondo de Reserva) ---
    if (reporte.salidasPropietario.movimientos.length > 0) {
      y = this.sectionTitle(doc, "DETALLE DE DISTRIBUCIÓN DE UTILIDAD (THONY / FONDO DE RESERVA)", margin, y, pageW);

      // Etiqueta corregida (punto 8): porcentaje REAL sobre ingresos y monto total en USD.
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...BRAND.amber);
      doc.text(
        this.avisoDistribucion(reporte),
        margin + 2,
        y,
        { maxWidth: pageW - margin * 2 - 4 },
      );
      y += 5;
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "normal");
      doc.text(
        `${(reporte.salidasPropietario.porcentajeSobreIngresos ?? 0).toFixed(1)}% de los ingresos del período`,
        margin + 2,
        y,
      );
      y += 5;

      const thonyDesgloseData: [string, string, string][] = [];
      for (const moneda of MONEDAS) {
        const original = reporte.salidasPropietario.totalPorMonedaOriginal[moneda] ?? 0;
        if (original > 0) {
          // Calcular USD equivalente para esta moneda en salidas thony
          const movsMoneda = reporte.salidasPropietario.movimientos.filter(m => m.moneda === moneda);
          const usdTotal = movsMoneda.reduce((acc, m) => acc + m.montoUSD, 0);
          thonyDesgloseData.push([
            moneda,
            `${this.formatMoneda(moneda, original)}`,
            `${formatMoney(usdTotal, "USD")} USD`,
          ]);
        }
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Moneda", "Monto Original", "Equiv. USD"]],
        body: thonyDesgloseData,
        theme: "grid",
        styles: { cellPadding: 1.5 },
        headStyles: {
          fillColor: BRAND.amber,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 9,
        },
        bodyStyles: { fontSize: 8, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { fontStyle: "bold" },
          1: { halign: "right" },
          2: { halign: "right" },
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

      // Tabla de movimientos individuales de distribución (Propietario / Fondo Reserva)
      const thonyMovRows: string[][] = reporte.salidasPropietario.movimientos.map((m) => {
        const fecha = new Date(m.createdAt);
        return [
          fecha.toLocaleDateString("es-VE", { timeZone: "UTC" }),
          m.categoriaDistribucion === "thony" ? "Propietario" : "Fondo Reserva",
          m.concepto,
          m.moneda,
          this.formatMoneda(m.moneda as Moneda, Number(m.monto)),
          `${formatMoney(m.montoUSD, "USD")} USD`,
        ];
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [[
          "Fecha",
          "Categoría",
          "Concepto",
          "Moneda",
          "Monto Original",
          "Equiv. USD",
        ]],
        body: thonyMovRows,
        theme: "striped",
        styles: { cellPadding: 1.5 },
        headStyles: {
          fillColor: BRAND.amber,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 7.5,
        },
        bodyStyles: { fontSize: 7, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: {},
          1: { halign: "center", fontStyle: "bold" },
          2: {},
          3: { halign: "center" },
          4: { halign: "right" },
          5: { halign: "right" },
        },
        didParseCell(data) {
          if (data.section !== "body") return;
          // Categoría: Propietario en ámbar, Fondo de Reserva en azul.
          if (data.column.index === 1) {
            const categoria = String(data.cell.raw ?? "");
            data.cell.styles.textColor =
              categoria === "Propietario" ? BRAND.amber : BRAND.primary;
          }
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    }

    // --- Sección: DETALLE DE EGRESOS OPERATIVOS DEL PERÍODO ---
    // Se excluyen las salidas de distribución de utilidad (Propietario y aportes al
    // Fondo de Reserva), que ya se muestran en su propia sección. La dirección se
    // lee del campo explícito `direccion` con fallback histórico derivado del tipo.
    const egresos = movimientos.filter(
      (m) => !esMovimientoEntrada(m) && !esSalidaDistribucionUtilidad(m),
    );

    if (egresos.length > 0) {
      if (y > doc.internal.pageSize.getHeight() - 50) {
        doc.addPage();
        y = margin;
      }

      y += 5;
      y = this.sectionTitle(doc, "DETALLE DE EGRESOS OPERATIVOS DEL PERÍODO", margin, y, pageW);

      const egresoRows: string[][] = egresos.map((m) => {
        const fecha = new Date(m.createdAt);
        return [
          fecha.toLocaleDateString("es-VE", { timeZone: "UTC" }),
          m.concepto,
          m.moneda,
          this.formatMoneda(m.moneda as Moneda, Number(m.monto)),
          "Operativo",
          m.usuario?.nombreCompleto || "—",
        ];
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [
          ["Fecha", "Concepto", "Moneda", "Monto", "Tipo", "Usuario"],
        ],
        body: egresoRows,
        theme: "striped",
        styles: { cellPadding: 1.5 },
        headStyles: {
          fillColor: BRAND.red,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 7.5,
        },
        bodyStyles: { fontSize: 7, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: {},
          1: {},
          2: { halign: "center" },
          3: { halign: "right" },
          4: { halign: "center" },
          5: {},
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    }

    // --- Sección de Deudas: agrupadas por persona normalizada y moneda ---
    // Puntos 2, 3 y 8: se normaliza el nombre, se agrupa por persona+moneda, se
    // separan las entradas que no son personas, y NUNCA se suman monedas distintas.
    if (deudas.length > 0) {
      if (y > doc.internal.pageSize.getHeight() - 50) {
        doc.addPage();
        y = margin;
      }

      const { filas, totalEntrantePorMoneda, totalSalientePorMoneda, personasUnicas, totalRegistros, otrosInternosPorMoneda } =
        agruparDeudas(deudas);

      y += 5;
      y = this.sectionTitle(doc, "DEUDAS DEL PERÍODO (POR PERSONA Y MONEDA)", margin, y, pageW);

      // Resumen: totales POR MONEDA (sin mezclar) + conteo real de personas.
      const deudaResumen: [string, string][] = [
        ["Registros de deuda considerados", `${totalRegistros}`],
        ["Personas/clientes únicos", `${personasUnicas}`],
      ];
      for (const moneda of MONEDAS_REPORTE) {
        const entrante = totalEntrantePorMoneda[moneda] ?? 0;
        const saliente = totalSalientePorMoneda[moneda] ?? 0;
        if (entrante === 0 && saliente === 0) continue;
        deudaResumen.push([
          `${moneda} — Le deben a la tienda`,
          this.formatMoneda(moneda, entrante),
        ]);
        deudaResumen.push([
          `${moneda} — La tienda debe`,
          this.formatMoneda(moneda, saliente),
        ]);
      }
      // Entradas internas (no personas) por moneda, en su propia categoría.
      for (const moneda of MONEDAS_REPORTE) {
        const monto = otrosInternosPorMoneda[moneda] ?? 0;
        if (monto > 0) {
          deudaResumen.push([
            `${moneda} — Internos (sueldos/comisiones)`,
            this.formatMoneda(moneda, monto),
          ]);
        }
      }
      y = this.keyValuePairs(doc, deudaResumen, margin, y);
      y += 3;

      // Tabla: una fila por persona/entrada y moneda (montos nunca suman monedas).
      const deudaRows: string[][] = [];
      for (const fila of filas) {
        for (const moneda of MONEDAS_REPORTE) {
          const monto = fila.montosPorMoneda[moneda] ?? 0;
          if (monto === 0) continue;
          deudaRows.push([
            fila.contraparte,
            fila.esPersona ? "Persona/Cliente" : "Interno",
            TIPO_DEUDA_LABEL[fila.tipo] || fila.tipo,
            moneda,
            this.formatMoneda(moneda, monto),
          ]);
        }
      }

      // Ordenar: primero ENTRANTE, luego SALIENTE; dentro de cada tipo por contraparte.
      deudaRows.sort((a, b) => {
        if (a[2] !== b[2]) return a[2] === "Le deben a la tienda" ? -1 : 1;
        return a[0].localeCompare(b[0]);
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Persona/Cliente", "Categoría", "Tipo", "Moneda", "Monto Total"]],
        body: deudaRows,
        theme: "striped",
        headStyles: {
          fillColor: BRAND.dark,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 8,
        },
        bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { fontStyle: "bold" },
          1: { halign: "center" },
          2: { halign: "center" },
          3: { halign: "center" },
          4: { halign: "right" },
        },
        didParseCell(data) {
          if (data.section === "body" && data.column.index === 2) {
            const val = data.cell.raw as string;
            if (val === "Le deben a la tienda") {
              data.cell.styles.textColor = [16, 185, 129]; // emerald
            } else {
              data.cell.styles.textColor = [245, 158, 11]; // amber
            }
          }
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
    }

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    // Conteo REAL: nº de personas (o registros si aún no se calculó el agrupado).
    const personasFooter = deudas.length > 0 ? agruparDeudas(deudas).personasUnicas : 0;
    const deudaInfo =
      deudas.length > 0 ? ` + ${personasFooter} persona(s) con deudas` : "";
    doc.text(
      `Reporte generado automáticamente por ${APP_NAME} — Período: ${reporte.desde} a ${reporte.hasta}${deudaInfo}.`,
      pageW / 2,
      footerY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(
      doc,
      `Reporte-Caja-Consolidado-${periodo.toLowerCase()}-${reporte.hasta}.pdf`,
    );
  }

  /**
   * Sección principal del reporte: responde de forma directa cuánto ganó o
   * perdió la tienda, cuánto se gastó y cuánto retiró Propietario en el período.
   * Todas las cifras en USD se obtienen con las tasas configuradas en el .env
   * (las mismas que usa el backend para convertir cada movimiento).
   */
  private renderResultadoPeriodoConsolidado(
    doc: jsPDF,
    reporte: ReporteConsolidado,
    margin: number,
    y: number,
    pageW: number,
  ): number {
    y = this.sectionTitle(doc, "RESULTADO DEL PERÍODO", margin, y, pageW);

    const thony = this.resumenPropietario(reporte);
    const fondo = this.resumenFondoReserva(reporte);
    const retirosFondo = this.resumenRetirosFondoReserva(reporte);

    const ingresosOperativos =
      reporte.totalIngresosOperativosUSD ?? reporte.totalIngresosUSD ?? 0;
    const egresosOperativos = reporte.totalEgresosOperativosUSD ?? 0;
    const ganancia = reporte.gananciaNetaNegocioUSD ?? 0;
    const saldoCaja = reporte.saldoNetoUSD ?? 0;
    const gano = ganancia >= 0;

    // Banner: la cifra que responde "¿cuánto ganó la tienda?".
    const bannerH = 21;
    doc.setFillColor(...(gano ? BRAND.emerald : BRAND.red));
    doc.roundedRect(margin, y, pageW - margin * 2, bannerH, 2.5, 2.5, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(
      gano ? "GANANCIA NETA DE LA TIENDA" : "PÉRDIDA NETA DE LA TIENDA",
      pageW / 2,
      y + 6.5,
      { align: "center" },
    );
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(
      `${gano ? "+" : "-"}$${formatMoney(Math.abs(ganancia), "USD")} USD`,
      pageW / 2,
      y + 15,
      { align: "center" },
    );
    y += bannerH + 4;

    // Detalle numérico: ingresos, pérdidas/gastos, retiros y caja.
    const filas: [string, string][] = [
      [
        "Ingresos operativos de la tienda",
        `$${formatMoney(ingresosOperativos, "USD")} USD`,
      ],
      [
        "Pérdidas y gastos operativos",
        `${egresosOperativos > 0 ? "-" : ""}$${formatMoney(egresosOperativos, "USD")} USD`,
      ],
      [
        gano ? "Ganancia neta de la tienda" : "Pérdida neta de la tienda",
        `${gano ? "+" : "-"}$${formatMoney(Math.abs(ganancia), "USD")} USD`,
      ],
      [
        "Propietario retiró",
        this.montoConDetalle(thony.totalUSD, thony.totalPorMonedaOriginal),
      ],
      [
        "Aportes al Fondo de Reserva",
        this.montoConDetalle(fondo.totalUSD, fondo.totalPorMonedaOriginal),
      ],
      [
        "Retiros del Fondo de Reserva (vuelven a la caja)",
        this.montoConDetalle(
          retirosFondo.totalUSD,
          retirosFondo.totalPorMonedaOriginal,
        ),
      ],
      [
        "Saldo neto de caja del período",
        `${saldoCaja < 0 ? "-" : "+"}$${formatMoney(Math.abs(saldoCaja), "USD")} USD`,
      ],
      ["Movimientos considerados", `${reporte.totalMovimientos}`],
    ];

    // Filas que deben resaltarse: ganancia/pérdida, Propietario y saldo de caja.
    const filasDestacadas = new Set([2, 3, 6]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      body: filas,
      theme: "grid",
      bodyStyles: { fontSize: 8.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { cellWidth: 96 },
        1: { halign: "right", fontStyle: "bold" },
      },
      didParseCell(data) {
        if (data.section !== "body") return;
        if (filasDestacadas.has(data.row.index)) {
          data.cell.styles.fontStyle = "bold";
        }
        if (data.column.index !== 1) return;
        const raw = String(data.cell.raw ?? "");
        if (data.row.index === 1 || raw.startsWith("-")) {
          data.cell.styles.textColor = BRAND.red;
        } else if (data.row.index === 2) {
          data.cell.styles.textColor = gano ? BRAND.emerald : BRAND.red;
        } else if (data.row.index === 3 || data.row.index === 4) {
          data.cell.styles.textColor = BRAND.amber;
        }
      },
    });
    y =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 3;

    doc.setFontSize(7.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(
      `Conversión a USD con las tasas del .env: ${this.tasasResumen(reporte)}.`,
      margin,
      y,
      { maxWidth: pageW - margin * 2 },
    );
    return y + 4;
  }

  /** Record<Moneda, number> en cero (4 monedas del reporte). */
  private cerosMoneda(): Record<Moneda, number> {
    return { USD: 0, USDT: 0, COP: 0, Bs: 0 };
  }

  /** Retiros del propietario (Propietario), con fallback si el backend es antiguo. */
  private resumenPropietario(reporte: ReporteConsolidado): DistribucionUtilidadDetalle {
    return (
      reporte.salidasPropietario?.thony ?? {
        totalUSD: reporte.totalPropietarioUSD ?? 0,
        totalPorMonedaOriginal: this.cerosMoneda(),
      }
    );
  }

  /** Aportes al Fondo de Reserva, con fallback si el backend es antiguo. */
  private resumenFondoReserva(
    reporte: ReporteConsolidado,
  ): DistribucionUtilidadDetalle {
    return (
      reporte.salidasPropietario?.fondoReserva ?? {
        totalUSD: reporte.totalFondoReservaAportesUSD ?? 0,
        totalPorMonedaOriginal: this.cerosMoneda(),
      }
    );
  }

  /** Retiros del Fondo de Reserva (vuelven a la caja), con fallback. */
  private resumenRetirosFondoReserva(
    reporte: ReporteConsolidado,
  ): RetiroFondoReservaDetalle {
    return (
      reporte.salidasPropietario?.fondoReservaRetiros ?? {
        totalUSD: reporte.totalFondoReservaRetirosUSD ?? 0,
        totalPorMonedaOriginal: this.cerosMoneda(),
        movimientos: [],
      }
    );
  }

  /**
   * Monto en USD con el desglose de monedas originales distintas de USD.
   * Ej.: "$10.00 USD (3,100 COP, 950 Bs)".
   */
  private montoConDetalle(
    totalUSD: number,
    totales: Record<Moneda, number> | undefined,
  ): string {
    const base = `$${formatMoney(totalUSD, "USD")} USD`;
    const partes: string[] = [];
    for (const moneda of MONEDAS_REPORTE) {
      if (moneda === "USD") continue;
      const monto = totales?.[moneda] ?? 0;
      if (monto !== 0) {
        partes.push(`${this.formatMoneda(moneda, monto)} ${moneda}`);
      }
    }
    return partes.length > 0 ? `${base} (${partes.join(", ")})` : base;
  }

  /** Resumen legible de las tasas configuradas en el .env. */
  private tasasResumen(reporte: ReporteConsolidado): string {
    const partes = (reporte.tasasUsadas ?? [])
      .filter((t) => t.moneda !== "USD" && t.tasaPorUSD !== 1)
      .map((t) => `${t.moneda} ${formatTasaCambio(t.tasaPorUSD)}`);
    return partes.length > 0 ? `${partes.join(" y ")} por USD` : "1:1";
  }

  /**
   * Formato ÚNICO del reporte (punto 7). Delega en `formatMoney` (coma miles,
   * punto decimal, sin puntos como separador de miles).
   */
  private formatMoneda(moneda: Moneda, monto: number): string {
    return formatMoney(monto, moneda);
  }

  /** Aviso de distribución de utilidad con fallback si el backend no lo envía. */
  private avisoDistribucion(reporte: {
    salidasPropietario?: { aviso?: string };
    totalSalidasPropietarioUSD?: number;
  }): string {
    const aviso = reporte.salidasPropietario?.aviso;
    if (aviso && aviso.trim()) return aviso;
    const total = formatMoney(reporte.totalSalidasPropietarioUSD ?? 0, "USD");
    return `Distribución de utilidad (Propietario / Fondo de Reserva): $${total} USD`;
  }

  /** Neto con signo explícito (columna de netos por moneda). */
  private formatNeto(moneda: Moneda, monto: number): string {
    return formatMoneySigned(monto, moneda);
  }

  /** Nota de tasas usadas al pie del reporte (valores fijos desde env). */
  private notaTasas(reporte: ReporteConsolidado): string {
    const partes = reporte.tasasUsadas
      .filter((t) => t.moneda !== "USD" && t.tasaPorUSD !== 1)
      .map((t) => `${t.moneda} ${formatTasaCambio(t.tasaPorUSD)}`);
    const detalle = partes.join(" y ");
    const hoy = new Date().toLocaleDateString("es-VE");
    return (
      `Conversiones con tasas fijas: ${detalle} por USD (al ${hoy}). ` +
      `Los montos históricos se convierten con estas mismas tasas.`
    );
  }

  /**
   * Clave de día (YYYY-MM-DD) en UTC, para alinear el detalle con el rango
   * consultado y con los totales diarios que calcula el backend.
   */
  private claveDia(createdAt: string | Date): string {
    return new Date(createdAt).toISOString().slice(0, 10);
  }

  /** Convierte una fecha YYYY-MM-DD a Date UTC (mediodía) sin desfase por zona. */
  private parseFechaDia(fecha: string): Date {
    const [year, month, day] = (fecha ?? "").split("-").map(Number);
    if (!year || !month || !day) {
      const fallback = new Date(fecha);
      return Number.isNaN(fallback.getTime())
        ? new Date(Date.UTC(1970, 0, 1, 12))
        : fallback;
    }
    return new Date(Date.UTC(year, month - 1, day, 12));
  }

  /** Etiqueta legible de una fecha YYYY-MM-DD sin desfase por zona horaria. */
  private formatearFechaDia(fecha: string): string {
    const date = this.parseFechaDia(fecha);
    return date.toLocaleDateString("es-VE", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
  }

  /**
   * Agrupa movimientos por mes (YYYY-MM) y luego por día (YYYY-MM-DD).
   * Retorna un Map<mesLabel, Map<diaLabel, MovimientoCaja[]>>.
   */
  private agruparMovimientosPorFecha(
    movimientos: MovimientoCaja[],
  ): Map<string, Map<string, MovimientoCaja[]>> {
    const meses = new Map<string, Map<string, MovimientoCaja[]>>();
    const mesesNombres = [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ];

    for (const m of movimientos) {
      const clave = this.claveDia(m.createdAt);
      const keyMes = clave.slice(0, 7);

      if (!meses.has(keyMes)) {
        meses.set(keyMes, new Map());
      }
      const dias = meses.get(keyMes)!;
      if (!dias.has(clave)) {
        dias.set(clave, []);
      }
      dias.get(clave)!.push(m);
    }

    // Convertir a estructura con labels legibles, ordenada cronológicamente
    const resultado = new Map<string, Map<string, MovimientoCaja[]>>();
    const clavesMes = Array.from(meses.keys()).sort();
    for (const km of clavesMes) {
      const dias = meses.get(km)!;
      const [year, month] = km.split("-").map(Number);
      const labelMes = `${mesesNombres[month - 1]} ${year}`;

      const diasOrdenados = new Map<string, MovimientoCaja[]>();
      for (const kd of Array.from(dias.keys()).sort()) {
        diasOrdenados.set(this.formatearFechaDia(kd), dias.get(kd)!);
      }
      resultado.set(labelMes, diasOrdenados);
    }

    return resultado;
  }

  /**
   * Imprime el bloque de totales de un día: saldo inicial, ingresos, egresos
   * y total del día para cada moneda. Devuelve la posición Y final.
   */
  private tablaTotalDia(
    doc: jsPDF,
    dia: DiaReporteCaja,
    margin: number,
    startY: number,
    pageW: number,
  ): number {
    let y = startY;

    // Salto de página si no hay espacio razonable para el bloque.
    if (y > doc.internal.pageSize.getHeight() - 45) {
      doc.addPage();
      y = margin;
    }

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...BRAND.emerald);
    doc.text(`RESUMEN DEL DÍA — ${this.formatearFechaDia(dia.fecha)}`, margin, y);
    y += 2;

    const body = MONEDAS.map((moneda) => [
      moneda,
      this.formatMoneda(moneda, dia.saldoInicio[moneda] ?? 0),
      this.formatMoneda(moneda, dia.ingresos[moneda] ?? 0),
      this.formatMoneda(moneda, dia.egresos[moneda] ?? 0),
      this.formatMoneda(moneda, dia.saldoCierre[moneda] ?? 0),
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [["Moneda", "Inicio del día", "+ Ingresos", "- Egresos", "Saldo cierre"]],
      body,
      theme: "grid",
      headStyles: {
        fillColor: BRAND.emerald,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 7.5,
      },
      bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 20 },
        1: { halign: "right" },
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right", fontStyle: "bold" },
      },
      didParseCell(data) {
        if (data.section === "body" && data.column.index === 4) {
          const raw = String(data.cell.raw ?? "");
          if (raw.startsWith("-")) data.cell.styles.textColor = [239, 68, 68];
        }
      },
    });

    return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY;
  }

  /**
   * Renderiza una tabla de movimientos y devuelve la posición Y final.
   */
  private tablaMovimientos(
    doc: jsPDF,
    movimientos: MovimientoCaja[],
    margin: number,
    startY: number,
    pageW: number,
  ): number {
    const movRows: string[][] = movimientos.map((m) => {
      const fecha = new Date(m.createdAt);
      const esEntrada = esMovimientoEntrada(m);
      const monto = Math.abs(Number(m.monto) || 0);
      return [
        fecha.toLocaleDateString("es-VE", { timeZone: "UTC" }) +
          " " +
          fecha.toLocaleTimeString("es-VE", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "UTC",
          }),
        esEntrada ? "Entrada" : "Salida",
        m.concepto,
        m.moneda,
        METODO_PAGO_LABEL[m.metodoPago as MetodoPago] || m.metodoPago,
        `${esEntrada ? "+" : "-"}${this.formatMoneda(m.moneda as Moneda, monto)}`,
        m.usuario?.nombreCompleto || "—",
      ];
    });

    autoTable(doc, {
      startY,
      margin: { left: margin, right: margin },
      head: [
        [
          "Fecha/Hora",
          "Tipo",
          "Concepto",
          "Moneda",
          "Método",
          "Monto",
          "Usuario",
        ],
      ],
      body: movRows,
      theme: "striped",
      headStyles: {
        fillColor: BRAND.dark,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 8,
      },
      bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { cellWidth: 32 },
        1: { cellWidth: 18 },
        4: { cellWidth: 22 },
        5: { halign: "right", cellWidth: 22 },
        6: { cellWidth: 30 },
      },
      didParseCell(data) {
        if (data.section === "body" && data.column.index === 5) {
          const val = data.cell.raw as string;
          if (val.startsWith("+")) {
            data.cell.styles.textColor = [16, 185, 129]; // emerald
          } else {
            data.cell.styles.textColor = [239, 68, 68]; // red
          }
        }
      },
    });

    return (
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY
    );
  }

  // ─────────────────────────────────────────────
  // PDF #3 — Reporte de Inventario
  // ─────────────────────────────────────────────
  generarReporteInventario(
    productos: Producto[],
    categorias: Categoria[],
  ): void {
    const doc = new jsPDF({
      unit: "mm",
      format: "letter",
      orientation: "landscape",
    });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(
      "Reporte General de Inventario y Existencias",
      pageW / 2,
      y + 7.5,
      { align: "center" },
    );
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Fecha de generación: ${new Date().toLocaleDateString("es-VE", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
      pageW / 2,
      y + 13,
      { align: "center" },
    );
    y += 24;

    // --- Resumen general ---
    y = this.sectionTitle(doc, "RESUMEN GENERAL", margin, y, pageW);
    const totalProductos = productos.length;
    const stockFisico = productos.reduce((acc, p) => acc + p.stockActual, 0);
    const valorInventario = productos.reduce(
      (acc, p) => acc + Number(p.precioCosto) * p.stockActual,
      0,
    );

    const summaryRows: [string, string][] = [
      ["Total de productos registrados", `${totalProductos}`],
      ["Stock físico acumulado", `${stockFisico} unidades`],
      [
        "Valoración estimada del inventario",
        `$${valorInventario.toFixed(2)} (a precio de costo)`,
      ],
    ];
    y = this.keyValuePairs(doc, summaryRows, margin, y);
    y += 5;

    // --- Tabla de Productos ---
    y = this.sectionTitle(doc, "LISTA DE PRODUCTOS", margin, y, pageW);

    const catMap = new Map<number, string>(
      categorias.map((c) => [c.id, c.nombre]),
    );
    const productoRows: string[][] = productos.map((p) => [
      p.codigoBarras || "—",
      p.nombre,
      catMap.get(p.categoriaId ?? 0) || "—",
      `${p.stockActual}`,
      `$${Number(p.precioVenta).toFixed(2)}`,
      p.stockActual <= p.stockMinimo ? "Stock Bajo" : "Ok",
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [
        [
          "Código / SKU",
          "Producto",
          "Categoría",
          "Stock",
          "Precio Venta",
          "Estado",
        ],
      ],
      body: productoRows,
      theme: "striped",
      headStyles: {
        fillColor: BRAND.dark,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 8,
      },
      bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { cellWidth: 30, fontStyle: "bold" },
        1: { cellWidth: 70 },
        2: { cellWidth: 35 },
        3: { halign: "center", cellWidth: 18 },
        4: { halign: "right", cellWidth: 28 },
        5: { halign: "center", cellWidth: 22 },
      },
      didParseCell(data) {
        if (data.section === "body" && data.column.index === 5) {
          const val = (data.cell.raw as string).toLowerCase();
          if (val.includes("bajo")) {
            data.cell.styles.textColor = [245, 158, 11]; // amber
            data.cell.styles.fontStyle = "bold";
          } else {
            data.cell.styles.textColor = [16, 185, 129]; // emerald
          }
        }
      },
    });

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(
      `Reporte generado automáticamente por ${APP_NAME} — ${totalProductos} producto(s) registrado(s).`,
      pageW / 2,
      footerY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(doc, `Inventario-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  // ─────────────────────────────────────────────
  // PDF #4 — Historial de Ventas
  // ─────────────────────────────────────────────
  generarHistorialVentas(ventas: Venta[]): void {
    const doc = new jsPDF({
      unit: "mm",
      format: "letter",
      orientation: "landscape",
    });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("Historial de Ventas", pageW / 2, y + 7.5, { align: "center" });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Emitido: ${new Date().toLocaleString("es-VE", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
      pageW / 2,
      y + 13,
      { align: "center" },
    );
    y += 24;

    // --- Resumen general ---
    y = this.sectionTitle(doc, "RESUMEN GENERAL", margin, y, pageW);
    const totalVentas = ventas.length;
    const totalFacturado = ventas.reduce((acc, v) => acc + Number(v.total), 0);
    const summaryRows: [string, string][] = [
      ["Total de ventas", `${totalVentas}`],
      ["Total facturado", `$${totalFacturado.toFixed(2)}`],
    ];
    y = this.keyValuePairs(doc, summaryRows, margin, y);
    y += 5;

    // --- Tabla de ventas ---
    y = this.sectionTitle(doc, "DETALLE DE VENTAS", margin, y, pageW);

    const ventaRows: string[][] = ventas.map((v) => {
      const fecha = new Date(v.createdAt);
      const cliente =
        v.clienteNombre && v.clienteNombre !== "Cliente General"
          ? v.clienteNombre
          : "Público";
      const cedula = v.clienteCedula || "—";
      const telf = v.clienteTelefono || "—";
      const usuario = v.usuario?.nombreCompleto || v.usuario?.username || "—";
      const metodo =
        METODO_PAGO_LABEL[v.metodoPago as MetodoPago] || v.metodoPago;
      return [
        v.numeroTicket,
        fecha.toLocaleDateString("es-VE") +
          " " +
          fecha.toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" }),
        cliente,
        cedula,
        telf,
        v.moneda,
        metodo,
        usuario,
        `$${Number(v.total).toFixed(2)}`,
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [
        [
          "Ticket",
          "Fecha/Hora",
          "Cliente",
          "Cédula",
          "Teléfono",
          "Moneda",
          "Método",
          "Cajero",
          "Total",
        ],
      ],
      body: ventaRows,
      theme: "striped",
      headStyles: {
        fillColor: BRAND.dark,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 8,
      },
      bodyStyles: { fontSize: 7.5, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { cellWidth: 30, fontStyle: "bold" },
        1: { cellWidth: 34 },
        2: { cellWidth: 42 },
        3: { cellWidth: 24 },
        4: { cellWidth: 28 },
        5: { cellWidth: 16 },
        6: { cellWidth: 24 },
        7: { cellWidth: 34 },
        8: { halign: "right", cellWidth: 24, fontStyle: "bold" },
      },
    });

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(
      `Reporte generado automáticamente por ${APP_NAME} — ${totalVentas} venta(s) registrada(s).`,
      pageW / 2,
      footerY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(doc, `Historial-Ventas-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  // ─────────────────────────────────────────────
  // PDF #5 — Factura Individual de Venta (NUEVO)
  // ─────────────────────────────────────────────
  /**
   * Genera una factura PDF profesional para una venta individual (venta al detal).
   * Incluye: datos de la tienda, cliente, detalle de productos, totales, método de pago.
   */
  generarFacturaVenta(venta: Venta): void {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;
    let y = margin;

    // --- Helpers locales ---
    const fmtMoneda = (moneda: Moneda, monto: number): string => {
      const simbolos: Record<Moneda, string> = { USD: "$", COP: "$", Bs: "Bs", USDT: "USDT" };
      const pref = simbolos[moneda] ?? moneda;
      if (moneda === "COP" || moneda === "Bs") {
        return `${pref} ${new Intl.NumberFormat("es-CO", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(monto)}`;
      }
      return `${pref} ${new Intl.NumberFormat("es-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(monto)}`;
    };

    const fmtFecha = (iso: string): string => {
      return new Date(iso).toLocaleDateString("es-VE", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    };

    // ======================= HEADER =======================
    // Banda superior con color de marca
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 22, 3, 3, "F");

    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text(APP_NAME, pageW / 2, y + 8, { align: "center" });

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text("FACTURA DE VENTA AL DETAL", pageW / 2, y + 14, { align: "center" });

    doc.setFontSize(7);
    doc.text(`Ticket: ${venta.numeroTicket}`, pageW / 2, y + 19, { align: "center" });
    y += 28;

    // ======================= INFO TIENDA & FECHA =======================
    doc.setTextColor(...BRAND.dark);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");

    // Info tienda (izquierda)
    const tiendaX = margin;
    doc.setFont("helvetica", "bold");
    doc.text("TALLER TECNOLÓGICO", tiendaX, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text("Rif: RIF-00000000-0", tiendaX, y + 4);
    doc.text("Dirección: Direccion de la tienda", tiendaX, y + 8);
    doc.text("Tel: 000-0000000", tiendaX, y + 12);

    // Fecha y cajero (derecha)
    const rightX = pageW - margin;
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("Fecha:", rightX, y, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.text(fmtFecha(venta.createdAt), rightX, y + 4, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text("Cajero:", rightX, y + 8, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.text(venta.usuario?.nombreCompleto || venta.usuario?.username || "—", rightX, y + 12, { align: "right" });

    y += 20;

    // Línea separadora
    doc.setDrawColor(...BRAND.muted);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    // ======================= DATOS DEL CLIENTE =======================
    y = this.sectionTitle(doc, "DATOS DEL CLIENTE", margin, y, pageW);

    const clienteRows: [string, string][] = [
      ["Nombre / Razón Social", venta.clienteNombre || "Cliente General"],
      ["Cédula / RIF", venta.clienteCedula || "—"],
      ["Teléfono", venta.clienteTelefono || "—"],
    ];
    y = this.keyValuePairs(doc, clienteRows, margin, y);
    y += 3;

    // ======================= DETALLE DE PRODUCTOS =======================
    y = this.sectionTitle(doc, "DETALLE DE PRODUCTOS", margin, y, pageW);

    // Preparar filas de la tabla
    const detalleRows: string[][] = (venta.detalles ?? []).map((d, idx) => [
      String(idx + 1),
      d.producto?.nombre || "Producto",
      String(d.cantidad),
      fmtMoneda(venta.moneda, d.precioUnitario),
      fmtMoneda(venta.moneda, d.subtotal),
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [["#", "Producto", "Cant.", "P. Unit.", "Subtotal"]],
      body: detalleRows,
      theme: "grid",
      headStyles: {
        fillColor: BRAND.primary,
        textColor: BRAND.white,
        fontStyle: "bold",
        fontSize: 8.5,
      },
      bodyStyles: { fontSize: 8, textColor: BRAND.dark },
      alternateRowStyles: { fillColor: BRAND.lightGray },
      columnStyles: {
        0: { halign: "center", cellWidth: 10 },
        1: { cellWidth: 85 },
        2: { halign: "center", cellWidth: 16 },
        3: { halign: "right", cellWidth: 28 },
        4: { halign: "right", cellWidth: 28, fontStyle: "bold" },
      },
      didParseCell(data) {
        if (data.section === "body" && data.column.index === 4) {
          data.cell.styles.textColor = BRAND.dark;
        }
      },
    });

    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

    // ======================= TOTALES =======================
    // Caja de totales a la derecha
    const boxW = 80;
    const boxX = pageW - margin - boxW;
    const boxY = y;

    doc.setFillColor(...BRAND.lightGray);
    doc.roundedRect(boxX, boxY, boxW, 30, 2, 2, "F");
    doc.setDrawColor(...BRAND.primary);
    doc.setLineWidth(0.3);
    doc.roundedRect(boxX, boxY, boxW, 30, 2, 2, "S");

    let ty = boxY + 6;
    const labelX = boxX + 4;
    const valueX = boxX + boxW - 4;

    doc.setFontSize(8.5);
    doc.setTextColor(...BRAND.dark);

    // Subtotal
    doc.setFont("helvetica", "normal");
    doc.text("Subtotal:", labelX, ty);
    doc.setFont("helvetica", "bold");
    doc.text(fmtMoneda(venta.moneda, venta.subtotal), valueX, ty, { align: "right" });
    ty += 6;

    // Descuento
    if (Number(venta.descuento) > 0) {
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...BRAND.amber);
      doc.text("Descuento:", labelX, ty);
      doc.setFont("helvetica", "bold");
      doc.text(`-${fmtMoneda(venta.moneda, venta.descuento)}`, valueX, ty, { align: "right" });
      ty += 6;
    }

    // Línea separadora
    doc.setDrawColor(...BRAND.muted);
    doc.setLineWidth(0.3);
    doc.line(boxX + 4, ty, boxX + boxW - 4, ty);
    ty += 3;

    // Total
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...BRAND.emerald);
    doc.text("TOTAL:", labelX, ty);
    doc.text(fmtMoneda(venta.moneda, venta.total), valueX, ty, { align: "right" });

    y = boxY + 36;

    // ======================= MÉTODO DE PAGO =======================
    y += 3;
    y = this.sectionTitle(doc, "FORMA DE PAGO", margin, y, pageW);

    const metodoLabel = METODO_PAGO_LABEL[venta.metodoPago as MetodoPago] || venta.metodoPago;
    const pagoRows: [string, string][] = [
      ["Método", metodoLabel],
      ["Moneda", venta.moneda],
    ];
    y = this.keyValuePairs(doc, pagoRows, margin, y);
    y += 3;

    // ======================= PIE DE PÁGINA =======================
    const footerY = pageH - 14;
    doc.setDrawColor(...BRAND.muted);
    doc.setLineWidth(0.3);
    doc.line(margin, footerY - 4, pageW - margin, footerY - 4);

    doc.setFontSize(6.5);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);

    const lineasPie = [
      "Gracias por su compra. Conserve esta factura para cualquier reclamo o garantía.",
      "Productos con garantía del fabricante según términos y condiciones.",
      "*** ESTE DOCUMENTO NO TIENE VALOR FISCAL ***",
      `Documento generado automáticamente por ${APP_NAME} — ${fmtFecha(new Date().toISOString())}`,
    ];

    lineasPie.forEach((linea, idx) => {
      doc.text(linea, pageW / 2, footerY + idx * 3.5, { align: "center", maxWidth: pageW - margin * 2 });
    });

    // Nombre del archivo: Factura-<Ticket>.pdf
    this.descargarPdf(doc, `Factura-${venta.numeroTicket}.pdf`);
  }

  // ─── Helpers ──────────────────────────────────
  /**
   * Descarga un jsPDF como archivo.
   * Usa múltiples estrategias porque doc.save() y blob URLs fallan
   * silenciosamente en producciones Angular optimizadas (Vercel, etc.).
   */
  private descargarPdf(doc: jsPDF, nombreArchivo: string): void {
    // 1) Intento con Blob + ObjectURL (rápido y limpio)
    try {
      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    } catch (_) {
      /* continúa al siguiente método */
    }

    // 2) Fallback: data-uristring (no depende de blob:)
    try {
      const dataUri: string = doc.output("datauristring");
      const a = document.createElement("a");
      a.href = dataUri;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    } catch (_) {
      /* continúa */
    }

    // 3) Último recurso: abrir en nueva pestaña
    try {
      const dataUri: string = doc.output("datauristring");
      window.open(dataUri, "_blank");
    } catch (_) {
      // silencioso — nada más que hacer
    }
  }

  private sectionTitle(
    doc: jsPDF,
    title: string,
    x: number,
    y: number,
    pageW: number,
  ): number {
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(x, y, pageW - x * 2, 7, 1, 1, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(title, x + 3, y + 5);
    return y + 11;
  }

  private keyValuePairs(
    doc: jsPDF,
    rows: [string, string][],
    x: number,
    y: number,
  ): number {
    doc.setFontSize(8.5);
    const pageW = doc.internal.pageSize.getWidth();
    for (const [label, value] of rows) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...BRAND.dark);
      doc.text(`${label}:`, x + 2, y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...BRAND.muted);
      // Normaliza el valor a string (el backend puede mandar números para cédula/teléfono).
      const texto = value == null ? "—" : String(value);
      // Deja espacio suficiente para etiquetas largas (p. ej. "USD — Internos…").
      const valorX = x + 80;
      doc.text(texto, valorX, y, {
        maxWidth: pageW - valorX - x - 2,
      });
      y += 5;
    }
    return y;
  }

  /**
   * Renderiza la sección de "Ganancias Totales" en el reporte de caja.
   * Calcula el total en USD usando los totales convertidos del backend,
   * e identifica las salidas de distribución de utilidad (Propietario / Fondo de Reserva).
   */
  private renderGananciasTotales(
    doc: jsPDF,
    reporte: ReportePorFecha,
    movimientos: MovimientoCaja[],
    margin: number,
    y: number,
    pageW: number,
  ): number {
    const salidasPropietarioMovimientos = movimientos.filter((m) =>
      esSalidaDistribucionUtilidad(m),
    );

    // Días inclusivos del período con fechas UTC (sin desfase de zona horaria).
    const desdeDate = this.parseFechaDia(reporte.desde);
    const hastaDate = this.parseFechaDia(reporte.hasta);
    const diffDays = Math.max(
      1,
      Math.round(
        (hastaDate.getTime() - desdeDate.getTime()) / (1000 * 60 * 60 * 24),
      ) + 1,
    );

    // --- Sección Ganancias Totales ---
    y = this.sectionTitle(doc, "GANANCIAS TOTALES DEL PERÍODO", margin, y, pageW);

    // Fila principal: ganancia total
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...BRAND.emerald);
    const gananciaLabel = `Se ganaron ${reporte.gananciaNetaNegocioUSD.toFixed(2)} USD en el transcurso de ${diffDays} día${diffDays !== 1 ? "s" : ""}`;
    doc.text(gananciaLabel, margin + 2, y);
    y += 7;

    if (reporte.totalSalidasPropietarioUSD > 0) {
      doc.setFontSize(9);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(...BRAND.amber);
      doc.text(this.avisoDistribucion(reporte), margin + 2, y, {
        maxWidth: pageW - margin * 2 - 4,
      });
      y += 7;
    }

    const desgloseRows: [string, string][] = [
      ["Ingresos totales (USD)", `${reporte.totalIngresosUSD.toFixed(2)}`],
      ["Egresos de caja (USD)", `${reporte.totalEgresosUSD.toFixed(2)}`],
      ["Egresos operativos (USD)", `${reporte.totalEgresosOperativosUSD.toFixed(2)}`],
      ["Ganancia neta del negocio (USD)", `${reporte.gananciaNetaNegocioUSD.toFixed(2)}`],
    ];

    if (reporte.totalSalidasPropietarioUSD > 0) {
      desgloseRows.splice(3, 0, ["Distribución utilidad (USD)", reporte.totalSalidasPropietarioUSD.toFixed(2)]);
    }

    y = this.keyValuePairs(doc, desgloseRows, margin, y);

    // Si hay distribución de utilidad, mostrar detalle de cada movimiento
    if (salidasPropietarioMovimientos.length > 0) {
      y += 2;
      doc.setFontSize(8.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...BRAND.dark);
      doc.text("Detalle de distribución de utilidad (Propietario / Fondo de Reserva):", margin + 2, y);
      y += 5;

      const thonyRows: string[][] = salidasPropietarioMovimientos.map((m) => {
        const fecha = new Date(m.createdAt);
        return [
          fecha.toLocaleDateString("es-VE", { timeZone: "UTC" }),
          m.concepto,
          m.moneda,
          this.formatMoneda(m.moneda as Moneda, Number(m.monto)),
        ];
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Fecha", "Concepto", "Moneda", "Monto"]],
        body: thonyRows,
        theme: "striped",
        headStyles: {
          fillColor: BRAND.amber,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 7.5,
        },
        bodyStyles: { fontSize: 7, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { cellWidth: 28 },
          1: { cellWidth: 70 },
          2: { cellWidth: 18, halign: "center" },
          3: { cellWidth: 22, halign: "right" },
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
    }

    return y;
  }

  // ─────────────────────────────────────────────
  // PDF #6 — Reporte de Flujo de Clientes
  // ─────────────────────────────────────────────
  /**
   * Genera el reporte PDF de flujo de clientes (personas que entran al local).
   * Incluye: resumen general, tabla de registros, y resumen por día.
   * Soporta períodos: SEMANAL, MENSUAL, COMPLETO.
   */
  generarReporteFlujo(
    reporte: ReporteFlujo,
    periodo: 'SEMANAL' | 'MENSUAL' | 'COMPLETO',
    desde: string,
    hasta: string,
  ): void {
    const doc = new jsPDF({ unit: "mm", format: "letter" });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 14;
    let y = margin;

    const periodoLabel =
      periodo === "COMPLETO"
        ? "Completo"
        : periodo.charAt(0) + periodo.slice(1).toLowerCase();
    const rangoFechas = `${desde} al ${hasta}`;

    // --- Header ---
    doc.setFillColor(...BRAND.primary);
    doc.roundedRect(margin, y, pageW - margin * 2, 18, 3, 3, "F");
    doc.setTextColor(...BRAND.white);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("Reporte de Flujo de Clientes", pageW / 2, y + 7.5, {
      align: "center",
    });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Período: ${periodoLabel}  |  ${rangoFechas}  |  Emisión: ${new Date().toLocaleDateString("es-VE")}`,
      pageW / 2,
      y + 13,
      { align: "center" },
    );
    y += 24;

    // --- KPIs Resumen ---
    y = this.sectionTitle(doc, "RESUMEN GENERAL", margin, y, pageW);
    const kpiRows: [string, string][] = [
      ["Total de visitas", `${reporte.totalVisitas}`],
      ["Clientes que compraron", `${reporte.totalCompras}`],
      ["Clientes que NO compraron", `${reporte.totalNoCompras}`],
      ["Tasa de conversión", `${reporte.tasaConversion.toFixed(2)}%`],
    ];
    y = this.keyValuePairs(doc, kpiRows, margin, y);
    y += 5;

    // --- Resumen por día ---
    const diasKeys = Object.keys(reporte.resumenPorDia).sort();
    if (diasKeys.length > 0) {
      y = this.sectionTitle(doc, "RESUMEN POR DÍA", margin, y, pageW);
      
      const diaRows: string[][] = diasKeys.map((dia) => {
        const d = reporte.resumenPorDia[dia];
        return [
          dia,
          `${d.visitas}`,
          `${d.compras}`,
          `${d.noCompras}`,
          `${d.tasa.toFixed(2)}%`,
        ];
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Día", "Visitas", "Compras", "No Compras", "Tasa Conversión"]],
        body: diaRows,
        theme: "grid",
        headStyles: {
          fillColor: BRAND.primary,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 8.5,
        },
        bodyStyles: { fontSize: 8, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { fontStyle: "bold", cellWidth: 40 },
          1: { halign: "center", cellWidth: 20 },
          2: { halign: "center", cellWidth: 20 },
          3: { halign: "center", cellWidth: 25 },
          4: { halign: "center", cellWidth: 30, fontStyle: "bold" },
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    }

    // --- Detalle de Registros ---
    if (reporte.registros.length > 0) {
      // Verificar si cabe en la página, si no, nueva página
      if (y > doc.internal.pageSize.getHeight() - 60) {
        doc.addPage();
        y = margin;
      }

      y = this.sectionTitle(doc, "DETALLE DE REGISTROS", margin, y, pageW);

      const registrosRows: string[][] = reporte.registros.map((r) => [
        r.fecha || new Date(r.createdAt).toLocaleDateString("es-VE"),
        r.hora || new Date(r.createdAt).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit", hour12: false }),
        r.consulta.length > 60 ? r.consulta.substring(0, 60) + "..." : r.consulta,
        r.compro ? "Sí" : "No",
        r.usuario?.nombreCompleto || r.usuario?.username || "—",
      ]);

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Fecha", "Hora", "Consulta", "¿Compró?", "Registrado por"]],
        body: registrosRows,
        theme: "striped",
        headStyles: {
          fillColor: BRAND.dark,
          textColor: BRAND.white,
          fontStyle: "bold",
          fontSize: 7.5,
        },
        bodyStyles: { fontSize: 7, textColor: BRAND.dark },
        alternateRowStyles: { fillColor: BRAND.lightGray },
        columnStyles: {
          0: { cellWidth: 28 },
          1: { cellWidth: 22, halign: "center" },
          2: { cellWidth: 75 },
          3: { cellWidth: 20, halign: "center" },
          4: { cellWidth: 35 },
        },
        didParseCell(data) {
          if (data.section === "body" && data.column.index === 3) {
            const val = (data.cell.raw as string).toLowerCase();
            if (val === "sí") {
              data.cell.styles.textColor = BRAND.emerald;
              data.cell.styles.fontStyle = "bold";
            } else {
              data.cell.styles.textColor = BRAND.red;
            }
          }
        },
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
    }

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...BRAND.muted);
    doc.text(
      `Reporte generado automáticamente por ${APP_NAME} — ${reporte.totalVisitas} visita(s) registrada(s) | Período: ${desde} a ${hasta}.`,
      pageW / 2,
      footerY,
      { align: "center", maxWidth: pageW - margin * 2 },
    );

    this.descargarPdf(
      doc,
      `Reporte-Flujo-Clientes-${periodo.toLowerCase()}-${hasta}.pdf`,
    );
  }
}
