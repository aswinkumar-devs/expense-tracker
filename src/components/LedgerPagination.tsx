import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';

type Props = {
  page: number;
  totalItems: number;
  pageSize?: number;
  showAll: boolean;
  unitLabel?: string;
  onPageChange: (nextPage: number) => void;
  onToggleShowAll: () => void;
  onJumpToReport?: () => void;
};

export function LedgerPagination({
  page,
  totalItems,
  pageSize = 5,
  showAll,
  unitLabel = 'days',
  onPageChange,
  onToggleShowAll,
  onJumpToReport,
}: Props) {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const start = safePage * pageSize + 1;
  const end = Math.min(totalItems, (safePage + 1) * pageSize);

  return (
    <div className="space-y-1.5">
      {showAll ? (
        <div className="panel !p-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="pl-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Showing all <b className="text-slate-900 dark:text-white">{totalItems}</b> {unitLabel}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onJumpToReport && (
              <button
                type="button"
                onClick={onJumpToReport}
                className="inline-flex items-center gap-1 rounded-xl border border-blue-200/75 dark:border-blue-400/20 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/75 dark:hover:bg-white/10 transition"
              >
                <ArrowDown size={12} /> Report
              </button>
            )}
            <button
              type="button"
              onClick={onToggleShowAll}
              className="rounded-xl bg-blue-50 dark:bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-500/25 active:scale-95 transition"
            >
              Show {pageSize} / page
            </button>
          </div>
        </div>
      ) : (
        <div className="panel !p-1.5 flex items-center justify-between gap-1.5 text-xs">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => onPageChange(Math.max(0, safePage - 1))}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/80 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none active:scale-95 transition"
          >
            <ChevronLeft size={14} /> Back
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span
              title={`Showing ${start}–${end} of ${totalItems} ${unitLabel}`}
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap"
            >
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              onClick={onToggleShowAll}
              className="rounded-xl bg-blue-50 dark:bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-500/25 active:scale-95 transition whitespace-nowrap"
            >
              Show all ({totalItems})
            </button>
          </div>

          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => onPageChange(Math.min(totalPages - 1, safePage + 1))}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/80 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none active:scale-95 transition"
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
