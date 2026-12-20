import { useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import type * as React from "react";
import { Badge, Button, EmptyState, Field, Icon, LoadingState, Modal, Rating, TextAreaField } from "../../../design-system";
import BookCover from "../../../components/books/BookCover";
import type { DocumentDetailDto } from "../../../types/api";
import { mapDocumentDetailToBook } from "../../../utils/mappers";
import { reviewLabels } from "../../../constants/library-options";
import { catalogService } from "../../../services/catalog.service";
import { getAccessToken } from "../../../services/session";
import { ApiError } from "../../../services/http";

function ReviewStarInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="review-star-input" role="radiogroup" aria-label="Điểm đánh giá tổng thể">
      <div>{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" className={star <= value ? "selected" : ""} role="radio" aria-checked={value === star} aria-label={`${star} sao – ${reviewLabels[star - 1]}`} onClick={() => onChange(star)}>★</button>)}</div>
      <strong>{value ? `${value}/5 · ${reviewLabels[value - 1]}` : "Chọn từ 1 đến 5 sao"}</strong>
    </div>
  );
}

export default function MaterialReviewPage({ mode = "create" }: { mode?: "create" | "edit" | "logged-out" | "error" }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const documentId = searchParams.get("id") || undefined;
  // Đã có đánh giá của mình thì trang chuyển sang chế độ sửa (điền sẵn số sao và nội dung)
  const [existingReview, setExistingReview] = useState(false);
  const [initial, setInitial] = useState({ rating: 0, content: "" });
  const preset = mode === "edit" || mode === "error" || existingReview;
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [systemError, setSystemError] = useState("");
  const [document, setDocument] = useState<DocumentDetailDto>();
  const [documentError, setDocumentError] = useState("");
  const [revision, setRevision] = useState(0);
  const [ratingSummary, setRatingSummary] = useState<{ average: number | null; total: number } | null>(null);
  useEffect(() => {
    let active = true;
    setDocument(undefined);
    setDocumentError("");
    if (!documentId) { setDocumentError("Hãy chọn tài liệu trước khi viết đánh giá."); return; }
    catalogService.getDocumentDetails(documentId).then((data) => {
      if (active) setDocument(data);
    }).catch((error: unknown) => {
      if (active) setDocumentError(error instanceof Error ? error.message : "Không tải được tài liệu.");
    });
    setRatingSummary(null);
    catalogService.getDocumentReviews(documentId, { page: 0, size: 1 }).then((data) => {
      if (active) setRatingSummary({ average: data.averageRating ?? null, total: data.totalReviews ?? data.totalElements });
    }).catch(() => { /* Không có tóm tắt thì ẩn khối điểm */ });
    if (getAccessToken()) {
      catalogService.getMyReview(documentId).then((review) => {
        if (!active) return;
        setExistingReview(Boolean(review));
        if (review) {
          setRating(review.rating);
          setContent(review.comment ?? "");
          setInitial({ rating: review.rating, content: review.comment ?? "" });
        }
      }).catch(() => { /* Không tải được thì mở form trống; gửi vẫn ghi đè đánh giá cũ */ });
    }
    return () => { active = false; };
  }, [documentId, revision]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  // Chỉ hỏi "rời trang?" khi đã thay đổi so với lúc mở (đánh giá cũ được điền sẵn không tính)
  const dirty = rating !== initial.rating || title.length > 0 || content !== initial.content;
  const valid = rating > 0 && content.trim().length >= 20 && content.length <= 2000;

  useEffect(() => {
    const confirmLeave = (event: BeforeUnloadEvent) => {
      if (!dirty || submitted) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [dirty, submitted]);

  const detailPath = documentId
    ? `/reader/book-detail?id=${encodeURIComponent(documentId)}`
    : "/reader/book-detail";

  const cancel = () => {
    if (dirty && !submitted) setLeaveOpen(true);
    else navigate(detailPath);
  };
  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setSystemError("");
    if (!valid || loading) return;
    setLoading(true);

    if (mode === "error") {
      window.setTimeout(() => {
        setLoading(false);
        setSystemError("Đã xảy ra lỗi hệ thống. Nội dung của bạn vẫn được giữ nguyên, vui lòng thử lại.");
      }, 600);
      return;
    }

    try {
      if (!documentId || !getAccessToken() || document?.id !== documentId) throw new Error("Thiếu phiên hoặc tài liệu.");
      {
        const commentText = title.trim()
          ? `${title.trim()} — ${content.trim()}`
          : content.trim();
        await catalogService.submitReview(documentId, {
          rating,
          comment: commentText,
        });
      }
      setSubmitted(true);
      setExistingReview(true);
    } catch (error) {
      // Lỗi nghiệp vụ (trùng đánh giá, dữ liệu không hợp lệ…) hiện đúng lý do máy chủ trả về
      setSystemError(error instanceof ApiError && error.status >= 400 && error.status < 500 && error.message
        ? error.message
        : "Đã xảy ra lỗi hệ thống. Nội dung của bạn vẫn được giữ nguyên, vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  if (!document || document.id !== documentId) {
    return (
      <div className="material-review-page">
        <main className="material-review-container">
          {documentError ? (
            <EmptyState
              surface="card"
              size="lg"
              tone="error"
              title="Không tải được thông tin tài liệu"
              description={documentError}
              action={
                <>
                  <Button onClick={() => setRevision((value) => value + 1)}>Thử lại</Button>
                  <Button variant="secondary" onClick={() => navigate("/reader/search")}>Tìm tài liệu</Button>
                </>
              }
            />
          ) : (
            <LoadingState variant="detail" surface="card" title="Đang tải tài liệu…" />
          )}
        </main>
      </div>
    );
  }
  const detailBook = mapDocumentDetailToBook(document);
  return (
    <div className="material-review-page">
      <main className="material-review-container">
        <nav className="review-page-breadcrumb" aria-label="Đường dẫn">
          <button onClick={() => { navigate("/reader"); }}>Trang chủ</button><Icon name="chevron-right" size={14} />
          <button onClick={() => { navigate("/reader/search"); }}>Tìm kiếm</button><Icon name="chevron-right" size={14} />
          <button onClick={() => { navigate(detailPath); }}>Chi tiết tài liệu</button><Icon name="chevron-right" size={14} />
          <span>Đánh giá tài liệu</span>
        </nav>
        <div className="material-review-heading">
          <div><p className="eyebrow">CHIA SẺ CẢM NHẬN HỌC THUẬT</p><h1>{preset ? "Chỉnh sửa đánh giá của bạn" : "Đánh giá tài liệu"}</h1><p>Chia sẻ nhận xét khách quan để giúp cộng đồng bạn đọc lựa chọn tài liệu phù hợp.</p></div>
          <Badge tone="brand">{preset ? "ĐANG CHỈNH SỬA" : "ĐÁNH GIÁ MỚI"}</Badge>
        </div>

        <section className="reviewed-material-card">
          <BookCover book={detailBook} compact />
          <div className="reviewed-material-info">
            <div className="book-meta"><span>{detailBook.type}</span><i /><span>{detailBook.year}</span></div>
            <h2>{detailBook.title}</h2>
            <p>Tác giả: <strong>{detailBook.author}</strong></p>
            <dl><div><dt>Nhà xuất bản</dt><dd>{document.publisher || "—"}</dd></div><div><dt>Năm xuất bản</dt><dd>{detailBook.year}</dd></div></dl>
          </div>
          {ratingSummary && (
            <div className="reviewed-material-rating">
              <strong>{ratingSummary.total > 0 && ratingSummary.average ? ratingSummary.average.toFixed(1) : "—"}</strong>
              <Rating value={Math.round(ratingSummary.average ?? 0)} />
              <span>{ratingSummary.total > 0 ? `${ratingSummary.total} lượt đánh giá` : "Chưa có đánh giá"}</span>
            </div>
          )}
        </section>

        {mode === "logged-out" ? (
          <section className="review-login-required">
            <span><Icon name="users" size={28} /></span><p className="eyebrow">YÊU CẦU ĐĂNG NHẬP</p><h2>Đăng nhập để đánh giá tài liệu</h2><p>Bạn cần đăng nhập bằng tài khoản PTIT Library trước khi gửi đánh giá. Sau khi đăng nhập, bạn có thể quay lại đúng tài liệu này.</p>
            <Button onClick={() => { navigate("/login", { state: { returnTo: "/reader/book-detail/review" + window.location.search } }); }}>Đăng nhập</Button>
          </section>
        ) : submitted ? (
          <section className="review-submit-success">
            <span><Icon name="success" size={30} /></span><p className="eyebrow">THÀNH CÔNG</p><h2>{preset ? "Đánh giá đã được cập nhật" : "Đánh giá của bạn đã được gửi"}</h2>
            <div><Button onClick={() => { navigate(detailPath); }}>Quay lại chi tiết tài liệu</Button><Button variant="secondary" onClick={() => setSubmitted(false)}>Chỉnh sửa đánh giá</Button></div>
          </section>
        ) : (
          <form className="material-review-form" onSubmit={submitReview}>
            <div className="review-form-section rating-section">
              <div className="review-field-heading"><span>01</span><div><h2>Điểm đánh giá tổng thể <em>*</em></h2><p>Chọn mức điểm phản ánh trải nghiệm của bạn với tài liệu.</p></div></div>
              <ReviewStarInput value={rating} onChange={(value) => { setRating(value); setTouched(true); }} />
              {touched && !rating && <p className="review-validation"><Icon name="error" size={14} />Vui lòng chọn số sao đánh giá.</p>}
            </div>

            <div className="review-form-section">
              <div className="review-field-heading"><span>02</span><div><h2>Tiêu đề đánh giá</h2><p>Không bắt buộc · Tối đa 100 ký tự</p></div></div>
              <Field label="Tiêu đề" placeholder="Tóm tắt cảm nhận của bạn về tài liệu" value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
              <p className="review-character-count">{title.length}/100 ký tự</p>
            </div>

            <div className="review-form-section">
              <div className="review-field-heading"><span>03</span><div><h2>Nội dung đánh giá <em>*</em></h2><p>Tối thiểu 20 và tối đa 2.000 ký tự</p></div></div>
              <div className="material-review-textarea"><TextAreaField label="Nhận xét của bạn" placeholder="Chia sẻ cảm nhận của bạn về nội dung, tính chính xác, cách trình bày và mức độ hữu ích của tài liệu đối với việc học tập hoặc nghiên cứu..." value={content} maxLength={2000} onBlur={() => setTouched(true)} onChange={(event) => setContent(event.target.value)} error={touched && content.trim().length < 20 ? "Nội dung đánh giá cần có ít nhất 20 ký tự." : undefined} /><span>{content.length}/2.000 ký tự</span></div>
              <div className="review-writing-prompts"><strong>Gợi ý nội dung</strong><ul><li>Nội dung có chính xác và dễ hiểu không?</li><li>Tài liệu có hữu ích cho học tập hoặc nghiên cứu không?</li><li>Bạn có khuyến nghị tài liệu này cho bạn đọc khác không?</li></ul></div>
            </div>

            <div className="review-academic-note"><Icon name="info" size={17} /><p>Vui lòng đưa ra nhận xét khách quan, tôn trọng tác giả và tập trung vào nội dung tài liệu. Không chia sẻ thông tin cá nhân hoặc nội dung vi phạm quy định.</p></div>
            {systemError && <div className="review-system-error" role="alert"><Icon name="error" size={18} /><div><strong>Không thể gửi đánh giá</strong><p>{systemError}</p></div></div>}
            <div className="material-review-actions"><Button variant="secondary" type="button" onClick={cancel}>Hủy</Button><Button type="submit" loading={loading} disabled={!valid || loading}>{preset ? "Cập nhật đánh giá" : "Gửi đánh giá"}</Button></div>
          </form>
        )}
      </main>

      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Rời khỏi trang đánh giá?" eyebrow="NỘI DUNG CHƯA ĐƯỢC GỬI">
        <p className="review-leave-message">Nội dung bạn đã nhập chưa được gửi và sẽ không được lưu. Bạn có chắc chắn muốn rời trang?</p>
        <div className="modal-actions"><Button variant="ghost" onClick={() => setLeaveOpen(false)}>Tiếp tục viết</Button><Button variant="danger" onClick={() => { setLeaveOpen(false); navigate(detailPath); }}>Rời khỏi trang</Button></div>
      </Modal>
    </div>
  );
}
