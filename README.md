# Quản lý đơn hàng (PWA offline cho iPhone)

App cá nhân để quản lý khách hàng, đơn hàng, kho theo lô, tiền cọc và công nợ.
App chạy hoàn toàn trên điện thoại, **không có máy chủ**. Dữ liệu nằm trong bộ nhớ của trình duyệt (IndexedDB) trên chính máy bạn.

> Yêu cầu chi tiết xem [SPEC.md](SPEC.md). Hiện đã xong **giai đoạn 1** và phần **tạo đơn mua hộ** (chưa có chuyến hàng).

---

## Mục lục
1. [Đã có gì](#1-đã-có-gì-giai-đoạn-1)
2. [Chạy thử trên máy tính](#2-chạy-thử-trên-máy-tính)
3. [Đưa lên mạng bằng Cloudflare Pages](#3-đưa-lên-mạng-bằng-cloudflare-pages-miễn-phí)
4. [Cài lên iPhone](#4-cài-lên-iphone)
5. [Sao lưu: cần thử trên iPhone thật](#5-sao-lưu--việc-cần-thử-trên-iphone-thật)
6. [Cập nhật app sau này](#6-cập-nhật-app-sau-này)
7. [Dành cho người lập trình](#7-dành-cho-người-lập-trình)

---

## 1. Đã có gì (giai đoạn 1)

| Phần | Nội dung |
|---|---|
| Sản phẩm | Tên, thương hiệu, quy cách, giá bán mặc định, giá mua tham khảo (USD), cân nặng, ghi chú, ẩn/hiện |
| Khách hàng | Tên, SĐT (bấm để gọi), link Facebook/Zalo, địa chỉ, ghi chú. Thêm khách ngay khi đang tạo đơn |
| Kho theo lô | Nhập lô với giá vốn và hạn dùng (chọn tháng/năm, ngày tự lấy cuối tháng). Bán theo **FIFO** (lô cũ trước), có thể chọn lô khác. Điều chỉnh khi hàng hỏng hoặc kiểm kê lệch. Làm nổi lô tồn lâu và lô sắp hết hạn |
| Đơn hàng sẵn | Tạo đơn nhanh, trừ kho ngay, không cho bán quá số tồn. Giá vốn và lời tự tính. Có giảm giá, phí giao (khách trả hoặc mình chịu). Luồng trạng thái Mới → Đã giao → Hoàn tất. Sửa đơn, huỷ đơn (hàng tự về đúng lô cũ, có thể giữ lại một phần tiền làm phí) |
| Đơn mua hộ | Mọi sản phẩm đều chọn được, có hiện số tồn. Mỗi dòng chọn **Lấy từ kho** hoặc **Mua hộ**: hết hàng tự Mua hộ, thiếu hàng thì hỏi tách 2 dòng. Giá vốn **tạm tính** = giá USD × tỷ giá + cân nặng × phí ship/kg (lưu cố định lúc tạo). Luồng Mới → Đã cọc (tự chuyển khi có tiền) → Đã đặt mua → Đang về → Đã về (nhập giá vốn thật) → Đã giao → Hoàn tất. Bộ lọc **Mua hộ chưa đặt mua**: copy danh sách cần mua kèm tổng USD, đánh dấu nhiều đơn đã đặt mua |
| Tiền | Ghi Cọc / Thanh toán / Hoàn tiền, hình thức Chuyển khoản / Tiền mặt / COD. Ô "Khách đã trả" điền sẵn bằng tổng tiền. Đơn **tự Hoàn tất** khi đã giao và thu đủ. Có nút "Ghi hoàn tiền dư" |
| Công nợ | Mỗi khách có 2 con số: còn nợ (đơn đã giao) và còn phải thu (đơn chưa giao). Danh sách **Chưa thu tiền** xếp theo số ngày nợ. **Thu nợ gộp** có bảng xem trước và cho sửa tay |
| Sao lưu | Xuất file `donhang-backup-yyyy-mm-dd.json` qua bảng Chia sẻ của iPhone; nếu bảng Chia sẻ lỗi thì tự tải file xuống. Khôi phục có tóm tắt và hỏi lại trước khi ghi đè, kèm nút **Hoàn tác**. Nhắc sao lưu khi quá 7 ngày |
| PWA | Chạy offline, có icon, mở toàn màn hình. Nếu đang mở trong tab Safari thường, app hiện hướng dẫn "Thêm vào MH chính" |

Tab **Chuyến hàng** và mục **Báo cáo** hiện ghi "sắp có", vì thuộc giai đoạn 2 và 3. Đơn mua hộ tạo bây giờ chưa gắn chuyến; giai đoạn 2 sẽ gắn được cả những đơn này (xem SPEC.md mục 4a).

---

## 2. Chạy thử trên máy tính

### Cần cài trước
- **Node.js bản 22 trở lên**: tải ở https://nodejs.org (chọn bản "LTS"), cài như phần mềm bình thường.
- **Git** (nếu chưa có): https://git-scm.com

### Các bước
Mở **Terminal** (macOS) hoặc **PowerShell** (Windows), gõ từng lệnh dưới đây rồi nhấn Enter.

1. Tải mã nguồn về (thay `TEN-BAN` bằng tài khoản GitHub của bạn):
   ```bash
   git clone https://github.com/TEN-BAN/quan-ly-don-hang.git
   ```
2. Đi vào thư mục vừa tải:
   ```bash
   cd quan-ly-don-hang
   ```
3. Cài thư viện. Chỉ cần làm lần đầu, mất khoảng 1 phút:
   ```bash
   npm install
   ```
4. Chạy app:
   ```bash
   npm run dev
   ```
5. Mở trình duyệt vào địa chỉ terminal in ra, thường là http://localhost:5173.
   Bấm **Ctrl + C** trong terminal để tắt.

### Thử trên iPhone qua cùng mạng Wi-Fi (không bắt buộc)
```bash
npm run dev -- --host
```
Terminal sẽ in thêm một địa chỉ dạng `http://192.168.x.x:5173`; mở địa chỉ đó bằng Safari trên iPhone.
Lưu ý: chế độ **offline** và **cài lên màn hình chính** cần địa chỉ `https://`, nên chỉ hoạt động đầy đủ sau khi deploy (mục 3).

### Chạy test
```bash
npm test
```
Bộ test kiểm tra phần tính toán quan trọng: trừ kho FIFO, giá vốn, lời, công nợ, thu nợ gộp, và sao lưu → khôi phục không mất dữ liệu.

---

## 3. Đưa lên mạng bằng Cloudflare Pages (miễn phí)

Sau khi làm xong, mỗi lần bạn đẩy code mới lên GitHub, Cloudflare tự build và cập nhật app.
Repo GitHub để **private** vẫn được. Vì toàn bộ dữ liệu nằm trên điện thoại, người khác mở địa chỉ app cũng không thấy dữ liệu của bạn.

### Bước 1: Đưa code lên GitHub
Nếu code đã nằm trên GitHub (repo `quan-ly-don-hang`) thì bỏ qua bước này.
Nhánh dùng để deploy thường là `main`. Nếu code mới đang ở nhánh khác, hãy gộp (merge) vào `main` trước.

### Bước 2: Tạo tài khoản Cloudflare
1. Vào https://dash.cloudflare.com/sign-up và đăng ký bằng email (miễn phí).
2. Xác nhận email.

### Bước 3: Tạo dự án Pages
1. Trong trang quản trị Cloudflare, chọn **Workers & Pages** ở menu bên trái.
2. Bấm **Create** (Tạo), chọn thẻ **Pages**, rồi bấm **Connect to Git**.
   Nếu giao diện chỉ hiện nút tạo **Worker**, tìm dòng nhỏ *"Looking to deploy Pages? Get started"* để vào đúng chỗ.
3. Bấm **Connect GitHub** và đăng nhập GitHub.
   Khi GitHub hỏi cấp quyền, chọn **Only select repositories** và tích repo `quan-ly-don-hang` (repo private vẫn chọn được).
4. Chọn repo `quan-ly-don-hang`, bấm **Begin setup**.

### Bước 4: Điền cấu hình build
| Ô | Điền |
|---|---|
| Project name | Tên tuỳ ý, ví dụ `donhang-cua-toi`. Tên này nằm trong địa chỉ app |
| Production branch | `main` |
| Framework preset | `None` (hoặc `Vite` nếu có trong danh sách) |
| Build command | `npm run build` |
| Build output directory | `dist` |

Mở phần **Environment variables (advanced)** và thêm một biến:

| Variable name | Value |
|---|---|
| `NODE_VERSION` | `22` |

Bấm **Save and Deploy**. Đợi 1–2 phút tới khi hiện **Success**.

### Bước 5: Mở app
Địa chỉ app có dạng `https://donhang-cua-toi.pages.dev`. Mở thử trên máy tính trước để chắc chắn app chạy.

> **Nếu build báo lỗi:** bấm vào lần deploy bị lỗi và xem phần *Build log*.
> - Lỗi thường gặp nhất là sai phiên bản Node. Kiểm tra lại biến `NODE_VERSION` = `22`, rồi bấm **Retry deployment**.
> - Thư mục output phải là `dist`, không có dấu `/` ở đầu.

---

## 4. Cài lên iPhone

**Bắt buộc dùng Safari.** Chrome trên iPhone cũng có chức năng cài, nhưng Safari ổn định nhất.

1. Mở **Safari**, vào địa chỉ `https://....pages.dev` của bạn.
2. Bấm nút **Chia sẻ**: hình vuông có mũi tên đi lên, nằm ở thanh dưới, hoặc trong menu `•••` trên iOS mới.
3. Kéo xuống và chọn **Thêm vào MH chính** (Add to Home Screen).
4. Có thể giữ hoặc sửa tên "Đơn hàng", rồi bấm **Thêm**.
5. Từ giờ, **luôn mở app bằng biểu tượng trên màn hình chính**, không mở bằng Safari.
6. Mở app một lần khi đang có mạng để app tải đủ dữ liệu. Sau đó app dùng được cả khi bật chế độ máy bay.

### ⚠️ Những điều quan trọng về dữ liệu trên iPhone
- **Tab Safari và app đã cài là hai nơi chứa dữ liệu riêng biệt.** Dữ liệu nhập trong tab Safari sẽ **không** có trong app đã cài, và ngược lại. Chỉ nhập dữ liệu trong app đã cài. Khi mở bằng Safari, app sẽ hiện banner đỏ để nhắc.
- **Xoá app khỏi màn hình chính sẽ xoá luôn toàn bộ dữ liệu.** Luôn sao lưu trước khi xoá hoặc cài lại.
- **Sao lưu ít nhất mỗi tuần.** Lưu file vào **Tệp → iCloud Drive**, hoặc gửi file qua Zalo cho chính mình. Quá 7 ngày chưa sao lưu, app sẽ hiện banner vàng nhắc.
- Để xem trình duyệt có cho "lưu trữ bền vững" hay không: vào tab **Thêm** và xem dòng chữ nhỏ ở cuối trang.

---

## 5. Sao lưu: việc cần thử trên iPhone thật

Bảng Chia sẻ (Web Share API) trên iOS đôi khi có lỗi vặt. App đã xử lý như sau:
- Bấm **Xuất sao lưu**: app mở bảng Chia sẻ của iPhone. Chọn **Lưu vào Tệp** → iCloud Drive, hoặc chọn Zalo.
- Nếu bảng Chia sẻ **báo lỗi hoặc không hỗ trợ**, app **tự chuyển sang tải file xuống**.
- Nếu bạn **tự bấm Huỷ** trong bảng Chia sẻ, app không tải gì và cũng không ghi nhận là đã sao lưu.
- Lúc nào cũng có nút riêng **Tải file xuống** để dùng thay thế.

**Hãy thử lần lượt trên iPhone thật, ngay sau khi cài:**
1. Tạo vài dữ liệu thử: 1 sản phẩm, 1 lô kho, 1 khách, 1 đơn.
2. **Thêm → Sao lưu & khôi phục → Xuất sao lưu → Lưu vào Tệp**. Mở app **Tệp** và kiểm tra có file `donhang-backup-....json`.
3. Thử nút **Tải file xuống**. Trên iPhone, file thường được lưu vào **Tệp → Tải về** (Downloads); đôi khi Safari hiện trang xem trước, bấm nút Chia sẻ ở đó để lưu.
4. Thử gửi file sao lưu qua **Zalo** bằng bảng Chia sẻ.
5. Thử **khôi phục**: bấm **Chọn file sao lưu…**, chọn file vừa lưu, đọc tóm tắt, rồi bấm **Ghi đè & khôi phục**.
6. Kiểm tra dữ liệu còn đủ. Nếu muốn, thử nút **Hoàn tác lần khôi phục gần nhất**.

Nếu bước nào không chạy, hãy ghi lại phiên bản iOS (Cài đặt → Cài đặt chung → Giới thiệu) và thông báo lỗi để sửa.

---

## 6. Cập nhật app sau này

- Đẩy code mới lên nhánh `main`, Cloudflare sẽ tự deploy lại.
- Lần tới bạn mở app trên iPhone (khi có mạng), app hiện thanh **"Có phiên bản mới của app — Cập nhật"**. Bấm **Cập nhật** là xong.
- **Dữ liệu được giữ nguyên khi cập nhật.** Mỗi thay đổi cấu trúc dữ liệu đều có số `schemaVersion` và bước chuyển đổi (migration) đi kèm. File sao lưu từ bản cũ vẫn khôi phục được vào bản mới.
- Dù vậy, vẫn nên **sao lưu trước khi cập nhật** cho chắc.

---

## 7. Dành cho người lập trình

### Công nghệ
- **Vite 8 + Svelte 5**: build ra file tĩnh. Thư viện chạy trong app chỉ có `svelte` và `dexie`.
- **Dexie 4** (IndexedDB): mọi thao tác trừ kho, ghi đơn, ghi tiền chạy trong transaction. Nếu một bước lỗi thì không bước nào được ghi.
- **vite-plugin-pwa** (Workbox `generateSW`): tự sinh service worker và danh sách file cần cache.
- **Vitest + fake-indexeddb**: test chạy trên Dexie thật, không cần trình duyệt.
- Router dùng hash (`#/orders/12`), nên khi chạy offline không bao giờ gặp lỗi 404.

### Lệnh
| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy chế độ phát triển |
| `npm run build` | Build ra `dist/` |
| `npm run preview` | Xem bản build (có service worker) |
| `npm test` | Chạy test |
| `npm run icons` | Sinh lại icon PNG từ `scripts/icon.svg` (cần Playwright) |
| `node scripts/smoke-test.mjs` | Chạy thử toàn bộ luồng trên Chromium giả lập iPhone 13, gồm kiểm tra offline và sao lưu → xoá → khôi phục. Cần chạy `npm run build && npx vite preview --port 4173` ở một cửa sổ khác trước |

### Cấu trúc thư mục
```
src/
  main.js, App.svelte, app.css     khởi động, bảng định tuyến, giao diện chung
  lib/db/                           schema Dexie (schema.js) + migration (migrations.js)
  lib/domain/                       nghiệp vụ, không dính giao diện (dễ test)
    format.js     tiền 1.250.000 ₫, ngày dd/mm/yyyy, tìm kiếm không dấu
    inventory.js  lô, FIFO, điều chỉnh, tóm tắt kho
    orders.js     đơn hàng, tính tiền/giá vốn/lời, trạng thái, giao dịch tiền
    debt.js       công nợ, chưa thu tiền, thu nợ gộp
    backup.js     xuất/kiểm tra/khôi phục JSON, bản an toàn để hoàn tác
    catalog.js    sản phẩm, khách hàng
    proxy.js      mua hộ: giá vốn tạm tính, tách dòng theo tồn, danh sách cần mua
  lib/ui/                           thành phần giao diện dùng chung
  screens/                          các màn hình theo tab
tests/                              test Vitest
public/                             icon, _headers (cache cho Cloudflare)
```

### Quy ước dữ liệu
- Tiền VND lưu số nguyên (đồng). USD lưu theo **cent** (12,50 USD → `1250`).
- Ngày nghiệp vụ lưu chuỗi `yyyy-mm-dd`; thời điểm (`createdAt`…) lưu số mili-giây.
- Trạng thái lưu mã tiếng Anh (`new`, `delivered`…); nhãn tiếng Việt nằm trong `labels.js`.
- Tổng tiền, đã trả, còn nợ, tồn kho đều **tính ra khi cần**, không lưu, nên không bao giờ lệch.
- Schema đã có sẵn bảng cho giai đoạn 2 và 3: `shipments`, `shipmentItems`, các trường cho đơn mua hộ và huỷ đơn.

### Thêm migration khi đổi cấu trúc dữ liệu
Hiện dữ liệu đang ở **version 2** (v2 ghi rõ nguồn hàng và nguồn giá vốn cho dòng đơn).
1. Trong `src/lib/db/schema.js`, thêm `STORES[3] = {...}` (bản đầy đủ các bảng).
2. Nếu cần biến đổi dữ liệu cũ, thêm `MIGRATIONS[3] = (data) => ...` trong `migrations.js`. Đây là hàm thuần, nhận và trả về `{ tênBảng: [bản ghi] }`.
3. Hàm này được dùng cho cả dữ liệu đang có trên máy lẫn file sao lưu cũ. Viết test cho nó.
