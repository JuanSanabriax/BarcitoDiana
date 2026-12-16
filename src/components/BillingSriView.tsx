import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  FileUp,
  Landmark,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { downloadTextFile } from '../services/storage';
import type {
  AppState,
  InvoiceStatus,
  Sale,
  SriDeclaration,
  SriDeclarationStatus,
  SriEnvironment,
  UploadedInvoice,
  UploadedInvoiceDirection,
} from '../types/domain';
import {
  buildCsvContent,
  buildSriAtsXml,
  computeMonthlySriSummary,
  formatDateTime,
  formatUSD,
  parseSriXmlInvoice,
  round2,
} from '../utils/accounting';

interface BillingSriViewProps {
  state: AppState;
  onUpdateState: (updater: (prev: AppState) => AppState) => void;
  onOpenReceipt: (sale: Sale, initialTab?: 'ticket' | 'ride' | 'xml') => void;
}

const MAX_INLINE_DATAURL_BYTES = 180_000;

async function compressImageDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 800;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.65);
        resolve(compressed.length <= MAX_INLINE_DATAURL_BYTES ? compressed : undefined);
      };
      img.onerror = () => resolve(undefined);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

export function BillingSriView({
  state,
  onUpdateState,
  onOpenReceipt,
}: BillingSriViewProps) {
  const [subTab, setSubTab] = useState<'comprobantes' | 'declarar' | 'config'>('comprobantes');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [savedMsg, setSavedMsg] = useState('');

  // Tax config form states — defaultTaxRate starts blank unless configured by owner
  const [businessName, setBusinessName] = useState(state.config.businessName);
  const [legalName, setLegalName] = useState(state.config.legalName);
  const [ruc, setRuc] = useState(state.config.ruc);
  const [mainAddress, setMainAddress] = useState(state.config.mainAddress);
  const [branchAddress, setBranchAddress] = useState(state.config.branchAddress);
  const [estCode, setEstCode] = useState(state.config.establishmentCode);
  const [ptoCode, setPtoCode] = useState(state.config.emissionPointCode);
  const [nextSeq, setNextSeq] = useState(String(state.config.nextSequential));
  const [sriEnv, setSriEnv] = useState<SriEnvironment>(state.config.sriEnvironment);
  const [defaultTaxRatePct, setDefaultTaxRatePct] = useState(
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '',
  );

  // Upload invoice states (blank by default)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [invDirection, setInvDirection] = useState<UploadedInvoiceDirection>('compra');
  const [invDate, setInvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invRuc, setInvRuc] = useState('');
  const [invName, setInvName] = useState('');
  const [invNumber, setInvNumber] = useState('');
  const [invAccessKey, setInvAccessKey] = useState('');
  const [invAuthNumber, setInvAuthNumber] = useState('');
  const [invSubtotal0, setInvSubtotal0] = useState('');
  const [invSubtotalTaxed, setInvSubtotalTaxed] = useState('');
  const [invTaxRatePct, setInvTaxRatePct] = useState(
    state.config.defaultTaxRate !== null
      ? String(round2(state.config.defaultTaxRate * 100))
      : '',
  );
  const [invTaxAmount, setInvTaxAmount] = useState('');
  const [invTotal, setInvTotal] = useState('');
  const [invSustento, setInvSustento] = useState('Inventario / Mercadería');
  const [invNotes, setInvNotes] = useState('');
  const [invFileName, setInvFileName] = useState('');
  const [invFileMime, setInvFileMime] = useState('');
  const [invFileSize, setInvFileSize] = useState(0);
  const [invFileDataUrl, setInvFileDataUrl] = useState<string | undefined>(undefined);
  const [invXmlContent, setInvXmlContent] = useState<string | undefined>(undefined);
  const [uploadNotice, setUploadNotice] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<UploadedInvoice | null>(null);

  // Monthly SRI declaration states
  const [declPeriod, setDeclPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [invFilterDir, setInvFilterDir] = useState<'all' | UploadedInvoiceDirection>('all');
  const [prevCreditInput, setPrevCreditInput] = useState('');
  const [withholdingInput, setWithholdingInput] = useState('');
  const [declReceiptNumber, setDeclReceiptNumber] = useState('');
  const [declStatus, setDeclStatus] = useState<SriDeclarationStatus>('declarado');
  const [declNotes, setDeclNotes] = useState('');
  const [declMsg, setDeclMsg] = useState('');

  const monthlySummary = useMemo(
    () =>
      computeMonthlySriSummary(
        state,
        declPeriod,
        Number(prevCreditInput) || 0,
        Number(withholdingInput) || 0,
      ),
    [state, declPeriod, prevCreditInput, withholdingInput],
  );

  const filteredPeriodInvoices = useMemo(
    () =>
      state.uploadedInvoices.filter((inv) => {
        const matchesPeriod = !declPeriod || inv.issueDate.slice(0, 7) === declPeriod;
        const matchesDir = invFilterDir === 'all' || inv.direction === invFilterDir;
        return matchesPeriod && matchesDir;
      }),
    [state.uploadedInvoices, declPeriod, invFilterDir],
  );

  const handleSaveTaxConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTax = defaultTaxRatePct.trim();
    const parsedTaxRate =
      trimmedTax === ''
        ? null
        : round2(Math.max(0, Math.min(100, Number(trimmedTax) || 0)) / 100);

    onUpdateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        businessName: businessName.trim() || 'Barcito de Diana',
        legalName: legalName.trim(),
        ruc: ruc.trim(),
        mainAddress: mainAddress.trim(),
        branchAddress: branchAddress.trim(),
        establishmentCode: (estCode || '001').padStart(3, '0').slice(0, 3),
        emissionPointCode: (ptoCode || '001').padStart(3, '0').slice(0, 3),
        nextSequential: Math.max(1, Number(nextSeq) || 1),
        sriEnvironment: sriEnv,
        defaultTaxRate: parsedTaxRate,
        updatedAt: new Date().toISOString(),
      },
    }));
    setSavedMsg('Configuración tributaria e IVA guardados correctamente.');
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

  const recomputeAmountsFromBases = (sub0Str: string, subTaxStr: string, pctStr: string) => {
    const s0 = Math.max(0, Number(sub0Str) || 0);
    const st = Math.max(0, Number(subTaxStr) || 0);
    const pct = Math.max(0, Number(pctStr) || 0);
    const tax = round2(st * (pct / 100));
    const tot = round2(s0 + st + tax);
    setInvTaxAmount(st > 0 || tax > 0 ? tax.toFixed(2) : '');
    setInvTotal(tot > 0 ? tot.toFixed(2) : '');
  };

  const handleInvoiceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setInvFileName(file.name);
    setInvFileMime(file.type || 'application/octet-stream');
    setInvFileSize(file.size);
    setInvFileDataUrl(undefined);
    setInvXmlContent(undefined);
    setUploadNotice('');

    const isXml =
      file.name.toLowerCase().endsWith('.xml') ||
      file.type === 'text/xml' ||
      file.type === 'application/xml';

    if (isXml) {
      const text = await file.text();
      const parsed = parseSriXmlInvoice(text, state.config.ruc);
      setInvXmlContent(text.slice(0, 120_000));
      if (parsed.isValidSriXml) {
        setInvDirection(parsed.docType);
        if (parsed.issuerRuc) setInvRuc(parsed.issuerRuc);
        if (parsed.issuerName) setInvName(parsed.issuerName);
        if (parsed.invoiceNumber) setInvNumber(parsed.invoiceNumber);
        if (parsed.accessKey) setInvAccessKey(parsed.accessKey);
        if (parsed.authorizationNumber) setInvAuthNumber(parsed.authorizationNumber);
        if (parsed.issueDate) {
          setInvDate(parsed.issueDate);
          setDeclPeriod(parsed.issueDate.slice(0, 7));
        }
        setInvSubtotal0(parsed.subtotal0 > 0 ? parsed.subtotal0.toFixed(2) : '');
        setInvSubtotalTaxed(parsed.subtotalTaxed > 0 ? parsed.subtotalTaxed.toFixed(2) : '');
        if (parsed.taxRate > 0) {
          setInvTaxRatePct(String(round2(parsed.taxRate * 100)));
        }
        setInvTaxAmount(parsed.taxAmount > 0 ? parsed.taxAmount.toFixed(2) : '');
        setInvTotal(parsed.total > 0 ? parsed.total.toFixed(2) : '');
        setUploadNotice('XML del SRI leído automáticamente. Verifica los datos y guarda.');
      } else {
        setUploadNotice('Archivo XML cargado. Completa manualmente los datos del comprobante.');
      }
      return;
    }

    if (file.type.startsWith('image/')) {
      const compressed = await compressImageDataUrl(file);
      setInvFileDataUrl(compressed);
      setUploadNotice(
        compressed
          ? 'Imagen comprimida y adjuntada. Ingresa los montos de la factura para el cálculo del SRI.'
          : 'Imagen registrada (por tamaño solo se guardan los metadatos). Ingresa los montos.',
      );
      return;
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      if (file.size <= MAX_INLINE_DATAURL_BYTES) {
        const reader = new FileReader();
        reader.onload = () => {
          setInvFileDataUrl(String(reader.result || ''));
        };
        reader.readAsDataURL(file);
        setUploadNotice('PDF adjuntado correctamente. Completa los valores de la factura.');
      } else {
        setUploadNotice(
          'PDF registrado (supera 180 KB; se conservan los datos y referencia del archivo). Completa los valores.',
        );
      }
    } else {
      setUploadNotice('Archivo adjuntado. Completa los campos del comprobante.');
    }
  };

  const resetUploadForm = () => {
    setInvRuc('');
    setInvName('');
    setInvNumber('');
    setInvAccessKey('');
    setInvAuthNumber('');
    setInvSubtotal0('');
    setInvSubtotalTaxed('');
    setInvTaxAmount('');
    setInvTotal('');
    setInvNotes('');
    setInvFileName('');
    setInvFileMime('');
    setInvFileSize(0);
    setInvFileDataUrl(undefined);
    setInvXmlContent(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSaveUploadedInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const s0 = round2(Math.max(0, Number(invSubtotal0) || 0));
    const st = round2(Math.max(0, Number(invSubtotalTaxed) || 0));
    const pct = Math.max(0, Number(invTaxRatePct) || 0);
    const tax =
      invTaxAmount.trim() !== ''
        ? round2(Math.max(0, Number(invTaxAmount) || 0))
        : round2(st * (pct / 100));
    const tot =
      invTotal.trim() !== ''
        ? round2(Math.max(0, Number(invTotal) || 0))
        : round2(s0 + st + tax);

    if (!invName.trim() || tot <= 0) {
      setUploadNotice('Ingresa la razón social del emisor y un monto mayor a $0.00.');
      return;
    }

    const record: UploadedInvoice = {
      id: `uinv_${Date.now()}`,
      direction: invDirection,
      issueDate: invDate || new Date().toISOString().slice(0, 10),
      issuerRuc: invRuc.trim(),
      issuerName: invName.trim(),
      invoiceNumber: invNumber.trim() || '001-001-000000001',
      accessKey: invAccessKey.trim(),
      authorizationNumber: invAuthNumber.trim() || invAccessKey.trim(),
      subtotal0: s0,
      subtotalTaxed: st,
      taxRate: round2(pct / 100),
      taxAmount: tax,
      total: tot,
      sustento: invSustento,
      fileName: invFileName || 'Registro manual',
      fileMimeType: invFileMime || 'text/plain',
      fileSize: invFileSize,
      fileDataUrl: invFileDataUrl,
      xmlContent: invXmlContent,
      notes: invNotes.trim(),
      uploadedAt: new Date().toISOString(),
    };

    onUpdateState((prev) => ({
      ...prev,
      uploadedInvoices: [record, ...prev.uploadedInvoices],
    }));

    setDeclPeriod(record.issueDate.slice(0, 7));
    resetUploadForm();
    setUploadNotice('Factura subida y sumada automáticamente al período del SRI.');
  };

  const handleDeleteUploadedInvoice = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      uploadedInvoices: prev.uploadedInvoices.filter((i) => i.id !== id),
    }));
  };

  const handleDownloadAtsXml = () => {
    const atsXml = buildSriAtsXml(state, declPeriod);
    downloadTextFile(`ATS_${declPeriod}_${state.config.ruc || 'barcito_diana'}.xml`, atsXml, 'application/xml;charset=utf-8');
  };

  const handleDownloadForm104Csv = () => {
    const csv = buildCsvContent(
      ['Concepto Formulario 104 IVA', 'Período', 'Valor USD'],
      [
        ['Ventas Tarifa > 0% (Base Imponible)', declPeriod, monthlySummary.salesTaxedBase.toFixed(2)],
        ['Ventas Tarifa 0%', declPeriod, monthlySummary.salesZeroBase.toFixed(2)],
        ['IVA Cobrado en Ventas (Débito Fiscal)', declPeriod, monthlySummary.salesTaxAmount.toFixed(2)],
        ['Compras Gravadas con Factura (Base Imponible)', declPeriod, monthlySummary.purchasesTaxedBase.toFixed(2)],
        ['Compras Tarifa 0% con Factura', declPeriod, monthlySummary.purchasesZeroBase.toFixed(2)],
        ['IVA Pagado en Compras (Crédito Tributario)', declPeriod, monthlySummary.purchasesTaxAmount.toFixed(2)],
        ['Crédito Tributario Mes Anterior', declPeriod, monthlySummary.prevTaxCredit.toFixed(2)],
        ['Retenciones de IVA Recibidas', declPeriod, monthlySummary.withholdingTax.toFixed(2)],
        ['Impuesto a Pagar al SRI', declPeriod, monthlySummary.taxPayable.toFixed(2)],
        ['Crédito Tributario para Próximo Mes', declPeriod, monthlySummary.nextTaxCredit.toFixed(2)],
      ],
    );
    downloadTextFile(`Resumen_Form104_IVA_${declPeriod}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleSaveDeclaration = (e: React.FormEvent) => {
    e.preventDefault();
    const record: SriDeclaration = {
      id: `decl_${declPeriod}_${Date.now()}`,
      period: declPeriod,
      formCode: '104',
      salesTaxedBase: monthlySummary.salesTaxedBase,
      salesZeroBase: monthlySummary.salesZeroBase,
      salesTaxAmount: monthlySummary.salesTaxAmount,
      purchasesTaxedBase: monthlySummary.purchasesTaxedBase,
      purchasesZeroBase: monthlySummary.purchasesZeroBase,
      purchasesTaxAmount: monthlySummary.purchasesTaxAmount,
      prevTaxCredit: monthlySummary.prevTaxCredit,
      withholdingTax: monthlySummary.withholdingTax,
      taxPayable: monthlySummary.taxPayable,
      nextTaxCredit: monthlySummary.nextTaxCredit,
      status: declStatus,
      sriReceiptNumber: declReceiptNumber.trim(),
      filedAt: new Date().toISOString(),
      notes: declNotes.trim(),
    };

    onUpdateState((prev) => ({
      ...prev,
      sriDeclarations: [
        record,
        ...prev.sriDeclarations.filter((d) => d.period !== declPeriod),
      ],
    }));

    setDeclMsg(`Declaración del período ${declPeriod} guardada como "${declStatus}".`);
    setTimeout(() => setDeclMsg(''), 3500);
  };

  const handleUpdateDeclarationStatus = (id: string, status: SriDeclarationStatus) => {
    onUpdateState((prev) => ({
      ...prev,
      sriDeclarations: prev.sriDeclarations.map((d) => (d.id === id ? { ...d, status } : d)),
    }));
  };

  const handleDeleteDeclaration = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      sriDeclarations: prev.sriDeclarations.filter((d) => d.id !== id),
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
            Comprobantes, Facturas y Declaración SRI
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Emisión electrónica, subida de facturas XML/PDF/foto, Anexo ATS y liquidación Formulario 104
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl">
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
            onClick={() => setSubTab('declarar')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
              subTab === 'declarar'
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-50'
                : 'text-stone-600 dark:text-stone-400'
            }`}
          >
            Subir Facturas y Declarar SRI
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
            Configuración Tributaria e IVA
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
            Los XML, Anexo ATS y cálculos del Formulario 104 ayudan a preparar las declaraciones de <strong>{state.config.businessName}</strong>. El envío legal definitivo se realiza en el portal oficial del SRI o mediante conector backend con tu firma electrónica (.p12).
          </p>
        </div>
      </div>

      {subTab === 'comprobantes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'borrador', label: 'Borradores' },
                { id: 'pendiente', label: 'Pendientes' },
                { id: 'autorizada', label: 'Autorizadas' },
                { id: 'error', label: 'Con Error' },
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
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                        {state.sales.length === 0
                          ? 'Aún no se han emitido comprobantes. Cada venta en el POS genera su ticket, RIDE y XML preliminar.'
                          : 'No hay comprobantes con el estado seleccionado.'}
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((sale) => (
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
                            <option value="error">Error de envío</option>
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'declarar' && (
        <div className="space-y-6">
          {/* Period selector bar */}
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Landmark className="w-5 h-5 text-amber-700 dark:text-amber-400" />
              <div>
                <h3 className="text-sm font-bold font-display">Período Fiscal a Declarar</h3>
                <p className="text-xs text-stone-500">
                  Consolida tus ventas del POS y facturas subidas de compras/gastos del mes
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="sri-period-input" className="text-xs font-medium text-stone-600 dark:text-stone-400">
                Mes fiscal:
              </label>
              <input
                id="sri-period-input"
                type="month"
                value={declPeriod}
                onChange={(e) => setDeclPeriod(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Upload Invoices + Uploaded List */}
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleSaveUploadedInvoice}
                className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
                  <div className="flex items-center gap-2">
                    <FileUp className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    <h3 className="text-base font-bold font-display">
                      Subir Factura (XML SRI, PDF o Foto)
                    </h3>
                  </div>
                  <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Seleccionar archivo</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xml,.pdf,image/*"
                      onChange={handleInvoiceFileSelect}
                      aria-label="Subir archivo de factura XML, PDF o imagen"
                      className="hidden"
                    />
                  </label>
                </div>

                {invFileName && (
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs">
                    <span className="font-medium truncate">Archivo: {invFileName}</span>
                    <span className="font-mono text-stone-500">
                      {(invFileSize / 1024).toFixed(1)} KB
                    </span>
                  </div>
                )}

                {uploadNotice && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
                    {uploadNotice}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Tipo de comprobante</label>
                    <select
                      value={invDirection}
                      onChange={(e) => setInvDirection(e.target.value as UploadedInvoiceDirection)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                    >
                      <option value="compra">Compra / Gasto (Crédito IVA)</option>
                      <option value="venta">Venta Externa (Débito IVA)</option>
                      <option value="nota_credito">Nota de Crédito Compra</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Fecha de emisión</label>
                    <input
                      type="date"
                      required
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Sustento / Categoría</label>
                    <select
                      value={invSustento}
                      onChange={(e) => setInvSustento(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                    >
                      <option value="Inventario / Mercadería">Inventario / Mercadería</option>
                      <option value="Gasto operativo">Gasto operativo / Servicios</option>
                      <option value="Activo / Equipamiento">Activo / Equipamiento</option>
                      <option value="Venta">Venta</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">RUC Emisor / Proveedor</label>
                    <input
                      type="text"
                      value={invRuc}
                      onChange={(e) => setInvRuc(e.target.value)}
                      placeholder="Ej. 0990001112001"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Razón Social / Nombre *</label>
                    <input
                      type="text"
                      required
                      value={invName}
                      onChange={(e) => setInvName(e.target.value)}
                      placeholder="Ej. Cervecería Nacional / Distribuidora"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">N° Factura</label>
                    <input
                      type="text"
                      value={invNumber}
                      onChange={(e) => setInvNumber(e.target.value)}
                      placeholder="001-001-000000123"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Clave de Acceso / Autorización SRI</label>
                    <input
                      type="text"
                      value={invAccessKey}
                      onChange={(e) => setInvAccessKey(e.target.value)}
                      placeholder="49 dígitos (opcional en facturas físicas)"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Subtotal IVA 0% ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invSubtotal0}
                      onChange={(e) => {
                        setInvSubtotal0(e.target.value);
                        recomputeAmountsFromBases(e.target.value, invSubtotalTaxed, invTaxRatePct);
                      }}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Subtotal con IVA ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invSubtotalTaxed}
                      onChange={(e) => {
                        setInvSubtotalTaxed(e.target.value);
                        recomputeAmountsFromBases(invSubtotal0, e.target.value, invTaxRatePct);
                      }}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">% IVA</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={invTaxRatePct}
                      onChange={(e) => {
                        setInvTaxRatePct(e.target.value);
                        recomputeAmountsFromBases(invSubtotal0, invSubtotalTaxed, e.target.value);
                      }}
                      placeholder="Ej. 15"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Valor IVA ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={invTaxAmount}
                      onChange={(e) => setInvTaxAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Total Factura ($) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      required
                      value={invTotal}
                      onChange={(e) => setInvTotal(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Nota opcional</label>
                    <input
                      type="text"
                      value={invNotes}
                      onChange={(e) => setInvNotes(e.target.value)}
                      placeholder="Detalle breve"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <FileUp className="w-4 h-4" />
                  <span>Guardar Factura para Declaración SRI</span>
                </button>
              </form>

              {/* Uploaded invoices list */}
              <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold font-display">
                    Facturas Subidas ({filteredPeriodInvoices.length})
                  </h4>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'Todas' },
                        { id: 'compra', label: 'Compras' },
                        { id: 'venta', label: 'Ventas' },
                        { id: 'nota_credito', label: 'N/C' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setInvFilterDir(f.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                          invFilterDir === f.id
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                            : 'text-stone-500'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-stone-50 dark:bg-stone-900/60 text-stone-500 border-b border-stone-200 dark:border-stone-800">
                      <tr>
                        <th className="text-left px-3 py-2.5 font-medium">Fecha / Tipo</th>
                        <th className="text-left px-3 py-2.5 font-medium">Emisor / Factura</th>
                        <th className="text-right px-3 py-2.5 font-medium">Base / IVA / Total</th>
                        <th className="text-right px-3 py-2.5 font-medium">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {filteredPeriodInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-stone-500">
                            No hay facturas subidas en el período {declPeriod}. Sube un XML, PDF o foto arriba.
                          </td>
                        </tr>
                      ) : (
                        filteredPeriodInvoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <p className="font-mono">{inv.issueDate}</p>
                              <span
                                className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                  inv.direction === 'compra'
                                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                                    : inv.direction === 'venta'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {inv.direction === 'compra'
                                  ? 'Compra'
                                  : inv.direction === 'venta'
                                    ? 'Venta'
                                    : 'N. Crédito'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold">{inv.issuerName}</p>
                              <p className="font-mono text-[11px] text-stone-500">
                                {inv.invoiceNumber} · RUC {inv.issuerRuc || 'S/N'}
                              </p>
                              <p className="text-[10px] text-stone-400 truncate max-w-[200px]">
                                {inv.fileName}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <p className="font-bold">{formatUSD(inv.total)}</p>
                              <p className="text-[10px] text-stone-500">
                                Base {formatUSD(inv.subtotal0 + inv.subtotalTaxed)} · IVA{' '}
                                {formatUSD(inv.taxAmount)}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                              {(inv.xmlContent || inv.fileDataUrl) && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewInvoice(inv)}
                                  aria-label={`Ver adjunto de ${inv.invoiceNumber}`}
                                  className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteUploadedInvoice(inv.id)}
                                aria-label={`Eliminar factura ${inv.invoiceNumber}`}
                                className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right 5 cols: Liquidación Formulario 104 + ATS + Guardar Declaración */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800">
                  <h3 className="text-base font-bold font-display">
                    Liquidación Formulario 104 (IVA)
                  </h3>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800">
                    {declPeriod}
                  </span>
                </div>

                {monthlySummary.purchasesWithoutInvoiceCount > 0 && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
                    Tienes {monthlySummary.purchasesWithoutInvoiceCount} compra(s) en Inventario/Compras este mes sin factura subida aún para crédito tributario.
                  </p>
                )}

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-stone-500">
                      Ventas gravadas ({monthlySummary.posSalesCount} POS + {monthlySummary.uploadedSalesCount} subidas)
                    </span>
                    <span className="font-mono tabular-nums">{formatUSD(monthlySummary.salesTaxedBase)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">Ventas tarifa 0%</span>
                    <span className="font-mono tabular-nums">{formatUSD(monthlySummary.salesZeroBase)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-stone-900 dark:text-stone-100">
                    <span>(+) IVA Cobrado en Ventas</span>
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatUSD(monthlySummary.salesTaxAmount)}
                    </span>
                  </div>

                  <div className="border-t border-stone-200 dark:border-stone-800 my-2 pt-2 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-stone-500">
                        Compras gravadas ({monthlySummary.uploadedPurchasesCount} facturas)
                      </span>
                      <span className="font-mono tabular-nums">{formatUSD(monthlySummary.purchasesTaxedBase)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Compras tarifa 0%</span>
                      <span className="font-mono tabular-nums">{formatUSD(monthlySummary.purchasesZeroBase)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-stone-900 dark:text-stone-100">
                      <span>(-) IVA Pagado en Compras</span>
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        -{formatUSD(monthlySummary.purchasesTaxAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-stone-200 dark:border-stone-800">
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">
                        (-) Crédito trib. mes anterior ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={prevCreditInput}
                        onChange={(e) => setPrevCreditInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">
                        (-) Retenciones IVA ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={withholdingInput}
                        onChange={(e) => setWithholdingInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border mt-2 flex items-center justify-between ${
                      monthlySummary.taxPayable > 0
                        ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50'
                        : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50'
                    }`}
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide">
                        {monthlySummary.taxPayable > 0
                          ? 'Impuesto a Pagar al SRI'
                          : 'Crédito Tributario a Favor'}
                      </p>
                      <p className="text-[11px] text-stone-600 dark:text-stone-400">
                        {monthlySummary.taxPayable > 0
                          ? 'Saldo neto a declarar y pagar en Form. 104'
                          : 'Saldo a arrastrar al siguiente período'}
                      </p>
                    </div>
                    <p className="text-xl font-bold font-mono tabular-nums">
                      {formatUSD(
                        monthlySummary.taxPayable > 0
                          ? monthlySummary.taxPayable
                          : monthlySummary.nextTaxCredit,
                      )}
                    </p>
                  </div>
                </div>

                {/* Export ATS & Form 104 & SRI Portal */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadAtsXml}
                    className="px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Descargar ATS (.xml)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadForm104Csv}
                    className="px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Resumen 104 (.csv)</span>
                  </button>
                </div>

                <a
                  href="https://srienlinea.sri.gob.ec"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 text-stone-800 dark:text-stone-200"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ir al Portal SRI en Línea para presentar</span>
                </a>

                {/* Register declaration */}
                <form
                  onSubmit={handleSaveDeclaration}
                  className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3"
                >
                  <p className="text-xs font-bold">Registrar Declaración del Período</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">Estado</label>
                      <select
                        value={declStatus}
                        onChange={(e) => setDeclStatus(e.target.value as SriDeclarationStatus)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                      >
                        <option value="borrador">Borrador</option>
                        <option value="declarado">Declarado en SRI</option>
                        <option value="pagado">Declarado y Pagado</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-500 mb-1">
                        N° Comprobante / CEP SRI
                      </label>
                      <input
                        type="text"
                        value={declReceiptNumber}
                        onChange={(e) => setDeclReceiptNumber(e.target.value)}
                        placeholder="Ej. 1040987654"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={declNotes}
                    onChange={(e) => setDeclNotes(e.target.value)}
                    placeholder="Observaciones (opcional)"
                    className="w-full px-2.5 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                  />

                  {declMsg && (
                    <p className="text-xs text-green-700 dark:text-green-400 flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{declMsg}</span>
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                  >
                    Guardar Declaración {declPeriod}
                  </button>
                </form>
              </div>

              {/* Declaration History */}
              <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 space-y-3">
                <h4 className="text-sm font-bold font-display">Historial de Declaraciones SRI</h4>
                {state.sriDeclarations.length === 0 ? (
                  <p className="text-xs text-stone-500 py-4 text-center">
                    Aún no has registrado declaraciones mensuales del SRI.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {state.sriDeclarations.map((d) => (
                      <div
                        key={d.id}
                        className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-mono font-bold">
                            Form. 104 · {d.period}
                          </p>
                          <p className="text-stone-500">
                            {d.taxPayable > 0
                              ? `A pagar: ${formatUSD(d.taxPayable)}`
                              : `Crédito favor: ${formatUSD(d.nextTaxCredit)}`}
                            {d.sriReceiptNumber ? ` · CEP ${d.sriReceiptNumber}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={d.status}
                            onChange={(e) =>
                              handleUpdateDeclarationStatus(
                                d.id,
                                e.target.value as SriDeclarationStatus,
                              )
                            }
                            aria-label={`Estado declaración ${d.period}`}
                            className="px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-[11px]"
                          >
                            <option value="borrador">Borrador</option>
                            <option value="declarado">Declarado</option>
                            <option value="pagado">Pagado</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteDeclaration(d.id)}
                            aria-label={`Eliminar declaración ${d.period}`}
                            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'config' && (
        <form
          onSubmit={handleSaveTaxConfig}
          className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 max-w-2xl space-y-4"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h3 className="text-base font-bold font-display">
              Datos Tributarios, Tarifa de IVA y Emisión SRI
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
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Ej. Nombre o Razón Social del propietario"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">RUC (13 dígitos)</label>
              <input
                type="text"
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                placeholder="Ej. 0999999999001"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="default-iva-pct" className="block text-xs font-medium mb-1">
                Tarifa de IVA por defecto (%)
              </label>
              <input
                id="default-iva-pct"
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={defaultTaxRatePct}
                onChange={(e) => setDefaultTaxRatePct(e.target.value)}
                placeholder="Vacío o ej. 15 ó 0"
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
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Dirección Matriz</label>
              <input
                type="text"
                value={mainAddress}
                onChange={(e) => setMainAddress(e.target.value)}
                placeholder="Dirección principal del local"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Dirección Sucursal / Establecimiento</label>
              <input
                type="text"
                value={branchAddress}
                onChange={(e) => setBranchAddress(e.target.value)}
                placeholder="Dirección del punto de emisión"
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

      {/* Preview Modal for Uploaded Invoice Attachment */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
              <div>
                <h3 className="text-base font-bold font-display">
                  {previewInvoice.issuerName} · {previewInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-stone-500">{previewInvoice.fileName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium"
              >
                Cerrar
              </button>
            </div>

            {previewInvoice.xmlContent ? (
              <div className="space-y-2">
                <pre className="p-3 rounded-xl bg-stone-900 text-stone-100 text-[11px] font-mono overflow-x-auto max-h-80">
                  {previewInvoice.xmlContent}
                </pre>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      previewInvoice.fileName || `${previewInvoice.invoiceNumber}.xml`,
                      previewInvoice.xmlContent || '',
                      'application/xml;charset=utf-8',
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar XML</span>
                </button>
              </div>
            ) : previewInvoice.fileDataUrl?.startsWith('data:image/') ? (
              <img
                src={previewInvoice.fileDataUrl}
                alt={`Factura ${previewInvoice.invoiceNumber}`}
                className="max-h-96 mx-auto rounded-xl border border-stone-200 dark:border-stone-700"
              />
            ) : previewInvoice.fileDataUrl ? (
              <div className="space-y-3 text-center py-6">
                <p className="text-xs text-stone-500">Documento adjunto listo para descargar.</p>
                <a
                  href={previewInvoice.fileDataUrl}
                  download={previewInvoice.fileName || 'factura.pdf'}
                  className="px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar {previewInvoice.fileName}</span>
                </a>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
