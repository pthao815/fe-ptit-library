import type { Book } from "./library";

// Kiểu dữ liệu hiển thị, map từ DTO backend (utils/mappers.ts)
export type CatalogRecord = Book & {
  isbn: string;
  copies: number;
  digitalFiles: number;
  recordCode: string;
  recordStatus: "Đã xuất bản" | "Bản nháp" | "Cần bổ sung";
};

export type LibraryNotification = {
  id: string;
  title: string;
  category: string;
  relativeTime: string;
  sentAt: string;
  unread: boolean;
  icon: "book" | "bookmark" | "bell";
  tone: "brand" | "warning" | "success";
  intro: string;
  details: Array<{ label: string; value: string }>;
  relatedTitle: string;
  relatedSubtitle: string;
  actionLabel?: string;
  actionPath?: string;
  expired?: boolean;
};

export type ManagedReader = {
  id: number;
  code: string;
  name: string;
  type: string;
  program: string;
  cardStatus: "Hoạt động" | "Bị khóa" | "Sắp hết hạn";
  loans: number;
  debt: number;
  email: string;
  phone: string;
  birthDate: string;
  cardExpiry: string;
  lockReason?: string;
  lockUntil?: string;
};

export type SearchResult = Book & {
  publisher: string;
  identifier: string;
  subject: string;
  description: string;
  copies: number;
  digital: boolean;
};

export type ContentSearchResult = Book & {
  relevance: number;
  classification: string;
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
  location: string;
  // Trang của đoạn khớp, để mở trình đọc đúng chỗ
  pageNumber?: number;
  copies: string;
  shelf: string;
  digital: boolean;
  borrows: number;
  communityRating: string;
};
