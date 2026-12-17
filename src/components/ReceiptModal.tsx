import React, { useState } from 'react';
import { Check, Code2, Copy, Printer, X } from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';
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

  const logoSrc = useMediaUrl(config.logoMediaId);
  const xmlText = buildSriXmlPreview(sale, config);

  const handleCopyWhatsApp = async () => {
    const lines = [
      `*${config.businessName}*`,
      config.phone ? `Tel: ${config.phone}` : '',
      `Comprobante: ${sale.invoiceSequential}`,
      `Fecha: ${formatDateTime(sale.createdAt)}`,
      `Cliente: ${sale.customerName}`,
      `Modalidad: ${sale.mode === 'local' ? `Consumo en local (${sale.tabLabel})` : 'Para llevar'}`,
      '---',
      ...sale.items.map(
        (i) =>
          `${i.quantity}x ${i.name} (${i.presentationLabel}) - ${formatUSD(i.unitPrice * i.quantity)}`
      ),
      '---',
      `Subtotal: ${formatUSD(sale.subtotal)}`,
      `IVA: ${formatUSD(sale.taxTotal)}`,
      `TOTAL: ${formatUSD(sale.total)}`,
      sale.containerDepositAmount > 0
        ? `Depósito envases (custodia): ${formatUSD(sale.containerDepositAmount)}`
        : '',
      sale.fiadoAmount > 0 ? `Saldo fiado: ${formatUSD(sale.fiadoAmount)}` : '',
      config.receiptFooter || '¡Gracias por preferirnos!',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold font-display text-[#18181B] dark:text-[#FAFAFA] truncate">
              Comprobante · {sale.invoiceSequential}
            </h2>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {config.businessName} · Estado SRI: {sale.invoiceStatus.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista de comprobante"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-[#E7E5E4] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFA] dark:bg-[#0C0C0E]">
          <div className="flex items-center gap-1 p-1 bg-[#E7E5E4]/50 dark:bg-[#1C1C20] rounded-md">
            <button
              type="button"
              onClick={() => setTab('ticket')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'ticket'
                  ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              Ticket Térmico
            </button>
            <button
              type="button"
              onClick={() => setTab('ride')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'ride'
                  ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              Factura RIDE (SRI)
            </button>
            <button
              type="button"
              onClick={() => setTab('xml')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'xml'
                  ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              XML Preliminar
            </button>
          </div>

          <div className="flex items-center gap-2">
            {tab === 'ticket' && (
              <div className="flex items-center gap-1 p-1 bg-[#E7E5E4]/50 dark:bg-[#1C1C20] rounded-md">
                <button
                  type="button"
                  onClick={() => setTicketWidth('58mm')}
                  className={`px-2 py-1 text-xs font-mono rounded ${
                    ticketWidth === '58mm'
                      ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                      : 'text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  58mm
                </button>
                <button
                  type="button"
                  onClick={() => setTicketWidth('80mm')}
                  className={`px-2 py-1 text-xs font-mono rounded ${
                    ticketWidth === '80mm'
                      ? 'bg-white dark:bg-[#141416] text-[#18181B] dark:text-[#FAFAFA]'
                      : 'text-[#52525B] dark:text-[#A1A1AA]'
                  }`}
                >
                  80mm
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] hover:bg-white dark:hover:bg-[#141416] whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiado' : 'Copiar resumen'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#FAFAFA] dark:bg-[#0C0C0E]">
          {tab === 'ticket' && (
            <div
              id="printable-receipt"
              className={`mx-auto bg-white text-[#18181B] p-4 rounded-md border border-[#E7E5E4] font-mono text-xs space-y-2.5 ${
                ticketWidth === '58mm' ? 'max-w-[260px]' : 'max-w-[340px]'
              }`}
            >
              <div className="text-center border-b border-dashed border-zinc-300 pb-2.5 space-y-0.5">
                {logoSrc && (
                  <img
                    src={logoSrc}
                    alt={config.businessName}
                    className="w-12 h-12 mx-auto object-contain mb-1"
                  />
                )}
                <p className="text-sm font-bold">{config.businessName}</p>
                {config.legalName && <p className="text-[11px] text-zinc-600">{config.legalName}</p>}
                {config.ruc && <p className="text-[11px] text-zinc-600">RUC: {config.ruc}</p>}
                {config.branchAddress && (
                  <p className="text-[11px] text-zinc-600">{config.branchAddress}</p>
                )}
                {config.phone && <p className="text-[11px] text-zinc-600">Tel: {config.phone}</p>}
              </div>

              <div className="text-[11px] space-y-0.5 border-b border-dashed border-zinc-300 pb-2">
                <p>Comprobante: {sale.invoiceSequential}</p>
                <p>Fecha: {formatDateTime(sale.createdAt)}</p>
                <p>Cliente: {sale.customerName}</p>
                <p>ID/RUC: {sale.customerIdNumber || '9999999999999'}</p>
                <p>
                  Tipo: {sale.mode === 'local' ? `Consumo local (${sale.tabLabel})` : 'Para llevar'}
                </p>
                {sale.notes && <p className="text-zinc-600">Nota: {sale.notes}</p>}
              </div>

              <div className="space-y-1.5 border-b border-dashed border-zinc-300 pb-2">
                {sale.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{item.name}</p>
                      <p className="text-[10px] text-zinc-500">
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
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-zinc-300">
                  <span>TOTAL VENTA:</span>
                  <span className="tabular-nums">{formatUSD(sale.total)}</span>
                </div>
                {sale.containerDepositAmount > 0 && (
                  <div className="flex justify-between text-[#9A3412] pt-1">
                    <span>Garantía envases (custodia):</span>
                    <span className="tabular-nums">{formatUSD(sale.containerDepositAmount)}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-dashed border-zinc-300 pt-2 text-[11px] space-y-0.5">
                {sale.cashPaid > 0 && <p>Efectivo: {formatUSD(sale.cashPaid)}</p>}
                {sale.transferPaid > 0 && (
                  <p>
                    Transferencia ({sale.bankName || 'Banco'}): {formatUSD(sale.transferPaid)}
                  </p>
                )}
                {sale.cardPaid > 0 && <p>Tarjeta: {formatUSD(sale.cardPaid)}</p>}
                {sale.fiadoAmount > 0 && <p className="font-bold">Fiado: {formatUSD(sale.fiadoAmount)}</p>}
                {sale.changeGiven > 0 && <p>Cambio entregado: {formatUSD(sale.changeGiven)}</p>}
              </div>

              <p className="text-center text-[10px] text-zinc-500 pt-2 border-t border-dashed border-zinc-300">
                {config.receiptFooter || `Gracias por su visita · ${config.businessName}`}
              </p>
            </div>
          )}

          {tab === 'ride' && (
            <div
              id="printable-receipt"
              className="bg-white text-[#18181B] p-6 rounded-md border border-[#E7E5E4] space-y-5 text-xs"
            >
              {config.sriEnvironment === 'pruebas' && (
                <div className="p-3 rounded-md border border-[#E7E5E4] bg-[#FAFAFA] text-[#52525B] font-medium">
                  SIMULADA / MODO PRUEBA (sin validez tributaria) — Vista preliminar RIDE hasta conectar firma electrónica (.p12).
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-zinc-300 rounded-md p-4 space-y-1">
                  {logoSrc && (
                    <img src={logoSrc} alt={config.businessName} className="h-10 object-contain mb-2" />
                  )}
                  <p className="text-base font-bold font-display">{config.businessName}</p>
                  <p className="font-semibold">{config.legalName || 'Razón social por configurar'}</p>
                  <p>Dir. Matriz: {config.mainAddress || 'Por configurar'}</p>
                  <p>Dir. Sucursal: {config.branchAddress || 'Por configurar'}</p>
                  {config.phone && <p>Teléfono / WhatsApp: {config.phone}</p>}
                  <p>Obligado a llevar contabilidad: NO</p>
                </div>
                <div className="border border-zinc-300 rounded-md p-4 space-y-1.5 font-mono">
                  <p className="text-sm font-bold">R.U.C.: {config.ruc || 'Por configurar'}</p>
                  <p className="text-sm font-bold">FACTURA No. {sale.invoiceSequential}</p>
                  <p>AMBIENTE: {config.sriEnvironment === 'produccion' ? 'PRODUCCIÓN' : 'PRUEBAS'}</p>
                  <p>EMISIÓN: NORMAL</p>
                  <p className="text-[11px] break-all">CLAVE DE ACCESO: {sale.accessKey}</p>
                </div>
              </div>

              <div className="border border-zinc-300 rounded-md p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
                <p>
                  <span className="font-semibold">Razón Social:</span> {sale.customerName}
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
                  <tr className="border-b border-zinc-300 text-left">
                    <th className="py-2">Cant.</th>
                    <th className="py-2">Descripción</th>
                    <th className="py-2 text-right">IVA</th>
                    <th className="py-2 text-right">P. Unit (inc. IVA)</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.items.map((item) => (
                    <tr key={item.id} className="border-b border-zinc-200">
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
                  <div className="flex justify-between text-sm font-bold border-t border-zinc-300 pt-1.5">
                    <span>VALOR TOTAL</span>
                    <span className="tabular-nums">{formatUSD(sale.total)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'xml' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#9A3412]">
                <Code2 className="w-4 h-4 shrink-0" />
                <span>
                  Estructura XML SRI v2.1.0 lista para firma electrónica (.p12).
                </span>
              </div>
              <pre className="p-4 rounded-md bg-[#18181B] text-[#FAFAFA] text-xs font-mono overflow-x-auto leading-relaxed">
                {xmlText}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
