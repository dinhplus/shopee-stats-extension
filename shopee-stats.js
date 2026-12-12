// Main statistics collection script
(function() {
  'use strict';

  // Bấm "Bắt Đầu" lần nữa khi lượt trước chưa xong sẽ inject lại script này:
  // bỏ qua để không chạy hai chuỗi request song song.
  if (window.__shopeeStatsExtRunning) {
    console.log('⏳ Đang có một lượt thống kê chạy trên tab này, bỏ qua.');
    return;
  }
  window.__shopeeStatsExtRunning = true;

  function ketThucLuotChay() {
    window.__shopeeStatsExtRunning = false;
  }

  // Popup đặt tuỳ chọn này trước khi inject. Đọc một lần: lượt đang chạy bỏ qua các lần inject sau.
  var tuyChon = window.__shopeeStatsExtOptions || {};
  var cheDoXuatExcel = tuyChon.xuatExcel === true;
  // Chế độ xuất Excel: mỗi đơn một nhóm { thoiGian, dong[] }. Chỉ nằm trong bộ nhớ của lượt chạy
  // này rồi đi thẳng vào file tải về — không bao giờ vào storage, console hay thông báo lỗi.
  var nhomDonXuat = [];

  var COT_EXCEL = [
    { tieuDe: 'Mã đơn', kieu: 'text', rong: 18 },
    { tieuDe: 'Ngày giao', kieu: 'date', rong: 17 },
    { tieuDe: 'Shop', kieu: 'text', rong: 24 },
    { tieuDe: 'Sản phẩm', kieu: 'text', rong: 50 },
    { tieuDe: 'Phân loại', kieu: 'text', rong: 20 },
    { tieuDe: 'Số lượng', kieu: 'number', rong: 9 },
    { tieuDe: 'Đơn giá', kieu: 'money', rong: 13 },
    { tieuDe: 'Thành tiền', kieu: 'money', rong: 14 },
    { tieuDe: 'Số tiền đã trả', kieu: 'money', rong: 15 }
  ];

  // Initialize variables
  var tongDonHang = 0;
  var tongTienTietKiem = 0;
  var tongtienhang = 0;
  var tongtienhangchuagiam = 0;
  var tongSanPhamDaMua = 0;
  var trangThaiDonHangConKhong = true;
  var offset = 0;
  var si = 20;

  // Thống kê theo thời gian
  var thongKeTheoThang = {
    '1_thang': { tongTien: 0, donHang: 0, sanPham: 0, tienChuaGiam: 0 },
    '3_thang': { tongTien: 0, donHang: 0, sanPham: 0, tienChuaGiam: 0 },
    '6_thang': { tongTien: 0, donHang: 0, sanPham: 0, tienChuaGiam: 0 },
    '1_nam': { tongTien: 0, donHang: 0, sanPham: 0, tienChuaGiam: 0 }
  };

  // Thống kê theo năm
  var thongKeTheoNam = {};

  // Đơn không có thời gian (thiếu shipping.tracking_info.ctime): vẫn tính vào tổng,
  // gom riêng ở đây để tổng các năm + nhóm này khớp với tổng toàn bộ.
  var khongRoThoiGian = { tongTien: 0, donHang: 0, sanPham: 0, tienChuaGiam: 0 };

  // Mô tả phản hồi API để chẩn đoán lỗi: chỉ vị trí trang, mã lỗi và tên các trường,
  // không chứa dữ liệu đơn hàng.
  function moTaPhanHoi(responseText, httpStatus) {
    var phanHoi = null;
    try {
      phanHoi = JSON.parse(responseText);
    } catch (e) {
      // Không phải JSON (vd: trang lỗi HTML)
    }
    var data = phanHoi && typeof phanHoi === 'object' ? phanHoi.data : undefined;
    return {
      offset: offset,
      limit: si,
      soDonDaXuLy: tongDonHang,
      httpStatus: httpStatus,
      laJSON: phanHoi !== null,
      error: phanHoi && typeof phanHoi === 'object' ? phanHoi.error : undefined,
      error_msg: phanHoi && typeof phanHoi === 'object' ? phanHoi.error_msg : undefined,
      topKeys: phanHoi && typeof phanHoi === 'object' ? Object.keys(phanHoi) : [],
      dataKeys: data && typeof data === 'object' ? Object.keys(data) : [],
      next_offset: data && typeof data === 'object' ? data.next_offset : undefined
    };
  }

  // Offset của trang tiếp theo, hoặc -1 nếu đã hết.
  // - Trang rỗng luôn là trang cuối (đảm bảo vòng lặp dừng).
  // - Shopee trả data.next_offset (-1 khi hết): dùng nó, miễn là nó tiến lên phía trước.
  // - Không có next_offset: đoán như cũ, trang đủ `si` đơn thì còn trang sau.
  function viTriTrangTiepTheo(duLieu, soDonTrongTrang) {
    if (soDonTrongTrang === 0) return -1;
    if (typeof duLieu.next_offset === 'number') {
      return duLieu.next_offset > offset ? duLieu.next_offset : -1;
    }
    return soDonTrongTrang >= si ? offset + si : -1;
  }

  function xemBaoCaoThongKe() {
    var orders = [];
    var xhttp = new XMLHttpRequest();
    xhttp.onreadystatechange = function () {
      if (this.readyState == 4 && this.status == 200) {
        try {
          var phanHoi = JSON.parse(this.responseText);
          // Lỗi từ API (vd: chưa đăng nhập) vẫn có thể trả HTTP 200: báo lỗi, không coi là 0 đơn
          if (!phanHoi || phanHoi.error || !phanHoi.data) {
            throw new Error(
              'Shopee API trả lỗi ' + (phanHoi && phanHoi.error) +
              (phanHoi && phanHoi.error_msg ? ': ' + phanHoi.error_msg : '')
            );
          }
          // Trang rỗng ở cuối danh sách không có trường details_list
          orders = phanHoi.data.details_list || [];
          var offsetTiepTheo = viTriTrangTiepTheo(phanHoi.data, orders.length);

          tongDonHang += orders.length;
          trangThaiDonHangConKhong = offsetTiepTheo !== -1;
          
          // Thời gian hiện tại
          var now = new Date();
          var oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
          var threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
          var sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
          var oneYearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
          
          orders.forEach(order => {
            var orderTime = getOrderTime(order);
            
            let tongTienDonHang = order['info_card']['final_total'] / 100000;
            tongtienhang += tongTienDonHang;
            
            let tongTienChuaGiamDonHang = 0;
            let soSanPhamDonHang = 0;
            let dongXuat = [];
            let maDon = order['info_card']['order_id'] != null ? String(order['info_card']['order_id']) : null;
            let thoiGianMs = orderTime ? orderTime.getTime() : null;
            
            order['info_card']['order_list_cards'].forEach(item => {
              let tenShop = (item['shop_info'] && item['shop_info']['shop_name']) || null;
              item['product_info']['item_groups'].forEach(itemGroups => {
                itemGroups['items'].forEach(data => {
                  // item_price/order_price là đơn giá; price_before_discount là giá gốc (có thể thiếu hoặc 0)
                  let donGia = data['item_price'] != null ? data['item_price'] : data['order_price'];
                  let giaGoc = data['price_before_discount'] > donGia ? data['price_before_discount'] : donGia;
                  let t5 = giaGoc * data['amount'] / 100000;
                  soSanPhamDonHang += data['amount'];
                  tongSanPhamDaMua += data['amount'];
                  tongTienChuaGiamDonHang += t5;
                  tongtienhangchuagiam += t5;
                  if (cheDoXuatExcel) {
                    dongXuat.push([
                      maDon, thoiGianMs, tenShop, data['name'] || null, data['model_name'] || null,
                      data['amount'], donGia / 100000, donGia * data['amount'] / 100000,
                      dongXuat.length === 0 ? tongTienDonHang : null // tiền đã trả: chỉ dòng đầu của đơn
                    ]);
                  }
                });
              });
            });
            if (cheDoXuatExcel) nhomDonXuat.push({ thoiGian: thoiGianMs, dong: dongXuat });
            
            // Không có thời gian: không xếp được vào tháng/năm, gom vào nhóm riêng
            if (!orderTime) {
              khongRoThoiGian.tongTien += tongTienDonHang;
              khongRoThoiGian.donHang += 1;
              khongRoThoiGian.sanPham += soSanPhamDonHang;
              khongRoThoiGian.tienChuaGiam += tongTienChuaGiamDonHang;
              return;
            }

            var orderYear = orderTime.getFullYear();
            
            // Thống kê theo thời gian gần đây
            if (orderTime >= oneMonthAgo) {
              thongKeTheoThang['1_thang'].tongTien += tongTienDonHang;
              thongKeTheoThang['1_thang'].donHang += 1;
              thongKeTheoThang['1_thang'].sanPham += soSanPhamDonHang;
              thongKeTheoThang['1_thang'].tienChuaGiam += tongTienChuaGiamDonHang;
            }
            if (orderTime >= threeMonthsAgo) {
              thongKeTheoThang['3_thang'].tongTien += tongTienDonHang;
              thongKeTheoThang['3_thang'].donHang += 1;
              thongKeTheoThang['3_thang'].sanPham += soSanPhamDonHang;
              thongKeTheoThang['3_thang'].tienChuaGiam += tongTienChuaGiamDonHang;
            }
            if (orderTime >= sixMonthsAgo) {
              thongKeTheoThang['6_thang'].tongTien += tongTienDonHang;
              thongKeTheoThang['6_thang'].donHang += 1;
              thongKeTheoThang['6_thang'].sanPham += soSanPhamDonHang;
              thongKeTheoThang['6_thang'].tienChuaGiam += tongTienChuaGiamDonHang;
            }
            if (orderTime >= oneYearAgo) {
              thongKeTheoThang['1_nam'].tongTien += tongTienDonHang;
              thongKeTheoThang['1_nam'].donHang += 1;
              thongKeTheoThang['1_nam'].sanPham += soSanPhamDonHang;
              thongKeTheoThang['1_nam'].tienChuaGiam += tongTienChuaGiamDonHang;
            }
            
            // Thống kê theo năm
            var orderMonth = (orderTime.getMonth() + 1).toString(); // 1-12
            
            if (!thongKeTheoNam[orderYear]) {
              thongKeTheoNam[orderYear] = {
                total: {
                  tongTien: 0,
                  donHang: 0,
                  sanPham: 0,
                  tienChuaGiam: 0
                },
                months: {}
              };
            }
            
            // Cập nhật tổng năm
            thongKeTheoNam[orderYear].total.tongTien += tongTienDonHang;
            thongKeTheoNam[orderYear].total.donHang += 1;
            thongKeTheoNam[orderYear].total.sanPham += soSanPhamDonHang;
            thongKeTheoNam[orderYear].total.tienChuaGiam += tongTienChuaGiamDonHang;
            
            // Cập nhật theo tháng
            if (!thongKeTheoNam[orderYear].months[orderMonth]) {
              thongKeTheoNam[orderYear].months[orderMonth] = {
                tongTien: 0,
                donHang: 0,
                sanPham: 0,
                tienChuaGiam: 0
              };
            }
            
            thongKeTheoNam[orderYear].months[orderMonth].tongTien += tongTienDonHang;
            thongKeTheoNam[orderYear].months[orderMonth].donHang += 1;
            thongKeTheoNam[orderYear].months[orderMonth].sanPham += soSanPhamDonHang;
            thongKeTheoNam[orderYear].months[orderMonth].tienChuaGiam += tongTienChuaGiamDonHang;
          });
          
          if (trangThaiDonHangConKhong) {
            offset = offsetTiepTheo;
            console.log('Đã thống kê được: ' + tongDonHang + ' đơn hàng (trang tiếp theo: offset ' + offset + '). Đang lấy thêm dữ liệu....');
            
            // Send progress update to popup
            try {
              chrome.runtime.sendMessage({
                type: 'progress',
                message: 'Đã xử lý ' + tongDonHang + ' đơn hàng...'
              });
            } catch (e) {
              // Extension context might be invalid
            }
            
            xemBaoCaoThongKe();
          } else {
            tongTienTietKiem = tongtienhangchuagiam - tongtienhang;
            
            // Display results
            hienThiBaoCao();

            var ketQuaXuat = cheDoXuatExcel ? xuatFileExcel() : undefined;
            
            // Notify popup that processing is complete
            try {
              chrome.runtime.sendMessage({
                type: 'complete',
                data: {
                  tongDonHang: tongDonHang,
                  tongtienhang: tongtienhang,
                  tongTienTietKiem: tongTienTietKiem,
                  tongSanPhamDaMua: tongSanPhamDaMua,
                  thongKeTheoThang: thongKeTheoThang,
                  thongKeTheoNam: thongKeTheoNam,
                  khongRoThoiGian: khongRoThoiGian,
                  tongtienhangchuagiam: tongtienhangchuagiam,
                  thoiDiemChay: Date.now()
                },
                xuatExcel: ketQuaXuat
              });
            } catch (e) {
              // Extension context might be invalid
            }
            ketThucLuotChay();
          }
        } catch (error) {
          var chiTiet = moTaPhanHoi(this.responseText, this.status);
          // Thông báo lỗi của JSON.parse trích nguyên văn một đoạn phản hồi (= dữ liệu đơn hàng):
          // thay bằng câu cố định. laJSON: false trong chiTiet đã đủ để chẩn đoán.
          var laLoiJSON = error instanceof SyntaxError;
          var thongBaoLoi = laLoiJSON ? 'Shopee trả về dữ liệu không đọc được (không phải JSON).' : error.message;
          console.error('Error processing orders:', laLoiJSON ? thongBaoLoi : error);
          console.error('Chi tiết phản hồi API:', chiTiet);
          ketThucLuotChay();
          try {
            chrome.runtime.sendMessage({
              type: 'error',
              message: thongBaoLoi,
              details: chiTiet
            });
          } catch (e) {
            // Extension context might be invalid
          }
        }
      } else if (this.readyState == 4 && this.status !== 200) {
        // status 0 = lỗi mạng hoặc hết thời gian chờ (xhttp.timeout)
        var chiTietLoi = moTaPhanHoi(this.responseText, this.status);
        console.error('Failed to fetch orders. Status:', this.status, chiTietLoi);
        ketThucLuotChay();
        try {
          chrome.runtime.sendMessage({
            type: 'error',
            details: chiTietLoi,
            message: 'Không thể lấy dữ liệu. Vui lòng đảm bảo bạn đã đăng nhập Shopee.'
          });
        } catch (e) {
          // Extension context might be invalid
        }
      }
    };

    xhttp.open(
      'GET',
      'https://shopee.vn/api/v4/order/get_order_list?list_type=3&offset=' + offset + '&limit=' + si,
      true,
    );
    xhttp.timeout = 30000;
    xhttp.send();
  }

  function hienThiBaoCao() {
    // TỔNG QUAN
    console.log('\n');
    console.log('%c╔════════════════════════════════════════════════════════════╗', 'font-size: 16px; color: #ff5722;');
    console.log('%c║           📊 BÁO CÁO THỐNG KÊ SHOPEE TOÀN DIỆN            ║', 'font-size: 16px; color: #ff5722;');
    console.log('%c╚════════════════════════════════════════════════════════════╝', 'font-size: 16px; color: #ff5722;');
    console.log('\n');
    
    console.log('%c' + PXGCert(tongtienhang), 'font-size:26px; font-weight: bold;');
    console.log('\n');
    
    console.log('%c🔥 TỔNG QUAN TOÀN BỘ THỜI GIAN', 'font-size: 22px; color: #ff9800; font-weight: bold;');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(
      '%c💰 Tổng chi tiêu: ' + '%c' + pxgPrice(tongtienhang) + ' vnđ',
      'font-size: 20px;',
      'font-size: 26px; color: #f44336; font-weight: bold;',
    );
    console.log(
      '%c📦 Tổng đơn hàng: ' + '%c' + pxgPrice(tongDonHang) + ' đơn',
      'font-size: 18px;',
      'font-size: 20px; color: #4caf50; font-weight: bold;',
    );
    console.log(
      '%c🛍️ Tổng sản phẩm: ' + '%c' + pxgPrice(tongSanPhamDaMua) + ' sản phẩm',
      'font-size: 18px;',
      'font-size: 20px; color: #2196f3; font-weight: bold;',
    );
    console.log(
      '%c🎉 Tiết kiệm được: ' + '%c' + pxgPrice(tongTienTietKiem) + ' vnđ',
      'font-size: 18px;',
      'font-size: 20px; color: #4caf50; font-weight: bold;',
    );
    console.log('\n');
    
    // THỐNG KÊ THEO THỜI GIAN GẦN ĐÂY
    console.log('%c⏰ THỐNG KÊ THEO THỜI GIAN GẦN ĐÂY', 'font-size: 22px; color: #2196f3; font-weight: bold;');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    // 1 tháng gần nhất
    var tietKiem1Thang = thongKeTheoThang['1_thang'].tienChuaGiam - thongKeTheoThang['1_thang'].tongTien;
    console.log('%c📅 1 THÁNG GẦN NHẤT:', 'font-size: 18px; color: #ff9800; font-weight: bold;');
    console.log('   💰 Chi tiêu: %c' + pxgPrice(thongKeTheoThang['1_thang'].tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
    console.log('   📦 Đơn hàng: ' + pxgPrice(thongKeTheoThang['1_thang'].donHang) + ' đơn');
    console.log('   🛍️ Sản phẩm: ' + pxgPrice(thongKeTheoThang['1_thang'].sanPham) + ' sản phẩm');
    console.log('   🎉 Tiết kiệm: %c' + pxgPrice(tietKiem1Thang) + ' vnđ', 'color: #4caf50;');
    console.log('');
    
    // 3 tháng gần nhất
    var tietKiem3Thang = thongKeTheoThang['3_thang'].tienChuaGiam - thongKeTheoThang['3_thang'].tongTien;
    console.log('%c📅 3 THÁNG GẦN NHẤT:', 'font-size: 18px; color: #ff9800; font-weight: bold;');
    console.log('   💰 Chi tiêu: %c' + pxgPrice(thongKeTheoThang['3_thang'].tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
    console.log('   📦 Đơn hàng: ' + pxgPrice(thongKeTheoThang['3_thang'].donHang) + ' đơn');
    console.log('   🛍️ Sản phẩm: ' + pxgPrice(thongKeTheoThang['3_thang'].sanPham) + ' sản phẩm');
    console.log('   🎉 Tiết kiệm: %c' + pxgPrice(tietKiem3Thang) + ' vnđ', 'color: #4caf50;');
    console.log('');
    
    // 6 tháng gần nhất
    var tietKiem6Thang = thongKeTheoThang['6_thang'].tienChuaGiam - thongKeTheoThang['6_thang'].tongTien;
    console.log('%c📅 6 THÁNG GẦN NHẤT:', 'font-size: 18px; color: #ff9800; font-weight: bold;');
    console.log('   💰 Chi tiêu: %c' + pxgPrice(thongKeTheoThang['6_thang'].tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
    console.log('   📦 Đơn hàng: ' + pxgPrice(thongKeTheoThang['6_thang'].donHang) + ' đơn');
    console.log('   🛍️ Sản phẩm: ' + pxgPrice(thongKeTheoThang['6_thang'].sanPham) + ' sản phẩm');
    console.log('   🎉 Tiết kiệm: %c' + pxgPrice(tietKiem6Thang) + ' vnđ', 'color: #4caf50;');
    console.log('');
    
    // 1 năm gần nhất
    var tietKiem1Nam = thongKeTheoThang['1_nam'].tienChuaGiam - thongKeTheoThang['1_nam'].tongTien;
    console.log('%c📅 1 NĂM GẦN NHẤT:', 'font-size: 18px; color: #ff9800; font-weight: bold;');
    console.log('   💰 Chi tiêu: %c' + pxgPrice(thongKeTheoThang['1_nam'].tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
    console.log('   📦 Đơn hàng: ' + pxgPrice(thongKeTheoThang['1_nam'].donHang) + ' đơn');
    console.log('   🛍️ Sản phẩm: ' + pxgPrice(thongKeTheoThang['1_nam'].sanPham) + ' sản phẩm');
    console.log('   🎉 Tiết kiệm: %c' + pxgPrice(tietKiem1Nam) + ' vnđ', 'color: #4caf50;');
    console.log('\n');
    
    // THỐNG KÊ THEO NĂM
    console.log('%c📊 THỐNG KÊ CHI TIÊU THEO NĂM', 'font-size: 22px; color: #9c27b0; font-weight: bold;');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    // Sắp xếp các năm theo thứ tự giảm dần
    var sortedYears = Object.keys(thongKeTheoNam).sort((a, b) => b - a);
    
    sortedYears.forEach(year => {
      var data = thongKeTheoNam[year].total;
      var tietKiemNam = data.tienChuaGiam - data.tongTien;
      console.log('%c🗓️ NĂM ' + year + ':', 'font-size: 18px; color: #ff9800; font-weight: bold;');
      console.log('   💰 Chi tiêu: %c' + pxgPrice(data.tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
      console.log('   📦 Đơn hàng: ' + pxgPrice(data.donHang) + ' đơn');
      console.log('   🛍️ Sản phẩm: ' + pxgPrice(data.sanPham) + ' sản phẩm');
      console.log('   🎉 Tiết kiệm: %c' + pxgPrice(tietKiemNam) + ' vnđ', 'color: #4caf50;');
      console.log('');
    });

    if (khongRoThoiGian.donHang > 0) {
      console.log('%c❔ KHÔNG RÕ THỜI GIAN:', 'font-size: 18px; color: #ff9800; font-weight: bold;');
      console.log('   💰 Chi tiêu: %c' + pxgPrice(khongRoThoiGian.tongTien) + ' vnđ', 'color: #f44336; font-weight: bold;');
      console.log('   📦 Đơn hàng: ' + pxgPrice(khongRoThoiGian.donHang) + ' đơn');
      console.log('   🛍️ Sản phẩm: ' + pxgPrice(khongRoThoiGian.sanPham) + ' sản phẩm');
      console.log('');
    }
    console.log('\n');
  }

  function PXGCert(pri) {
    if (pri <= 10000000) {
      return 'HÊN QUÁ! BẠN CHƯA BỊ SHOPEE GÂY NGHIỆN 😍';
    } else if (pri > 10000000 && pri <= 50000000) {
      return 'THÔI XONG! BẠN BẮT ĐẦU NGHIỆN SHOPEE RỒI 😂';
    } else if (pri > 50000000 && pri < 80000000) {
      return 'ỐI GIỜI ƠI! BẠN LÀ CON NGHIỆN SHOPEE CHÍNH HIỆU 😱';
    } else {
      return 'XÓA APP SHOPEE THÔI! BẠN NGHIỆN SHOPEE NẶNG QUÁ RỒI 😝';
    }
  }

  function pxgPrice(number, fixed = 0) {
    if (isNaN(number)) return 0;
    number = number.toFixed(fixed);
    let delimeter = ',';
    number += '';
    let rgx = /(\d+)(\d{3})/;
    while (rgx.test(number)) {
      number = number.replace(rgx, '$1' + delimeter + '$2');
    }
    return number;
  }

  // Tạo và tải file Excel ngay trên tab Shopee. Trả về kết quả (chỉ tên file, số dòng) cho popup.
  // Lỗi ở đây không làm mất số liệu thống kê: lượt chạy vẫn gửi 'complete'.
  function xuatFileExcel() {
    window.__shopeeStatsExtSoLanXuat = (window.__shopeeStatsExtSoLanXuat || 0) + 1;
    var lanXuat = window.__shopeeStatsExtSoLanXuat;
    try {
      var boTao = window.__shopeeStatsXlsx;
      if (!boTao) throw new Error('Thiếu bộ tạo file Excel (xlsx-writer.js chưa được nạp).');
      // Giao mới nhất lên đầu, đơn không có ngày xuống cuối; sort ổn định giữ thứ tự của API
      var nhom = nhomDonXuat.slice().sort(function (a, b) {
        if (a.thoiGian === b.thoiGian) return 0;
        if (a.thoiGian === null) return 1;
        if (b.thoiGian === null) return -1;
        return b.thoiGian - a.thoiGian;
      });
      var dong = [];
      nhom.forEach(function (g) { for (var i = 0; i < g.dong.length; i++) dong.push(g.dong[i]); });
      var tenFile = 'shopee-don-hang-' + ngayDiaPhuong(new Date()) + '.xlsx';
      taiFile(boTao.taoXlsx(COT_EXCEL, dong, { tenSheet: 'Đơn hàng' }), tenFile);
      return { ok: true, tenFile: tenFile, soDong: dong.length, lanXuat: lanXuat };
    } catch (e) {
      var loi = e && e.message ? e.message : 'Lỗi không xác định';
      console.error('Không tạo được file Excel:', loi);
      return { ok: false, loi: loi, lanXuat: lanXuat };
    }
  }

  function ngayDiaPhuong(d) {
    var hai = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + hai(d.getMonth() + 1) + '-' + hai(d.getDate());
  }

  // Tải qua Blob + <a download> trên chính trang Shopee: không cần quyền "downloads".
  // Từ lần thứ hai trên cùng trang Chrome có thể hỏi "tải nhiều tệp" (popup sẽ nhắc).
  function taiFile(bytes, tenFile) {
    var url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = tenFile;
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function getOrderTime(order) {
    var ctime = order.shipping && order.shipping.tracking_info && order.shipping.tracking_info.ctime;
    if (ctime == null) return null;
    return new Date(ctime * 1000);
  }

  // Start the statistics collection
  console.log('🚀 Bắt đầu thống kê chi tiêu Shopee...');
  xemBaoCaoThongKe();

})();
