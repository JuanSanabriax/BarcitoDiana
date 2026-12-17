import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
  headerClassName?: string;
}

interface DataTableShellProps<T> {
  rows: T[];
  columns: TableColumn<T>[];
  rowKey: (row: T) => string;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  filterSlot?: React.ReactNode;
  toolbarRight?: React.ReactNode;
  pageSize?: number;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: { label: string; onClick: () => void };
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  onRowClick?: (row: T) => void;
}

export function DataTableShell<T>({
  rows,
  columns,
  rowKey,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Buscar...',
  filterSlot,
  toolbarRight,
  pageSize = 15,
  loading = false,
  emptyTitle = 'Sin registros',
  emptyDescription = 'Aún no hay elementos para mostrar con los criterios actuales.',
  emptyAction,
  defaultSort,
  onRowClick,
}: DataTableShellProps<T>) {
  const [sortState, setSortState] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(
    defaultSort || null
  );
  const [page, setPage] = useState(1);

  const sortedRows = useMemo(() => {
    if (!sortState) return rows;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col?.sortValue) return rows;
    const getVal = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), 'es', { numeric: true });
      }
      return sortState.dir === 'asc' ? cmp : -cmp;
    });
  }, [rows, columns, sortState]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const toggleSort = (key: string) => {
    setPage(1);
    setSortState((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  return (
    <div className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg overflow-hidden">
      {(onSearchChange || filterSlot || toolbarRight) && (
        <div className="px-4 py-3 border-b border-[#E7E5E4] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[200px]">
            {onSearchChange && (
              <div className="relative flex-1 max-w-xs min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery ?? ''}
                  onChange={(e) => {
                    setPage(1);
                    onSearchChange(e.target.value);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs text-[#18181B] dark:text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-[#9A3412]"
                />
              </div>
            )}
            {filterSlot}
          </div>
          {toolbarRight && <div className="flex items-center gap-2 shrink-0">{toolbarRight}</div>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-[#52525B] dark:text-[#A1A1AA]">
              {columns.map((col) => {
                const alignCls =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                    ? 'text-center'
                    : 'text-left';
                const sortable = Boolean(col.sortValue);
                const isSorted = sortState?.key === col.key;
                return (
                  <th
                    key={col.key}
                    className={`py-2.5 px-3 font-medium whitespace-nowrap ${alignCls} ${
                      col.headerClassName || ''
                    }`}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-[#18181B] dark:hover:text-[#FAFAFA] transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortState?.dir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-[#9A3412]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[#9A3412]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-40" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7E5E4] dark:divide-[#27272A]">
            {loading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <tr key={`skeleton_${idx}`} className="h-11">
                  {columns.map((col) => (
                    <td key={col.key} className="px-3 py-2.5">
                      <div className="h-3.5 rounded bg-[#E7E5E4]/60 dark:bg-[#27272A] animate-pulse w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-[#18181B] dark:text-[#FAFAFA]">
                    {emptyTitle}
                  </p>
                  <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-1 max-w-md mx-auto">
                    {emptyDescription}
                  </p>
                  {emptyAction && (
                    <button
                      type="button"
                      onClick={emptyAction.onClick}
                      className="mt-4 px-3.5 py-2 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium transition-colors"
                    >
                      {emptyAction.label}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors ${
                    onRowClick
                      ? 'cursor-pointer hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]'
                      : 'hover:bg-[#FAFAFA]/70 dark:hover:bg-[#18181B]/70'
                  }`}
                >
                  {columns.map((col) => {
                    const alignCls =
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';
                    return (
                      <td key={col.key} className={`py-2.5 px-3 ${alignCls} ${col.className || ''}`}>
                        {col.render(row)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && sortedRows.length > 0 && (
        <div className="px-4 py-2.5 border-t border-[#E7E5E4] dark:border-[#27272A] flex items-center justify-between gap-3 text-xs text-[#71717A] dark:text-[#A1A1AA]">
          <span className="tabular-nums">
            Mostrando {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedRows.length)} de{' '}
            {sortedRows.length}
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Página anterior"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] disabled:opacity-40 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono tabular-nums text-[#18181B] dark:text-[#FAFAFA]">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Página siguiente"
                className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] disabled:opacity-40 hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
