(function () {
  // Inject lại (bấm "Bắt Đầu" nhiều lần trên cùng tab) không được đăng ký thêm listener,
  // nếu không mỗi message sẽ bị xử lý nhiều lần.
  if (window.__shopeeStatsBridgeLoaded) {
    console.log("🌉 [Bridge] Already loaded in this tab, skipping");
    return;
  }
  window.__shopeeStatsBridgeLoaded = true;

  console.log("🌉 [Bridge] Bridge script loaded in ISOLATED world");

  // Ghi trạng thái vào chrome.storage.local thay vì gửi thẳng cho popup:
  // popup đóng khi người dùng click ra ngoài, còn storage thì popup đọc lại được khi mở.
  function saveState(state) {
    if (!chrome.runtime?.id) {
      console.warn("🌉 [Bridge] Extension context invalidated, skipping update");
      return;
    }

    try {
      chrome.storage.local.set(state).catch(err => {
        console.error("🌉 [Bridge] Error saving state:", err);
      });
    } catch (err) {
      console.error("🌉 [Bridge] Unexpected error:", err);
    }
  }

  window.addEventListener("message", e => {
    if (e.source !== window || !e.data) return;

    const now = Date.now();
    switch (e.data.type) {
      case "SHOPEE_STATS_PROGRESS":
        console.log("🌉 [Bridge] Progress:", e.data.message);
        saveState({ isLoading: true, loadingProgress: e.data.message, loadingUpdatedAt: now });
        break;
      case "SHOPEE_STATS_COMPLETE":
        console.log("🌉 [Bridge] Complete, saving statistics");
        saveState({
          shopeeStats: e.data.data,
          // Chỉ metadata của lần xuất (tên file, số dòng) — dữ liệu đơn hàng nằm trong file đã tải
          lastExport: e.data.xuatExcel ?? null,
          isLoading: false,
          loadingProgress: "",
          loadingUpdatedAt: now
        });
        break;
      case "SHOPEE_STATS_ERROR":
        console.error("🌉 [Bridge] Error:", e.data.message, e.data.details);
        saveState({
          lastError: e.data.message,
          lastErrorDetails: e.data.details ?? null,
          isLoading: false,
          loadingProgress: "",
          loadingUpdatedAt: now
        });
        break;
    }
  });

  console.log("🌉 [Bridge] Ready");
})();
