# 🎲 Cờ Tỷ Phú Việt Nam 3D (`co-ty-phu-vn`)

> **Sa bàn Cờ Tỷ Phú 3D phong cách thủ công Việt Nam** — chạy mượt ngay trên trình duyệt PC & điện thoại, hỗ trợ chơi **Online P2P không cần server** (PeerJS), đấu với **Bot AI**, cài đặt như ứng dụng độc lập (**PWA**) và đi kèm **Bảng Quản Trị 5 tab**.

![Status](https://img.shields.io/badge/Build-Passing-2E7D32?style=flat-square)
![Tests](https://img.shields.io/badge/Vitest-786%2F786%20Passed-1F8A70?style=flat-square)
![Stack](https://img.shields.io/badge/Three.js%20%2B%20React%20%2B%20TypeScript-5A3519?style=flat-square)
![Multiplayer](https://img.shields.io/badge/Multiplayer-PeerJS%20WebRTC-C9332B?style=flat-square)
![PWA](https://img.shields.io/badge/PWA-Installable-D4941A?style=flat-square)

---

## ✨ Tính năng nổi bật

### 🗺️ Sa bàn 3D thủ công đậm chất Việt Nam
* **Chất liệu ấm áp, không lạm dụng neon:** Khung gỗ sồi mờ chạm viền đồng cổ, họa tiết thổ cẩm, mặt ô giấy mỹ thuật kem, ánh sáng ban ngày tự nhiên cùng bản đồ nổi Việt Nam (kèm quần đảo **Hoàng Sa – Trường Sa** và biển Đông) ở trung tâm.
* **40 ô địa danh quen thuộc:** Từ *Lào Cai, Hà Giang, Ninh Bình, Hạ Long, Huế, Hội An, Đà Nẵng, Đà Lạt, Phú Quốc* cho tới *Hồ Hoàn Kiếm, Chợ Bến Thành, Nguyễn Huệ, Landmark 81* và hệ thống ga/sân bay, Điện lực EVN, Cấp nước & Viễn thông.
* **Bố cục ô đất 3 tầng chống che chữ:** Mô hình nhà 3D (Cấp 0–3 / Khách sạn) đặt gọn mép ngoài, tên địa danh luôn rõ ràng ở tầng giữa, và dải chân ô bên trong tự chuyển từ **Giá mua** sang **Tiền thuê hiện tại** ngay khi có chủ.
* **Bảng đồng hồ trận đấu 3D:** Đặt nổi ngay góc trước ô *Đỗ Xe Miễn Phí*, tự đổi màu cảnh báo khi còn dưới 2 phút (hoặc đếm tăng dần kèm nhãn `SINH TỒN`).

### 🎭 6 Linh vật & Hệ màu nhận diện lãnh thổ
Mỗi linh vật có bộ màu riêng đồng bộ cả **mặt ô đất**, **mái ngói/công trình 3D**, **vòng đế quân cờ** và **thẻ người chơi ở 4 góc** (tự khóa chống trùng màu trong phòng):

| Linh vật | Màu chủ đạo | Mã màu |
| :--- | :--- | :--- |
| 🛵 **Xe Cub Đỏ** | Đỏ Son | `#C9332B` |
| 🍜 **Bát Phở** | Xanh Lam Gốm Bát Tràng | `#2469B3` |
| 🚲 **Xích Lô** | Xanh Ngọc | `#1F8A70` |
| 🐉 **Rồng Con Đồng** | Vàng Hoàng Kim | `#D4941A` |
| 🤖 **Robot Nón Lá** | Cam Đất Nung | `#D96B27` |
| ☕ **Phin Cà Phê** | Nâu Espresso | `#633C22` |

### 🎲 4 Bộ Xúc xắc 3D & Hiệu ứng trực quan
* **4 bộ xúc xắc khác biệt chất liệu & VFX/SFX:** *Ngà Cổ Điển*, *Gốm Lam Bát Tràng* (sóng nước xanh + tiếng gốm thanh), *Gỗ Trắc Sơn Mài* (vụn vàng + tiếng gỗ trầm) và bộ đặc biệt **★ Rồng Vàng Hoàng Gia** (vệt bụi vàng trên không, vòng sóng Trống Đồng khi chạm bàn, tiếng trống hội khi Đổ Đôi hoặc tổng $\ge 10$).
* **Bóng dự báo ô đích (`LandingGhost`):** Ngay khi xúc xắc dừng, hiện bóng mờ của chính quân cờ tại ô đích kèm chấm dẫn đường và con dấu cảnh báo đỏ nếu là ô rủi ro.
* **Hỗ trợ xoay tiền trực quan:** Khi rơi vào trạng thái nợ hoặc bán nhà/thế chấp, toàn bàn cờ dịu lại để làm nổi bật các ô đất của bạn, cắm **biển cọc gỗ 3D mini** kèm **thẻ giá DOM sắc nét** (`BÁN NHÀ +330k` / `THẾ CHẤP +170k`) cho phép bấm trực tiếp ngay trên bàn cờ.

### 🏆 Luật chơi phong phú & Chế độ Sinh tồn
* **2 chế độ đấu:**
  * **Giới hạn thời gian (`15 / 20 / 30 phút`):** Hỗ trợ thắng sớm khi gom đủ **3 nhóm màu Monopoly** hoặc xét tổng tài sản khi hết giờ.
  * **Phá sản tới cùng — Sinh tồn (`∞`):** Tắt đồng hồ kết thúc và thắng sớm 3 nhóm màu; đánh tới khi chỉ còn 1 người sống sót duy nhất và tự động xếp hạng **🥇 Nhất – 🥈 Nhì – 🥉 Ba – Hạng 4** theo đúng thứ tự phá sản.
* **Cơ chế chiến thuật:** Mua lại nhà đối thủ (**Buyout**), **Thế chấp**, **Lễ Hội x2 tiền thuê**, **Cúp Điện**, 32 thẻ **Cơ Hội / Khí Vận** lật 3D, cùng hệ thống **icon trạng thái trực tiếp** trên thẻ người chơi (Trong Tù, Giấy Thoát Tù, Lễ Hội, Cúp Điện, chuỗi Đổ Đôi).
* **Online P2P & Bot AI:** Tạo phòng nhận mã 4 ký tự / link mời qua **PeerJS** (WebRTC), chơi tối đa 4 người kết hợp tự do với 3 tính cách Bot (**Hổ Báo**, **Cò Đất**, **Chắc Cốp**).
* **Không mất ván:** F5 hay lỡ đóng tab đều vào lại đúng lượt, đúng số giây còn lại. Chủ phòng mất kết nối quá 30 giây thì một người khác tự động giữ phòng thay, tiền và đất giữ nguyên.
* **Giao dịch đất:** Hợp đồng hai bên với tiền, đất và Giấy Thoát Tù; đồng ý, từ chối hoặc trả giá lại; cảnh báo khi đối thủ sắp trọn nhóm màu hay thắng ngay. Giao dịch được với cả người thật và bot.
* **Trò chuyện, 6 biểu cảm, lịch sử trận, thống kê và danh hiệu cuối ván;** `Chơi lại` giữ nguyên cả nhóm.
* **Tốc độ bot** `x1` / `x2` / `x3` hoặc bỏ qua hoạt ảnh lượt bot khi chơi với máy.

### 🎵 Âm thanh & Ứng dụng di động / PC (PWA)
* **Âm thanh sẵn dùng 0 KB:** Nhạc nền Ngũ Cung Việt Nam và hiệu ứng xúc xắc/tiền/trống tổng hợp qua Web Audio API, đồng thời mở sẵn đường ống tự nạp file `.mp3` / `.glb` / `.webp` tùy chọn trong `public/` (có fallback an toàn, không lỗi 404).
* **Tối ưu Mobile & PWA:** Hỗ trợ thao tác chạm 2 bước tránh bán nhầm trên điện thoại, cài trực tiếp từ trình duyệt thành ứng dụng PC/Mobile độc lập.

---

## 🛠️ Công nghệ sử dụng

* **Frontend:** React, TypeScript, Vite, Tailwind CSS
* **Đồ họa 3D:** Three.js (`GLTFLoader`, `DRACOLoader`), Blender (asset vẽ tay gouache & nén `.glb`)
* **Mạng Online:** PeerJS (WebRTC P2P — mô hình Host authoritative + `STATE_SYNC`)
* **Âm thanh:** Web Audio API + HTMLAudio BGM/Fanfare có tự động hạ âm (ducking)
* **Kiểm thử & Chất lượng:** Vitest (`786/786` unit tests), Oxlint, TypeScript strict

---

## 🚀 Cài đặt & Chạy trên máy (Local)

### Yêu cầu
* **Node.js** `>= 18` (khuyên dùng Node 20 LTS)
* **npm** đi kèm Node.js

### Các bước chạy nhanh

```bash
# 1. Clone dự án
git clone https://github.com/trandaoanhvu04-sudo/co-ty-phu-vn.git
cd co-ty-phu-vn

# 2. Cài đặt thư viện
npm install

# 3. Chạy môi trường phát triển (mở http://localhost:5173)
npm run dev
```

### Các lệnh kiểm tra & đóng gói

```bash
# Chạy toàn bộ 786 unit tests (engine, luật Sinh tồn, Bot AI, Admin actions...)
npx vitest run

# Kiểm tra lint
npm run lint

# Build bản production vào thư mục dist/ (~4.1 MB)
npm run build

# Xem trước bản build production
npm run preview
```

---

## 🌐 Triển khai lên Cloudflare Pages

1. Push repository lên GitHub (nhánh `master`).
2. Vào **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git** và chọn repo `co-ty-phu-vn`.
3. Điền cấu hình build:
   * **Production branch:** `master`
   * **Build command:** `npm run build`
   * **Build output directory:** `dist`
4. Trong mục **Environment variables**, thiết lập mã PIN quản trị riêng của bạn:
   * `VITE_ADMIN_PIN` = `<mã PIN bí mật của bạn>` *(nếu bỏ trống, mặc định là `8888`)*
5. Bấm **Save and Deploy**.

---

## ⚙️ Bảng Quản Trị & Thử nghiệm (Admin Dashboard)

Dự án tích hợp sẵn **Bảng Quản Trị 5 tab** (tách riêng chunk ~22 KB, chỉ tải khi mở) phục vụ kiểm thử nhanh mọi kịch bản và kiểm tra asset:

* **Cách mở:** Nhấn `F9`, `Ctrl + Shift + A`, truy cập kèm `?admin=1`, hoặc chạm nhanh **5 lần** vào tên game / thanh diễn biến.
* **Bảo mật & Công bằng:**
  * Trên `localhost` tự mở khóa; trên bản production yêu cầu nhập `VITE_ADMIN_PIN`.
  * Trong phòng Online, **chỉ Chủ phòng (Host)** mới có quyền thực thi lệnh (mọi lệnh `ADMIN_*` từ Guest bị từ chối ở tầng mạng).
  * Ván đấu có sử dụng lệnh can thiệp từ bảng quản trị sẽ **không được tính vào tỉ lệ thắng** ở màn hình Sảnh chính.
* **5 tab chức năng:**
  1. **Xúc xắc & Đi:** Ép mặt xúc xắc lượt tới, dịch chuyển (Teleport) tới bất kỳ ô nào, chuyển lượt.
  2. **Người chơi:** Chỉnh tiền mặt, ép vào trạng thái Nợ để test bán đất, tặng Giấy Thoát Tù, tống/thả Tù, ép Phá sản.
  3. **Bàn cờ:** Chấm trực tiếp ô trên 3D để đổi chủ, chỉnh cấp nhà `0–3`, Thế chấp, Lễ Hội, Cúp Điện, tặng trọn nhóm màu hoặc dựng kịch bản giữa ván.
  4. **Thẻ & Test UI:** Kích hoạt bất kỳ lá nào trong 32 thẻ Cơ Hội/Khí Vận, điều chỉnh/tạm dừng đồng hồ trận, test nhạc hiệu & SFX.
  5. **Kiểm tra (Inspector):** Theo dõi FPS, Three.js draw calls, PeerJS, checklist trạng thái toàn bộ asset trong `public/`, xuất/nhập State JSON và xóa lịch sử thống kê thử nghiệm.

---

## 🎨 Tùy biến Asset (Ảnh 2D, Mô hình 3D `.glb`, Nhạc nền & Nhạc hiệu)

Game chạy trọn vẹn ngay lập tức mà **không bắt buộc** phải tải thêm asset ngoài. Khi muốn nâng cấp thêm hình ảnh/âm thanh/3D, chỉ cần thả file đúng tên vào thư mục `public/` (chi tiết tên file xem trong `public/ASSETS_README.txt`):

```text
public/
├── avatars/   # 6 ảnh linh vật vẽ tay (.webp) — đã có sẵn bản vẽ tay bằng Blender
├── icons/     # 4 icon thủ công cho nhãn nổi (.webp)
├── cards/     # (Tùy chọn) 7 tranh minh họa vẽ tay cho thẻ Cơ Hội / Khí Vận
├── models/    # Mô hình 3D nén Draco (.glb), ví dụ for-sale-sign.glb, robot.glb...
├── audio/     # (Tùy chọn) bgm-lobby.mp3, bgm-match.mp3, fanfare-start.mp3, fanfare-win.mp3, sfx-*.mp3
└── draco/     # Bộ giải mã Draco chạy offline
```

Dự án đi kèm sẵn 2 script hỗ trợ trong thư mục `scripts/`:
* `scripts/generate-assets.py`: Sinh tranh vẽ tay phong cách màu nước/gouache (hỗ trợ `--only cards`, sử dụng `HF_TOKEN` nếu chạy qua Hugging Face Spaces).
* `scripts/stylize-glb-blender.py`: Trạm Blender tự động giảm lưới (~4.500 mặt), căn chân đế, khử bóng tả thực về chất lì thủ công và nén Draco từ `tmp_assets/raw_glb/` sang `public/models/`.

---

## 📂 Cấu trúc thư mục chính

```text
co-ty-phu-vn/
├── public/                 # Asset tĩnh, PWA manifest, Draco decoder & ASSETS_README.txt
├── scripts/                # Script hỗ trợ sinh & tối ưu asset 2D/3D bằng Python & Blender
├── src/
│   ├── engine/             # Luật chơi thuần (reducer, types, Bot AI, Admin actions, unit tests)
│   ├── scene/              # Dựng sa bàn Three.js, xúc xắc, bóng dự báo, biển gỗ 3D, assetLoader
│   ├── audio/              # Bộ máy Web Audio API + BGM/Fanfare/SFX có fallback
│   ├── hooks/              # Đồng bộ Multiplayer PeerJS, quản lý quyền mở Admin
│   └── components/         # HUD 4 góc, Phòng chờ, Sổ Đỏ, Tủ đồ, Nhãn nổi DOM, AdminDashboard
├── SPEC.md                 # Đặc tả luật chơi & thiết kế hệ thống
└── vite.config.ts
```

---

## 📄 Giấy phép

Dự án phát triển phục vụ mục đích học tập, giải trí cùng bạn bè và thử nghiệm đồ họa 3D trên nền tảng Web.
**Tác giả:** @happyflower21
