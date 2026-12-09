import { useEffect, useMemo, useState } from "react";
import { FileWarning } from "lucide-react";
import readXlsxFile from "read-excel-file/browser";
import type { SheetData } from "read-excel-file/browser";
import { Skeleton } from "@/components/ui/skeleton";

const MAX_ROWS = 200;
const MAX_COLUMNS = 30;

interface ViewerSheet {
  name: string;
  data: SheetData;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

export default function XlsxViewer({ url }: { url: string }) {
  const [sheets, setSheets] = useState<ViewerSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("The spreadsheet could not be downloaded.");
        const buffer = await response.arrayBuffer();
        if (cancelled) return;
        const parsed = await readXlsxFile(buffer);
        if (cancelled) return;
        setSheets(parsed.map((sheet) => ({ name: sheet.sheet, data: sheet.data })));
        setSheetIndex(0);
        setLoading(false);
      } catch (cause) {
        if (cancelled || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The spreadsheet could not be opened.");
        setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url]);

  const sheet = sheets[sheetIndex];
  const rows = useMemo(
    () =>
      (sheet?.data ?? []).slice(0, MAX_ROWS).map((row) => row.slice(0, MAX_COLUMNS).map(cellText)),
    [sheet],
  );
  const totalRows = sheet?.data.length ?? 0;
  const totalColumns = sheet?.data.reduce((max, row) => Math.max(max, row.length), 0) ?? 0;
  const truncated = totalRows > MAX_ROWS || totalColumns > MAX_COLUMNS;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {sheets.length > 1 ? (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/70 px-3 py-2">
          {sheets.map((entry, index) => (
            <button
              key={entry.name}
              type="button"
              onClick={() => setSheetIndex(index)}
              aria-pressed={index === sheetIndex}
              className={`shrink-0 rounded-md px-2 py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                index === sheetIndex
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {entry.name}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <FileWarning className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-[13px] font-medium">Could not open this spreadsheet</p>
          <p className="max-w-sm text-[12px] text-muted-foreground">{error}</p>
        </div>
      ) : loading ? (
        <div className="flex-1 p-4">
          <Skeleton className="h-[60vh] w-full rounded-lg" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <table className="w-max min-w-full border-collapse text-left text-[11px]">
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className={rowIndex === 0 ? "bg-muted/70" : undefined}>
                  {row.map((cell, columnIndex) => (
                    <td
                      key={columnIndex}
                      className="max-w-[240px] truncate border border-border/60 px-2 py-1 text-foreground/90"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {truncated ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Showing the first {MAX_ROWS} rows and {MAX_COLUMNS} columns. Download the file to see
              everything.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
