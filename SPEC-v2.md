# SPEC v2 — App quản lý đơn TPCN xách tay (bản rút gọn)

> Thay thế SPEC.md cũ. Bỏ: chuyến hàng chia phí ship theo cân nặng/giá trị, kho theo lô FIFO, luồng huỷ nhiều tầng, đơn trộn phức tạp.
> Giữ nguyên phần đã làm: PWA offline, khách hàng, sản phẩm, sao lưu/khôi phục, giao diện tiếng Việt, mobile-first iPhone.

## 1. Quy trình thực tế của tôi

1. Khách đặt hàng → tôi lên đơn. Khách thường **cọc 100.000 ₫ / 1 sản phẩm**, phần còn lại thu **COD** qua SPX. Số ít khách trả đủ khi đặt.
2. Khoảng mỗi tuần tôi **gom đơn**, cộng số lượng từng sản phẩm, gửi danh sách cho bạn bên Mỹ.
3. Bạn bên Mỹ mua và gửi về theo tuần, đôi khi **gửi dư 2–3 sản phẩm** → cần kho hàng dư.
4. Tôi nhận hàng, đóng gói, **xuất file Excel để import vào app SPX Express** tạo vận đơn.
5. Nhận tiền COD từ SPX → đơn hoàn tất.

## 2. Dữ liệu

- **Sản phẩm**: tên, quy cách, giá bán mặc định, giá mua tham khảo (USD), cân nặng (gram — SPX cần khối lượng), **số lượng tồn kho dư** (một con số, không theo lô), **giá vốn gần nhất** (VND), ẩn/hiện.
- **Khách hàng**: tên, SĐT, địa chỉ chi tiết (số nhà, đường), phường/xã, tỉnh/thành, link FB/Zalo, ghi chú.
  - Địa chỉ theo đơn vị hành chính mới (2 cấp: tỉnh/thành → phường/xã). Cấu trúc cuối cùng chỉnh theo file mẫu SPX ở mục 6.
- **Đơn hàng**: khách, ngày đặt, các dòng (sản phẩm, số lượng, giá bán, **giá vốn/cái**), giảm giá, phí ship SPX + ai trả (khách / mình), ghi chú, trạng thái, đợt mua (nếu có).
  - Địa chỉ giao lưu riêng trên đơn (mặc định copy từ khách, sửa được) — vì khách có thể đổi địa chỉ nhận.
- **Giao dịch tiền**: đơn, ngày, số tiền, loại (`Cọc` / `Thanh toán` / `COD` / `Hoàn tiền`), ghi chú.
- **Đợt mua** (purchase batch): ngày gửi danh sách, ngày nhận hàng, tỷ giá, tổng phí ship Mỹ→VN, danh sách sản phẩm + số lượng cần mua + số lượng thực nhận + giá mua USD.

## 3. Trạng thái đơn

`Mới` → `Đã đặt mua` → `Đã có hàng` → `Đã gửi SPX` → `Hoàn tất`  (+ `Đã huỷ`)

- `Mới`: vừa lên đơn (đã cọc hay chưa đều ở đây; hiện nhãn "Chưa cọc" nếu chưa có tiền).
- `Đã đặt mua`: đơn đã nằm trong một đợt mua.
- `Đã có hàng`: hàng đã về và đã đủ cho đơn (hoặc lấy từ kho dư).
- `Đã gửi SPX`: đã xuất Excel tạo vận đơn. Có ô nhập **mã vận đơn SPX** (không bắt buộc).
- `Hoàn tất`: đã nhận đủ tiền (COD về).
- Đổi trạng thái hàng loạt được (chọn nhiều đơn → đổi). Lùi một bước được.

## 4. Màn hình & tính năng

### 4.1 Lên đơn (phải thật nhanh)
- Chọn khách (tìm theo tên/SĐT, hoặc thêm khách mới ngay tại chỗ).
- Chọn sản phẩm: **mọi sản phẩm đều chọn được**, không chặn khi hết kho. Bên cạnh ghi "Kho dư: 2" nếu có.
- Nếu sản phẩm có trong kho dư: hỏi "Lấy từ kho dư?" → nếu đồng ý, trừ kho và đơn có thể chuyển thẳng `Đã có hàng` (khi mọi dòng đều đã có hàng). Dòng lấy từ kho dư dùng giá vốn gần nhất của sản phẩm.
- Ô **tiền cọc tự điền = 100.000 ₫ × tổng số sản phẩm** (mức cọc chỉnh trong Cài đặt), sửa được. Nút **"Khách trả đủ"**.
- Hiện rõ: Tổng tiền · Đã trả · **COD cần thu**.
- Nút **"Copy tin nhắn xác nhận"** cho khách: sản phẩm, tổng, đã cọc, COD còn lại.

### 4.2 Gom đơn đi mua
- Chọn khoảng ngày (mặc định: từ đợt gom trước đến hôm nay) → app lấy các đơn `Mới` trong khoảng đó.
- Bảng gộp theo sản phẩm: **tổng đặt − đã lấy kho dư = cần mua**.
- Bỏ tích được từng đơn muốn để đợt sau.
- Nút **Copy danh sách** gửi bạn bên Mỹ:
  ```
  Cần mua (08/12/2026):
  - Kirkland Fish Oil — lọ 400 viên: 5
  - Nature Made D3 — lọ 300 viên: 2
  Tổng: 7 món · Ước tính ~$123
  ```
- Nút **"Tạo đợt mua"** → các đơn đã chọn chuyển `Đã đặt mua`, gắn vào đợt.

### 4.3 Nhận hàng (theo đợt mua)
- Mở đợt mua → nhập **số lượng thực nhận** từng sản phẩm, **giá mua USD**, **tỷ giá**, **tổng phí ship Mỹ→VN**.
- App tính **giá vốn/cái** = giá USD × tỷ giá + phí ship chia theo **số lượng** (mặc định) hoặc theo cân nặng nếu đủ dữ liệu. Sửa tay được.
- Phân hàng cho đơn: app tự phân theo thứ tự đơn đặt trước được trước.
  - Đơn đủ hàng → `Đã có hàng`, giá vốn các dòng được điền.
  - Sản phẩm **nhận thiếu** (bạn bên Mỹ không mua được): đơn thiếu giữ lại `Đã đặt mua` và hiện cảnh báo; có nút "Chuyển sang đợt sau" (về `Mới`).
  - Sản phẩm **nhận dư** → cộng vào kho dư, cập nhật giá vốn gần nhất của sản phẩm.

### 4.4 Gửi SPX — xuất Excel
- Lọc đơn `Đã có hàng` → tích chọn → **Xuất Excel đúng mẫu import của SPX** (xem mục 6).
- Cột COD = tổng tiền − đã trả. Khối lượng = tổng cân nặng sản phẩm (+ bì đóng gói, cài đặt mặc định ví dụ 100 g). Tên hàng = tóm tắt sản phẩm của đơn.
- Sau khi xuất → hỏi "Chuyển các đơn này sang Đã gửi SPX?".
- Trên iPhone: chia sẻ file qua Web Share API (lưu vào Tệp / gửi Zalo / mở bằng app SPX); thất bại thì tải xuống.
- Kiểm tra trước khi xuất: thiếu SĐT, thiếu phường/xã/tỉnh, thiếu cân nặng sản phẩm → báo lỗi ở đơn nào để sửa.

### 4.5 Đối soát COD
- Lọc đơn `Đã gửi SPX` → tích những đơn đã nhận COD → ghi giao dịch `COD` đúng số còn lại → `Hoàn tất`.
- Đơn bị hoàn (khách không nhận): nút "Hàng hoàn" → hàng cộng vào kho dư, ghi phí ship hoàn (nếu có) là chi phí, xử lý tiền cọc (giữ lại / hoàn).

### 4.6 Huỷ đơn
- Huỷ khi `Mới`: ghi hoàn cọc nếu có.
- Huỷ sau khi đã đặt mua/có hàng: hàng của đơn **cộng vào kho dư** (với giá vốn của đơn nếu đã có), nhập số tiền hoàn hoặc giữ cọc làm phí.

### 4.7 Kho dư
- Danh sách sản phẩm có tồn > 0, số lượng, giá vốn, số ngày tồn (tính từ lần nhập gần nhất). Điều chỉnh tay (hàng hỏng, kiểm kê).

### 4.8 Lời lỗ
- **Lời đơn** = tiền hàng − giảm giá − giá vốn các dòng − phí ship SPX nếu mình trả. Đơn chưa có giá vốn thì hiện "chưa đủ dữ liệu" (hoặc tạm tính theo giá USD tham khảo × tỷ giá gần nhất, ghi rõ "tạm tính").
- **Báo cáo theo tháng**: doanh thu, giá vốn, lời, số đơn, số đơn huỷ/hoàn; lời theo sản phẩm; tiền cọc đang giữ; COD chưa về; giá trị kho dư.

## 5. Thanh điều hướng
**Đơn hàng · Gom đơn · Gửi SPX · Kho · Thêm** (Thêm = Khách hàng, Sản phẩm, Đợt mua, Báo cáo, Sao lưu, Cài đặt)

## 6. File mẫu SPX (BẮT BUỘC đọc trước khi làm phần xuất Excel)
- File mẫu import do tôi tải từ tài khoản SPX đặt tại `templates/spx-import-template.xlsx`.
- Đọc file: tên sheet, hàng tiêu đề, thứ tự cột, cột bắt buộc, định dạng (SĐT dạng text giữ số 0 đầu, tiền là số nguyên, khối lượng đơn vị gì), danh sách giá trị cho phép (nếu có sheet hướng dẫn / dropdown).
- File xuất phải giữ **đúng** tên sheet, tiêu đề, thứ tự cột của mẫu. Tốt nhất là mở chính file mẫu và điền dữ liệu vào, không tự dựng lại.
- Cấu trúc địa chỉ của khách (mục 2) chỉnh theo đúng các cột địa chỉ mà mẫu yêu cầu.
- Thư viện đọc/ghi xlsx chạy trong trình duyệt (ví dụ SheetJS hoặc ExcelJS) — chọn cái giữ được định dạng mẫu tốt nhất.
- Nếu chưa có file mẫu: tạm xuất Excel chung (tên, SĐT, địa chỉ, phường/xã, tỉnh, tên hàng, khối lượng, COD, ghi chú) và ghi TODO.

## 7. Cài đặt
Mức cọc / sản phẩm (mặc định 100.000 ₫), tỷ giá mặc định, khối lượng bì đóng gói, ai trả phí ship SPX mặc định, thông tin người gửi (nếu mẫu SPX cần).

## 8. Kiểm thử
- Test: tính cọc mặc định, COD, gộp số lượng cần mua (có trừ kho dư), phân hàng khi nhận thiếu/dư, giá vốn từ đợt mua, lời đơn, huỷ/hoàn trả hàng về kho, xuất Excel khớp tiêu đề mẫu, sao lưu → khôi phục.
- Thử trên iPhone thật: lên đơn, gom đơn, xuất Excel và import thử vào SPX.
