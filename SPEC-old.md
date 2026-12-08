# SPEC — App quản lý đơn hàng TPCN xách tay (dùng cá nhân)

## 1. Mục tiêu
App cá nhân, một người dùng duy nhất, chạy trên **iPhone** dưới dạng **PWA offline**. Quản lý khách hàng, đơn hàng (cả **hàng có sẵn** và **mua hộ**), chuyến hàng từ Mỹ, hàng tồn, tiền cọc/công nợ và lời lỗ.

Toàn bộ giao diện bằng **tiếng Việt**, tiền hiển thị dạng VND (ví dụ `1.250.000 ₫`), ngày dạng `dd/mm/yyyy`.

## 2. Yêu cầu kỹ thuật
- **Không có backend.** Dữ liệu lưu trong IndexedDB trên máy (dùng Dexie.js).
- Frontend: Vite + một framework nhẹ (Svelte hoặc Preact) hoặc vanilla JS — chọn cái gọn nhất. Build ra file tĩnh.
- PWA đầy đủ: `manifest.json`, service worker cache toàn bộ app để chạy khi không có mạng, icon, các meta tag cho iOS (`apple-mobile-web-app-capable`, `apple-touch-icon`, status bar).
- Gọi `navigator.storage.persist()` khi khởi động.
- Thiết kế mobile-first cho màn hình iPhone: nút to, thanh điều hướng dưới cùng, tôn trọng safe-area (tai thỏ, thanh home).
- Có `schemaVersion` cho dữ liệu và cơ chế migrate khi đổi cấu trúc, để cập nhật app không làm mất dữ liệu cũ.
- Deploy lên **Cloudflare Pages** (repo GitHub private). Viết hướng dẫn deploy trong README.

## 3. Dữ liệu

### Sản phẩm (products)
tên, thương hiệu, quy cách (ví dụ "lọ 120 viên"), giá bán mặc định (VND), giá mua tham khảo (USD), cân nặng (gram, không bắt buộc), ghi chú, ẩn/hiện.

### Khách hàng (customers)
tên, số điện thoại, link Facebook/Zalo, địa chỉ, ghi chú.

### Chuyến hàng (shipments)
mã chuyến (tự sinh), ngày bạn bên Mỹ gửi, ngày về, đơn vị vận chuyển (mặc định "Gia Phát"), **tổng phí ship (VND)**, **tỷ giá USD→VND**, cách chia phí ship (`theo cân nặng` hoặc `theo giá trị`), trạng thái (`Đang gom` → `Đang về` → `Đã về`).

Một chuyến chứa nhiều **dòng hàng**. Mỗi dòng là một sản phẩm và số lượng, kèm giá mua USD, và **gắn với một dòng của đơn mua hộ** hoặc là **hàng mua thêm để bán sẵn** (không gắn đơn).

### Lô tồn kho (stock_lots)
Hàng có sẵn trong tay, theo dõi theo lô để biết giá vốn:
sản phẩm, số lượng còn, **giá vốn mỗi đơn vị (VND)**, nguồn (`mua thêm từ chuyến X` / `hàng hoàn từ đơn Y` / `nhập tay`), ngày vào kho, hạn sử dụng (không bắt buộc).

### Đơn hàng (orders)
- loại: `Hàng sẵn` hoặc `Mua hộ`
- khách hàng, ngày đặt, ghi chú
- các dòng: sản phẩm, số lượng, giá bán, **giá vốn** (tự tính, xem mục 5), nguồn hàng (lô tồn / chuyến)
- phí ship giao cho khách (nếu có), giảm giá
- trạng thái (xem mục 4)

### Giao dịch tiền (payments)
đơn hàng, ngày, số tiền, loại (`Cọc` / `Thanh toán` / `Hoàn tiền`), hình thức (`Chuyển khoản` / `Tiền mặt` / `COD`), ghi chú.

## 4. Luồng trạng thái

### Đơn mua hộ
`Mới` → `Đã cọc` → `Đã đặt mua` (đã gắn vào chuyến) → `Đang về` (theo chuyến) → `Đã về` → `Đã giao` → `Hoàn tất` (đã thu đủ tiền)

- Khi chuyến đổi trạng thái thì mọi đơn trong chuyến **tự đổi theo** (bấm một lần).
- Màn hình chuyến có nút "Gắn đơn": chọn các đơn mua hộ **chưa có chuyến** — xem mục 4a (gồm cả đơn đã ở `Đã đặt mua`/`Đang về`/`Đã về`).

### 4a. Tạo đơn mua hộ trước khi có chuyến (đã làm, trước giai đoạn 2)
- Mỗi dòng đơn có nguồn `Lấy từ kho` (trừ kho FIFO ngay) hoặc `Mua hộ`. Đơn có ít nhất một dòng mua hộ là đơn mua hộ.
  Hết hàng → tự Mua hộ; thiếu → hỏi "Lấy N từ kho + mua hộ M?" và tách 2 dòng.
- Dòng mua hộ lưu cố định lúc tạo: `estUsdCents`, `estRate` (tỷ giá mặc định), `estShipPerKg` (phí ship ước tính/kg trong Cài đặt),
  `estWeightGrams`; giá vốn tạm tính `estUnitCost` = USD × tỷ giá + cân nặng × phí ship/kg (thiếu cân nặng → "chưa tính ship").
  Chỉ tính lại khi sửa dòng hàng của đơn (được sửa khi đơn còn `Mới`/`Đã cọc`).
- `Mới` ↔ `Đã cọc` tự chuyển theo việc đơn có tiền khách trả hay không. Các bước sau tự bấm.
- Khi chuyển `Đã về` có thể nhập giá vốn thật từng dòng mua hộ → `costSource = 'manual'`, `actualUnitCost`. Sửa lại được sau đó.
- `costSource` của dòng đơn: `stock` (từ lô) · `estimate` (tạm tính) · `manual` (nhập tay) · `shipment` (theo chuyến — giai đoạn 2).
- Danh sách đơn có bộ lọc "Mua hộ chưa đặt mua", copy danh sách cần mua gộp theo sản phẩm (kèm tổng USD ước tính),
  và đánh dấu nhiều đơn "Đã đặt mua" (có ô tích để bỏ đơn chưa mua được).

**Ràng buộc cho giai đoạn 2 (Gắn đơn vào chuyến):**
1. Đơn chưa gắn chuyến nhận biết bằng dòng mua hộ có `shipmentItemId = null`, **không dựa vào trạng thái**. Màn "Gắn đơn" phải gắn được
   cả đơn ở `Mới`, `Đã cọc`, `Đã đặt mua`, `Đang về`, `Đã về`.
2. Khi gắn đơn hoặc tính lại giá vốn theo chuyến (sửa tỷ giá/phí ship): **không ghi đè** dòng có `costSource = 'manual'`
   (dùng `canOverwriteCost(item)` trong `orders.js`). Chỉ hiện thêm giá theo chuyến để so, có nút "Dùng giá chuyến" nếu muốn.
3. Khi chuyến đổi trạng thái, đơn chỉ được kéo **tiến lên**, không kéo lùi (đơn đã `Đã về` mà chuyến còn `Đang về` thì giữ nguyên).
4. Gắn đơn đang `Mới`/`Đã cọc` vào chuyến → chuyển `Đã đặt mua`.

### Đơn hàng sẵn
`Mới` → `Đã giao` → `Hoàn tất`
- Khi tạo đơn: chọn sản phẩm, app lấy từ lô tồn (mặc định lô cũ nhất trước — FIFO), trừ kho ngay. Không cho bán quá số tồn.

### Huỷ đơn / khách bỏ hàng (QUAN TRỌNG)
Nút "Huỷ đơn" mở hộp thoại tuỳ theo thời điểm huỷ:

1. **Huỷ trước khi đặt mua** (chưa gắn chuyến): chỉ cần ghi khoản hoàn cọc (nếu có).
2. **Huỷ sau khi đã đặt mua / hàng đang về / đã về:**
   - Nhập số tiền hoàn cho khách (mặc định = số đã trả; cho phép **giữ lại một phần làm phí**, có ô ghi lý do).
   - Hàng của đơn **tự chuyển thành lô tồn kho**, với giá vốn = giá vốn của dòng đơn đó, nguồn = "hàng hoàn từ đơn #...".
   - Nếu hàng chưa về, lô tồn được đánh dấu "đang về" và chỉ bán được khi chuyến đã về.
3. **Khách trả hàng sau khi đã giao:** tương tự mục 2, có thêm lựa chọn hàng còn bán được hay không. Nếu không bán được thì ghi lỗ, không đưa vào kho.

Đơn huỷ vẫn được giữ lại (trạng thái `Đã huỷ`) để xem lịch sử, không xoá.

### Gợi ý dùng hàng tồn
Khi tạo **đơn mua hộ** mà sản phẩm đó đang **có trong kho**, hiện thông báo:
> "Đang có sẵn 2 lọ trong kho (hàng hoàn từ đơn #24, tồn 18 ngày). Lấy hàng sẵn thay vì đặt mua mới?"

Nếu đồng ý thì dòng đó chuyển sang lấy từ kho (giao được ngay), phần còn thiếu mới đi theo mua hộ. Một đơn có thể vừa có dòng lấy từ kho vừa có dòng mua hộ.

## 5. Tính giá vốn và lời

- **Giá vốn hàng từ chuyến** = giá mua USD × tỷ giá của chuyến + phần phí ship được chia.
  - Chia theo cân nặng: phí ship × (cân nặng dòng / tổng cân nặng chuyến). Nếu thiếu cân nặng của bất kỳ sản phẩm nào thì báo và gợi ý chia theo giá trị.
  - Chia theo giá trị: phí ship × (giá trị USD dòng / tổng giá trị chuyến).
  - Khi sửa phí ship/tỷ giá của chuyến thì tính lại giá vốn mọi dòng liên quan.
- **Giá vốn hàng sẵn** = giá vốn của lô tồn được lấy.
- **Lời của đơn** = tổng tiền bán − giảm giá − tổng giá vốn (− phí giao nếu mình chịu).
- Đơn mua hộ chưa có chuyến thì lời hiển thị là "tạm tính" dựa trên giá mua tham khảo và tỷ giá gần nhất.
- Đơn huỷ: lời/lỗ = tiền giữ lại làm phí (giá vốn chuyển sang kho nên không tính lỗ ở đơn này).

## 6. Tiền cọc và công nợ
- Mỗi đơn hiển thị: tổng tiền, đã trả (cọc + thanh toán − hoàn), **còn phải thu**.
- Trang khách hàng: tổng còn nợ của khách, lịch sử đơn và giao dịch.
- Danh sách "**Chưa thu tiền**": các đơn đã giao mà còn nợ, sắp xếp theo số ngày nợ.

## 7. Màn hình

Thanh điều hướng dưới: **Đơn hàng · Chuyến hàng · Kho · Khách · Thêm**

1. **Đơn hàng** — danh sách có lọc theo trạng thái/loại, ô tìm kiếm (tên khách, SĐT, sản phẩm). Nút `+` nổi để tạo đơn.
2. **Tạo/sửa đơn** — phải **nhanh**: chọn khách (tìm kiếm, hoặc thêm khách mới ngay tại chỗ), chọn sản phẩm (tìm kiếm, nhớ sản phẩm hay bán), số lượng, giá tự điền từ giá mặc định nhưng sửa được, ghi cọc ngay khi tạo.
3. **Chi tiết đơn** — thông tin, các dòng, giao dịch tiền, nút đổi trạng thái, nút "Ghi tiền", nút "Huỷ đơn", nút **"Copy tin nhắn cho khách"** (tạo đoạn văn xác nhận đơn: sản phẩm, tổng tiền, đã cọc, còn lại — để dán vào Zalo/Messenger).
4. **Chuyến hàng** — danh sách chuyến; chi tiết chuyến gồm các dòng hàng, đơn đã gắn, phí ship, tỷ giá, nút đổi trạng thái.
5. **Kho** — danh sách hàng tồn theo sản phẩm (tổng số lượng, giá vốn), từng lô bên trong; **làm nổi các lô tồn lâu** (trên 30 ngày) và lô sắp hết hạn sử dụng (dưới 90 ngày).
6. **Khách hàng** — danh sách, chi tiết, công nợ.
7. **Thêm** — Sản phẩm · Báo cáo · Sao lưu & khôi phục · Cài đặt (tỷ giá mặc định, ngưỡng tồn lâu).

## 8. Báo cáo
- Theo tháng: doanh thu, giá vốn, lời, số đơn, số đơn huỷ.
- Lời theo sản phẩm (sản phẩm nào lời nhiều/ít).
- Tổng tiền khách còn nợ, tổng tiền cọc đang giữ của đơn chưa giao.
- Giá trị hàng tồn kho hiện tại.

## 9. Sao lưu & khôi phục (BẮT BUỘC)
- **Xuất sao lưu**: một file JSON chứa toàn bộ dữ liệu + `schemaVersion` + ngày xuất, tên file `donhang-backup-yyyy-mm-dd.json`. Trên iPhone dùng Web Share API để lưu vào app Tệp / iCloud Drive / gửi qua Zalo.
- **Khôi phục**: chọn file, hiện tóm tắt (số đơn, số khách, ngày sao lưu), yêu cầu xác nhận rồi mới **ghi đè**.
- Lưu ngày sao lưu gần nhất; nếu **quá 7 ngày** chưa sao lưu thì hiện banner nhắc ở trang chính.
- Nếu app đang được mở trong tab Safari thường (không phải từ màn hình chính), hiện hướng dẫn "Thêm vào MH chính" và cảnh báo dữ liệu có thể bị mất.

## 10. Thứ tự làm
- **Giai đoạn 1:** Sản phẩm, khách hàng, đơn hàng sẵn + kho (lô tồn, FIFO), giao dịch tiền, công nợ, sao lưu/khôi phục, PWA + deploy.
- **Giai đoạn 2:** Đơn mua hộ, chuyến hàng, gắn đơn vào chuyến, đổi trạng thái theo chuyến, tính giá vốn theo tỷ giá + chia phí ship.
- **Giai đoạn 3:** Huỷ đơn và chuyển hàng vào kho, gợi ý dùng hàng tồn, copy tin nhắn cho khách, báo cáo, cảnh báo tồn lâu/hết hạn.

Sau mỗi giai đoạn: chạy thử trên trình duyệt ở chế độ giả lập iPhone, kiểm tra offline, và kiểm tra xuất → khôi phục sao lưu không mất dữ liệu.
