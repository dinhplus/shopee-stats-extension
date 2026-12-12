// Shopee API Types
export interface ShopeeOrderResponse {
  data: {
    details_list: ShopeeOrder[];
  };
}

export interface ShopeeOrder {
  info_card: {
    order_id?: number;
    final_total: number;
    order_list_cards: OrderListCard[];
  };
  shipping?: {
    tracking_info: {
      ctime: number;
    };
  };
}

export interface OrderListCard {
  shop_info?: { shop_name?: string };
  product_info: {
    item_groups: ItemGroup[];
  };
}

export interface ItemGroup {
  items: OrderItem[];
}

export interface OrderItem {
  /** Unit price (same value as item_price). */
  order_price: number;
  /** Unit price after product discount. */
  item_price?: number;
  /** Unit list price; sometimes missing or 0. */
  price_before_discount?: number;
  amount: number;
  name?: string;
  model_name?: string;
}

// Statistics Types
export interface TimeBasedStats {
  tongTien: number;
  donHang: number;
  sanPham: number;
  tienChuaGiam: number;
}

export interface MonthlyStats {
  [month: string]: TimeBasedStats; // month: '1', '2', ..., '12'
}

export interface YearStats {
  total: TimeBasedStats;
  months: MonthlyStats;
}

export interface YearBasedStats {
  [year: string]: YearStats;
}

export interface Statistics {
  tongDonHang: number;
  tongTienTietKiem: number;
  tongtienhang: number;
  tongtienhangchuagiam: number;
  tongSanPhamDaMua: number;
  thongKeTheoThang: {
    '1_thang': TimeBasedStats;
    '3_thang': TimeBasedStats;
    '6_thang': TimeBasedStats;
    '1_nam': TimeBasedStats;
  };
  thongKeTheoNam: YearBasedStats;
  /** Orders with no timestamp: in the totals, but not in any month/year. Absent in stats saved by ≤ 2.0.1. */
  khongRoThoiGian?: TimeBasedStats;
  /** When the run finished (ms). Absent in stats saved by ≤ 2.0.1. */
  thoiDiemChay?: number;
}

/** Outcome of an Excel export, saved as `lastExport` (metadata only, never order data). */
export interface ExportResult {
  ok: boolean;
  tenFile?: string;
  soDong?: number;
  /** Export attempts on the current Shopee page load (≥ 2 → Chrome may ask "download multiple files"). */
  lanXuat?: number;
  loi?: string;
}

// Message Types
export type MessageType = 'progress' | 'complete' | 'error';

export interface ChromeMessage {
  type: MessageType;
  message?: string;
  data?: Partial<Statistics>;
}

export interface ProgressCallback {
  (current: number, total: number): void;
}
