import React, { useState, useEffect, useCallback } from 'react';
import type { ExportResult, Statistics } from '@/types/shopee';
import { formatPrice, getSpendingAssessment } from '@/utils/format';
import { STORAGE_KEYS, isLoadingStale } from '@/utils/loading-state';
import { last12Months, monthsOfYear, yearShare } from '@/components/charts/chart-data';
import { MonthlyColumnChart } from '@/components/charts/MonthlyColumnChart';
import { ShareBar } from '@/components/charts/ShareBar';
import './Popup.css';

type Status = 'idle' | 'loading' | 'success' | 'error';

interface Message {
  text: string;
  type: 'success' | 'error';
  /** Diagnostics from the content script (request offset, HTTP status, API field names). */
  details?: unknown;
}

const INTERRUPTED_ERROR =
  'Quá trình thống kê bị gián đoạn (tab Shopee đã bị đóng hoặc tải lại). Vui lòng thử lại.';

export const Popup: React.FC = () => {
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState<string>('');
  const [message, setMessage] = useState<Message | null>(null);
  const [statistics, setStatistics] = useState<Statistics | null>(null);
  const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);

  const toggleYearExpansion = (year: string) => {
    setExpandedYears(prev => {
      const newSet = new Set(prev);
      if (newSet.has(year)) {
        newSet.delete(year);
      } else {
        newSet.add(year);
      }
      return newSet;
    });
  };

  // chrome.storage.local is the single source of truth: the bridge content script writes
  // progress and results there, so a run keeps going (and its result is kept) while the
  // popup is closed. The popup only reads it and re-renders when it changes.
  const syncFromStorage = useCallback(async () => {
    const saved = await chrome.storage.local.get([...STORAGE_KEYS]);

    if (saved.isLoading && isLoadingStale(saved.loadingUpdatedAt, Date.now())) {
      // Fires storage.onChanged, which runs this again with the cleared state.
      await chrome.storage.local.set({
        isLoading: false,
        loadingProgress: '',
        lastError: INTERRUPTED_ERROR,
        lastErrorDetails: null,
      });
      return;
    }

    if (saved.isLoading) {
      setStatus('loading');
      setProgress((saved.loadingProgress as string) || '');
      setStatistics(null);
      setMessage(null);
    } else if (saved.shopeeStats) {
      setStatus('success');
      setStatistics(saved.shopeeStats as Statistics);
      setLastExport((saved.lastExport as ExportResult | null | undefined) ?? null);
    } else if (saved.lastError) {
      console.error('❌ [Popup] Lỗi:', saved.lastError, saved.lastErrorDetails ?? '');
      setStatus('error');
      setStatistics(null);
      setMessage({ text: '❌ Lỗi: ' + saved.lastError, type: 'error', details: saved.lastErrorDetails });
    } else {
      setStatus('idle');
      setStatistics(null);
    }
  }, []);

  useEffect(() => {
    const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== 'local' || !STORAGE_KEYS.some((key) => key in changes)) return;
      // Errors are logged by syncFromStorage (also when the popup reopens on a saved error)
      if (changes.loadingProgress?.newValue) {
        console.log('📨 [Popup] Tiến độ:', changes.loadingProgress.newValue);
      }
      if (changes.shopeeStats?.newValue) {
        console.log('✅ [Popup] Nhận được kết quả:', changes.shopeeStats.newValue);
      }
      void syncFromStorage();
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    void syncFromStorage();
    return () => chrome.storage.onChanged.removeListener(onStorageChanged);
  }, [syncFromStorage]);

  // If the run dies while the popup is open, no storage change arrives: re-check periodically.
  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setInterval(() => void syncFromStorage(), 5000);
    return () => clearInterval(timer);
  }, [status, syncFromStorage]);

  // xuatExcel: the same run also builds and downloads the Excel file inside the Shopee tab
  const startRun = async (xuatExcel: boolean) => {
    try {
      // Get active tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab?.id) {
        throw new Error('Không thể xác định tab hiện tại');
      }

      // Check if we're on Shopee
      if (!tab.url?.includes('shopee.vn')) {
        setMessage({
          text: 'Vui lòng mở trang Shopee.vn trước khi sử dụng extension này',
          type: 'error'
        });
        return;
      }

      // Drop the previous result, then mark the run as started (storage.onChanged updates the UI)
      setMessage(null);
      setLastExport(null);
      await chrome.storage.local.remove(['shopeeStats', 'lastError', 'lastErrorDetails', 'lastExport']);
      await chrome.storage.local.set({ isLoading: true, loadingProgress: '', loadingUpdatedAt: Date.now() });

      console.log(xuatExcel ? '📥 [Popup] Bắt đầu xuất Excel...' : '🚀 [Popup] Bắt đầu thống kê...');

      // Inject bridge script first (ISOLATED world - có chrome APIs, ghi kết quả vào storage)
      console.log('💉 [Popup] Injecting bridge script into tab:', tab.id);
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'ISOLATED',
        files: ['content/bridge.js']
      });
      console.log('✅ [Popup] Bridge script injected');

      // Run options for the content script, read once when it starts (MAIN world)
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: (xuat: boolean) => {
          (window as unknown as { __shopeeStatsExtOptions: { xuatExcel: boolean } }).__shopeeStatsExtOptions = { xuatExcel: xuat };
        },
        args: [xuatExcel]
      });

      // Inject the Excel writer + content script (MAIN world - có cookies)
      console.log('💉 [Popup] Injecting content script into tab:', tab.id);
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        files: ['content/xlsx-writer.js', 'content/content.js']
      });
      console.log('✅ [Popup] Content script injected - Statistics đang chạy...');

    } catch (error) {
      console.error('❌ [Popup] Error:', error);
      // Shown directly too: if it failed before the saved stats were cleared, the results view
      // stays up and would hide the stored error.
      setMessage({ text: '❌ Lỗi: ' + (error as Error).message, type: 'error' });
      await chrome.storage.local.set({ isLoading: false, loadingProgress: '', lastError: (error as Error).message });
    }
  };

  const handleStartStats = () => startRun(false);
  const handleExport = () => startRun(true);

  const handleReset = () => {
    console.log('🔄 [Popup] Reset statistics');
    setLastExport(null);
    setStatistics(null);
    setStatus('idle');
    setMessage(null);
    setProgress('');
    chrome.storage.local.remove([...STORAGE_KEYS]);
  };

  return (
    <div className="container">
      <div className="header">
        <h1>📊 Shopee Thống Kê</h1>
        <p className="subtitle">Xem chi tiêu của bạn trên Shopee</p>
      </div>

      <div className="content">
        <div className="content-inner">
          {!statistics ? (
            <>
              <button
                id="startStats"
                className="btn-primary"
                onClick={handleStartStats}
                disabled={status === 'loading'}
              >
                🚀 Bắt Đầu Thống Kê
              </button>
              <button
                className="btn-secondary"
                onClick={handleExport}
                disabled={status === 'loading'}
              >
                📥 Xuất Excel danh sách đơn hàng
              </button>

              {status === 'loading' && (
                <div className="loading">
                  <div className="spinner"></div>
                  <p>Đang lấy dữ liệu...</p>
                  {progress && <p className="progress">{progress}</p>}
                </div>
              )}

              {message && (
                <div className={`message ${message.type}`}>
                  {message.text}
                  {message.details != null && (
                    <details className="message-details">
                      <summary>Chi tiết lỗi</summary>
                      <pre>{JSON.stringify(message.details, null, 2)}</pre>
                    </details>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="statistics">
            <div className="stats-header">
              <h2>{getSpendingAssessment(statistics.tongtienhang)}</h2>
              <div className="stats-actions">
                <button className="btn-export" onClick={handleExport} disabled={status === 'loading'}>
                  📥 Xuất Excel
                </button>
                <button className="btn-reset" onClick={handleReset}>
                  🔄 Bắt Đầu Lại
                </button>
              </div>
            </div>

            {/* e.g. "open Shopee first" after clicking Xuất Excel on another tab */}
            {message && (
              <div className={`message ${message.type} stats-message`}>
                {message.text}
              </div>
            )}

            {lastExport && (
              <div className={`export-result ${lastExport.ok ? 'ok' : 'fail'}`}>
                {lastExport.ok ? (
                  <>
                    ✅ Đã tạo {lastExport.tenFile} ({lastExport.soDong} dòng)
                    {(lastExport.lanXuat ?? 1) >= 2 && (
                      <span className="export-hint">
                        Nếu Chrome hỏi "tải nhiều tệp", chọn Cho phép. Không thấy file? Tải lại trang Shopee rồi xuất lại.
                      </span>
                    )}
                  </>
                ) : (
                  <>⚠️ Không tạo được file Excel: {lastExport.loi}</>
                )}
              </div>
            )}

            <div className="stats-overview">
              <h3>🔥 Tổng Quan</h3>
              <div className="stat-grid">
                <div className="stat-item highlight">
                  <span className="stat-label">💰 Tổng chi tiêu</span>
                  <span className="stat-value">{formatPrice(statistics.tongtienhang)} đ</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">📦 Đơn hàng</span>
                  <span className="stat-value">{formatPrice(statistics.tongDonHang)}</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">🛍️ Sản phẩm</span>
                  <span className="stat-value">{formatPrice(statistics.tongSanPhamDaMua)}</span>
                </div>
                <div className="stat-item success">
                  <span className="stat-label">🎉 Tiết kiệm</span>
                  <span className="stat-value">{formatPrice(statistics.tongTienTietKiem)} đ</span>
                </div>
              </div>
            </div>

            {statistics.thongKeTheoNam && (() => {
              // Ends with the month of the run (older saved stats: now), like "Thống Kê Gần Đây" below
              const end = new Date(statistics.thoiDiemChay ?? Date.now());
              return (
                <div className="stats-section">
                  <h3>📈 Chi tiêu 12 tháng gần nhất</h3>
                  <p className="chart-subtitle">đến tháng {end.getMonth() + 1}/{end.getFullYear()}</p>
                  <MonthlyColumnChart
                    points={last12Months(statistics.thongKeTheoNam, end.getTime())}
                    ariaLabel="Chi tiêu 12 tháng gần nhất"
                    markYears
                  />
                </div>
              );
            })()}

            <div className="stats-section">
              <h3>⏰ Thống Kê Gần Đây</h3>
              <div className="time-stats">
                {statistics.thongKeTheoThang && [
                  { key: '1_thang', label: '1 Tháng' },
                  { key: '3_thang', label: '3 Tháng' },
                  { key: '6_thang', label: '6 Tháng' },
                  { key: '1_nam', label: '1 Năm' }
                ].map(({ key, label }) => {
                  const data = statistics.thongKeTheoThang[key as keyof typeof statistics.thongKeTheoThang];
                  if (!data) return null;
                  return (
                    <div key={key} className="time-item">
                      <div className="time-label">{label}</div>
                      <div className="time-data">
                        <span>{formatPrice(data.tongTien)} đ</span>
                        <span className="time-meta">{data.donHang} đơn • {data.sanPham} sp</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="stats-section">
              <h3>📊 Theo Năm</h3>
              <div className="year-stats">
                {statistics.thongKeTheoNam && Object.keys(statistics.thongKeTheoNam)
                  .sort((a, b) => Number(b) - Number(a))
                  .map((year, _i, years) => {
                    const yearData = statistics.thongKeTheoNam[year];
                    const share = yearShare(statistics.thongKeTheoNam)[year] ?? 0;
                    const isExpanded = expandedYears.has(year);
                    const monthNames = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 
                                       'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
                    
                    return (
                      <div key={year} className="year-item-wrapper">
                        <div className="year-item">
                          <div className="year-label">🗓️ {year}</div>
                          {years.length > 1 ? (
                            <ShareBar share={share} label={`Năm ${year}: ${Math.round(share * 100)}% so với năm chi nhiều nhất`} />
                          ) : (
                            <div className="year-spacer" />
                          )}
                          <div className="year-data">
                            <span>{formatPrice(yearData.total.tongTien)} đ</span>
                            <span className="year-meta">{yearData.total.donHang} đơn • {yearData.total.sanPham} sp</span>
                          </div>
                          <button 
                            className="btn-detail"
                            onClick={() => toggleYearExpansion(year)}
                          >
                            {isExpanded ? '▲ Ẩn' : '▼ Chi tiết'}
                          </button>
                        </div>
                        
                        {isExpanded && yearData.months && Object.keys(yearData.months).length > 0 && (
                          <div className="month-breakdown">
                            <MonthlyColumnChart
                              points={monthsOfYear(statistics.thongKeTheoNam, Number(year))}
                              ariaLabel={`Chi tiêu theo tháng năm ${year}`}
                            />
                            {Object.keys(yearData.months)
                              .sort((a, b) => Number(a) - Number(b))
                              .map((month) => {
                                const monthData = yearData.months[month];
                                const monthIndex = Number(month) - 1;
                                return (
                                  <div key={month} className="month-item">
                                    <div className="month-label">📅 {monthNames[monthIndex]}</div>
                                    <div className="month-data">
                                      <span>{formatPrice(monthData.tongTien)} đ</span>
                                      <span className="month-meta">{monthData.donHang} đơn • {monthData.sanPham} sp</span>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                {statistics.khongRoThoiGian && statistics.khongRoThoiGian.donHang > 0 && (
                  <div className="year-item-wrapper">
                    <div className="year-item">
                      <div className="year-label">❔ Không rõ thời gian</div>
                      <div className="year-spacer" />
                      <div className="year-data">
                        <span>{formatPrice(statistics.khongRoThoiGian.tongTien)} đ</span>
                        <span className="year-meta">{statistics.khongRoThoiGian.donHang} đơn • {statistics.khongRoThoiGian.sanPham} sp</span>
                      </div>
                      {/* No months to expand: invisible button keeps the amount aligned with the year rows */}
                      <span className="btn-detail" style={{ visibility: 'hidden' }} aria-hidden="true">▼ Chi tiết</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        </div>
        
        <div className="footer">
          <p className="note">Extension này chỉ hoạt động khi bạn đã đăng nhập Shopee</p>
        </div>
      </div>
    </div>
  );
};
