# 📊 Shopee Thống Kê Chi Tiêu - Chrome Extension

Extension Chrome giúp bạn xem thống kê chi tiêu trên Shopee theo thời gian và theo năm.

## ✨ Tính năng

- 📈 **Biểu đồ chi tiêu**: 12 tháng gần nhất, so sánh giữa các năm, và từng tháng trong năm
- ⏰ **Thống kê theo thời gian**: 1 tháng, 3 tháng, 6 tháng, 1 năm gần nhất
- 📊 **Thống kê theo năm**: Chi tiêu từng năm, chi tiết từng tháng
- 💰 **Tổng quan**: Tổng chi tiêu, đơn hàng, sản phẩm, tiền tiết kiệm so với giá gốc
- 📥 **Xuất Excel**: Danh sách đơn hàng đầy đủ (mã đơn, ngày giao, shop, sản phẩm, phân loại, số lượng, đơn giá, thành tiền, số tiền đã trả), tạo ngay trên máy bạn
- 🎨 **Giao diện đẹp**: Popup đẹp mắt với màu sắc Shopee
- 📱 **Dễ sử dụng**: Chỉ cần 1 click để xem thống kê

## 🚀 Cài đặt

### Từ Chrome Web Store

[Shopee Thống Kê Chi Tiêu](https://chromewebstore.google.com/detail/shopee-th%E1%BB%91ng-k%C3%AA-chi-ti%C3%AAu/mbpbbkeifjkjmdgmknellebphomoogcj)

### Từ source code

1. `npm install && npm run build` (tạo thư mục `dist/`)
2. Mở Chrome và truy cập `chrome://extensions/`, bật "Developer mode"
3. Click "Load unpacked" và chọn thư mục `dist/`

## 📖 Hướng dẫn sử dụng

1. Đăng nhập vào tài khoản Shopee tại [shopee.vn](https://shopee.vn)
2. Click vào icon extension trên thanh công cụ Chrome
3. Click nút "🚀 Bắt Đầu Thống Kê" và đợi extension thu thập dữ liệu (vài giây đến vài phút tùy số đơn).
   Có thể đóng popup trong lúc chờ: mở lại sẽ thấy tiến độ hoặc kết quả.
4. Xem thống kê và biểu đồ ngay trong popup (báo cáo chi tiết cũng được in ra Console của tab Shopee)
5. Muốn có danh sách đơn hàng: click "📥 Xuất Excel" — file `shopee-don-hang-YYYY-MM-DD.xlsx` được tải
   về thư mục Tải về. Nếu Chrome hỏi "tải nhiều tệp", chọn Cho phép.

## 📋 Báo cáo bao gồm

### 🔥 Tổng quan toàn bộ thời gian
- 💰 Tổng chi tiêu
- 📦 Tổng đơn hàng
- 🛍️ Tổng sản phẩm
- 🎉 Tiền tiết kiệm được

### ⏰ Thống kê theo thời gian gần đây
- 📅 1 tháng gần nhất
- 📅 3 tháng gần nhất
- 📅 6 tháng gần nhất
- 📅 1 năm gần nhất

### 📊 Thống kê chi tiêu theo năm
- Chi tiêu từng năm (từ năm mới nhất đến cũ nhất)
- Số đơn hàng, sản phẩm, và tiền tiết kiệm mỗi năm

## 🔒 Quyền truy cập

Extension chỉ yêu cầu:
- `activeTab`: Để chạy script trên tab hiện tại
- `scripting`: Để inject script vào trang Shopee
- `storage`: Để lưu kết quả thống kê trên máy bạn
- `https://shopee.vn/*`: Chỉ hoạt động trên trang Shopee

## 🛡️ Bảo mật

- Extension chỉ chạy trên trang Shopee.vn
- Không thu thập hoặc gửi dữ liệu ra ngoài
- Dữ liệu chỉ được xử lý local trên máy bạn
- Chỉ lưu số liệu tổng hợp; tên sản phẩm, tên shop, mã đơn chỉ nằm trong file Excel bạn chủ động xuất

## 🐛 Xử lý lỗi

### Extension không hoạt động?
- Đảm bảo bạn đã đăng nhập Shopee
- Refresh lại trang Shopee
- Reload extension tại `chrome://extensions/`

### Không có dữ liệu?
- Kiểm tra xem bạn có đơn hàng đã giao chưa
- Mở Console (F12) để xem log chi tiết
- Khi có lỗi, mở mục "Chi tiết lỗi" trong popup (vị trí trang, mã lỗi, tên trường — không chứa dữ liệu
  đơn hàng) và gửi kèm khi báo lỗi

## 📝 Phát triển

Kiến trúc, quy tắc và cách test: xem [`CLAUDE.md`](CLAUDE.md).

```bash
npm install
npm test          # build + chạy test (Node ≥ 22.18)
npm run build     # tạo dist/ để load vào Chrome
```

## 📄 License

Free to use - Sử dụng tự do

## 👨‍💻 Lịch sử

Dựa trên script shopeeThongke.js, chuyển thành Chrome Extension (v2: TypeScript + React + Vite).
