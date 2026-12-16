import React, { useState } from 'react';
import { Check, Code2, Copy, Printer, X } from 'lucide-react';
import type { Sale, StoreConfig } from '../types/domain';
import { buildSriXmlPreview, formatDateTime, formatUSD, round2 } from '../utils/accounting';

interface ReceiptModalProps {
  sale: Sale;
  config: StoreConfig;
  initialTab?: 'ticket' | 'ride' | 'xml';
  onClose: () => void;
}

export function ReceiptModal({
  sale,
  config,
  initialTab = 'ticket',
  onClose,
}: ReceiptModalProps) {
  const [tab, setTab] = useState<'ticket' | 'ride' | 'xml'>(initialTab);
  const [ticketWidth, setTicketWidth] = useState<'58mm' | '80mm'>('80mm');
  const [copied, setCopied] = useState(false);

  const xmlText = buildSriXmlPreview(sale, config);

  const handleCopyWhatsApp = async () => {
    const lines = [
      `*${config.businessName}*`,
      `Comprobante: ${sale.invoiceSequential}`,
      `Fecha: ${formatDateTime(sale.createdAt)}`,
      `Cliente: ${sale.customerName}`,
      `Modalidad: ${sale.mode === 'local' ? `Consumo en local (${sale.tabLabel})` : 'Para llevar'}`,
      '---',
      ...sale.items.map(
        (i) =>
          `${i.quantity}x ${i.name} (${i.presentationLabel}) - ${formatUSD(i.unitPrice * i.quantity)}`,
      ),
      '---',
      `Subtotal: ${formatUSD(sale.subtotal)}`,
      `IVA: ${formatUSD(sale.taxTotal)}`,
      `TOTAL: ${formatUSD(sale.total)}`,
      sale.containerDepositAmount > 0
        ? `Depósito garantía envases (en custodia): ${formatUSD(sale.containerDepositAmount)}`
        : '',
      sale.fiadoAmount > 0 ? `Saldo fiado: ${formatUSD(sale.fiadoAmount)}` : '',
      '¡Gracias por preferirnos!',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold font-display text-stone-900 dark:text-stone-50 truncate">
              Comprobante · {sale.invoiceSequential}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {config.businessName} · Estado SRI: {sale.invoiceStatus.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista de comprobante"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 bg-stone-50 dark:bg-stone-900/50">
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('ticket')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === 'ticket'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Ticket Térmico
            </button>
            <button
              type="button"
              onClick={() => setTab('ride')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === 'ride'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Factura RIDE (SRI)
            </button>
            <button
              type="button"
              onClick={() => setTab('xml')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === 'xml'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              XML Preliminar
            </button>
          </div>

          <div className="flex items-center gap-2">
            {tab === 'ticket' && (
              <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTicketWidth('58mm')}
                  className={`px-2.5 py-1 text-xs font-mono rounded-lg ${
                    ticketWidth === '58mm'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  58mm
                </button>
                <button
                  type="button"
                  onClick={() => setTicketWidth('80mm')}
                  className={`px-2.5 py-1 text-xs font-mono rounded-lg ${
                    ticketWidth === '80mm'
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  80mm
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiado' : 'Copiar resumen'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 bg-stone-100/70 dark:bg-stone-950/60">
          {tab === 'ticket' && (
            <div
              id="printable-receipt"
              className={`mx-auto bg-white text-stone-900 p-4 rounded-xl border border-stone-200 font-mono text-xs space-y-2.5 ${
                ticketWidth === '58mm' ? 'max-w-[260px]' : 'max-w-[340px]'
              }`}
            >
              <div className="text-center border-b border-dashed border-stone-300 pb-2.5 space-y-0.5">
                <p className="text-sm font-bold">{config.businessName}</p>
                {config.legalName && <p className="text-[11px] text-stone-600">{config.legalName}</p>}
                {config.ruc && <p className="text-[11px] text-stone-600">RUC: {config.ruc}</p>}
                {config.branchAddress && (
                  <p className="text-[11px] text-stone-600">{config.branchAddress}</p>
                )}
              </div>
              <div className="text-[11px] space-y-0.5 border-b border-dashed border-stone-300 pb-2">
                <p>Comprobante: {sale.invoiceSequential}</p>
                <p>Fecha: {formatDateTime(sale.createdAt)}</p>
                <p>Cliente: {sale.customerName}</p>
                <p>ID/RUC: {sale.customerIdNumber || '9999999999999'}</p>
                <p>
                  Tipo: {sale.mode === 'local' ? `Consumo local (${sale.tabLabel})` : 'Para llevar'}
                </p>
              </div>
              <div className="space-y-1.5 border-b border-dashed border-stone-300 pb-2">
                {sale.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{item.name}</p>
                      <p className="text-[10px] text-stone-500">
                        {item.quantity} x {item.presentationLabel} ({formatUSD(item.unitPrice)})
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0">
                      {formatUSD(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal sin imp.:</span>
                  <span className="tabular-nums">{formatUSD(sale.subtotal)}</span>
                </div>
                {sale.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Descuento:</span>
                    <span className="tabular-nums">-{formatUSD(sale.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>IVA:</span>
                  <span className="tabular-nums">{formatUSD(sale.taxTotal)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-stone-300">
                  <span>TOTAL VENTA:</span>
                  <span className="tabular-nums">{formatUSD(sale.total)}</span>
                </div>
                {sale.containerDepositAmount > 0 && (
                  <div className="flex justify-between text-amber-800 pt-1">
                    <span>Garantía envases (custodia):</span>
                    <span className="tabular-nums">{formatUSD(sale.containerDepositAmount)}</span>
                  </div>
                )}
              </div>
              <div className="border-t border-dashed border-stone-300 pt-2 text-[11px] space-y-0.5">
                {sale.cashPaid > 0 && <p>Efectivo: {formatUSD(sale.cashPaid)}</p>}
                {sale.transferPaid > 0 && <p>Transferencia: {formatUSD(sale.transferPaid)}</p>}
                {sale.cardPaid > 0 && <p>Tarjeta: {formatUSD(sale.cardPaid)}</p>}
                {sale.fiadoAmount > 0 && <p className="font-bold">Fiado: {formatUSD(sale.fiadoAmount)}</p>}
                {sale.changeGiven > 0 && <p>Cambio entregado: {formatUSD(sale.changeGiven)}</p>}
              </div>
              <p className="text-center text-[10px] text-stone-500 pt-2">
                Documento interno de control · {config.businessName}
              </p>
            </div>
          )}

          {tab === 'ride' && (
            <div
              id="printable-receipt"
              className="bg-white text-stone-900 p-6 rounded-xl border border-stone-200 space-y-5 text-xs"
            >
              {config.sriEnvironment === 'pruebas' && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-medium">
                  SIMULADA / MODO PRUEBA (sin validez tributaria) — Este documento es una vista RIDE preliminar hasta conectar un backend con firma electrónica (.p12).
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-stone-300 rounded-xl p-4 space-y-1">
                  <p className="text-base font-bold font-display">{config.businessName}</p>
                  <p className="font-semibold">{config.legalName || 'Razón social por configurar'}</p>
                  <p>Dir. Matriz: {config.mainAddress || 'Por configurar'}</p>
                  <p>Dir. Sucursal: {config.branchAddress || 'Por configurar'}</p>
                  <p>Obligado a llevar contabilidad: NO</p>
                </div>
                <div className="border border-stone-300 rounded-xl p-4 space-y-1.5 font-mono">
                  <p className="text-sm font-bold">R.U.C.: {config.ruc || 'Por configurar'}</p>
                  <p className="text-sm font-bold">FACTURA No. {sale.invoiceSequential}</p>
                  <p>AMBIENTE: {config.sriEnvironment === 'produccion' ? 'PRODUCCIÓN' : 'PRUEBAS (SIMULADO)'}</p>
                  <p>EMISIÓN: NORMAL</p>
                  <p className="text-[11px] break-all">
                    CLAVE DE ACCESO: {sale.accessKey}
                  </p>
                </div>
              </div>

              <div className="border border-stone-300 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
                <p>
                  <span className="font-semibold">Razón Social / Nombres:</span> {sale.customerName}
                </p>
                <p>
                  <span className="font-semibold">Identificación ({sale.customerIdType}):</span>{' '}
                  {sale.customerIdNumber || '9999999999999'}
                </p>
                <p>
                  <span className="font-semibold">Fecha Emisión:</span> {formatDateTime(sale.createdAt)}
                </p>
                <p>
                  <span className="font-semibold">Correo / Teléfono:</span>{' '}
                  {sale.customerEmail || '—'} · {sale.customerPhone || '—'}
                </p>
                <p className="md:col-span-2">
                  <span className="font-semibold">Dirección:</span> {sale.customerAddress || 'S/N'}
                </p>
              </div>

              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-stone-300 text-left">
                    <th className="py-2">Cant.</th>
                    <th className="py-2">Descripción</th>
                    <th className="py-2 text-right">IVA</th>
                    <th className="py-2 text-right">P. Unit (inc. IVA)</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.items.map((item) => (
                    <tr key={item.id} className="border-b border-stone-200">
                      <td className="py-2 font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-2">
                        {item.name} · {item.presentationLabel}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {round2(item.taxRate * 100)}%
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatUSD(item.unitPrice)}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-medium">
                        {formatUSD(item.unitPrice * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-64 space-y-1.5 font-mono">
                  <div className="flex justify-between">
                    <span>SUBTOTAL SIN IMPUESTOS</span>
                    <span className="tabular-nums">{formatUSD(sale.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>DESCUENTO</span>
                    <span className="tabular-nums">{formatUSD(sale.discount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>IVA</span>
                    <span className="tabular-nums">{formatUSD(sale.taxTotal)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold border-t border-stone-300 pt-1.5">
                    <span>VALOR TOTAL</span>
                    <span className="tabular-nums">{formatUSD(sale.total)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'xml' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <Code2 className="w-4 h-4 shrink-0" />
                <span>
                  Estructura XML SRI v2.1.0 desacoplada (lista para envío a servicio de firma electrónica .p12).
                </span>
              </div>
              <pre className="p-4 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono overflow-x-auto leading-relaxed">
                {xmlText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
