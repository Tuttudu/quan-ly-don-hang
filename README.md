# Quản lý đơn hàng (PWA offline cho iPhone)

App cá nhân quản lý đơn thực phẩm chức năng xách tay: lên đơn, gom đơn đi mua, nhận hàng, xuất Excel tạo vận đơn SPX Express, đối soát COD.
App chạy hoàn toàn trên điện thoại, **không có máy chủ**. Dữ liệu nằm trong bộ nhớ của trình duyệt (IndexedDB) trên chính máy bạn.

> Yêu cầu chi tiết xem [SPEC-v2.md](SPEC-v2.md) (bản cũ, đã thay thế: [SPEC-old.md](SPEC-old.md)).

---

## Mục lục
1. [Đã có gì](#1-đã-có-gì)
2. [Chạy thử trên máy tính](#2-chạy-thử-trên-máy-tính)
3. [Đưa lên mạng bằng Cloudflare Pages](#3-đưa-lên-mạng-bằng-cloudflare-pages-miễn-phí)
4. [Cài lên iPhone](#4-cài-lên-iphone)
5. [Việc cần thử trên iPhone thật](#5-việc-cần-thử-trên-iphone-thật)
6. [Cập nhật app sau này](#6-cập-nhật-app-sau-này)
7. [Dành cho người lập trình](#7-dành-cho-người-lập-trình)

---

## 1. Đã có gì

Thanh điều hướng: **Đơn hàng · Gom đơn · Gửi SPX · Kho · Thêm** (Thêm = Khách hàng, Sản phẩm, Đợt mua, Báo cáo, Sao lưu, Cài đặt).

| Phần | Nội dung |
|---|---|
| Lên đơn | Chọn/thêm khách tại chỗ. Mọi sản phẩm đều chọn được, sản phẩm có kho dư hiện "Kho dư: N" và hỏi **Lấy từ kho dư?**. Cọc tự điền = mức cọc × số sản phẩm, có nút **Khách trả đủ**. Hiện Tổng tiền · Đã trả · **COD cần thu**. Nút **Copy tin nhắn xác nhận**. Địa chỉ giao lưu riêng trên đơn (mặc định lấy từ khách) |
| Trạng thái | Mới → Đã đặt mua → Đã có hàng → Đã gửi SPX → Hoàn tất (+ Đã huỷ). Chọn nhiều đơn để đổi trạng thái hàng loạt, tiến hoặc lùi một bước |
| Gom đơn | Chọn khoảng ngày (mặc định từ đợt gom trước), bảng gộp theo sản phẩm: đặt − kho dư = cần mua. Bỏ tích đơn để đợt sau. **Copy danh sách** gửi bạn bên Mỹ, **Tạo đợt mua** |
| Nhận hàng | Theo đợt mua: số thực nhận, giá USD, tỷ giá, phí ship Mỹ→VN chia theo số lượng hoặc cân nặng, sửa tay giá vốn. Phân hàng cho đơn đặt trước, đơn thiếu giữ "Đã đặt mua" kèm nút **Chuyển sang đợt sau**, hàng dư vào kho dư. Sửa giá vốn được sau khi nhận |
| Gửi SPX | Tích đơn "Đã có hàng" → **Xuất Excel đúng mẫu import của SPX** (chia sẻ qua bảng Chia sẻ của iPhone, lỗi thì tải xuống). Kiểm tra thiếu SĐT / địa chỉ / cân nặng trước khi xuất. Sau khi xuất hỏi chuyển sang "Đã gửi SPX". Ô nhập mã vận đơn |
| Đối soát COD | Tích đơn đã nhận COD → ghi giao dịch COD đúng số còn lại → Hoàn tất. **Hàng hoàn**: hàng về kho dư, ghi phí ship hoàn, giữ/hoàn cọc |
| Huỷ đơn | Hàng đơn đang giữ về kho dư (với giá vốn của đơn), hoàn hết / một phần / giữ cọc làm phí |
| Kho dư | Chỉ một con số tồn cho mỗi sản phẩm, giá vốn gần nhất, số ngày tồn, lịch sử nhập/xuất, điều chỉnh tay |
| Lời lỗ | Lời đơn = tiền hàng − giảm giá − giá vốn − ship mình trả. Chưa có giá vốn thì tạm tính theo giá USD × tỷ giá gần nhất (ghi rõ "tạm tính"). Báo cáo tháng: doanh thu, giá vốn, lời, số đơn, đơn huỷ/hoàn, lời theo sản phẩm, cọc đang giữ, COD chưa về, giá trị kho dư |
| Khách hàng | Tên, SĐT, FB/Zalo, địa chỉ 2 cấp **Tỉnh/Thành → Phường/Xã chọn từ danh sách của SPX** (tìm không dấu) nên tên luôn khớp chữ với SPX |
| Sao lưu | Xuất file `donhang-backup-yyyy-mm-dd.json` qua bảng Chia sẻ; khôi phục có tóm tắt, hỏi lại và nút **Hoàn tác**. Nhắc sao lưu khi quá 7 ngày |
| PWA | Chạy offline (cả xuất Excel), có icon, mở toàn màn hình |

### File Excel SPX
- App mở chính file mẫu `templates/spx-import-template.xlsx` và chỉ điền dòng vào sheet **"Tạo đơn (địa chỉ mới)"**. Tiêu đề, thứ tự cột, ô chọn, công thức kiểm tra, hình ảnh và các sheet khác giữ nguyên. Sheet này được đặt làm sheet mở mặc định; sheet "địa chỉ cũ" để trống.
- Đơn nhiều sản phẩm: mỗi sản phẩm một dòng, lặp lại Mã đơn hàng (`DH0012`). Dòng đầu ghi đủ người nhận và bưu gửi. Các dòng sau ghi Mã đơn, Tên sản phẩm, Số lượng, Giá tiền và **cùng một con số tổng cân nặng của cả bưu gửi**, như sheet "Ví dụ đơn mẫu". Sản phẩm trùng tên trong một đơn được gộp (SPX không cho trùng).
- Địa chỉ chi tiết = "số nhà, đường, phường/xã, tỉnh/thành". SĐT ghi dạng chữ, giữ số 0 đầu. Cân nặng = tổng cân nặng sản phẩm + bì, tính bằng **KG**.
- COD = tổng tiền (gồm phí ship khách trả) − đã trả; bằng 0 thì "Thu COD" = N. Giá trị đơn hàng = tiền hàng − giảm giá.
- Các cột Y/N bắt buộc và "Hình thức thanh toán" lấy mặc định trong **Cài đặt** (mặc định: Giao một phần N, Thử hàng N, Cho xem hàng Y, Phí từ chối N, Giá trị cao N, Người gửi trả).
- **Cài đặt → Xuất file thử** sinh file 3 đơn giả (1 đơn 1 SP, 1 đơn 2 SP, 1 đơn trả đủ không COD, mã THU001…THU003) để import thử vào SPX.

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
Bộ test kiểm tra phần tính toán quan trọng: cọc mặc định, COD, gộp số lượng cần mua (trừ kho dư), phân hàng khi nhận thiếu/dư, giá vốn từ đợt mua, lời đơn, huỷ/hoàn trả hàng về kho, file Excel khớp tiêu đề mẫu SPX, và sao lưu → khôi phục không mất dữ liệu.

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

## 5. Việc cần thử trên iPhone thật

### Xuất Excel và import thử vào SPX
1. **Thêm → Cài đặt → Xuất file thử (3 đơn giả)** → bảng Chia sẻ → **Lưu vào Tệp** (hoặc mở thẳng bằng app SPX nếu có trong danh sách).
2. Vào SPX (app hoặc spx.vn) → **Tạo đơn → Tạo nhiều đơn hàng → Chọn tệp** → chọn file vừa lưu. **Đừng xác nhận tạo vận đơn thật**, chỉ xem SPX có báo lỗi dòng nào không.
3. Đặc biệt xem: đơn 2 sản phẩm (THU002) có được nhận là **một** bưu gửi 2 sản phẩm không, cân nặng có bị cộng dồn không; đơn THU003 có đúng là không thu COD không.
4. Nếu SPX báo lỗi, chụp màn hình lỗi để sửa.

### Sao lưu
Bảng Chia sẻ (Web Share API) trên iOS đôi khi có lỗi vặt. App đã xử lý như sau:
- Bấm **Xuất sao lưu**: app mở bảng Chia sẻ của iPhone. Chọn **Lưu vào Tệp** → iCloud Drive, hoặc chọn Zalo.
- Nếu bảng Chia sẻ **báo lỗi hoặc không hỗ trợ**, app **tự chuyển sang tải file xuống**.
- Nếu bạn **tự bấm Huỷ** trong bảng Chia sẻ, app không tải gì và cũng không ghi nhận là đã sao lưu.
- Lúc nào cũng có nút riêng **Tải file xuống** để dùng thay thế.

**Hãy thử lần lượt trên iPhone thật, ngay sau khi cài:**
1. Tạo vài dữ liệu thử: 1 sản phẩm, 1 khách, 1 đơn.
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
- Ngoại lệ duy nhất: bản SPEC-v2 dùng CSDL mới (`donhang-v2`). Dữ liệu thử và file sao lưu của bản trước (kho theo lô, chuyến hàng) **không** chuyển sang.
- Dù vậy, vẫn nên **sao lưu trước khi cập nhật** cho chắc.

---

## 7. Dành cho người lập trình

### Công nghệ
- **Vite 8 + Svelte 5**: build ra file tĩnh. Thư viện chạy trong app chỉ có `svelte`, `dexie` và `fflate` (giải nén/nén file .xlsx).
- **Xuất Excel**: không dùng thư viện Excel; `src/lib/spx/xlsx.js` sửa thẳng XML của sheet trong file mẫu nên giữ nguyên định dạng mẫu.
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
| `npm run gen:address` | Sinh lại `src/lib/data/vn-address.json` (tỉnh/thành, phường/xã) từ sheet `State_list(2)` / `City_list(2)` của file mẫu SPX. Chạy lại khi SPX cập nhật file mẫu |
| `node scripts/smoke-test.mjs` | Chạy thử toàn bộ luồng (lên đơn, gom đơn, nhận hàng, xuất Excel, đối soát COD) trên Chromium giả lập iPhone 13, gồm kiểm tra offline và sao lưu → xoá → khôi phục. Cần chạy `npm run build && npx vite preview --port 4173` ở một cửa sổ khác trước |

### Cấu trúc thư mục
```
src/
  main.js, App.svelte, app.css     khởi động, bảng định tuyến, giao diện chung
  lib/db/                           schema Dexie (schema.js) + migration (migrations.js)
  lib/data/vn-address.json          tỉnh/thành → phường/xã, sinh từ file mẫu SPX
  lib/domain/                       nghiệp vụ, không dính giao diện (dễ test)
    format.js     tiền 1.250.000 ₫, ngày dd/mm/yyyy, tìm kiếm không dấu
    orders.js     lên đơn, tính tiền/COD/giá vốn/lời, trạng thái, tiền, huỷ đơn, hàng hoàn
    batches.js    gom đơn, đợt mua, nhận hàng: giá vốn + phân hàng cho đơn
    stock.js      kho dư: điều chỉnh tay, danh sách tồn
    reports.js    báo cáo tháng
    address.js    địa chỉ 2 cấp theo SPX, chuẩn hoá SĐT
    backup.js     xuất/kiểm tra/khôi phục JSON, bản an toàn để hoàn tác
    catalog.js    sản phẩm, khách hàng
  lib/spx/                          xuất Excel SPX
    xlsx.js       đọc/ghi .xlsx ở mức XML (điền vào file mẫu)
    export.js     dựng dòng theo mẫu SPX, kiểm tra trước khi xuất, file thử
  lib/ui/                           thành phần giao diện dùng chung
  screens/                          các màn hình theo tab
tests/                              test Vitest
templates/spx-import-template.xlsx  file mẫu import tải từ tài khoản SPX
public/                             icon, _headers (cache cho Cloudflare)
```

### Quy ước dữ liệu
- Tiền VND lưu số nguyên (đồng). USD lưu theo **cent** (12,50 USD → `1250`).
- Ngày nghiệp vụ lưu chuỗi `yyyy-mm-dd`; thời điểm (`createdAt`…) lưu số mili-giây.
- Trạng thái lưu mã tiếng Anh (`new`, `purchased`, `ready`, `sent`, `completed`, `cancelled`); nhãn tiếng Việt nằm trong `labels.js`.
- Tổng tiền, đã trả, COD, lời đều **tính ra khi cần**, không lưu. Tồn kho dư lưu một con số trên sản phẩm (`stockQty`), mọi thay đổi đều ghi vào bảng `stockMoves` để xem lại.
- Dòng đơn: `fromStockQty` (lấy từ kho dư) + `receivedQty` (nhận từ đợt mua) = số đã có hàng; giá vốn tương ứng ở `stockCostTotal` / `buyCostTotal` (`null` = chưa rõ).

### Thêm migration khi đổi cấu trúc dữ liệu
Hiện dữ liệu đang ở **version 1** (CSDL `donhang-v2`, bắt đầu lại theo SPEC-v2).
1. Trong `src/lib/db/schema.js`, thêm `STORES[2] = {...}` (bản đầy đủ các bảng).
2. Nếu cần biến đổi dữ liệu cũ, thêm `MIGRATIONS[2] = (data) => ...` trong `migrations.js`. Đây là hàm thuần, nhận và trả về `{ tênBảng: [bản ghi] }`.
3. Hàm này được dùng cho cả dữ liệu đang có trên máy lẫn file sao lưu cũ. Viết test cho nó.
