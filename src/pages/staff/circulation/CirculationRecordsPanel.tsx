import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Button,
  CustomSelect,
  EmptyState,
  LoadingState,
  Modal,
  Pagination,
  SearchInput,
  Status,
} from "../../../design-system";
import { circulationService } from "../../../services/circulation.service";
import type { CirculationHistoryItemDto, PageResponse } from "../../../types/api";
import { formatDateTimeVi, formatDateVi } from "../../../utils/mappers";

const STATUS_OPTIONS = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "BORROWING", label: "Đang mượn" },
  { value: "OVERDUE", label: "Đang quá hạn" },
  { value: "RENEWED", label: "Đã gia hạn" },
  { value: "RETURNED_ON_TIME", label: "Đã trả đúng hạn" },
  { value: "RETURNED_LATE", label: "Trả muộn" },
] as const;

type QuickRange = "ALL" | "TODAY" | "WEEK" | "MONTH";

function toIsoLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getRangeDates(range: QuickRange): { fromDate: string; toDate: string } {
  if (range === "ALL") return { fromDate: "", toDate: "" };
  const today = new Date();
  const end = toIsoLocalDate(today);
  const startDate = new Date(today);
  if (range === "WEEK") startDate.setDate(today.getDate() - 6);
  else if (range === "MONTH") startDate.setDate(today.getDate() - 29);
  return { fromDate: toIsoLocalDate(startDate), toDate: end };
}

function statusMeta(status: string): { tone: "success" | "warning" | "error" | "neutral"; label: string } {
  switch (status) {
    case "OVERDUE":
      return { tone: "error", label: "Quá hạn" };
    case "RETURNED":
      return { tone: "success", label: "Đã trả" };
    case "RETURNED_LATE":
      return { tone: "warning", label: "Trả muộn" };
    case "BORROWING":
      return { tone: "neutral", label: "Đang mượn" };
    default:
      return { tone: "neutral", label: status || "—" };
  }
}

export default function CirculationRecordsPanel({ refreshToken }: { refreshToken: number }) {
  const navigate = useNavigate();
  const [draftKeyword, setDraftKeyword] = useState("");
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [quickRange, setQuickRange] = useState<QuickRange>("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);
  const [revision, setRevision] = useState(0);
  const [load, setLoad] = useState<{
    key: string;
    result?: PageResponse<CirculationHistoryItemDto>;
    error?: string;
  }>();
  const [detailItem, setDetailItem] = useState<CirculationHistoryItemDto | null>(null);

  const requestKey = `${keyword}:${status}:${fromDate}:${toDate}:${page}:${pageSize}:${revision}:${refreshToken}`;
  const result = load?.key === requestKey ? load.result : undefined;
  const loadError = load?.key === requestKey ? load.error : undefined;

  useEffect(() => {
    let active = true;
    circulationService
      .searchCirculationRecords({
        keyword: keyword || undefined,
        status: status || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        page,
        size: pageSize,
      })
      .then((data) => {
        if (active) setLoad({ key: requestKey, result: data });
      })
      .catch((error: unknown) => {
        if (active) {
          setLoad({
            key: requestKey,
            error: error instanceof Error ? error.message : "Không tải được danh sách lượt mượn trả.",
          });
        }
      });
    return () => { active = false; };
  }, [fromDate, keyword, page, pageSize, requestKey, status, toDate]);

  const applyQuickRange = (range: QuickRange) => {
    setQuickRange(range);
    const { fromDate: nextFrom, toDate: nextTo } = getRangeDates(range);
    setFromDate(nextFrom);
    setToDate(nextTo);
    setPage(0);
  };

  const resetFilters = () => {
    setDraftKeyword("");
    setKeyword("");
    setStatus("");
    setQuickRange("ALL");
    setFromDate("");
    setToDate("");
    setPage(0);
  };

  const hasFilters = Boolean(keyword || status || fromDate || toDate);

  return (
    <section className="transaction-table-panel circulation-records-panel">
      <div className="transaction-panel-heading">
        <div>
          <h2>Tra cứu lượt mượn, trả và gia hạn</h2>
          <p>
            {result
              ? `${result.totalElements.toLocaleString("vi-VN")} lượt giao dịch được ghi nhận`
              : "Theo dõi người đang mượn sách, lịch sử hoàn trả, số lần gia hạn và phí phạt."}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setRevision((v) => v + 1)}>
          Làm mới
        </Button>
      </div>

      <div className="circulation-records-filters">
        <form
          className="records-search-row"
          onSubmit={(event) => {
            event.preventDefault();
            const next = draftKeyword.trim();
            setPage(0);
            if (next === keyword) setRevision((v) => v + 1);
            else setKeyword(next);
          }}
        >
          <SearchInput
            value={draftKeyword}
            onChange={(event) => setDraftKeyword(event.target.value)}
            placeholder="Tìm theo tên sách, mã vạch, mã bạn đọc, họ tên hoặc email..."
          />
          <CustomSelect
            aria-label="Lọc trạng thái lượt mượn"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || "ALL"} value={opt.value}>{opt.label}</option>
            ))}
          </CustomSelect>
          <Button type="submit" icon="search">Tìm kiếm</Button>
          {hasFilters && (
            <Button type="button" variant="ghost" onClick={resetFilters}>
              Đặt lại
            </Button>
          )}
        </form>

        <div className="records-date-row">
          <div className="history-quick-pills" role="group" aria-label="Lọc nhanh theo thời gian">
            {(
              [
                ["ALL", "Tất cả"],
                ["TODAY", "Hôm nay"],
                ["WEEK", "7 ngày qua"],
                ["MONTH", "30 ngày qua"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={quickRange === key ? "active" : ""}
                onClick={() => applyQuickRange(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="history-date-inputs">
            <label>
              <span>Từ ngày</span>
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(event) => {
                  setQuickRange("ALL");
                  setFromDate(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              <span>Đến ngày</span>
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => {
                  setQuickRange("ALL");
                  setToDate(event.target.value);
                  setPage(0);
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {loadError ? (
        <EmptyState
          size="sm"
          tone="error"
          title="Không tải được danh sách lượt mượn trả"
          description={loadError}
          action={<Button size="sm" onClick={() => setRevision((v) => v + 1)}>Thử lại</Button>}
        />
      ) : !result ? (
        <LoadingState size="sm" variant="table" count={6} title="Đang tải danh sách lượt mượn trả…" />
      ) : result.items.length === 0 ? (
        <EmptyState
          size="sm"
          icon="book"
          title="Không có lượt mượn trả phù hợp"
          description={hasFilters ? "Thử thay đổi từ khóa, trạng thái hoặc khoảng thời gian lọc." : "Chưa có lượt mượn trả nào trong hệ thống."}
          action={hasFilters ? <Button size="sm" variant="secondary" onClick={resetFilters}>Xóa bộ lọc</Button> : undefined}
        />
      ) : (
        <>
          <div className="transaction-table-wrap">
            <table className="transaction-table circulation-records-table">
              <thead>
                <tr>
                  <th>Tài liệu &amp; Mã cá biệt</th>
                  <th>Bạn đọc</th>
                  <th>Ngày mượn</th>
                  <th>Hạn trả</th>
                  <th>Ngày trả</th>
                  <th>Gia hạn</th>
                  <th>Tiền phạt</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => {
                  const meta = statusMeta(item.status);
                  return (
                    <tr key={item.circulationId}>
                      <td>
                        <div className="records-doc-cell">
                          <button
                            type="button"
                            className="link-button records-doc-link"
                            onClick={() => navigate(`/reader/book-detail?id=${encodeURIComponent(item.documentId)}`)}
                          >
                            {item.documentTitle}
                          </button>
                          <small>
                            <code>{item.barcode}</code>
                            {item.shelfLocation ? ` · ${item.shelfLocation}` : ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="records-user-cell">
                          <strong>{item.userFullName || "—"}</strong>
                          <small><code>{item.userCode || "—"}</code></small>
                        </div>
                      </td>
                      <td>{formatDateVi(item.borrowDate)}</td>
                      <td className={item.status === "OVERDUE" ? "overdue-date" : undefined}>
                        {formatDateVi(item.dueDate)}
                      </td>
                      <td>{item.returnDate ? formatDateVi(item.returnDate) : "—"}</td>
                      <td>
                        {item.renewalsCount > 0 ? (
                          <Badge tone="info">{item.renewalsCount} lần</Badge>
                        ) : (
                          <span>0 lần</span>
                        )}
                      </td>
                      <td className={item.fineAmount > 0 ? "reader-debt" : undefined}>
                        {item.fineAmount > 0 ? `${item.fineAmount.toLocaleString("vi-VN")}đ` : "0đ"}
                      </td>
                      <td><Status tone={meta.tone}>{meta.label}</Status></td>
                      <td>
                        <Button size="sm" variant="secondary" onClick={() => setDetailItem(item)}>
                          Chi tiết
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            variant="bar"
            page={result.page + 1}
            totalPages={result.totalPages}
            totalElements={result.totalElements}
            pageSize={pageSize}
            pageSizeOptions={[10, 15, 25, 50]}
            itemLabel="lượt"
            ariaLabel="Phân trang danh sách lượt mượn trả"
            onPageChange={(nextPage) => setPage(nextPage - 1)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(0);
            }}
          />
        </>
      )}

      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        eyebrow="CHI TIẾT LƯỢT LƯU THÔNG"
        title={detailItem?.documentTitle || "Chi tiết lượt mượn"}
      >
        {detailItem && (
          <div className="loan-detail-modal">
            <dl className="reader-personal-info">
              <div><dt>Mã lượt</dt><dd>#{detailItem.circulationId}</dd></div>
              <div><dt>Mã cá biệt</dt><dd><code>{detailItem.barcode}</code></dd></div>
              <div><dt>Bạn đọc</dt><dd>{detailItem.userFullName || "—"} ({detailItem.userCode || "—"})</dd></div>
              <div><dt>Trạng thái</dt><dd><Status tone={statusMeta(detailItem.status).tone}>{statusMeta(detailItem.status).label}</Status></dd></div>
              <div><dt>Ngày mượn</dt><dd>{formatDateTimeVi(detailItem.borrowDate)}</dd></div>
              <div><dt>Hạn trả</dt><dd>{formatDateTimeVi(detailItem.dueDate)}</dd></div>
              <div><dt>Ngày trả</dt><dd>{detailItem.returnDate ? formatDateTimeVi(detailItem.returnDate) : "Chưa trả"}</dd></div>
              <div><dt>Số lần gia hạn</dt><dd>{detailItem.renewalsCount} lần</dd></div>
              <div><dt>Ghi chú mượn</dt><dd>{detailItem.borrowNote || "—"}</dd></div>
              <div><dt>Ghi chú trả</dt><dd>{detailItem.returnNote || "—"}</dd></div>
            </dl>

            <div className="loan-detail-fines">
              <div className="loan-detail-fines-head">
                <strong>Chi tiết khoản phạt</strong>
                <strong className={detailItem.fineAmount > 0 ? "debt-value" : undefined}>
                  {`${detailItem.fineAmount.toLocaleString("vi-VN")}đ`}
                </strong>
              </div>
              {detailItem.fines && detailItem.fines.length > 0 ? (
                <div className="profile-data-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Loại phạt / Lý do</th>
                        <th>SL × Đơn giá</th>
                        <th>Thành tiền</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailItem.fines.map((fine) => (
                        <tr key={fine.fineId}>
                          <td>
                            <strong>{fine.reason}</strong>
                            {fine.note && <small>{fine.note}</small>}
                          </td>
                          <td>
                            {fine.unitPrice > 0
                              ? `${fine.quantity} × ${fine.unitPrice.toLocaleString("vi-VN")}đ`
                              : "Tùy chỉnh"}
                          </td>
                          <td className="reader-debt">{`${fine.fineAmount.toLocaleString("vi-VN")}đ`}</td>
                          <td>
                            <Badge tone={fine.status === "PAID" ? "success" : "error"}>
                              {fine.status === "PAID" ? "Đã thu" : "Chưa thu"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="loan-detail-no-fines">Không có khoản phạt phát sinh cho lượt mượn này.</p>
              )}
            </div>

            <div className="modal-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  const docId = detailItem.documentId;
                  setDetailItem(null);
                  navigate(`/reader/book-detail?id=${encodeURIComponent(docId)}`);
                }}
              >
                Xem chi tiết tài liệu
              </Button>
              <Button variant="ghost" onClick={() => setDetailItem(null)}>Đóng</Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
