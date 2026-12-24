import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Text } from "../components/Text";
import { SafeLink } from "../components/SafeLink";
import { Pagination } from "../components/Pagination";
import {
  SortableHeader,
  SortLiveRegion,
  formatSortAnnouncement,
} from "../components/SortableHeader";
import { listAllActivity, listTransactionsPage, type VaultActivityRecord } from "../services/vaultService";
import { isApiEnabled } from "../services/api";
import { formatDateTime, formatUsdc } from "../utils/format";
import { useOnRecovered } from "../hooks/useOnRecovered";
import { useTransactionsPage } from "../hooks/useTransactionsPage";
import { exportTransactionsCsv } from "../utils/csv";
import { getExplorerTxUrl } from "../utils/explorer";
import { isValidTxHash } from "../utils/vaultState";
import { truncateMiddle } from "../utils/truncate";
import { useWallet } from "../context/WalletContext";
import { paginate } from "../utils/paginate";
import { computeTxTotals } from "../utils/txTotals";
import {
  sortTransactions,
  type TransactionSortDir,
  type TransactionSortKey,
} from "../utils/sortTransactions";
import {
  TRANSACTIONS_PAGE_SIZE_OPTIONS,
  persistTransactionsPageSize,
  readTransactionsPageSize,
} from "../utils/pageSizePref";
import {
  parseTransactionsQuery,
  SERVER_TRANSACTION_SORT_KEYS,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
} from "../utils/transactionsQuery";

type NetworkName = Parameters<typeof getExplorerTxUrl>[1];
const TRANSACTION_EXPORT_CAP = 5_000;
type TransactionFilterField = "type" | "dateFrom" | "dateTo" | "amountMin" | "amountMax";

function dateTimeLocalValue(value: string | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "";
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function dateTimeApiValue(value: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : value;
}

function getTransactionFilterField(message: string | null): TransactionFilterField {
  if (/date_from/i.test(message ?? "")) return "dateFrom";
  if (/date_to/i.test(message ?? "")) return "dateTo";
  if (/amount_max/i.test(message ?? "")) return "amountMax";
  if (/amount_min/i.test(message ?? "")) return "amountMin";
  return "type";
}

const LABEL: Record<VaultActivityRecord["type"], string> = {
  create: "Vault created",
  validate: "Milestone validated",
  release: "Funds released",
  redirect: "Funds redirected",
  cancel: "Vault cancelled",
  unknown: "Unknown activity",
};

function TxHashCell({ hash, network }: { hash: string | undefined | null; network: NetworkName }) {
  if (!hash || typeof hash !== "string") return <span>—</span>;
  if (!isValidTxHash(hash)) return <span>{truncateMiddle(hash, 8, 6)}</span>;
  return (
    <SafeLink href={getExplorerTxUrl(hash, network)} title={hash}>
      {truncateMiddle(hash, 8, 6)}
    </SafeLink>
  );
}

export default function Transactions() {
  const { network, isDemo } = useWallet();
  const apiMode = isApiEnabled() && !isDemo;
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseTransactionsQuery(searchParams);
  const [fixtureRows, setFixtureRows] = useState<VaultActivityRecord[] | null>(null);
  const [fixtureError, setFixtureError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string>("");
  const [sortAnnouncement, setSortAnnouncement] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [pageSize, setPageSize] = useState(() => readTransactionsPageSize());

  const apiQuery = useMemo(() => ({
    type: query.type,
    sort: query.sort,
    dir: query.dir,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    amountMin: query.amountMin,
    amountMax: query.amountMax,
  }), [query.amountMax, query.amountMin, query.dateFrom, query.dateTo, query.dir, query.sort, query.type]);
  const apiPage = useTransactionsPage({
    query: apiQuery,
    page: query.page,
    pageSize,
    cursor: query.cursor,
    enabled: apiMode,
    scope: network ?? undefined,
  });

  const refetchFixtures = useCallback(() => setReloadVersion((version) => version + 1), []);

  useEffect(() => {
    if (apiMode) {
      setFixtureRows(null);
      setFixtureError(null);
      return;
    }

    let cancelled = false;
    setFixtureError(null);
    listAllActivity()
      .then((activity) => {
        if (!cancelled) setFixtureRows(activity);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFixtureError(error instanceof Error ? error.message : "Could not load activity.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiMode, reloadVersion, network]);

  useOnRecovered(refetchFixtures);

  useEffect(() => {
    if (apiMode && query.sort === "fee") {
      const next = new URLSearchParams(searchParams);
      next.set("sort", "timestamp");
      next.delete("page");
      next.delete("cursor");
      setSearchParams(next, { replace: true });
    }
  }, [apiMode, query.sort, searchParams, setSearchParams]);

  useEffect(() => {
    if (apiMode && query.status !== "all") {
      const next = new URLSearchParams(searchParams);
      next.delete("status");
      next.delete("page");
      next.delete("cursor");
      setSearchParams(next, { replace: true });
    }
  }, [apiMode, query.status, searchParams, setSearchParams]);

  useEffect(() => {
    if (apiMode && apiPage.error?.startsWith("This transaction page is no longer available")) {
      const next = new URLSearchParams(searchParams);
      next.delete("page");
      next.delete("cursor");
      setSearchParams(next, { replace: true });
    }
  }, [apiMode, apiPage.error, searchParams, setSearchParams]);

  const fixtureFilteredRows = useMemo(
    () =>
      (fixtureRows ?? []).filter(
        (row) =>
          (query.type === "all" || row.type === query.type) &&
          (query.status === "all" || row.status === query.status),
      ),
    [fixtureRows, query.type, query.status],
  );
  const fixtureSortedRows = useMemo(
    () => sortTransactions(fixtureFilteredRows, query.sort, query.dir),
    [fixtureFilteredRows, query.sort, query.dir],
  );
  const totals = useMemo(() => computeTxTotals(fixtureFilteredRows), [fixtureFilteredRows]);
  const fixturePagination = useMemo(
    () => paginate(fixtureSortedRows, query.page, pageSize),
    [fixtureSortedRows, query.page, pageSize],
  );

  const visibleRows = apiMode
    ? apiPage.rows ?? []
    : fixturePagination.items;
  const rowsLoaded = apiMode ? apiPage.rows !== null : fixtureRows !== null;
  const loading = apiMode ? apiPage.loading : fixtureRows === null && !fixtureError;
  const error = apiMode ? apiPage.error : fixtureError;
  const filterErrorField = apiPage.invalidFilter ? getTransactionFilterField(error) : null;

  const updateQuery = useCallback(
    (key: string, value: string, resetPage = false) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      if (resetPage) {
        next.delete("page");
        next.delete("cursor");
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleSort = useCallback(
    (key: TransactionSortKey, nextDir: TransactionSortDir, label: string) => {
      const next = new URLSearchParams(searchParams);
      next.set("sort", key);
      next.set("dir", nextDir);
      next.delete("page");
      next.delete("cursor");
      setSearchParams(next, { replace: true });
      setSortAnnouncement(formatSortAnnouncement(label, nextDir));
    },
    [searchParams, setSearchParams],
  );

  const goToPage = useCallback(
    (page: number) => {
      if (!apiMode) {
        updateQuery("page", page > 1 ? String(page) : "");
        return;
      }
      const cursor = page === 1
        ? ""
        : page === query.page + 1
          ? apiPage.nextCursor ?? ""
          : apiPage.getCursorForPage(page) ?? "";
      const next = new URLSearchParams(searchParams);
      if (page > 1) next.set("page", String(page));
      else next.delete("page");
      if (cursor) next.set("cursor", cursor);
      else next.delete("cursor");
      setSearchParams(next, { replace: true });
    },
    [apiMode, apiPage.getCursorForPage, apiPage.nextCursor, query.page, searchParams, setSearchParams, updateQuery],
  );

  useEffect(() => {
    if (!apiMode && fixtureRows !== null && query.page !== fixturePagination.currentPage) {
      goToPage(fixturePagination.currentPage);
    }
  }, [apiMode, fixtureRows, query.page, fixturePagination.currentPage, goToPage]);

  const updatePageSize = (size: number) => {
    setPageSize(persistTransactionsPageSize(size));
    goToPage(1);
  };

  const handleExport = async () => {
    setExportMessage("");
    setExporting(true);
    try {
      let exportRows: VaultActivityRecord[];
      let truncated = false;
      if (!apiMode) {
        exportRows = fixtureRows ?? [];
      } else {
        exportRows = [];
        let cursor: string | undefined;
        let hasMore = true;
        while (hasMore && exportRows.length < TRANSACTION_EXPORT_CAP) {
          const page = await listTransactionsPage(apiQuery, {
            cursor,
            limit: Math.min(100, TRANSACTION_EXPORT_CAP - exportRows.length),
            resolveVaultNames: false,
          });
          exportRows.push(...page.rows.slice(0, TRANSACTION_EXPORT_CAP - exportRows.length));
          hasMore = page.hasMore;
          cursor = page.nextCursor ?? undefined;
        }
        truncated = hasMore && exportRows.length >= TRANSACTION_EXPORT_CAP;
      }
      if (exportRows.length === 0) {
        setExportMessage("No transactions to export.");
        return;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      exportTransactionsCsv(exportRows, `transactions-${stamp}.csv`);
      setExportMessage(
        truncated
          ? `Exported ${exportRows.length} transactions. The export was truncated at ${TRANSACTION_EXPORT_CAP} rows.`
          : `Exported ${exportRows.length} transactions.`,
      );
    } catch (exportError: unknown) {
      setExportMessage(exportError instanceof Error ? exportError.message : "Could not export transactions.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "var(--spacing-4)" }}>
      <Text role="title" as="h1">Transactions</Text>
      <p style={{ color: "var(--muted)" }}>Every create, validate, release and redirect across your vaults.</p>
      <button type="button" onClick={handleExport} disabled={exporting || !rowsLoaded || visibleRows.length === 0}>
        {exporting ? "Exporting…" : "Export CSV"}
      </button>
      <div aria-live="polite">{exportMessage}</div>
      {error && !apiPage.invalidFilter && <p role="alert">{error}</p>}
      {!rowsLoaded && !error && <p aria-live="polite">Loading activity...</p>}
      {(rowsLoaded || error) && (
        <>
          <section
            aria-label="Transaction filters"
            style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "16px 0" }}
          >
            <label>
              Event type{" "}
              <select
                aria-label="Filter by event type"
                value={query.type}
                onChange={(event) => updateQuery("type", event.target.value === "all" ? "" : event.target.value, true)}
                aria-invalid={apiMode && filterErrorField === "type" ? true : undefined}
                aria-describedby={apiMode && filterErrorField === "type" ? "transaction-filter-error" : undefined}
              >
                <option value="all">All event types</option>
                {TRANSACTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              {apiMode && filterErrorField === "type" && error && (
                <span id="transaction-filter-error" role="alert" style={{ display: "block", color: "var(--danger)" }}>
                  {error}
                </span>
              )}
            </label>
            <label>
              Status{" "}
              <select
                aria-label="Filter by status"
                value={query.status}
                disabled={apiMode}
                onChange={(event) => updateQuery("status", event.target.value === "all" ? "" : event.target.value, true)}
              >
                <option value="all">All statuses</option>
                {TRANSACTION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
              {apiMode && <span className="sr-only">Status filtering is not supported by the transactions API.</span>}
            </label>
            <label>
              Date from{" "}
              <input
                type="datetime-local"
                aria-label="Filter transactions from date"
                value={dateTimeLocalValue(query.dateFrom)}
                onChange={(event) => updateQuery("date_from", dateTimeApiValue(event.target.value), true)}
                aria-invalid={apiMode && filterErrorField === "dateFrom" ? true : undefined}
                aria-describedby={apiMode && filterErrorField === "dateFrom" ? "transaction-date-from-error" : undefined}
              />
              {apiMode && filterErrorField === "dateFrom" && error && (
                <span id="transaction-date-from-error" role="alert">{error}</span>
              )}
            </label>
            <label>
              Date to{" "}
              <input
                type="datetime-local"
                aria-label="Filter transactions to date"
                value={dateTimeLocalValue(query.dateTo)}
                onChange={(event) => updateQuery("date_to", dateTimeApiValue(event.target.value), true)}
                aria-invalid={apiMode && filterErrorField === "dateTo" ? true : undefined}
                aria-describedby={apiMode && filterErrorField === "dateTo" ? "transaction-date-to-error" : undefined}
              />
              {apiMode && filterErrorField === "dateTo" && error && (
                <span id="transaction-date-to-error" role="alert">{error}</span>
              )}
            </label>
            <label>
              Minimum amount{" "}
              <input
                type="number"
                min="0"
                step="any"
                aria-label="Filter transactions by minimum amount"
                value={query.amountMin ?? ""}
                onChange={(event) => updateQuery("amount_min", event.target.value, true)}
                aria-invalid={apiMode && filterErrorField === "amountMin" ? true : undefined}
                aria-describedby={apiMode && filterErrorField === "amountMin" ? "transaction-amount-min-error" : undefined}
              />
              {apiMode && filterErrorField === "amountMin" && error && (
                <span id="transaction-amount-min-error" role="alert">{error}</span>
              )}
            </label>
            <label>
              Maximum amount{" "}
              <input
                type="number"
                min="0"
                step="any"
                aria-label="Filter transactions by maximum amount"
                value={query.amountMax ?? ""}
                onChange={(event) => updateQuery("amount_max", event.target.value, true)}
                aria-invalid={apiMode && filterErrorField === "amountMax" ? true : undefined}
                aria-describedby={apiMode && filterErrorField === "amountMax" ? "transaction-amount-max-error" : undefined}
              />
              {apiMode && filterErrorField === "amountMax" && error && (
                <span id="transaction-amount-max-error" role="alert">{error}</span>
              )}
            </label>
            <label>
              Page size{" "}
              <select
                aria-label="Transactions page size"
                value={pageSize}
                onChange={(event) => updatePageSize(Number(event.target.value))}
              >
                {TRANSACTIONS_PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size} per page</option>
                ))}
              </select>
            </label>
          </section>
          {visibleRows.length === 0 && !loading && !error && (
            !apiMode && fixtureRows?.length === 0
              ? <p>No activity yet. <Link to="/vaults/create">Create a vault</Link>.</p>
              : <p>No transactions match the selected filters.</p>
          )}
          <SortLiveRegion message={sortAnnouncement} />
          {loading && <p aria-live="polite">Loading activity...</p>}
          <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 740 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                <SortableHeader
                  columnKey="timestamp"
                  label="When"
                  announcementLabel="when"
                  activeKey={query.sort}
                  dir={query.dir}
                  defaultDir="desc"
                  onSort={handleSort}
                />
                <SortableHeader
                  columnKey="type"
                  label="Event"
                  announcementLabel="event"
                  activeKey={query.sort}
                  dir={query.dir}
                  defaultDir="asc"
                  onSort={handleSort}
                />
                <th scope="col" style={{ padding: 8 }}>Vault</th>
                <SortableHeader
                  columnKey="amount"
                  label="Amount (USDC)"
                  announcementLabel="amount"
                  activeKey={query.sort}
                  dir={query.dir}
                  defaultDir="asc"
                  align="right"
                  onSort={handleSort}
                />
                <th scope="col" style={{ padding: 8 }}>Hash</th>
                <th scope="col" style={{ padding: 8 }}>Status</th>
                {apiMode && !SERVER_TRANSACTION_SORT_KEYS.includes("fee") ? (
                  <th scope="col" style={{ padding: 8, textAlign: "right" }}>Fee (USDC)</th>
                ) : (
                  <SortableHeader
                    columnKey="fee"
                    label="Fee (USDC)"
                    announcementLabel="fee"
                    activeKey={query.sort}
                    dir={query.dir}
                    defaultDir="asc"
                    align="right"
                    onSort={handleSort}
                  />
                )}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.id} style={{ borderTop: "1px solid var(--border, #8883)" }}>
                  <td style={{ padding: 8, whiteSpace: "nowrap" }}>{formatDateTime(row.timestamp)}</td>
                  <td style={{ padding: 8 }}>{LABEL[row.type] ?? row.type}</td>
                  <td style={{ padding: 8 }}>{row.vault}</td>
                  <td style={{ padding: 8, textAlign: "right" }}>{formatUsdc(row.amount)}</td>
                  <td style={{ padding: 8, fontFamily: "monospace" }}>
                    <TxHashCell hash={row.hash} network={network} />
                  </td>
                  <td style={{ padding: 8 }}>{row.status ?? "—"}</td>
                  <td style={{ padding: 8, textAlign: "right" }}>
                    {row.fee == null ? "—" : formatUsdc(row.fee)}
                  </td>
                </tr>
              ))}
            </tbody>
            {apiMode ? apiPage.total !== undefined ? (
              <tfoot>
                <tr style={{ borderTop: "2px solid var(--border, #8883)", fontWeight: 600 }}>
                  <td style={{ padding: 8 }} colSpan={7}>Total transactions ({apiPage.total})</td>
                </tr>
              </tfoot>
            ) : null : (
              <tfoot>
                <tr style={{ borderTop: "2px solid var(--border, #8883)", fontWeight: 600 }}>
                  <td style={{ padding: 8 }} colSpan={3}>
                    Filtered total ({totals.count} {totals.count === 1 ? "transaction" : "transactions"})
                  </td>
                  <td style={{ padding: 8, textAlign: "right" }}>{formatUsdc(totals.totalAmount)}</td>
                  <td />
                  <td />
                  <td style={{ padding: 8, textAlign: "right" }}>{formatUsdc(totals.totalFees)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          </div>
          {apiMode ? (query.page > 1 || apiPage.hasMore) && (
            <nav aria-label="Transactions pagination" className="flex items-center justify-center gap-3">
              <button type="button" onClick={() => goToPage(query.page - 1)} disabled={query.page <= 1}>
                Previous
              </button>
              <span aria-live="polite">Page {query.page}</span>
              <button type="button" onClick={() => goToPage(query.page + 1)} disabled={!apiPage.hasMore}>
                Next
              </button>
            </nav>
          ) : fixturePagination.pageCount > 1 ? (
            <Pagination pagination={fixturePagination} onPageChange={goToPage} ariaLabel="Transactions pagination" />
          ) : null}
        </>
      )}
    </div>
  );
}
