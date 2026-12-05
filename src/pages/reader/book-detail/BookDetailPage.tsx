import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Avatar, Badge, Breadcrumb, Button, EmptyState, Icon, LoadingState, Rating, Status, Toast } from "../../../design-system";
import BookCover from "../../../components/books/BookCover";
import BookCard from "../../../components/books/BookCard";
import { catalogService, syncFavoriteBook } from "../../../services/catalog.service";
import { circulationService } from "../../../services/circulation.service";
import { recommendationService } from "../../../services/recommendation.service";
import { authSession } from "../../../shared/auth/auth-session";
import { getAccessToken } from "../../../services/session";
import type { DocumentDetailDto, PhysicalCopyDto, ReviewDto } from "../../../types/api";
import { safeReturnPath } from "../../../utils/portal-routes";
import type { Book } from "../../../types/library";
import { formatDateVi, mapDocumentDetailToBook, mapSimilarDocumentToBook } from "../../../utils/mappers";
import { describeProcessing } from "../../staff/materials/digital-copy";

const REVIEW_SAMPLE = 50;
const languages: Record<string, string> = { vi: "Tiếng Việt", en: "Tiếng Anh", fr: "Tiếng Pháp" };
const copyStatuses: Record<string, { label: string; tone: "success" | "warning" | "error" | "neutral" | "brand" }> = {
  AVAILABLE: { label: "Có sẵn", tone: "success" },
  BORROWED: { label: "Đang mượn", tone: "warning" },
  RESERVED: { label: "Đang giữ", tone: "brand" },
  LOST: { label: "Mất", tone: "error" },
  DAMAGED: { label: "Hư hỏng", tone: "error" },
  MAINTENANCE: { label: "Bảo trì", tone: "neutral" },
};
const sections = [
  { id: "detail-summary", label: "Tóm tắt" },
  { id: "detail-copies", label: "Bản giấy" },
  { id: "detail-digital", label: "Tài liệu số" },
  { id: "detail-reviews", label: "Đánh giá" },
  { id: "detail-similar", label: "Sách tương tự" },
];

type DetailToast = {
  tone: "success" | "error" | "info";
  title: string;
  text: string;
};

function physicalConditionTone(condition?: string): "success" | "warning" | "error" | "neutral" {
  const normalized = (condition || "").trim().toLowerCase();
  if (!normalized) return "neutral";
  if (/mới|tốt|nguyên|new|good/.test(normalized)) return "success";
  if (/cũ|trầy|nhẹ|fair|worn/.test(normalized)) return "warning";
  if (/hư|hỏng|rách|mất|damaged|lost/.test(normalized)) return "error";
  return "neutral";
}

export default function BookDetailPage() {
  const [searchParams] = useSearchParams();
  const requestedDocId = searchParams.get("id") ?? "";
  return <DocumentDetail key={requestedDocId} requestedDocId={requestedDocId} />;
}

function DocumentDetail({ requestedDocId }: { requestedDocId: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { session } = useSyncExternalStore(authSession.subscribe, authSession.getSnapshot);
  const returnTo = safeReturnPath(location.state?.returnTo, session?.role);
  const fromCatalog = returnTo && /^\/(staff|admin)\/materials(?:\?|$)/.test(returnTo);
  const resultsPath = fromCatalog || returnTo?.startsWith("/reader/search") ? returnTo! : "/reader/search";
  const backLabel = fromCatalog ? "Quay lại danh mục" : "Quay lại kết quả tìm kiếm";
  const readerActions = !session || session.role === "READER";
  const isStaff = session?.role === "LIBRARIAN" || session?.role === "ADMIN";
  const [loadError, setLoadError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewCount, setReviewCount] = useState(0);
  const [reviewAverage, setReviewAverage] = useState<number | null>(null);
  const [ratingDistribution, setRatingDistribution] = useState<Record<string, number> | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState<DocumentDetailDto | null>(null);
  const [reviews, setReviews] = useState<ReviewDto[]>([]);
  const [copies, setCopies] = useState<PhysicalCopyDto[]>();
  const [similarBooks, setSimilarBooks] = useState<Book[]>([]);
  const [similarLoading, setSimilarLoading] = useState(true);
  const [similarError, setSimilarError] = useState("");
  const [similarSaved, setSimilarSaved] = useState<Record<string, boolean>>({});
  const [similarSaving, setSimilarSaving] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState(false);
  const [holdStatus, setHoldStatus] = useState<string | null>(null);
  const [placingHold, setPlacingHold] = useState(false);
  const [toast, setToast] = useState<DetailToast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    setReviewError("");
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestedDocId)) {
      setLoadError("Hãy chọn tài liệu có UUID hợp lệ từ kết quả tìm kiếm.");
      setLoading(false);
      return;
    }
    catalogService.getDocumentDetails(requestedDocId).then((data) => {
      if (active) setDetail(data);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : "Không tải được chi tiết tài liệu.");
    }).finally(() => { if (active) setLoading(false); });
    catalogService.getDocumentReviews(requestedDocId, { page: 0, size: REVIEW_SAMPLE }).then((data) => {
      if (active) {
        setReviews(data.items);
        setReviewCount(data.totalReviews ?? data.totalElements);
        setReviewAverage(typeof data.averageRating === "number" ? data.averageRating : null);
        setRatingDistribution(data.ratingDistribution ?? null);
      }
    }).catch(() => { if (active) setReviewError("Không tải được đánh giá."); });
    setSimilarLoading(true);
    setSimilarError("");
    recommendationService.getSimilarDocuments(requestedDocId, 6).then((items) => {
      if (active) setSimilarBooks(items.map((item, index) => mapSimilarDocumentToBook(item, index)));
    }).catch(() => {
      if (active) setSimilarError("Không tải được danh sách sách tương tự.");
    }).finally(() => {
      if (active) setSimilarLoading(false);
    });
    setHoldStatus(null);
    if (getAccessToken() && !isStaff) {
      circulationService.getMyHolds("ACTIVE").then((holds) => {
        const hold = holds.find((item) => item.documentId.toLowerCase() === requestedDocId.toLowerCase());
        if (!active || !hold) return;
        setHoldStatus(hold.status === "READY_FOR_PICKUP" ? "Sẵn sàng nhận tại quầy" : `Vị trí hàng chờ #${hold.queuePosition ?? "—"}`);
      }).catch(() => {});
    }
    if (getAccessToken()) {
      catalogService.checkFavoriteStatus(requestedDocId).then((data) => {
        if (active) setSaved(data.isFavorite);
      }).catch(() => {});
      catalogService.getMyFavorites({ page: 0, size: 100 }).then((page) => {
        if (!active) return;
        const map: Record<string, boolean> = {};
        for (const item of page.items) {
          const id = item.documentId || item.id;
          if (id) map[id.toLowerCase()] = true;
        }
        setSimilarSaved(map);
      }).catch(() => {});
    }
    // Danh sách bản giấy chỉ có API cho cán bộ thư viện
    if (isStaff) {
      catalogService.getPhysicalCopies(requestedDocId).then((data) => {
        if (active) setCopies(data);
      }).catch(() => { if (active) setCopies(undefined); });
    }
    return () => { active = false; };
  }, [requestedDocId, revision, isStaff]);

  if (loading) {
    return (
      <div className="book-detail-page">
        <main className="book-detail-container">
          <LoadingState variant="detail" surface="card" title="Đang tải chi tiết tài liệu…" />
        </main>
      </div>
    );
  }
  if (loadError || !detail) {
    return (
      <div className="book-detail-page">
        <main className="book-detail-container">
          <EmptyState
            surface="card"
            size="lg"
            tone="error"
            title="Không mở được tài liệu"
            description={loadError || "Không tìm thấy tài liệu."}
            action={
              <>
                <Button onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>
                <Button variant="secondary" onClick={() => navigate(resultsPath)}>{backLabel}</Button>
              </>
            }
          />
        </main>
      </div>
    );
  }

  const currentBook: Book = mapDocumentDetailToBook(detail);
  const activeDocId = detail.id;
  const totalCopies = detail.totalPhysicalCopies;
  const availableCopies = detail.availablePhysicalCopies;
  const isAvailable = availableCopies > 0;
  const average = reviewAverage ?? detail.averageRating ?? 0;
  const ratingAverage = average > 0 ? average.toFixed(1) : "—";
  const coverImage = detail.coverUrl && /^https?:\/\//i.test(detail.coverUrl) ? detail.coverUrl : undefined;
  const processing = detail.hasDigitalCopy ? describeProcessing(undefined, detail.digitalProcessingStatus) : undefined;
  const ratingShares = [5, 4, 3, 2, 1].map((star) => {
    if (ratingDistribution) {
      const count = Number(ratingDistribution[String(star)] ?? 0);
      return { star, share: reviewCount > 0 ? Math.round((count / reviewCount) * 100) : 0 };
    }
    const count = reviews.filter((review) => Math.round(review.rating) === star).length;
    return { star, share: reviews.length ? Math.round((count / reviews.length) * 100) : 0 };
  });

  const displayedCopies = copies && copies.length > 0 ? copies : (detail.physicalCopies ?? []);
  const canPlaceHold = !holdStatus && !placingHold && totalCopies > 0 && !isAvailable;
  const holdButtonLabel = holdStatus
    ? `Đã đặt trước · ${holdStatus}`
    : isAvailable
      ? "Có sẵn tại quầy"
      : totalCopies === 0
        ? "Chưa có bản in"
        : "Đặt trước";
  const holdButtonTitle = holdStatus
    ? "Bạn đã có yêu cầu đặt trước cho tài liệu này"
    : isAvailable
      ? "Tài liệu đang có bản sẵn trên kệ, bạn có thể mượn trực tiếp tại quầy"
      : totalCopies === 0
        ? "Tài liệu này chưa có bản in để đặt trước"
        : "Đăng ký vào hàng chờ đặt trước tài liệu";

  const handleToggleFavorite = async () => {
    if (!getAccessToken()) {
      setToast({ tone: "info", title: "Cần đăng nhập", text: "Vui lòng đăng nhập để lưu tài liệu vào tủ sách." });
      return;
    }
    try {
      const response = await catalogService.toggleFavorite(activeDocId);
      setSaved(response.isFavorite);
      syncFavoriteBook(currentBook, response.isFavorite);
      setToast({
        tone: "success",
        title: "Tủ sách cá nhân",
        text: response.isFavorite ? "Đã lưu tài liệu vào tủ sách." : "Đã bỏ lưu tài liệu khỏi tủ sách.",
      });
    } catch (error) {
      setToast({
        tone: "error",
        title: "Không lưu được tài liệu",
        text: error instanceof Error ? error.message : "Không cập nhật được tủ sách.",
      });
    }
  };
  const handlePlaceHold = async () => {
    if (placingHold || holdStatus) return;
    if (!getAccessToken()) {
      setToast({ tone: "info", title: "Cần đăng nhập", text: "Vui lòng đăng nhập để đặt trước tài liệu." });
      return;
    }
    if (isAvailable) {
      setToast({
        tone: "info",
        title: "Tài liệu đang có sẵn",
        text: "Sách hiện vẫn còn bản sẵn sàng trên kệ, bạn có thể mượn trực tiếp tại quầy.",
      });
      return;
    }
    setPlacingHold(true);
    try {
      const response = await circulationService.placeHold({ documentId: activeDocId });
      setHoldStatus("Vị trí hàng chờ #" + response.queuePosition);
      setToast({
        tone: "success",
        title: "Đặt trước thành công",
        text: `Đã đăng ký đặt trước tài liệu. Vị trí hàng chờ #${response.queuePosition}.`,
      });
      window.dispatchEvent(new Event("ptit:notifications-updated"));
    } catch (error) {
      setToast({
        tone: "error",
        title: "Không thể đặt trước",
        text: error instanceof Error ? error.message : "Không đặt trước được tài liệu.",
      });
    } finally {
      setPlacingHold(false);
    }
  };
  const handleOpenDigital = () => {
    if (detail.digitalCopyId) navigate(`/reader/document/${encodeURIComponent(activeDocId)}`);
  };
  const writeReview = () => navigate("/reader/book-detail/review?id=" + encodeURIComponent(activeDocId), { state: { returnTo: resultsPath } });
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="book-detail-page">
      <main className="book-detail-container">
        <Breadcrumb items={[{ label: "Trang chủ", to: "/reader" }, { label: fromCatalog ? "Danh mục" : "Kết quả tìm kiếm", to: resultsPath }, detail.title]} />
        <section className="book-detail-hero">
          <div className="detail-cover-panel">
            {coverImage
              ? <img src={coverImage} alt={`Bìa sách ${detail.title}`} style={{ width: "100%", aspectRatio: "2 / 3", objectFit: "cover", borderRadius: 4 }} />
              : <BookCover book={currentBook} />}
            {detail.classificationNumber && <span className="detail-call-number">Mã phân loại · {detail.classificationNumber}</span>}
          </div>
          <div className="detail-information">
            <div className="detail-title-row">
              <div>
                <div className="book-meta">
                  <span>{currentBook.type}</span>
                  {detail.publicationYear && <><i /><span>{detail.publicationYear}</span></>}
                </div>
                <h1>{detail.title}</h1>
                {detail.physicalDescription && <p className="detail-subtitle">{detail.physicalDescription}</p>}
                <p className="detail-author">Tác giả: <strong>{detail.authors?.join(", ") || "Chưa cập nhật"}</strong></p>
              </div>
              <Badge tone={isAvailable ? "success" : "warning"}>
                <Status tone={isAvailable ? "success" : "warning"}>{isAvailable ? "Có sẵn" : "Hết bản trống"}</Status>
              </Badge>
            </div>
            <div className="detail-rating-row">
              <strong>{ratingAverage}</strong><Rating value={Math.round(average)} /><span>{reviewCount} đánh giá</span>
            </div>
            <dl className="bibliographic-grid">
              <div><dt>Loại tài liệu</dt><dd>{currentBook.type}</dd></div>
              <div><dt>ISBN</dt><dd>{detail.isbn || "—"}</dd></div>
              <div><dt>Ngôn ngữ</dt><dd>{detail.language ? languages[detail.language] ?? detail.language : "—"}</dd></div>
              <div><dt>Mã phân loại</dt><dd>{detail.classificationNumber || "—"}</dd></div>
              <div><dt>Nhà xuất bản</dt><dd>{detail.publisher || "—"}</dd></div>
              <div><dt>Năm xuất bản</dt><dd>{detail.publicationYear ?? "—"}</dd></div>
              {detail.origin && <div><dt>Nguồn gốc</dt><dd>{detail.origin}</dd></div>}
            </dl>
            <div className="detail-availability">
              <div className="detail-physical">
                <span><Icon name="library" />BẢN IN</span>
                <strong>{totalCopies ? `${availableCopies} / ${totalCopies} bản có sẵn` : "Chưa có bản in"}</strong>
                <small>{totalCopies ? "Mượn tại quầy thủ thư" : "Thư viện chưa nhập bản giấy"}</small>
              </div>
              <div className="detail-digital">
                <span><Icon name="document" />TÀI LIỆU SỐ</span>
                <strong>{detail.hasDigitalCopy ? "Có thể xem trực tuyến" : "Chưa có bản số"}</strong>
                <small>{detail.hasDigitalCopy ? (detail.pageCount ? `PDF · ${detail.pageCount} trang` : "PDF") : "Chỉ có bản in"}</small>
              </div>
            </div>
            <div className="detail-primary-actions">
              <Button icon="document" disabled={!detail.digitalCopyId} onClick={handleOpenDigital}>Đọc tài liệu số</Button>
              {readerActions && (
                <Button
                  variant="secondary"
                  loading={placingHold}
                  disabled={!canPlaceHold}
                  title={holdButtonTitle}
                  onClick={handlePlaceHold}
                >
                  {holdButtonLabel}
                </Button>
              )}
              {readerActions && <Button variant="ghost" icon="bookmark" onClick={handleToggleFavorite}>{saved ? "Đã lưu vào tủ sách" : "Lưu vào tủ sách"}</Button>}
              {isStaff && <Button variant="secondary" onClick={() => navigate(`/${session!.role === "ADMIN" ? "admin" : "staff"}/materials/edit/${activeDocId}`)}>Sửa biểu ghi</Button>}
            </div>
          </div>
        </section>
        <div className="detail-content-layout">
          <article className="detail-main-column">
            <section className="detail-section" id="detail-summary">
              <div className="detail-section-heading"><span>01</span><div><h2>Tóm tắt</h2><p>Nội dung tổng quan của tài liệu</p></div></div>
              <div className="summary-content">
                <p>{detail.abstractText || "Tài liệu chưa có tóm tắt."}</p>
                {detail.departmentNames && detail.departmentNames.length > 0 && <div className="subject-tags">
                  <strong>Khoa/ngành:</strong>
                  {detail.departmentNames.map((name) => <button type="button" key={name}>{name}</button>)}
                </div>}
              </div>
            </section>

            <section className="detail-section" id="detail-copies">
              <div className="detail-section-heading"><span>02</span><div><h2>Bản giấy</h2><p>Thông tin các bản in hiện có tại thư viện</p></div></div>
              {displayedCopies.length > 0 ? (
                <div className="detail-table-wrap">
                  <table className="detail-table">
                    <thead>
                      <tr>
                        <th>Mã vạch</th>
                        <th>Mã xếp giá</th>
                        <th>Vị trí kệ</th>
                        <th>Tình trạng vật lý</th>
                        <th>Trạng thái lưu thông</th>
                        {isStaff && <th>Người mượn / Giữ chỗ</th>}
                      </tr>
                    </thead>
                    <tbody>{displayedCopies.map((copy) => {
                      const status = copyStatuses[copy.status ?? ""] ?? { label: copy.status || "—", tone: "neutral" as const };
                      const isOverdue = Boolean(copy.currentDueDate && new Date(copy.currentDueDate).getTime() < Date.now());
                      return <tr key={copy.id}>
                        <td><strong>{copy.barcode}</strong></td>
                        <td>{copy.callNumber || "—"}</td>
                        <td>{copy.shelfLocation || "—"}</td>
                        <td>{copy.condition ? <Status tone={physicalConditionTone(copy.condition)}>{copy.condition}</Status> : "—"}</td>
                        <td><Badge tone={status.tone}>{status.label}</Badge></td>
                        {isStaff && (
                          <td>
                            {copy.currentBorrowerName ? (
                              <div className="copy-borrower-cell">
                                <strong>{copy.currentBorrowerName}</strong>
                                <small>
                                  <code>{copy.currentBorrowerCode || "—"}</code>
                                  {copy.currentBorrowDate ? ` · Mượn ${formatDateVi(copy.currentBorrowDate)}` : ""}
                                  {copy.currentDueDate ? (
                                    <span className={isOverdue ? "overdue-date" : undefined}>
                                      {` · Hạn ${formatDateVi(copy.currentDueDate)}`}
                                    </span>
                                  ) : ""}
                                </small>
                              </div>
                            ) : copy.reservedForName ? (
                              <div className="copy-borrower-cell">
                                <strong>{copy.reservedForName}</strong>
                                <small>
                                  <code>{copy.reservedForCode || "—"}</code>
                                  {copy.reservationDeadline ? ` · Giữ đến ${formatDateVi(copy.reservationDeadline)}` : " · Đang giữ sách"}
                                </small>
                              </div>
                            ) : "—"}
                          </td>
                        )}
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              ) : (
                <div className="summary-content">
                  <p>{totalCopies
                    ? `Thư viện có ${totalCopies} bản in, trong đó ${availableCopies} bản đang sẵn sàng cho mượn.`
                    : "Tài liệu này chưa có bản in tại thư viện."}</p>
                </div>
              )}
            </section>

            <section className="detail-section" id="detail-digital">
              <div className="detail-section-heading"><span>03</span><div><h2>Tài liệu số</h2><p>Tệp toàn văn và quyền truy cập</p></div></div>
              {detail.hasDigitalCopy && processing ? <>
                <div className="digital-file-list">
                  <article>
                    <span className="file-icon">PDF</span>
                    <div className="file-information">
                      <strong>{detail.digitalFileName || `${detail.title}.pdf`}</strong>
                      <span>{detail.pageCount ? `PDF · ${detail.pageCount} trang` : "PDF"}</span>
                    </div>
                    <Badge tone="info">XEM TRỰC TUYẾN</Badge>
                    <Status tone={processing.tone}>{processing.label}</Status>
                    <Button variant="secondary" size="sm" onClick={handleOpenDigital}>Mở tài liệu</Button>
                  </article>
                </div>
                <p className="digital-access-note"><Icon name="info" size={15} />Việc sử dụng tài liệu số tuân theo quy định bản quyền của thư viện.</p>
              </> : <div className="summary-content"><p>Tài liệu này chưa có bản số.</p></div>}
            </section>

            <section className="detail-section reviews-section" id="detail-reviews">
              <div className="detail-section-heading review-heading">
                <span>04</span><div><h2>Đánh giá từ bạn đọc</h2><p>{reviewCount} đánh giá</p></div>
                {readerActions && <Button variant="secondary" size="sm" onClick={writeReview}>Viết đánh giá</Button>}
              </div>
              {reviewCount > 0 && <div className="rating-summary">
                <div className="rating-total"><strong>{ratingAverage}</strong><Rating value={Math.round(average)} /><span>{reviewCount} đánh giá</span></div>
                <div className="rating-bars">{ratingShares.map(({ star, share }) => (
                  <div key={star}><span>{star} ★</span><i><b style={{ width: `${share}%` }} /></i><small>{share}%</small></div>
                ))}</div>
              </div>}
              {reviewError ? (
                <EmptyState size="sm" tone="error" title="Không tải được đánh giá" description={reviewError} />
              ) : !reviews.length ? (
                <EmptyState
                  size="sm"
                  icon="sparkle"
                  title="Tài liệu này chưa có đánh giá nào"
                  description="Chia sẻ cảm nhận học thuật để giúp bạn đọc khác lựa chọn tài liệu phù hợp."
                  action={readerActions ? <Button variant="secondary" size="sm" onClick={writeReview}>Viết đánh giá đầu tiên</Button> : undefined}
                />
              ) : <div className="review-list">
                {reviews.slice(0, 10).map((review) => {
                  const reviewerName = review.userFullName || review.user?.fullName || review.user?.userCode || "Bạn đọc PTIT";
                  return (
                    <article key={review.id}>
                      <Avatar name={reviewerName} />
                      <div>
                        <div className="review-meta">
                          <strong>{reviewerName}</strong>
                          <Rating value={review.rating} />
                          <span>{formatDateVi(review.createdAt)}</span>
                        </div>
                        <p>{review.comment || "Không có nhận xét."}</p>
                      </div>
                    </article>
                  );
                })}
              </div>}
            </section>

            <section className="detail-section related-section" id="detail-similar">
              <div className="detail-section-heading">
                <span>05</span><div><h2>Sách tương tự</h2><p>Gợi ý các tài liệu có nội dung liên quan</p></div>
              </div>
              {similarLoading ? (
                <div className="summary-content"><p role="status">Đang tải sách tương tự…</p></div>
              ) : similarError ? (
                <div className="summary-content"><p role="alert">{similarError}</p></div>
              ) : !similarBooks.length ? (
                <div className="summary-content"><p>Chưa có tài liệu tương tự.</p></div>
              ) : (
                <div className="related-book-grid">
                  {similarBooks.map((book) => {
                    const key = book.documentId?.toLowerCase() ?? "";
                    const isSimilarSaved = Boolean(key && similarSaved[key]);
                    const isSimilarSaving = Boolean(key && similarSaving[key]);
                    return (
                      <BookCard
                        key={book.documentId ?? book.id}
                        book={book}
                        detailPath={book.documentId ? `/reader/book-detail?id=${encodeURIComponent(book.documentId)}` : undefined}
                        saved={isSimilarSaved}
                        saving={isSimilarSaving}
                        onSave={async () => {
                          if (!book.documentId || isSimilarSaving) return;
                          if (!getAccessToken()) {
                            setToast({ tone: "info", title: "Cần đăng nhập", text: "Vui lòng đăng nhập để lưu tài liệu." });
                            return;
                          }
                          setSimilarSaving((prev) => ({ ...prev, [key]: true }));
                          setSimilarSaved((prev) => ({ ...prev, [key]: !isSimilarSaved }));
                          try {
                            const res = await catalogService.toggleFavorite(book.documentId);
                            setSimilarSaved((prev) => ({ ...prev, [key]: res.isFavorite }));
                            syncFavoriteBook(book, res.isFavorite);
                            setToast({
                              tone: res.isFavorite ? "success" : "info",
                              title: res.isFavorite ? "Đã lưu tài liệu" : "Đã bỏ lưu tài liệu",
                              text: res.isFavorite
                                ? `Đã thêm “${book.title}” vào tủ sách yêu thích.`
                                : `Đã xóa “${book.title}” khỏi tủ sách yêu thích.`,
                            });
                          } catch (error) {
                            setSimilarSaved((prev) => ({ ...prev, [key]: isSimilarSaved }));
                            setToast({
                              tone: "error",
                              title: "Không lưu được tài liệu",
                              text: error instanceof Error ? error.message : "Không lưu được tài liệu.",
                            });
                          } finally {
                            setSimilarSaving((prev) => {
                              const next = { ...prev };
                              delete next[key];
                              return next;
                            });
                          }
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          </article>

          <aside className="detail-side-column">
            <Link className="btn btn-ghost btn-md" to={resultsPath}><Icon name="arrow-left" size={18} />{backLabel}</Link>
            <div className="catalog-note">
              <Icon name="library" />
              <div>
                <strong>Thông tin thư mục</strong>
                <p>Biểu ghi do Thư viện PTIT biên mục</p>
                {detail.updatedAt && <small>Cập nhật lần cuối: {formatDateVi(detail.updatedAt)}</small>}
              </div>
            </div>
            <nav className="detail-anchor-nav" aria-label="Mục lục trang">
              <p>TRONG TRANG NÀY</p>
              {sections.map((section) => <button type="button" key={section.id} onClick={() => jumpTo(section.id)}>{section.label}</button>)}
            </nav>
          </aside>
        </div>
      </main>
      {toast && <div className="toast-position">
        <Toast tone={toast.tone} title={toast.title} onClose={() => setToast(null)}>{toast.text}</Toast>
      </div>}
    </div>
  );
}
