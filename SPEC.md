# SPEC: Cờ Tỷ Phú Việt Nam Online (Saigon–Hanoi Tabletop Edition)

## 1. Tech Stack & Deploy
- Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide React
- Test: Vitest (bắt buộc PASS 100% cho `src/engine/`)
- Multiplayer: PeerJS (WebRTC P2P, Host-Authoritative) + Google STUN (`stun:stun.l.google.com:19302`)
- Sound: Web Audio API tổng hợp cơ học (xúc xắc, bước nảy gỗ, thu tiền, còi tù, xây nhà "cộp", thắng cuộc) + `window.speechSynthesis` hô điểm xúc xắc (`"Sáu!"`, `"Sáu! Đổ đôi!"`) nếu máy có giọng tiếng Việt, không có thì im lặng. Nút loa tắt cả hai.
- Deploy: Static build `npm run build` -> `dist/` trên Cloudflare Pages (không cần backend server)

## 2. Phong cách Đồ họa & Mỹ thuật (Craft & Tabletop — Không mùi AI)
- **Chủ đề:** Sài Gòn – Hà Nội ban ngày tươi sáng, ấm áp (như mô hình sa bàn thủ công đặt trên bàn gỗ).
- **Bảng màu cốt lõi:**
  - Nền không gian ngoài bàn: Xanh ngọc nước sông dịu / gỗ sáng ấm (`#EAF4F1` đến `#CFE8E5` với gợn nước nhẹ).
  - Khung bàn cờ: Gỗ sồi/gỗ gụ vân mờ (`#8B5A2B` / `#6E4320`), viền đồng cổ (`#C89B54`).
  - Mặt ô đất: Giấy mỹ thuật kem sáng (`#FBF7EE`), viền in sắc nét (`#D6C7AE`), chữ tiếng Việt không chân đậm nét (`Be Vietnam Pro` hoặc `Plus Jakarta Sans`).
  - 8 nhóm màu đất: Tông màu in offset ấm, độ bão hòa vừa phải (không chói neon).
- **Góc nhìn bàn cờ:** Sa bàn 3D thật bằng Three.js (WebGL), camera nghiêng nhẹ, xoay và phóng to được + chế độ chuyển nhanh sang góc nhìn thẳng 2D từ trên xuống cho màn hình điện thoại nhỏ.
- **Camera bám quân:** Ở góc Kim Cương 3D, khi quân bắt đầu nhảy thì camera phóng gần và bám theo tới khi người đi xử lý xong ô vừa dừng, rồi lượn về toàn cảnh. Người xem tự xoay hay lăn chuột giữa chừng thì camera nhường, buông tay khoảng 1,2s mới lượn về. Có công tắc tắt/bật. Máy đặt "giảm chuyển động" thì camera đứng yên.
- **4 sân đấu** (đổi mặt bàn và khung viền, chỉ hiện trên máy mình): Gỗ Sồi Cổ Điển (mặc định), Gạch Bông Sài Gòn, Gốm Lam Bát Tràng, Thổ Cẩm Tây Bắc.
- **4 bộ xúc xắc** (của từng người, cả bàn đều thấy khi người đó tung): Kem Cổ Điển, Đỏ Son, Lam Gốm, Gỗ Đậm.
- **Công trình & Quân cờ:**
  - Kiến trúc `src/assets/manifest.ts`: Ưu tiên tải PNG tách nền từ `public/assets/` nếu có, tự động fallback sang minh họa SVG thủ công có đổ bóng chạm đất (contact shadow).
  - 4 trạng thái của ô đất đã có chủ: Cấp 0 hàng rào gỗ thấp + biển chủ đất → Cấp 1 nhà nhỏ mái ngói đỏ tường vàng → Cấp 2 biệt thự 2 tầng có mái hiên, cửa chớp xanh → Cấp 3 khách sạn mái cong (riêng `Landmark 81` là tháp thu nhỏ).
  - Nhận ra chủ đất bằng dải viền và đế công trình mang màu người chơi, không dùng cột cờ. Đủ Monopoly thì cả nhóm ô có thêm viền vàng đồng.
  - 6 quân cờ miniature có đế tròn: Robot Nón Lá vỏ đồng, Xe Cub/Dream Đỏ, Bát Phở Gốm Sứ, Phin Cà Phê Sữa Đá, Rồng Con Đồng Cổ, Xích Lô Gỗ.
  - Chính giữa bàn cờ: Sa bàn bản đồ Việt Nam nổi khối (đủ Hoàng Sa, Trường Sa), 2 chồng thẻ Cơ Hội / Khí Vận kiểu tem in truyền thống, Quỹ Đỗ Xe, và khay tung 2 viên xúc xắc 3D nhựa đặc đục.

## 3. Bản đồ 40 ô Việt Nam (Đơn vị: nghìn đồng — hiển thị 60k, 550k, 2M)
- Tiền khởi điểm: 2M (`2000`), chủ phòng đổi được thành 3M hoặc 5M. Qua ô Xuất Phát: +300k (`300`).
- **4 ô góc:**
  - 0: Xuất Phát | 10: Thăm Tù / Trong Tù | 20: Đỗ Xe Miễn Phí (Quỹ Thưởng) | 30: Vào Tù
- **22 ô đất (8 nhóm màu tăng dần).** Giá xây gốc theo Cấp 1 / 2 / 3; tiền thuê theo Cấp 0 / 1 / 2 / 3, chưa tính x2 của Monopoly. Ô đắt nhất nhóm thu nhỉnh hơn khoảng 12%, làm tròn 10k:

  | Nhóm | Ô (giá đất) | Giá xây gốc | Tiền thuê | Tiền thuê ô đắt nhất |
  |---|---|---|---|---|
  | 1. Nâu | Lào Cai (60k), Hà Giang (80k) | 40 / 60 / 100 | 15 / 50 / 120 / 240 | 20 / 60 / 130 / 270 |
  | 2. Xanh nhạt | Ninh Bình (100k), Hạ Long (100k), Hải Phòng (120k) | 60 / 90 / 140 | 25 / 80 / 180 / 340 | 30 / 90 / 200 / 380 |
  | 3. Hồng | Huế (140k), Hội An (140k), Đà Nẵng (160k) | 80 / 120 / 190 | 35 / 110 / 250 / 460 | 40 / 120 / 280 / 520 |
  | 4. Cam | Quy Nhơn (180k), Nha Trang (180k), Đà Lạt (200k) | 110 / 160 / 240 | 45 / 150 / 330 / 600 | 50 / 170 / 370 / 670 |
  | 5. Đỏ | Cần Thơ (220k), Vũng Tàu (220k), Phú Quốc (250k) | 140 / 200 / 300 | 60 / 200 / 420 / 760 | 70 / 220 / 470 / 850 |
  | 6. Vàng | Thủ Đức (270k), Thảo Điền (270k), Cầu Giấy (300k) | 170 / 250 / 380 | 75 / 250 / 540 / 950 | 80 / 280 / 600 / 1060 |
  | 7. Xanh lá | Tây Hồ (340k), Phố đi bộ Nguyễn Huệ (340k), Chợ Bến Thành (380k) | 220 / 320 / 480 | 95 / 320 / 680 / 1200 | 110 / 360 / 760 / 1340 |
  | 8. Xanh đậm | Hồ Hoàn Kiếm (450k), Landmark 81 (550k) | 280 / 420 / 650 | 130 / 420 / 900 / 1600 | 150 / 470 / 1010 / 1790 |

- **4 ô Bến/Ga (200k):** Ga Hà Nội (5), Sân bay Nội Bài (15), Ga Sài Gòn (25), Sân bay Tân Sơn Nhất (35). Tiền thuê theo số ga sở hữu: 50 / 100 / 200 / 400.
- **2 ô Công ty (180k):** Điện lực EVN (12), Cấp nước & Viễn thông (28). Tiền thuê: 15 × xúc xắc (1 công ty), 35 × xúc xắc (cả 2 công ty).
- **8 ô sự kiện & thuế:** 3 Cơ Hội (7, 22, 36), 3 Khí Vận (2, 17, 33), Thuế Thu Nhập 200k (4), Thuế Xa Xỉ 150k (38).
- **Thẻ:** thưởng/phạt 50k – 300k, thu hoặc trả mỗi người chơi 50k, sửa nhà 30k mỗi căn nhà (Cấp 1 hoặc 2), 100k mỗi khách sạn.

## 4. Luật chơi, State Machine & House Rules
- Chỉ có chế độ Tự do 2–4 người, mỗi người một phe (không chơi đấu đội 2v2).
- **Phases:** `LOBBY` -> `ROLL` -> `MOVING` -> `ACTION` -> `AUCTION` -> `DEBT_RESOLUTION` -> `END_TURN` -> `GAME_OVER`. Ở `ACTION`, `choice` cho biết đang chờ chọn gì: `BUY`, `UPGRADE`, `BUYOUT`, `FESTIVAL` hoặc `BLACKOUT`.
- **3 cách thắng** (`endReason`):
  - `TRIPLE_MONOPOLY`: ngay khi một người sở hữu trọn 3 nhóm màu mà không ô nào trong đó đang thế chấp.
  - `BANKRUPTCY`: mọi đối thủ đã phá sản.
  - `TIME_UP`: đồng hồ trận về 0, Host gọi `END_BY_TIMEOUT`, ai nhiều tổng tài sản nhất thì thắng (bằng nhau thì ai nhiều tiền mặt hơn). Tổng tài sản = tiền mặt + giá đất (đất đang thế chấp tính một nửa) + giá xây gốc, trừ nợ mình đang thiếu, cộng nợ người khác thiếu mình.
- **Luật chuẩn bắt buộc:**
  - Tung đôi đi tiếp; 3 lần đôi liên tiếp vào tù ngay lập tức.
  - Ra tù: tung đôi / nộp 100k / dùng thẻ Miễn Tù / bắt buộc nộp 100k ở lượt thứ 3.
  - Từ chối mua đất -> mở Đấu giá (đồng hồ 10s, reset 10s mỗi lần có người nâng giá, mỗi lần nâng ít nhất 20k). Người thắng luôn nhận đất Cấp 0.
  - **3 cấp công trình** (`level: 0 | 1 | 2 | 3`): Chỉ đất -> Nhà nhỏ -> Biệt thự -> Khách sạn. Mỗi ô xây riêng, không bắt buộc xây đồng đều trong nhóm.
    - Mua đất trống: chọn Cấp 0 (giá đất), Cấp 1 (cộng `c1 × 1.2`) hoặc Cấp 2 (cộng `c1 × 1.2` và `c2 × 1.35`), phụ phí xây sớm làm tròn 10k từng cấp. Không mua thẳng được Cấp 3.
    - Dừng ở đất của mình (chưa thế chấp, chưa hết cấp, đủ tiền mặt): được nâng cấp tại chỗ bằng giá xây gốc hoặc bỏ qua. Chưa đủ nhóm màu chỉ lên tối đa Cấp 2.
    - Bán từng cấp, nhận 50% giá xây gốc của cấp đó (làm tròn 10k, không hoàn phụ phí xây sớm).
  - **Mua lại (Buyout):** dừng ở 1 trong 22 ô đất của đối thủ (chưa thế chấp), trả đủ tiền thuê ngay rồi mà tiền mặt còn đủ, thì được mua lại hoặc bỏ qua. Giá = `round10((giá đất + tổng giá xây gốc hiện có) × 1.5)`, trả cho chủ cũ. Đất sang tên kèm nguyên nhà, Lễ Hội và Cúp Điện. Ô đã lên Cấp 3 thì không ai mua lại được. Ga và công ty không mua lại.
  - **Monopoly (Độc quyền khu):** sở hữu đủ mọi ô của một nhóm màu, kể cả ô đang thế chấp -> tiền thuê cả nhóm x2 ở mọi cấp, mở khóa Cấp 3, và được xây ở mọi ô chưa thế chấp trong nhóm lúc `ROLL` / `END_TURN` từ Sổ Đỏ.
  - Thế chấp nhận 50% giá đất, chuộc lại trả 55%, làm tròn 10k (đất thế chấp không thu tiền thuê). Phải bán hết nhà trên ô đó trước khi thế chấp.
  - Giao dịch (Trade): trao đổi tiền + đất + thẻ Miễn Tù giữa 2 người chơi, bên nhận xác nhận real-time. Người giao đất phải bán hết nhà của mình trong nhóm màu đó trước.
  - Đất đang thế chấp không được giao dịch, phải chuộc lại trước.
  - Phá sản: nếu nợ người chơi -> chuyển toàn bộ đất & tiền cho chủ nợ; nếu nợ ngân hàng -> giải phóng đất về trạng thái chưa sở hữu.
- **Điểm nhấn Việt Nam (từ thẻ Cơ Hội / Khí Vận):**
  - 16 thẻ Cơ Hội + 16 thẻ Khí Vận hài hước đời thường VN, có thêm 2 hiệu ứng đặc biệt: **Lễ Hội** (chọn 1 ô đất của mình x2 tiền thuê trong 3 vòng) và **Cúp Điện** (tạm khóa thu tiền thuê 1 ô đất của đối thủ trong 1 vòng).
- **House Rules (Host chỉnh ở Lobby):**
  - `startingCash`: Tiền khởi điểm `2000` (mặc định) / `3000` / `5000`.
  - `matchDurationSec`: Thời gian trận `900` (mặc định) / `1200` / `1800` giây.
  - `speedMode`: Chia ngẫu nhiên sẵn 2 ô đất cho mỗi người lúc bắt đầu.
  - `freeParkingJackpot`: Tiền thuế/phạt gom vào ô Đỗ Xe Miễn Phí.
  - `doubleGoBonus`: Dừng đúng ô Xuất Phát nhận 600k thay vì 300k.

## 5. Multiplayer Online & UX
- Mã phòng 4 chữ cái in hoa (`cotyphuvn-XXXX`), hỗ trợ vào nhanh qua URL `?room=XXXX`.
- Giao thức bản tin: `JOIN_REQUEST`, `STATE_SYNC`, `PLAYER_ACTION`, `CHAT_MSG`, `EMOTE`, `PING`, `PONG`.
- Reconnect: lưu `playerId` + `roomCode` trong `sessionStorage`; Host lưu snapshot `GameState` trong `localStorage` để F5 vào lại đúng ghế, hiện chấm trạng thái Online/Offline.
- Bot AI (3 tính cách: Hổ báo, Cò đất, Chắc cốp) do Host điều khiển tự động để lấp chỗ trống hoặc tiếp quản người bị rớt mạng. Bot biết mua lại đất để chốt nhóm màu của mình, hoặc để phá người sắp đủ 3 nhóm màu.
- **Đồng hồ do Host giữ**, gửi kèm mọi `STATE_SYNC`:
  - `matchRemainingSec`: thời gian còn lại của trận. Hết giờ lúc quân đang đi thì đợi quân đi xong mới tính.
  - `turnRemainingSec`: `ROLL` 15s; `ACTION`, `END_TURN` và `DEBT_RESOLUTION` 20s, tính từ lúc màn hình chiếu xong diễn biến trước đó. Hết giờ thì Host tự tung xúc xắc / bỏ qua mua / kết thúc lượt; nợ và thẻ chờ chọn ô thì xử lý như Bot.
  - Chơi với máy thì các đồng hồ dừng khi tab bị ẩn.
- **Diễn biến** (`GameState.news`): mỗi bước đi kèm danh sách việc vừa xảy ra. Host và mọi màn hình chiếu theo cùng một nhịp (`src/network/pace.ts`): xúc xắc lăn xong mới hô điểm, thẻ sự kiện hiện 2,5s rồi mới tới việc kế tiếp.
- **Lưu trên máy** (`localStorage`): hồ sơ (tên, linh vật, bộ xúc xắc), số trận đã chơi và đã thắng, sân đấu, công tắc loa và camera.

## 6. Màn hình
- **Sảnh chính:** hồ sơ (tên, đã chơi, thắng, tỉ lệ thắng) và 4 nút `Tạo phòng mới`, `Vào phòng bằng mã`, `Chơi với máy`, `Tủ đồ`.
- **Tủ đồ:** 3 tab `Linh vật`, `Xúc xắc`, `Sân đấu`, xem trước bằng mô hình 3D, chọn là lưu ngay.
- **Khai cuộc:** rèm mở ~0,6s, rồi dải băng `"Trận đấu bắt đầu!"` với thứ tự lượt đi, bấm để bỏ qua.
- **Tâm bàn cờ:** tới lượt mình là nút `Đổ xúc xắc (15s)` hoặc `Kết thúc lượt (20s)`; lượt người khác là thẻ `"[Tên] đang đổ xúc xắc 3"`.
- **Thẻ sự kiện** (Cơ Hội, Khí Vận, Thuế, Vào Tù, Quỹ Đỗ Xe, Monopoly): lật 3D giữa màn hình, tự đóng sau ~2,5s. Lễ Hội và Cúp Điện sau đó chuyển xuống khung dưới để chờ chọn ô.
- **Người khác mua đất:** dải băng `Đã mua [Tên ô]` lướt qua ~1,2s.
- **Popup Mua / Nâng cấp / Mua lại:** hình công trình đổi theo cấp đang chọn, đếm ngược 20s, `Đang có` và `Còn lại sau khi mua`. Thu gọn được để xem bàn cờ hoặc thế chấp thêm đất.
- **Trên đỉnh:** đồng hồ trận và diễn biến mới nhất. **4 thẻ góc:** tiền đếm mượt kèm số bay `+30k` / `-90k`, tiến độ `X/3 nhóm màu`.