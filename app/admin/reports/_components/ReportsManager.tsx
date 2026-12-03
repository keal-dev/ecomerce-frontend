'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  TbChartBar,
  TbDownload,
  TbPrinter,
  TbRefresh,
  TbCalendar,
  TbShoppingBag,
  TbCash,
  TbPackage,
  TbTruckDelivery,
  TbAlertTriangle,
  TbReceipt,
  TbTrendingUp,
  TbBuildingStore,
  TbWorld,
  TbLoader2,
} from 'react-icons/tb';
import { useCompanyStore } from '@/stores/company.store';
import { getOrders } from '@/services/order.service';
import { getCashSessionHistory } from '@/services/cash-register.service';
import { getProducts } from '@/services/product.service';
import { getPurchases } from '@/services/purchase.service';
import { Order } from '@/types/order.types';
import { CashSession } from '@/types/cash-register.types';
import { Product } from '@/types/product.types';
import { Purchase } from '@/types/purchase.types';

type ReportTab = 'sales' | 'cash' | 'products' | 'inventory';
type DatePreset = 'today' | '7d' | '30d' | 'month' | 'all';
type ChannelFilter = 'all' | 'online' | 'pos';

function toInputDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPresetRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const today = toInputDate(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: toInputDate(start), to: today };
  }
  if (preset === '30d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    return { from: toInputDate(start), to: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toInputDate(start), to: today };
  }
  return { from: '', to: '' };
}

function isPosOrder(order: Order): boolean {
  return (
    (order.orderNumber || '').toUpperCase().startsWith('POS-') ||
    (order.paymentMethod || '').toUpperCase().includes('POS')
  );
}

function isWithinDateRange(isoDate: string, from: string, to: string): boolean {
  if (!from && !to) return true;
  const dateObj = new Date(isoDate);
  if (Number.isNaN(dateObj.getTime())) return false;
  const localDay = toInputDate(dateObj);
  if (from && localDay < from) return false;
  if (to && localDay > to) return false;
  return true;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ReportsManager() {
  const { company } = useCompanyStore();
  const symbol = company?.currencySymbol || 'S/';

  const [activeTab, setActiveTab] = useState<ReportTab>('sales');
  const [preset, setPreset] = useState<DatePreset>('30d');
  const initialRange = useMemo(() => getPresetRange('30d'), []);
  const [dateFrom, setDateFrom] = useState(initialRange.from);
  const [dateTo, setDateTo] = useState(initialRange.to);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');

  const [orders, setOrders] = useState<Order[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ordersRes, cashRes, productsRes, purchasesRes] = await Promise.all([
        getOrders().catch(() => []),
        getCashSessionHistory().catch(() => []),
        getProducts().catch(() => []),
        getPurchases().catch(() => []),
      ]);
      setOrders(ordersRes);
      setCashSessions(cashRes);
      setProducts(productsRes);
      setPurchases(purchasesRes);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const handleSelectPreset = (nextPreset: DatePreset) => {
    setPreset(nextPreset);
    const range = getPresetRange(nextPreset);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  // --- 1. VENTAS FILTRADAS (pagadas y no canceladas) ---
  const paidOrdersInRange = useMemo(() => {
    return orders.filter((o) => {
      if (o.paymentStatus !== 'paid' || o.orderStatus === 'cancelled') return false;
      if (!isWithinDateRange(o.createdAt, dateFrom, dateTo)) return false;
      if (channelFilter === 'pos' && !isPosOrder(o)) return false;
      if (channelFilter === 'online' && isPosOrder(o)) return false;
      return true;
    });
  }, [orders, dateFrom, dateTo, channelFilter]);

  const salesStats = useMemo(() => {
    let totalRevenue = 0;
    let onlineRevenue = 0;
    let onlineCount = 0;
    let posRevenue = 0;
    let posCount = 0;
    let boletasCount = 0;
    let facturasCount = 0;
    const byPaymentMethod = new Map<string, { amount: number; count: number }>();

    for (const o of paidOrdersInRange) {
      const amount = Number(o.total) || 0;
      totalRevenue += amount;

      if (isPosOrder(o)) {
        posRevenue += amount;
        posCount += 1;
      } else {
        onlineRevenue += amount;
        onlineCount += 1;
      }

      if (o.invoicePdfUrl) {
        if ((o.invoiceType || '').toLowerCase() === 'factura') facturasCount += 1;
        else boletasCount += 1;
      }

      const method = (o.paymentMethod || 'Otros').trim();
      const prev = byPaymentMethod.get(method) || { amount: 0, count: 0 };
      byPaymentMethod.set(method, { amount: prev.amount + amount, count: prev.count + 1 });
    }

    const avgTicket = paidOrdersInRange.length > 0 ? totalRevenue / paidOrdersInRange.length : 0;
    const paymentBreakdown = Array.from(byPaymentMethod.entries())
      .map(([method, data]) => ({
        method,
        amount: data.amount,
        count: data.count,
        pct: totalRevenue > 0 ? (data.amount / totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalRevenue,
      totalOrders: paidOrdersInRange.length,
      onlineRevenue,
      onlineCount,
      posRevenue,
      posCount,
      avgTicket,
      boletasCount,
      facturasCount,
      paymentBreakdown,
    };
  }, [paidOrdersInRange]);

  // --- 2. CIERRES DE CAJA FILTRADOS ---
  const filteredCashSessions = useMemo(() => {
    return cashSessions.filter((s) => isWithinDateRange(s.openedAt, dateFrom, dateTo));
  }, [cashSessions, dateFrom, dateTo]);

  const cashStats = useMemo(() => {
    let totalExpected = 0;
    let totalActual = 0;
    let totalDiff = 0;
    let closedCount = 0;

    for (const s of filteredCashSessions) {
      const exp = Number(s.expectedAmount ?? s.initialAmount ?? 0);
      totalExpected += exp;
      if (s.status === 'closed') {
        closedCount += 1;
        totalActual += Number(s.actualAmount ?? 0);
        totalDiff += Number(s.difference ?? 0);
      }
    }

    return {
      totalSessions: filteredCashSessions.length,
      closedCount,
      totalExpected,
      totalActual,
      totalDiff,
    };
  }, [filteredCashSessions]);

  // --- 3. TOP PRODUCTOS VENDIDOS ---
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      { key: string; title: string; sku: string; qty: number; revenue: number }
    >();

    for (const o of paidOrdersInRange) {
      for (const item of o.items || []) {
        const key = item.productId || item.productTitle;
        const existing = map.get(key) || {
          key,
          title: item.productTitle,
          sku: item.productSku || '—',
          qty: 0,
          revenue: 0,
        };
        existing.qty += Number(item.quantity) || 0;
        existing.revenue += Number(item.subtotal) || 0;
        map.set(key, existing);
      }
    }

    const list = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
    const totalRev = list.reduce((acc, it) => acc + it.revenue, 0);
    return list.map((it) => ({
      ...it,
      pct: totalRev > 0 ? (it.revenue / totalRev) * 100 : 0,
    }));
  }, [paidOrdersInRange]);

  // --- 4. INVENTARIO Y COMPRAS ---
  const filteredPurchases = useMemo(() => {
    return purchases.filter((p) => isWithinDateRange(p.createdAt, dateFrom, dateTo));
  }, [purchases, dateFrom, dateTo]);

  const inventoryStats = useMemo(() => {
    const activeProducts = products.filter((p) => p.isActive !== false);
    const totalUnits = activeProducts.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    const totalValuation = activeProducts.reduce(
      (acc, p) => acc + (Number(p.stock) || 0) * (Number(p.price) || 0),
      0,
    );
    const lowStock = activeProducts
      .filter((p) => (Number(p.stock) || 0) <= 5)
      .sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0));
    const totalPurchasesAmount = filteredPurchases.reduce(
      (acc, p) => acc + (Number(p.totalAmount) || 0),
      0,
    );

    return {
      activeCount: activeProducts.length,
      totalUnits,
      totalValuation,
      lowStock,
      totalPurchasesAmount,
      purchasesCount: filteredPurchases.length,
    };
  }, [products, filteredPurchases]);

  // --- EXPORTAR CSV SEGÚN PESTAÑA ACTIVA ---
  const handleExportCsv = () => {
    const suffix = dateFrom && dateTo ? `${dateFrom}_a_${dateTo}` : 'historico';

    if (activeTab === 'sales') {
      downloadCsvFile(
        `reporte-ventas-${suffix}.csv`,
        ['Fecha', 'N° Pedido', 'Canal', 'Cliente', 'Documento', 'Método de Pago', 'Comprobante SUNAT', 'Subtotal', 'Envío', 'Total'],
        paidOrdersInRange.map((o) => [
          new Date(o.createdAt).toLocaleString('es-PE'),
          o.orderNumber,
          isPosOrder(o) ? 'POS Mostrador' : 'Tienda Online',
          o.customerName,
          `${o.docType || 'DNI'} ${o.docNumber}`,
          o.paymentMethod,
          o.invoiceSeries && o.invoiceNumber ? `${o.invoiceSeries}-${o.invoiceNumber}` : 'Sin emitir',
          Number(o.subtotal).toFixed(2),
          Number(o.shippingCost).toFixed(2),
          Number(o.total).toFixed(2),
        ]),
      );
      return;
    }

    if (activeTab === 'cash') {
      downloadCsvFile(
        `reporte-cierres-caja-${suffix}.csv`,
        ['Apertura', 'Cierre', 'Estado', 'Fondo Inicial', 'Esperado', 'Contado', 'Diferencia', 'Notas'],
        filteredCashSessions.map((s) => [
          new Date(s.openedAt).toLocaleString('es-PE'),
          s.closedAt ? new Date(s.closedAt).toLocaleString('es-PE') : 'En curso',
          s.status === 'open' ? 'Abierta' : 'Cerrada',
          Number(s.initialAmount || 0).toFixed(2),
          Number(s.expectedAmount ?? s.initialAmount ?? 0).toFixed(2),
          s.actualAmount !== null && s.actualAmount !== undefined ? Number(s.actualAmount).toFixed(2) : '',
          s.difference !== null && s.difference !== undefined ? Number(s.difference).toFixed(2) : '',
          s.notes || '',
        ]),
      );
      return;
    }

    if (activeTab === 'products') {
      downloadCsvFile(
        `reporte-top-productos-${suffix}.csv`,
        ['Puesto', 'Producto', 'SKU', 'Unidades Vendidas', 'Ingresos', '% del Total'],
        topProducts.map((p, idx) => [
          idx + 1,
          p.title,
          p.sku,
          p.qty,
          p.revenue.toFixed(2),
          `${p.pct.toFixed(1)}%`,
        ]),
      );
      return;
    }

    downloadCsvFile(
      `reporte-compras-proveedores-${suffix}.csv`,
      ['Fecha', 'N° Compra', 'Proveedor', 'Tipo Doc.', 'N° Doc.', 'Ítems', 'Total'],
      filteredPurchases.map((p) => [
        new Date(p.createdAt).toLocaleString('es-PE'),
        p.purchaseNumber,
        p.supplierName,
        p.documentType || '—',
        p.documentNumber || '—',
        p.items?.length || 0,
        Number(p.totalAmount || 0).toFixed(2),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      {/* Encabezado Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 bg-lime-50 text-lime-700 rounded-xl border border-lime-200/80">
            <TbChartBar size={22} />
          </span>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
              Reportes y Analítica del Negocio
            </h1>
            <p className="text-xs text-gray-500">
              Ventas Online vs. POS, arqueos de caja, productos más vendidos, inventario y compras con exportación a Excel (CSV).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={loadAllData}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-bold transition-colors cursor-pointer"
          >
            <TbRefresh size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <TbDownload size={15} />
            <span>Exportar Excel (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-black text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <TbPrinter size={15} />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros por Fecha + Pestañas */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4 shadow-2xs">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          {/* Presets rápidos de fecha */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 mr-1">
              <TbCalendar size={15} />
              Período:
            </span>
            {(
              [
                { id: 'today', label: 'Hoy' },
                { id: '7d', label: '7 días' },
                { id: '30d', label: '30 días' },
                { id: 'month', label: 'Este mes' },
                { id: 'all', label: 'Todo' },
              ] as { id: DatePreset; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPreset(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  preset === item.id
                    ? 'bg-neutral-900 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Rango personalizado + filtro de canal */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-gray-500 font-semibold">Desde:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setPreset('all');
                  setDateFrom(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-800 bg-white"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-gray-500 font-semibold">Hasta:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setPreset('all');
                  setDateTo(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-800 bg-white"
              />
            </div>

            {(activeTab === 'sales' || activeTab === 'products') && (
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as ChannelFilter)}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs font-bold text-gray-800 bg-white"
              >
                <option value="all">Canal: Todos</option>
                <option value="online">Solo Tienda Online</option>
                <option value="pos">Solo POS Mostrador</option>
              </select>
            )}
          </div>
        </div>

        {/* Pestañas de Reportes */}
        <div className="flex flex-wrap gap-2 pt-3 border-t border-gray-100">
          {(
            [
              { id: 'sales', label: 'Ventas (Online vs POS)', icon: TbShoppingBag },
              { id: 'cash', label: 'Cierres de Caja (POS)', icon: TbCash },
              { id: 'products', label: 'Top Productos', icon: TbTrendingUp },
              { id: 'inventory', label: 'Inventario y Compras', icon: TbTruckDelivery },
            ] as { id: ReportTab; label: string; icon: React.ElementType }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200/80'
                }`}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-14 flex flex-col items-center justify-center gap-3 text-gray-500">
          <TbLoader2 size={28} className="animate-spin text-emerald-600" />
          <p className="text-xs font-semibold">Generando reportes...</p>
        </div>
      ) : (
        <>
          {/* ================= PESTAÑA 1: VENTAS ================= */}
          {activeTab === 'sales' && (
            <div className="space-y-5">
              {/* KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Ingresos Totales (Pagados)
                  </p>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {symbol} {salesStats.totalRevenue.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {salesStats.totalOrders} ventas · Ticket prom. {symbol} {salesStats.avgTicket.toFixed(2)}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Tienda Online (Web)
                    </p>
                    <TbWorld size={17} className="text-emerald-600" />
                  </div>
                  <p className="text-2xl font-black text-emerald-700 mt-1.5">
                    {symbol} {salesStats.onlineRevenue.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {salesStats.onlineCount} pedidos online
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                      Punto de Venta (POS)
                    </p>
                    <TbBuildingStore size={17} className="text-amber-600" />
                  </div>
                  <p className="text-2xl font-black text-amber-700 mt-1.5">
                    {symbol} {salesStats.posRevenue.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {salesStats.posCount} ventas en mostrador
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                      Comprobantes SUNAT
                    </p>
                    <TbReceipt size={17} className="text-teal-600" />
                  </div>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {salesStats.boletasCount + salesStats.facturasCount}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {salesStats.boletasCount} Boletas · {salesStats.facturasCount} Facturas
                  </p>
                </div>
              </div>

              {/* Desglose por Método de Pago */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-2xs">
                <h2 className="text-sm font-bold text-gray-900 mb-3">
                  Desglose por Método de Pago
                </h2>
                {salesStats.paymentBreakdown.length === 0 ? (
                  <p className="text-xs text-gray-500">No hay ventas pagadas en el rango seleccionado.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {salesStats.paymentBreakdown.map((item) => (
                      <div
                        key={item.method}
                        className="p-3 rounded-xl bg-gray-50 border border-gray-200/70 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-gray-800">{item.method}</span>
                          <span className="font-black text-gray-900">
                            {symbol} {item.amount.toFixed(2)}{' '}
                            <span className="font-semibold text-gray-500">
                              ({item.count} · {item.pct.toFixed(1)}%)
                            </span>
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${Math.min(100, item.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tabla detallada de ventas */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-gray-900">
                    Detalle de Ventas ({paidOrdersInRange.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                        <th className="py-3 px-4 font-bold">Fecha</th>
                        <th className="py-3 px-4 font-bold">Pedido</th>
                        <th className="py-3 px-4 font-bold">Canal</th>
                        <th className="py-3 px-4 font-bold">Cliente</th>
                        <th className="py-3 px-4 font-bold">Método Pago</th>
                        <th className="py-3 px-4 font-bold">SUNAT</th>
                        <th className="py-3 px-4 font-bold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {paidOrdersInRange.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-gray-400">
                            No se encontraron ventas en este rango de fechas.
                          </td>
                        </tr>
                      ) : (
                        paidOrdersInRange.map((o) => {
                          const pos = isPosOrder(o);
                          return (
                            <tr key={o.id} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-4 text-gray-600 whitespace-nowrap">
                                {new Date(o.createdAt).toLocaleString('es-PE', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                              <td className="py-2.5 px-4 font-bold text-gray-900 whitespace-nowrap">
                                {o.orderNumber}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    pos
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {pos ? 'POS' : 'Online'}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-gray-800">
                                <div className="font-semibold">{o.customerName}</div>
                                <div className="text-[11px] text-gray-500">
                                  {o.docType || 'DNI'}: {o.docNumber}
                                </div>
                              </td>
                              <td className="py-2.5 px-4 text-gray-700">{o.paymentMethod}</td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                {o.invoiceSeries && o.invoiceNumber ? (
                                  <span className="font-semibold text-teal-700">
                                    {o.invoiceSeries}-{o.invoiceNumber}
                                  </span>
                                ) : (
                                  <span className="text-gray-400">Pendiente</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right font-black text-gray-900 whitespace-nowrap">
                                {symbol} {Number(o.total).toFixed(2)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= PESTAÑA 2: CIERRES DE CAJA ================= */}
          {activeTab === 'cash' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Turnos Registrados
                  </p>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {cashStats.totalSessions}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {cashStats.closedCount} cerrados · {cashStats.totalSessions - cashStats.closedCount} abierto(s)
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Efectivo Esperado
                  </p>
                  <p className="text-2xl font-black text-emerald-700 mt-1.5">
                    {symbol} {cashStats.totalExpected.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">Fondo inicial + ventas efectivo</p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Efectivo Contado (Cerrados)
                  </p>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {symbol} {cashStats.totalActual.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">Total físico declarado al cierre</p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Diferencia Neta
                  </p>
                  <p
                    className={`text-2xl font-black mt-1.5 ${
                      cashStats.totalDiff === 0
                        ? 'text-emerald-700'
                        : cashStats.totalDiff > 0
                        ? 'text-blue-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {cashStats.totalDiff > 0 ? '+' : ''}
                    {symbol} {cashStats.totalDiff.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {cashStats.totalDiff === 0
                      ? 'Cuadre exacto'
                      : cashStats.totalDiff > 0
                      ? 'Sobrante acumulado'
                      : 'Faltante acumulado'}
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100">
                  <h2 className="text-sm font-bold text-gray-900">
                    Historial de Aperturas y Cierres de Caja ({filteredCashSessions.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                        <th className="py-3 px-4 font-bold">Apertura</th>
                        <th className="py-3 px-4 font-bold">Cierre</th>
                        <th className="py-3 px-4 font-bold">Estado</th>
                        <th className="py-3 px-4 font-bold text-right">Inicial</th>
                        <th className="py-3 px-4 font-bold text-right">Esperado</th>
                        <th className="py-3 px-4 font-bold text-right">Contado</th>
                        <th className="py-3 px-4 font-bold text-right">Diferencia</th>
                        <th className="py-3 px-4 font-bold">Notas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredCashSessions.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-gray-400">
                            No hay turnos de caja registrados en este período.
                          </td>
                        </tr>
                      ) : (
                        filteredCashSessions.map((s) => {
                          const diff = Number(s.difference ?? 0);
                          return (
                            <tr key={s.id} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-4 whitespace-nowrap text-gray-700">
                                {new Date(s.openedAt).toLocaleString('es-PE', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap text-gray-600">
                                {s.closedAt
                                  ? new Date(s.closedAt).toLocaleString('es-PE', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    s.status === 'open'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-gray-100 text-gray-700 border border-gray-200'
                                  }`}
                                >
                                  {s.status === 'open' ? 'Abierta' : 'Cerrada'}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-gray-800 whitespace-nowrap">
                                {symbol} {Number(s.initialAmount || 0).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-gray-900 whitespace-nowrap">
                                {symbol} {Number(s.expectedAmount ?? s.initialAmount ?? 0).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-gray-900 whitespace-nowrap">
                                {s.actualAmount !== null && s.actualAmount !== undefined
                                  ? `${symbol} ${Number(s.actualAmount).toFixed(2)}`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold whitespace-nowrap">
                                {s.status === 'closed' ? (
                                  <span
                                    className={
                                      diff === 0
                                        ? 'text-emerald-700'
                                        : diff > 0
                                        ? 'text-blue-700'
                                        : 'text-rose-700'
                                    }
                                  >
                                    {diff > 0 ? '+' : ''}
                                    {symbol} {diff.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-gray-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-gray-600 max-w-xs truncate">
                                {s.notes || '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= PESTAÑA 3: TOP PRODUCTOS ================= */}
          {activeTab === 'products' && (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-gray-900">
                  Ranking de Productos Más Vendidos ({topProducts.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                      <th className="py-3 px-4 font-bold w-12">#</th>
                      <th className="py-3 px-4 font-bold">Producto</th>
                      <th className="py-3 px-4 font-bold">SKU</th>
                      <th className="py-3 px-4 font-bold text-right">Unidades</th>
                      <th className="py-3 px-4 font-bold text-right">Ingresos</th>
                      <th className="py-3 px-4 font-bold w-48">Participación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {topProducts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-gray-400">
                          No hay productos vendidos en el período seleccionado.
                        </td>
                      </tr>
                    ) : (
                      topProducts.map((p, idx) => (
                        <tr key={p.key} className="hover:bg-gray-50/70">
                          <td className="py-2.5 px-4 font-black text-gray-400">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-gray-900">
                            {p.title}
                          </td>
                          <td className="py-2.5 px-4 text-gray-500 font-mono">
                            {p.sku}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-gray-900">
                            {p.qty}
                          </td>
                          <td className="py-2.5 px-4 text-right font-black text-emerald-700 whitespace-nowrap">
                            {symbol} {p.revenue.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-600 rounded-full"
                                  style={{ width: `${Math.min(100, p.pct)}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-bold text-gray-600 w-10 text-right">
                                {p.pct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= PESTAÑA 4: INVENTARIO Y COMPRAS ================= */}
          {activeTab === 'inventory' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                      Catálogo Activo
                    </p>
                    <TbPackage size={17} className="text-sky-600" />
                  </div>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {inventoryStats.activeCount}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {inventoryStats.totalUnits} unidades totales en almacén
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Inventario Valorizado
                  </p>
                  <p className="text-2xl font-black text-emerald-700 mt-1.5">
                    {symbol} {inventoryStats.totalValuation.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">A precio de venta actual</p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                      Stock Crítico (≤ 5)
                    </p>
                    <TbAlertTriangle size={17} className="text-rose-600" />
                  </div>
                  <p className="text-2xl font-black text-rose-700 mt-1.5">
                    {inventoryStats.lowStock.length}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">Productos por reponer pronto</p>
                </div>

                <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700">
                      Compras del Período
                    </p>
                    <TbTruckDelivery size={17} className="text-orange-600" />
                  </div>
                  <p className="text-2xl font-black text-gray-900 mt-1.5">
                    {symbol} {inventoryStats.totalPurchasesAmount.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {inventoryStats.purchasesCount} órdenes de compra
                  </p>
                </div>
              </div>

              {/* Tabla de Stock Crítico */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100">
                  <h2 className="text-sm font-bold text-gray-900">
                    Productos con Stock Bajo o Agotado ({inventoryStats.lowStock.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                        <th className="py-3 px-4 font-bold">Producto</th>
                        <th className="py-3 px-4 font-bold">SKU</th>
                        <th className="py-3 px-4 font-bold text-right">Precio Venta</th>
                        <th className="py-3 px-4 font-bold text-right">Stock Actual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {inventoryStats.lowStock.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-emerald-700 font-semibold">
                            Todo tu catálogo activo tiene stock saludable (&gt; 5 unidades).
                          </td>
                        </tr>
                      ) : (
                        inventoryStats.lowStock.map((p) => {
                          const qty = Number(p.stock) || 0;
                          return (
                            <tr key={p.id} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-4 font-bold text-gray-900">{p.title}</td>
                              <td className="py-2.5 px-4 font-mono text-gray-500">{p.sku || '—'}</td>
                              <td className="py-2.5 px-4 text-right font-semibold text-gray-800">
                                {symbol} {Number(p.price || 0).toFixed(2)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    qty <= 0
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {qty <= 0 ? 'Agotado (0)' : `${qty} unid.`}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Tabla de Compras a Proveedores */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100">
                  <h2 className="text-sm font-bold text-gray-900">
                    Compras a Proveedores en el Período ({filteredPurchases.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                        <th className="py-3 px-4 font-bold">Fecha</th>
                        <th className="py-3 px-4 font-bold">N° Compra</th>
                        <th className="py-3 px-4 font-bold">Proveedor</th>
                        <th className="py-3 px-4 font-bold">Documento</th>
                        <th className="py-3 px-4 font-bold text-right">Ítems</th>
                        <th className="py-3 px-4 font-bold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredPurchases.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-gray-400">
                            No se registraron compras a proveedores en este período.
                          </td>
                        </tr>
                      ) : (
                        filteredPurchases.map((p) => (
                          <tr key={p.id} className="hover:bg-gray-50/70">
                            <td className="py-2.5 px-4 text-gray-600 whitespace-nowrap">
                              {new Date(p.createdAt).toLocaleDateString('es-PE')}
                            </td>
                            <td className="py-2.5 px-4 font-bold text-gray-900 whitespace-nowrap">
                              {p.purchaseNumber}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-gray-800">
                              {p.supplierName}
                            </td>
                            <td className="py-2.5 px-4 text-gray-600">
                              {p.documentType || p.documentNumber
                                ? `${p.documentType || ''} ${p.documentNumber || ''}`.trim()
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-gray-700">
                              {p.items?.length || 0}
                            </td>
                            <td className="py-2.5 px-4 text-right font-black text-gray-900 whitespace-nowrap">
                              {symbol} {Number(p.totalAmount || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
