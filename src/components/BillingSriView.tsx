import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, ShieldCheck } from 'lucide-react';
import type { AppState, InvoiceStatus, Sale, SriEnvironment } from '../types/domain';
import { formatDateTime, formatUSD } from '../utils/accounting';

interface BillingSriViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
}

export function BillingSriView({
  state,
  onUpdateState,
  onOpenReceipt,
}: BillingSriViewProps) {
  const [subTab, setSubTab] = useState<'comprobantes' | 'config'>('comprobantes');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [savedMsg, setSavedMsg] = useState('');

  // Tax config form states
  const [businessName, setBusinessName] = useState(state.config.businessName);
  const [legalName, setLegalName] = useState(state.config.legalName);
  const [ruc, setRuc] = useState(state.config.ruc);
  const [mainAddress, setMainAddress] = useState(state.config.mainAddress);
  const [branchAddress, setBranchAddress] = useState(state.config.branchAddress);
  const [estCode, setEstCode] = useState(state.config.establishmentCode);
  const [ptoCode, setPtoCode] = useState(state.config.emissionPointCode);
  const [nextSeq, setNextSeq] = useState(String(state.config.nextSequential));
  const [sriEnv, setSriEnv] = useState<SriEnvironment>(state.config.sriEnvironment);

  const handleSaveTaxConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        businessName: businessName.trim() || 'Barcito de Diana',
        legalName: legalName.trim(),
        ruc: ruc.trim(),
        mainAddress: mainAddress.trim(),
        branchAddress: branchAddress.trim(),
        establishmentCode: estCode.padStart(3, '0').slice(0, 3),
        emissionPointCode: ptoCode.padStart(3, '0').slice(0, 3),
        nextSequential: Math.max(1, Number(nextSeq) || 1),
        sriEnvironment: sriEnv,
        updatedAt: new Date().toISOString(),
      },
    }));
    setSavedMsg('Configuración tributaria guardada correctamente.');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleUpdateInvoiceStatus = (saleId: string, status: InvoiceStatus) => {
    onUpdateState((prev) => ({
      ...prev,
      sales: prev.sales.map((s) =>
        s.id === saleId ? { ...s, invoiceStatus: status } : s,
      ),
    }));
  };

  const filteredSales = state.sales.filter((s) =>
    statusFilter === 'all' ? true : s.invoiceStatus === statusFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-stone-900 dark:text-stone-50">
            Comprobantes y Facturación Electrónica (SRI Ecuador)
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Tickets térmicos internos, estructura XML v2.1.0, RIDE y clave de acceso de 49 dígitos
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('comprobantes')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
              subTab === 'comprobantes'
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Comprobantes Emitidos
          </button>
          <button
            type="button"
            onClick={() => setSubTab('config')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
              subTab === 'config'
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Configuración Tributaria
          </button>
        </div>
      </div>

      {/* Explicit Legal Disclaimer Banner */}
      <div className="p-4 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold">
            Ambiente actual: {state.config.sriEnvironment === 'pruebas' ? 'PRUEBAS (Simulado — Sin validez legal)' : 'PRODUCCIÓN (Arquitectura lista para firma .p12)'}
          </p>
          <p>
            Los XML y claves de acceso generados en modo prueba son preliminares para verificación de estructura SRI y control interno de <strong>{state.config.businessName}</strong>. Para autorización legal ante el SRI se requiere conectar un servicio backend con tu certificado digital (.p12).
          </p>
        </div>
      </div>

      {subTab === 'comprobantes' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'borrador', label: 'Borradores' },
                { id: 'pendiente', label: 'Pendientes' },
                { id: 'autorizada', label: 'Autorizadas' },
                { id: 'anulada', label: 'Anuladas' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium ${
                  statusFilter === st.id
                    ? 'border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300'
                    : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-500 border-b border-stone-200 dark:border-stone-800">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Secuencial / Clave Acceso</th>
                    <th className="text-left px-4 py-3 font-medium">Fecha</th>
                    <th className="text-left px-4 py-3 font-medium">Cliente</th>
                    <th className="text-right px-4 py-3 font-medium">Subt / IVA / Total</th>
                    <th className="text-left px-4 py-3 font-medium">Estado SRI</th>
                    <th className="text-right px-4 py-3 font-medium">Documentos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                  {filteredSales.map((sale) => (
                    <tr key={sale.id}>
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold">{sale.invoiceSequential}</p>
                        <p className="font-mono text-[10px] text-stone-500 truncate max-w-[180px]">
                          {sale.accessKey}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatDateTime(sale.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{sale.customerName}</p>
                        <p className="text-stone-500 font-mono">{sale.customerIdNumber}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <p className="font-bold">{formatUSD(sale.total)}</p>
                        <p className="text-[10px] text-stone-500">
                          Sub {formatUSD(sale.subtotal)} · IVA {formatUSD(sale.taxTotal)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={sale.invoiceStatus}
                          disabled={sale.status === 'anulada'}
                          onChange={(e) =>
                            handleUpdateInvoiceStatus(sale.id, e.target.value as InvoiceStatus)
                          }
                          aria-label={`Estado SRI de ${sale.invoiceSequential}`}
                          className="px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs capitalize"
                        >
                          <option value="borrador">Borrador (Prueba)</option>
                          <option value="pendiente">Pendiente envío</option>
                          <option value="autorizada">Autorizada</option>
                          <option value="anulada">Anulada</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(sale, 'ticket')}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          Ticket
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(sale, 'ride')}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          RIDE
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(sale, 'xml')}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          XML
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSaveTaxConfig}
          className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 max-w-2xl space-y-4"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-bold font-display">
              Datos Tributarios y Emisión SRI
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Nombre Comercial</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Razón Social</label>
              <input
                type="text"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">RUC (13 dígitos)</label>
              <input
                type="text"
                required
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Ambiente SRI</label>
              <select
                value={sriEnv}
                onChange={(e) => setSriEnv(e.target.value as SriEnvironment)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              >
                <option value="pruebas">Pruebas (Simulado / Sin validez legal)</option>
                <option value="produccion">Producción (Requiere conector .p12)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Dirección Matriz</label>
              <input
                type="text"
                required
                value={mainAddress}
                onChange={(e) => setMainAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Dirección Sucursal / Establecimiento</label>
              <input
                type="text"
                required
                value={branchAddress}
                onChange={(e) => setBranchAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Establecimiento (3 dígitos)</label>
              <input
                type="text"
                maxLength={3}
                value={estCode}
                onChange={(e) => setEstCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Punto de Emisión (3 dígitos)</label>
              <input
                type="text"
                maxLength={3}
                value={ptoCode}
                onChange={(e) => setPtoCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Próximo Secuencial</label>
              <input
                type="number"
                min={1}
                value={nextSeq}
                onChange={(e) => setNextSeq(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-sm"
              />
            </div>
          </div>

          {savedMsg && (
            <p className="text-xs text-green-700 dark:text-green-400 flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedMsg}</span>
            </p>
          )}

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <FileText className="w-4 h-4" />
            <span>Guardar Configuración Tributaria</span>
          </button>
        </form>
      )}
    </div>
  );
}
