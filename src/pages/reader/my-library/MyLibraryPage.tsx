import { useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { Badge, Breadcrumb, Button, EmptyState, Icon, LoadingState, Modal, Pagination, Rating, SearchInput, Status, Toast } from "../../../design-system";
import LibraryListCard from "../../../components/books/LibraryListCard";
import { libraryTabs } from "../../../constants/library-options";
import { loanBooks, shelfGroups } from "../../../data/my-library";
import { catalogService, removeTrackedFavoriteById } from "../../../services/catalog.service";
import { circulationService } from "../../../services/circulation.service";
import { getAccessToken } from "../../../services/session";
import type { CirculationHistoryItemDto, MyHoldItemDto, UserFinesSummaryDto } from "../../../types/api";
import type { Book } from "../../../types/library";
import {
  formatDateVi,
  formatDocTypeLabel,
  mapCirculationItemToLoanBook,
  mapFavoriteDocumentToBook,
  pickCoverByIndex,
} from "../../../utils/mappers";

type HistoryQuickRange = "ALL" | "TODAY" | "WEEK" | "MONTH";

function toIsoLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getHistoryRangeDates(range: HistoryQuickRange): { fromDate: string; toDate: string } {
  if (range === "ALL") return { fromDate: "", toDate: "" };
  const today = new Date();
  const end = toIsoLocalDate(today);
  const startDate = new Date(today);
  if (range === "WEEK") startDate.setDate(today.getDate() - 6);
  else if (range === "MONTH") startDate.setDate(today.getDate() - 29);
  return { fromDate: toIsoLocalDate(startDate), toDate: end };
}

function summarizeHistoryNotes(item: CirculationHistoryItemDto): string {
  const parts: string[] = [];
  if (item.returnNote?.trim()) parts.push(item.returnNote.trim());
  if (item.borrowNote?.trim()) parts.push(`Mượn: ${item.borrowNote.trim()}`);
  if (item.fines?.length) {
    const fineSummaries = item.fines.map((f) => f.reason).filter(Boolean);
    if (fineSummaries.length) parts.push(fineSummaries.join("; "));
  }
  return parts.length ? parts.join(" · ") : "—";
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
}

function holdToBook(hold: MyHoldItemDto, index: number): Book {
  return {
    id: hold.holdId,
    documentId: hold.documentId,
    title: hold.documentTitle,
    author: hold.publicationYear ? `Năm xuất bản ${hold.publicationYear}` : "Bản in",
    year: hold.publicationYear ? String(hold.publicationYear) : "—",
    type: formatDocTypeLabel(hold.docType ?? undefined),
    rating: 0,
    available: hold.status === "READY_FOR_PICKUP",
    code: `HOLD-${hold.holdId}`,
    cover: pickCoverByIndex(index, hold.coverUrl ?? undefined),
  };
}

function ReservationCard({ hold, index, onCancel }: { hold: MyHoldItemDto; index: number; onCancel: (holdId: number) => void }) {
  const navigate = useNavigate();
  const ready = hold.status === "READY_FOR_PICKUP";
  const shelf = [hold.shelfLocation, hold.callNumber].filter(Boolean).join(" · ");
  return (
    <LibraryListCard
      book={holdToBook(hold, index)}
      badge={ready ? "Sẵn sàng nhận" : "Đang chờ"}
      badgeTone={ready ? "success" : "warning"}
      status={ready ? "Đến quầy nhận sách" : `Vị trí #${hold.queuePosition ?? "—"}`}
      statusHint={ready ? `Trước ${formatDateTimeVi(hold.pickupDeadline)}` : "Trong hàng chờ"}
      statusTone={ready ? "success" : "warning"}
      details={ready ? [
        { label: "Mã vạch bản sách", value: hold.barcode ?? "—" },
        { label: "Vị trí", value: shelf || "Quầy lưu thông" },
        { label: "Hạn nhận", value: formatDateTimeVi(hold.pickupDeadline) },
      ] : [
        { label: "Ngày đặt trước", value: formatDateVi(hold.requestDate ?? undefined) },
        { label: "Dự kiến có sách", value: formatDateVi(hold.estimatedAvailableDate ?? undefined) },
        { label: "Vị trí hàng chờ", value: `#${hold.queuePosition ?? "—"}` },
      ]}
      actions={
        <>
          <Button size="sm" variant="secondary" onClick={() => navigate(`/reader/book-detail?id=${encodeURIComponent(hold.documentId)}`)}>Xem tài liệu</Button>
          <Button variant="ghost" size="sm" onClick={() => onCancel(hold.holdId)}>Hủy đặt trước</Button>
        </>
      }
    />
  );
}

type LoanItem = typeof loanBooks[number] & {
  circulationId?: number;
  barcode?: string;
};

function LoanCard({
  loan,
  onRenew,
}: {
  loan: LoanItem;
  onRenew: (loan: LoanItem) => void;
}) {
  const navigate = useNavigate();
  const overdue = loan.days < 0;
  return (
    <LibraryListCard
      book={loan}
      badge={loan.type}
      badgeTone={overdue ? "error" : "neutral"}
      status={overdue ? `Quá hạn ${Math.abs(loan.days)} ngày` : `Còn ${loan.days} ngày`}
      statusHint={overdue ? "Cần trả ngay" : "Thời gian còn lại"}
      statusTone={overdue ? "error" : loan.days <= 5 ? "warning" : "success"}
      details={[
        { label: "Ngày mượn", value: loan.borrowed },
        { label: "Hạn trả", value: loan.due },
        { label: "Gia hạn", value: <Status tone={loan.renewable ? "success" : "error"}>{loan.renewable ? "Có thể gia hạn" : "Không thể gia hạn"}</Status> },
      ]}
      actions={
        <>
          <Button size="sm" disabled={!loan.renewable} onClick={() => onRenew(loan)}>
            Gia hạn tài liệu
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate(
                loan.documentId
                  ? `/reader/book-detail?id=${encodeURIComponent(loan.documentId)}`
                  : "/reader/book-detail",
              )
            }
          >
            Xem chi tiết
          </Button>
        </>
      }
    />
  );
}

function PersonalShelf({
  group,
  favoriteBooks,
  favoritesTotal,
  favoritesStatus,
  favoritesPage,
  favoritesPageSize,
  favoritesTotalPages,
  onFavoritePageChange,
  onFavoritePageSizeChange,
  onRetryFavorites,
  onRemoveFavorite,
}: {
  group: string;
  favoriteBooks?: Book[];
  favoritesTotal?: number;
  favoritesStatus?: "loading" | "error" | "ready";
  favoritesPage?: number;
  favoritesPageSize?: number;
  favoritesTotalPages?: number;
  onFavoritePageChange?: (page: number) => void;
  onFavoritePageSizeChange?: (pageSize: number) => void;
  onRetryFavorites?: () => void;
  onRemoveFavorite?: (book: Book) => void;
}) {
  const navigate = useNavigate();
  const isWantToRead = group === "Muốn đọc";
  const [localBooks, setLocalBooks] = useState<Book[]>(() => shelfGroups[group] || []);
  useEffect(() => {
    if (!isWantToRead) {
      setLocalBooks(shelfGroups[group] || []);
    }
  }, [group, isWantToRead]);

  const shelfBooks = isWantToRead ? (favoriteBooks ?? []) : localBooks;
  const totalCount = isWantToRead ? (favoritesTotal ?? shelfBooks.length) : shelfBooks.length;
  const status = isWantToRead ? "Đã lưu" : group === "Đang đọc" ? "Đang đọc dở" : "Đã hoàn thành";
  const statusHint = isWantToRead ? "Trong danh sách cá nhân" : group === "Đang đọc" ? "Tiếp tục từ lần gần nhất" : "Đã đọc toàn bộ";

  const handleRemove = (book: Book) => {
    if (isWantToRead && onRemoveFavorite) {
      onRemoveFavorite(book);
      return;
    }
    setLocalBooks((items) => items.filter((item) => item.id !== book.id));
  };

  if (isWantToRead && favoritesStatus === "loading") {
    return <LoadingState variant="list" count={3} surface="card" title="Đang tải tủ sách yêu thích…" />;
  }

  if (isWantToRead && favoritesStatus === "error") {
    return (
      <EmptyState
        surface="card"
        tone="error"
        title="Không tải được tủ sách yêu thích"
        description="Đã xảy ra lỗi khi tải danh sách tài liệu đã lưu của bạn."
        action={onRetryFavorites && <Button size="sm" onClick={onRetryFavorites}>Thử lại</Button>}
      />
    );
  }

  return (
    <div className="personal-shelf">
      <div className="shelf-toolbar">
        <p><strong>{totalCount} tài liệu</strong> trong danh sách “{group}”</p>
        <Button variant="secondary" size="sm" icon="plus" onClick={() => navigate("/reader/search")}>Thêm tài liệu</Button>
      </div>
      {shelfBooks.length === 0 ? (
        <EmptyState
          surface="card"
          icon="bookmark"
          title={isWantToRead ? "Tủ sách yêu thích đang trống" : `Chưa có tài liệu trong “${group}”`}
          description={isWantToRead ? "Lưu lại các tài liệu bạn quan tâm để dễ dàng tìm và đọc sau." : "Các tài liệu thuộc nhóm này sẽ hiển thị tại đây."}
          action={<Button variant="secondary" size="sm" icon="search" onClick={() => navigate("/reader/search")}>Khám phá tài liệu</Button>}
        />
      ) : (
        <div className="loan-list">{shelfBooks.map((book, index) => (
          <LibraryListCard
            key={book.documentId || book.id}
            book={book}
            badge={book.type}
            badgeTone={group === "Đã đọc" ? "success" : group === "Đang đọc" ? "info" : "brand"}
            status={status}
            statusHint={statusHint}
            statusTone={group === "Đã đọc" ? "success" : "info"}
            details={[
              { label: "Năm xuất bản", value: book.year },
              { label: "Định dạng", value: book.type === "Tài liệu số" ? "Tài liệu số" : "Bản in" },
              { label: group === "Đang đọc" ? "Tiến độ đọc" : "Đánh giá", value: group === "Đang đọc" ? `${42 + index * 23}% hoàn thành` : book.rating > 0 ? <Rating value={book.rating} /> : "Chưa có đánh giá" },
            ]}
            actions={
              <>
                <Button
                  size="sm"
                  onClick={() =>
                    navigate(
                      book.documentId
                        ? `/reader/book-detail?id=${encodeURIComponent(book.documentId)}`
                        : "/reader/search",
                    )
                  }
                >
                  {group === "Đang đọc" ? "Tiếp tục đọc" : group === "Đã đọc" ? "Đọc lại" : "Xem chi tiết"}
                </Button>
                <Button variant="ghost" size="sm" icon="bookmark" onClick={() => handleRemove(book)}>
                  Bỏ khỏi danh sách
                </Button>
              </>
            }
          />
        ))}</div>
      )}
      {isWantToRead && totalCount > 0 && onFavoritePageChange && (
        <Pagination
          variant="card"
          page={(favoritesPage ?? 0) + 1}
          totalPages={favoritesTotalPages ?? 1}
          totalElements={totalCount}
          pageSize={favoritesPageSize ?? 10}
          pageSizeOptions={[10, 20, 50]}
          itemLabel="tài liệu"
          ariaLabel="Phân trang tủ sách yêu thích"
          onPageChange={(nextPage) => onFavoritePageChange(nextPage - 1)}
          onPageSizeChange={onFavoritePageSizeChange}
        />
      )}
    </div>
  );
}

export default function MyLibraryPage({ initialTab = "Đang mượn" }: { initialTab?: string }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [loans, setLoans] = useState<LoanItem[]>([]);
  const [historyRecords, setHistoryRecords] = useState<CirculationHistoryItemDto[]>([]);
  const [historyQuickRange, setHistoryQuickRange] = useState<HistoryQuickRange>("ALL");
  const [historyFromDate, setHistoryFromDate] = useState("");
  const [historyToDate, setHistoryToDate] = useState("");
  const [historyKeyword, setHistoryKeyword] = useState("");
  const [historyPage, setHistoryPage] = useState(0);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyTotalPages, setHistoryTotalPages] = useState(0);
  const [historyTableStatus, setHistoryTableStatus] = useState<"loading" | "error" | "ready">("loading");
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<CirculationHistoryItemDto | null>(null);
  const [finesSummary, setFinesSummary] = useState<UserFinesSummaryDto | null>(null);
  const [reservations, setReservations] = useState<MyHoldItemDto[]>([]);
  const [holdsStatus, setHoldsStatus] = useState<"loading" | "error" | "ready">("loading");
  const [favoriteBooks, setFavoriteBooks] = useState<Book[]>([]);
  const [favoritesTotal, setFavoritesTotal] = useState(0);
  const [favoritesPage, setFavoritesPage] = useState(0);
  const [favoritesPageSize, setFavoritesPageSize] = useState(10);
  const [favoritesTotalPages, setFavoritesTotalPages] = useState(0);
  const [favoritesStatus, setFavoritesStatus] = useState<"loading" | "error" | "ready">("ready");
  const [favoritesRevision, setFavoritesRevision] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "error" | "ready">("loading");
  const [revision, setRevision] = useState(0);
  const [renewing, setRenewing] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!getAccessToken()) return;
    let active = true;
    setFavoritesStatus("loading");

    catalogService
      .getMyFavorites({ page: favoritesPage, size: favoritesPageSize })
      .then((pageData) => {
        if (!active) return;
        setFavoriteBooks(pageData.items.map((dto, idx) => mapFavoriteDocumentToBook(dto, idx)));
        setFavoritesTotal(pageData.totalElements);
        setFavoritesTotalPages(pageData.totalPages);
        setFavoritesStatus("ready");
      })
      .catch(() => {
        if (active) setFavoritesStatus("error");
      });

    return () => {
      active = false;
    };
  }, [favoritesPage, favoritesPageSize, favoritesRevision]);

  useEffect(() => {
    if (!getAccessToken()) return;
    let active = true;
    setHistoryStatus("loading");

    circulationService
      .getMyCirculationHistory("BORROWING", { page: 0, size: 50 })
      .then((pageData) => {
        if (!active) return;
        setLoans(pageData.items.map((dto, idx) => mapCirculationItemToLoanBook(dto, idx)));
        setHistoryStatus("ready");
      })
      .catch(() => { if (active) setHistoryStatus("error"); });

    circulationService
      .getMyFines()
      .then((summary) => {
        if (active) setFinesSummary(summary);
      })
      .catch(() => {
        // Keep current fine state
      });

    setHoldsStatus("loading");
    circulationService
      .getMyHolds("ACTIVE")
      .then((items) => {
        if (!active) return;
        // Sách đã được giữ lên đầu, sau đó theo vị trí hàng chờ
        setReservations([...items].sort((a, b) =>
          Number(b.status === "READY_FOR_PICKUP") - Number(a.status === "READY_FOR_PICKUP")
          || (a.queuePosition ?? 0) - (b.queuePosition ?? 0)));
        setHoldsStatus("ready");
      })
      .catch(() => { if (active) setHoldsStatus("error"); });

    return () => {
      active = false;
    };
  }, [revision]);

  useEffect(() => {
    if (!getAccessToken()) return;
    let active = true;
    setHistoryTableStatus("loading");
    circulationService
      .getMyCirculationHistory("RETURNED", {
        fromDate: historyFromDate || undefined,
        toDate: historyToDate || undefined,
        page: historyPage,
        size: 15,
      })
      .then((pageData) => {
        if (!active) return;
        setHistoryRecords(pageData.items);
        setHistoryTotal(pageData.totalElements);
        setHistoryTotalPages(pageData.totalPages);
        setHistoryTableStatus("ready");
      })
      .catch(() => {
        if (active) setHistoryTableStatus("error");
      });
    return () => { active = false; };
  }, [historyFromDate, historyToDate, historyPage, revision]);

  const filteredHistoryRecords = useMemo(() => {
    const q = historyKeyword.trim().toLowerCase();
    if (!q) return historyRecords;
    return historyRecords.filter(
      (item) =>
        item.documentTitle.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        (item.returnNote || "").toLowerCase().includes(q) ||
        (item.borrowNote || "").toLowerCase().includes(q),
    );
  }, [historyKeyword, historyRecords]);

  const applyHistoryQuickRange = (range: HistoryQuickRange) => {
    setHistoryQuickRange(range);
    const { fromDate, toDate } = getHistoryRangeDates(range);
    setHistoryFromDate(fromDate);
    setHistoryToDate(toDate);
    setHistoryPage(0);
  };

  const handleExportHistoryCsv = () => {
    if (!filteredHistoryRecords.length) {
      setToastMsg("Chưa có dữ liệu lịch sử mượn để xuất.");
      return;
    }
    const headers = ["Tài liệu", "Mã cá biệt", "Ngày mượn", "Hạn trả", "Ngày trả", "Gia hạn", "Trạng thái", "Tiền phạt (VNĐ)", "Ghi chú"];
    const rows = filteredHistoryRecords.map((item) => [
      item.documentTitle,
      item.barcode,
      formatDateTimeVi(item.borrowDate),
      formatDateVi(item.dueDate),
      formatDateTimeVi(item.returnDate),
      String(item.renewalsCount),
      item.status === "RETURNED_LATE" ? "Trả muộn" : "Trả đúng hạn",
      String(item.fineAmount ?? 0),
      summarizeHistoryNotes(item),
    ]);
    const csv = "\uFEFF" + [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lich-su-muon-${toIsoLocalDate(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setToastMsg("Đã xuất tệp lịch sử mượn (.csv).");
  };

  const handleRenewLoan = async (loan: LoanItem) => {
    if (renewing) return;
    if (getAccessToken() && loan.circulationId) {
      setRenewing(true);
      try {
        const res = await circulationService.renewLoan({
          circulationId: loan.circulationId,
          barcode: loan.barcode,
        });
        if (res.renewalStatus !== "SUCCESS") {
          setToastMsg(res.message || "Yêu cầu gia hạn bị từ chối.");
          return;
        }
        setLoans((items) =>
          items.map((item) =>
            item.id === loan.id
              ? {
                  ...item,
                  due: formatDateVi(res.newDueDate),
                  days: Math.ceil((new Date(res.newDueDate).getTime() - Date.now()) / 86400000),
                  renewable: res.renewalsCount < res.maxRenewals,
                }
              : item,
          ),
        );
        setToastMsg(res.message || "Gia hạn tài liệu thành công.");
        return;
      } catch (err) {
        setToastMsg(err instanceof Error ? err.message : "Không thể gia hạn tài liệu này.");
        return;
      } finally {
        setRenewing(false);
      }
    }
    setToastMsg("Không thể gia hạn khi thiếu phiên hoặc mã lượt mượn.");
  };

  const handleCancelReservation = async (holdId: number) => {
    if (getAccessToken()) {
      try {
        await circulationService.cancelHold(holdId, "Bạn đọc tự hủy trên cổng trực tuyến");
        setReservations((items) => items.filter((item) => item.holdId !== holdId));
        setToastMsg("Đã hủy yêu cầu đặt trước tài liệu thành công.");
        return;
      } catch (err) {
        setToastMsg(err instanceof Error ? err.message : "Không thể hủy yêu cầu đặt trước.");
        return;
      }
    }
    setToastMsg("Vui lòng đăng nhập để thao tác.");
  };

  const handleRemoveFavorite = async (book: Book) => {
    if (!book.documentId) return;
    if (!getAccessToken()) {
      setToastMsg("Vui lòng đăng nhập để thao tác.");
      return;
    }
    try {
      const res = await catalogService.toggleFavorite(book.documentId);
      if (!res.isFavorite) {
        removeTrackedFavoriteById(book.documentId);
        setFavoriteBooks((items) => items.filter((item) => item.documentId !== book.documentId));
        setFavoritesTotal((count) => Math.max(0, count - 1));
        setToastMsg("Đã xóa tài liệu khỏi tủ sách yêu thích.");
      }
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : "Không thể bỏ lưu tài liệu.");
    }
  };

  const unpaidDebt = finesSummary ? finesSummary.totalUnpaidAmount : 0;
  const overdueCount = loans.filter((l) => l.days < 0).length;
  const readyHolds = reservations.filter((hold) => hold.status === "READY_FOR_PICKUP").length;

  return (
    <div className="my-library-page">
      <main className="my-library-container">
        <Breadcrumb items={["Trang chủ", "Thư viện của tôi"]} />
        <div className="my-library-heading">
          <div><p className="eyebrow">KHÔNG GIAN CÁ NHÂN</p><h1>Thư viện của tôi</h1><p>Theo dõi tài liệu đang mượn, lượt đặt trước và các bộ sưu tập cá nhân của bạn.</p></div>
          <Button variant="secondary" icon="search" onClick={() => { navigate("/reader/search"); }}>Tìm thêm tài liệu</Button>
        </div>

        <section className="library-summary-grid" aria-label="Tổng quan tài khoản thư viện">
          <article><span className="summary-icon summary-brand"><Icon name="book" /></span><div><small>Đang mượn</small><strong>{String(loans.length).padStart(2, "0")}</strong><p>{loans.length} tài liệu đang lưu thông</p></div></article>
          <article><span className="summary-icon summary-warning"><Icon name="info" /></span><div><small>Sắp đến hạn</small><strong>{String(loans.filter((l) => l.days <= 7).length).padStart(2, "0")}</strong><p>{overdueCount} tài liệu đã quá hạn</p></div></article>
          <article><span className="summary-icon summary-info"><Icon name="bookmark" /></span><div><small>Đặt trước</small><strong>{String(reservations.length).padStart(2, "0")}</strong><p>{reservations.length === 0 ? "Chưa có lượt đặt trước" : readyHolds > 0 ? `${readyHolds} tài liệu sẵn sàng nhận` : `${reservations.length} tài liệu trong hàng chờ`}</p></div></article>
          <article><span className="summary-icon summary-error"><Icon name="error" /></span><div><small>Công nợ</small><strong>{`${unpaidDebt.toLocaleString("vi-VN")}đ`}</strong><p>{!finesSummary ? "Chưa tải được công nợ" : unpaidDebt > 0 ? "Cần hoàn tất thanh toán" : "Không có công nợ"}</p></div></article>
        </section>

        <div className="library-tabs" role="tablist">
          {libraryTabs.map((tab) => (
            <button
              key={tab}
              className={activeTab === tab ? "active" : ""}
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => {
                if (tab === "Lịch sử mượn") navigate("/reader/my-library/history");
                else if (tab === "Đặt trước") navigate("/reader/my-library/reservations");
                else if (tab === "Đang mượn") {
                  setActiveTab("Đang mượn");
                  navigate("/reader/my-library");
                } else {
                  setActiveTab(tab);
                }
              }}
            >
              {tab}
              {tab === "Đang mượn" && <span>{loans.length}</span>}
              {tab === "Đặt trước" && <span>{reservations.length}</span>}
              {tab === "Muốn đọc" && <span>{favoritesTotal}</span>}
            </button>
          ))}
        </div>

        {activeTab === "Đang mượn" && (
          <div className="library-tab-content">
            <div className="tab-content-heading"><div><h2>Tài liệu đang mượn</h2><p>Kiểm tra thời hạn và gia hạn các tài liệu đủ điều kiện.</p></div><Badge tone="warning">{String(overdueCount).padStart(2, "0")} TÀI LIỆU QUÁ HẠN</Badge></div>
            {historyStatus === "loading" ? (
              <LoadingState variant="list" count={3} surface="card" title="Đang tải tài liệu đang mượn…" />
            ) : historyStatus === "error" ? (
              <EmptyState
                surface="card"
                tone="error"
                title="Không tải được lượt mượn"
                description="Vui lòng kiểm tra kết nối mạng và thử tải lại."
                action={<Button size="sm" onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>}
              />
            ) : !loans.length ? (
              <EmptyState
                surface="card"
                icon="book"
                title="Bạn chưa có tài liệu đang mượn"
                description="Các tài liệu đang mượn tại thư viện sẽ hiển thị tại đây cùng hạn trả và nút gia hạn."
                action={<Button variant="secondary" size="sm" icon="search" onClick={() => navigate("/reader/search")}>Tìm tài liệu</Button>}
              />
            ) : (
              <div className="loan-list">{loans.map((loan) => <LoanCard key={loan.id} loan={loan} onRenew={handleRenewLoan} />)}</div>
            )}
            <section className="debt-section">
              <div className="debt-heading"><span><Icon name="error" /></span><div><h2>Công nợ thư viện</h2><p>Các khoản phí chưa hoàn tất trong tài khoản của bạn.</p></div><strong>{`${unpaidDebt.toLocaleString("vi-VN")}đ`}</strong></div>
              {finesSummary?.fines?.length ? (
                finesSummary.fines.map((fine) => (
                  <div key={fine.fineId} className="debt-row">
                    <div>
                      <Badge tone={fine.status === "PAID" ? "success" : "error"}>
                        {fine.status === "PAID" ? "ĐÃ THANH TOÁN" : "CHƯA THANH TOÁN"}
                      </Badge>
                      <strong>{fine.reason || "Phí phạt thư viện"}</strong>
                      <small>
                        {fine.documentTitle ? `Phát sinh từ “${fine.documentTitle}”` : "Khoản phạt phát sinh"}
                        {fine.barcode ? ` · Mã vạch: ${fine.barcode}` : ""}
                        {fine.createdAt ? ` · ${formatDateVi(fine.createdAt)}` : ""}
                      </small>
                    </div>
                    <div>
                      <span>{`${fine.fineAmount.toLocaleString("vi-VN")}đ`}</span>
                    </div>
                  </div>
                ))
              ) : unpaidDebt > 0 ? (
                <div className="debt-row"><div><Badge tone="error">CHƯA THANH TOÁN</Badge><strong>Phí phạt lưu thông</strong><small>Khoản nợ ghi nhận từ hệ thống</small></div><div><span>{`${unpaidDebt.toLocaleString("vi-VN")}đ`}</span></div></div>
              ) : (
                <p className="debt-clear">Bạn không có khoản phạt nào chưa thanh toán.</p>
              )}
              <p className="debt-note"><Icon name="info" size={14} />Vui lòng thanh toán tại quầy lưu thông. Một số chức năng mượn và gia hạn có thể bị giới hạn khi còn công nợ.</p>
            </section>
          </div>
        )}

        {activeTab === "Lịch sử mượn" && (
          <div className="library-tab-content">
            <div className="tab-content-heading">
              <div>
                <h2>Lịch sử mượn</h2>
                <p>Theo dõi thời gian mượn trả, phí phạt và ghi chú cho từng lượt hoàn trả.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleExportHistoryCsv}>
                Xuất lịch sử
              </Button>
            </div>

            <div className="reader-history-card">
              <div className="history-filter-bar">
                <div className="history-quick-pills" role="group" aria-label="Lọc theo khoảng thời gian">
                  {(
                    [
                      ["ALL", "Tất cả"],
                      ["TODAY", "Hôm nay"],
                      ["WEEK", "Tuần này (7 ngày)"],
                      ["MONTH", "30 ngày qua"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={historyQuickRange === key ? "active" : ""}
                      onClick={() => applyHistoryQuickRange(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="history-filter-controls">
                  <div className="history-date-inputs">
                    <label>
                      <span>Từ ngày</span>
                      <input
                        type="date"
                        value={historyFromDate}
                        max={historyToDate || undefined}
                        onChange={(event) => {
                          setHistoryQuickRange("ALL");
                          setHistoryFromDate(event.target.value);
                          setHistoryPage(0);
                        }}
                      />
                    </label>
                    <label>
                      <span>Đến ngày</span>
                      <input
                        type="date"
                        value={historyToDate}
                        min={historyFromDate || undefined}
                        onChange={(event) => {
                          setHistoryQuickRange("ALL");
                          setHistoryToDate(event.target.value);
                          setHistoryPage(0);
                        }}
                      />
                    </label>
                  </div>
                  <SearchInput
                    value={historyKeyword}
                    onChange={(event) => setHistoryKeyword(event.target.value)}
                    placeholder="Lọc theo tên sách, mã vạch, ghi chú..."
                  />
                  {(historyFromDate || historyToDate || historyKeyword) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setHistoryQuickRange("ALL");
                        setHistoryFromDate("");
                        setHistoryToDate("");
                        setHistoryKeyword("");
                        setHistoryPage(0);
                      }}
                    >
                      Đặt lại
                    </Button>
                  )}
                </div>
              </div>

              {historyTableStatus === "loading" ? (
                <LoadingState variant="table" count={4} title="Đang tải lịch sử mượn…" />
              ) : historyTableStatus === "error" ? (
                <EmptyState
                  size="sm"
                  tone="error"
                  title="Không tải được lịch sử mượn"
                  description="Vui lòng thử tải lại sau."
                  action={<Button size="sm" onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>}
                />
              ) : filteredHistoryRecords.length === 0 ? (
                <EmptyState
                  size="sm"
                  icon="book"
                  title={historyFromDate || historyToDate || historyKeyword ? "Không có lượt mượn nào phù hợp" : "Chưa có lịch sử mượn trả"}
                  description={
                    historyFromDate || historyToDate || historyKeyword
                      ? "Thử mở rộng khoảng ngày lọc hoặc xóa từ khóa tìm kiếm."
                      : "Các giao dịch mượn và trả tài liệu đã hoàn tất của bạn sẽ được lưu lại tại đây."
                  }
                />
              ) : (
                <>
                  <div className="profile-data-table history-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Tài liệu &amp; Mã vạch</th>
                          <th>Thời gian mượn</th>
                          <th>Thời gian trả</th>
                          <th>Trạng thái</th>
                          <th>Tiền phạt</th>
                          <th>Ghi chú</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredHistoryRecords.map((item) => {
                          const isLate = item.status === "RETURNED_LATE";
                          const noteText = summarizeHistoryNotes(item);
                          return (
                            <tr key={item.circulationId}>
                              <td>
                                <button
                                  type="button"
                                  className="link-button records-doc-link"
                                  onClick={() => navigate(`/reader/book-detail?id=${encodeURIComponent(item.documentId)}`)}
                                >
                                  {item.documentTitle}
                                </button>
                                <small>
                                  <code>{item.barcode}</code>
                                  {item.renewalsCount > 0 ? ` · Gia hạn ${item.renewalsCount} lần` : ""}
                                </small>
                              </td>
                              <td>{formatDateTimeVi(item.borrowDate)}</td>
                              <td>
                                <strong>{formatDateTimeVi(item.returnDate)}</strong>
                                <small>Hạn: {formatDateVi(item.dueDate)}</small>
                              </td>
                              <td>
                                <Status tone={isLate ? "warning" : "success"}>
                                  {isLate ? "Trả muộn" : "Trả đúng hạn"}
                                </Status>
                              </td>
                              <td className={item.fineAmount > 0 ? "reader-debt" : undefined}>
                                {item.fineAmount > 0 ? `${item.fineAmount.toLocaleString("vi-VN")}đ` : "0đ"}
                              </td>
                              <td className="history-note-cell" title={noteText !== "—" ? noteText : undefined}>
                                {noteText}
                              </td>
                              <td>
                                <div className="history-row-actions">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setSelectedHistoryItem(item)}
                                  >
                                    Xem chi tiết
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      navigate(`/reader/book-detail?id=${encodeURIComponent(item.documentId)}`)
                                    }
                                  >
                                    Mượn lại
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {historyTotalPages > 1 && (
                    <div className="reader-history-pagination">
                      <Pagination
                        variant="compact"
                        page={historyPage + 1}
                        totalPages={historyTotalPages}
                        totalElements={historyTotal}
                        pageSize={15}
                        itemLabel="lượt mượn"
                        ariaLabel="Phân trang lịch sử mượn trả"
                        onPageChange={(nextPage) => setHistoryPage(nextPage - 1)}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === "Đặt trước" && (
          <div className="library-tab-content">
            <div className="tab-content-heading"><div><h2>Tài liệu đã đặt trước</h2><p>Theo dõi vị trí hàng chờ và thời hạn nhận tài liệu.</p></div></div>
            {holdsStatus === "loading" ? (
              <LoadingState surface="card" title="Đang tải danh sách đặt trước…" />
            ) : holdsStatus === "error" ? (
              <EmptyState
                surface="card"
                tone="error"
                title="Không tải được danh sách đặt trước"
                description="Kiểm tra kết nối rồi thử lại."
                action={<Button size="sm" onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>}
              />
            ) : !reservations.length ? (
              <EmptyState
                surface="card"
                icon="bookmark"
                title="Bạn chưa có yêu cầu giữ hoặc đặt trước nào"
                description="Bạn có thể giữ ngay bản sách mượn đang có sẵn để đến nhận tại quầy hoặc đăng ký vào hàng chờ khi tạm hết sách."
                action={<Button variant="secondary" size="sm" icon="search" onClick={() => navigate("/reader/search")}>Tìm tài liệu</Button>}
              />
            ) : (
              <div className="loan-list">{reservations.map((hold, index) => (
                <ReservationCard key={hold.holdId} hold={hold} index={index} onCancel={handleCancelReservation} />
              ))}</div>
            )}
          </div>
        )}

        {["Muốn đọc", "Đang đọc", "Đã đọc"].includes(activeTab) && (
          <div className="library-tab-content">
            <div className="tab-content-heading"><div><h2>{activeTab}</h2><p>{activeTab === "Muốn đọc" ? "Các tài liệu bạn đã lưu để khám phá sau." : activeTab === "Đang đọc" ? "Các tài liệu số bạn đang đọc dở." : "Các tài liệu bạn đã hoàn thành."}</p></div></div>
            <PersonalShelf
              group={activeTab}
              favoriteBooks={favoriteBooks}
              favoritesTotal={favoritesTotal}
              favoritesStatus={favoritesStatus}
              favoritesPage={favoritesPage}
              favoritesPageSize={favoritesPageSize}
              favoritesTotalPages={favoritesTotalPages}
              onFavoritePageChange={(nextPage) => setFavoritesPage(nextPage)}
              onFavoritePageSizeChange={(nextSize) => {
                setFavoritesPageSize(nextSize);
                setFavoritesPage(0);
              }}
              onRetryFavorites={() => setFavoritesRevision((v) => v + 1)}
              onRemoveFavorite={handleRemoveFavorite}
            />
          </div>
        )}
      </main>

      <Modal
        open={Boolean(selectedHistoryItem)}
        onClose={() => setSelectedHistoryItem(null)}
        eyebrow="CHI TIẾT LƯỢT MƯỢN TRẢ"
        title={selectedHistoryItem?.documentTitle || "Chi tiết lượt mượn"}
      >
        {selectedHistoryItem && (
          <div className="loan-detail-modal">
            <dl className="reader-personal-info">
              <div><dt>Mã lượt mượn</dt><dd>#{selectedHistoryItem.circulationId}</dd></div>
              <div><dt>Mã cá biệt</dt><dd><code>{selectedHistoryItem.barcode}</code></dd></div>
              <div><dt>Thời gian mượn</dt><dd>{formatDateTimeVi(selectedHistoryItem.borrowDate)}</dd></div>
              <div><dt>Hạn trả</dt><dd>{formatDateTimeVi(selectedHistoryItem.dueDate)}</dd></div>
              <div><dt>Thời gian trả</dt><dd>{formatDateTimeVi(selectedHistoryItem.returnDate)}</dd></div>
              <div><dt>Số lần gia hạn</dt><dd>{selectedHistoryItem.renewalsCount} lần</dd></div>
              <div><dt>Ghi chú mượn</dt><dd>{selectedHistoryItem.borrowNote || "—"}</dd></div>
              <div><dt>Ghi chú nhận trả</dt><dd>{selectedHistoryItem.returnNote || "—"}</dd></div>
            </dl>

            <div className="loan-detail-fines">
              <div className="loan-detail-fines-head">
                <strong>Chi tiết tiền phạt</strong>
                <strong className={selectedHistoryItem.fineAmount > 0 ? "debt-value" : undefined}>
                  {`${selectedHistoryItem.fineAmount.toLocaleString("vi-VN")}đ`}
                </strong>
              </div>
              {selectedHistoryItem.fines && selectedHistoryItem.fines.length > 0 ? (
                <div className="profile-data-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Khoản phạt &amp; ghi chú</th>
                        <th>SL × Đơn giá</th>
                        <th>Số tiền</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedHistoryItem.fines.map((fine) => (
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
                              {fine.status === "PAID" ? "Đã thanh toán" : "Chưa thanh toán"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="loan-detail-no-fines">Lượt mượn này không có phí phạt phát sinh.</p>
              )}
            </div>

            <div className="modal-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  const docId = selectedHistoryItem.documentId;
                  setSelectedHistoryItem(null);
                  navigate(`/reader/book-detail/review?id=${encodeURIComponent(docId)}`);
                }}
              >
                Đánh giá tài liệu
              </Button>
              <Button
                onClick={() => {
                  const docId = selectedHistoryItem.documentId;
                  setSelectedHistoryItem(null);
                  navigate(`/reader/book-detail?id=${encodeURIComponent(docId)}`);
                }}
              >
                Xem tài liệu
              </Button>
              <Button variant="ghost" onClick={() => setSelectedHistoryItem(null)}>Đóng</Button>
            </div>
          </div>
        )}
      </Modal>

      {toastMsg && (
        <div className="toast-position">
          <Toast tone="info" title="Thư viện của tôi" onClose={() => setToastMsg(null)}>
            {toastMsg}
          </Toast>
        </div>
      )}
    </div>
  );
}
