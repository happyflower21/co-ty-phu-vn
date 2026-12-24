# SPEC: Cờ Tỷ Phú Việt Nam Online (Saigon–Hanoi Tabletop Edition)

## 1. Tech Stack & Deploy
- Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide React
- Test: Vitest (bắt buộc PASS 100% cho `src/engine/`)
- Multiplayer: PeerJS (WebRTC P2P, Host-Authoritative) + Google STUN (`stun:stun.l.google.com:19302`)
- Sound: Web Audio API tổng hợp cơ học (xúc xắc, bước nảy gỗ, thu tiền, còi tù, xây nhà "cộp", thắng cuộc)
- Deploy: Static build `npm run build` -> `dist/` trên Cloudflare Pages (không cần backend server)

## 2. Phong cách Đồ họa & Mỹ thuật (Craft & Tabletop — Không mùi AI)
- **Chủ đề:** Sài Gòn – Hà Nội ban ngày tươi sáng, ấm áp (như mô hình sa bàn thủ công đặt trên bàn gỗ).
- **Bảng màu cốt lõi:**
  - Nền không gian ngoài bàn: Xanh ngọc nước sông dịu / gỗ sáng ấm (`#EAF4F1` đến `#CFE8E5` với gợn nước nhẹ).
  - Khung bàn cờ: Gỗ sồi/gỗ gụ vân mờ (`#8B5A2B` / `#6E4320`), viền đồng cổ (`#C89B54`).
  - Mặt ô đất: Giấy mỹ thuật kem sáng (`#FBF7EE`), viền in sắc nét (`#D6C7AE`), chữ tiếng Việt không chân đậm nét (`Be Vietnam Pro` hoặc `Plus Jakarta Sans`).
  - 8 nhóm màu đất: Tông màu in offset ấm, độ bão hòa vừa phải (không chói neon).
- **Góc nhìn bàn cờ:** Isometric 2.5D nghiêng nhẹ (CSS 3D perspective + chế độ chuyển nhanh sang góc nhìn thẳng 2D cho màn hình điện thoại nhỏ).
- **Công trình & Quân cờ:**
  - Kiến trúc `src/assets/manifest.ts`: Ưu tiên tải PNG tách nền từ `public/assets/` nếu có, tự động fallback sang minh họa SVG thủ công có đổ bóng chạm đất (contact shadow).
  - 5 cấp công trình: Nhà mái ngói tường vàng → Nhà phố 2 tầng → Biệt thự sân vườn → Lầu mái cong → Tháp biểu tượng (Landmark).
  - 6 quân cờ miniature có đế tròn: Robot Nón Lá vỏ đồng, Xe Cub/Dream Đỏ, Bát Phở Gốm Sứ, Phin Cà Phê Sữa Đá, Rồng Con Đồng Cổ, Xích Lô Gỗ.
  - Chính giữa bàn cờ: Sa bàn bản đồ Việt Nam nổi khối (đủ Hoàng Sa, Trường Sa), 2 chồng thẻ Cơ Hội / Khí Vận kiểu tem in truyền thống, Quỹ Đỗ Xe, và khay tung 2 viên xúc xắc 3D nhựa đặc đục.

## 3. Bản đồ 40 ô Việt Nam (Đơn vị: nghìn đồng — hiển thị 600k, 1.5M, 2M)
- Tiền khởi điểm: 15M (`15000`). Qua ô Xuất Phát: +2M (`2000`).
- **4 ô góc:**
  - 0: Xuất Phát | 10: Thăm Tù / Trong Tù | 20: Đỗ Xe Miễn Phí (Quỹ Thưởng) | 30: Vào Tù
- **22 ô đất (8 nhóm màu tăng dần):**
  1. Nâu (2): Lào Cai (600k), Hà Giang (600k)
  2. Xanh nhạt (3): Ninh Bình (1M), Hạ Long (1M), Hải Phòng (1.2M)
  3. Hồng (3): Huế (1.4M), Hội An (1.4M), Đà Nẵng (1.6M)
  4. Cam (3): Quy Nhơn (1.8M), Nha Trang (1.8M), Đà Lạt (2M)
  5. Đỏ (3): Cần Thơ (2.2M), Vũng Tàu (2.2M), Phú Quốc (2.4M)
  6. Vàng (3): Thủ Đức (2.6M), Thảo Điền (2.6M), Cầu Giấy (2.8M)
  7. Xanh lá (3): Tây Hồ (3M), Phố đi bộ Nguyễn Huệ (3M), Chợ Bến Thành (3.2M)
  8. Xanh đậm (2): Hồ Hoàn Kiếm (3.5M), Landmark 81 (4M)
- **4 ô Bến/Ga (2M):** Ga Hà Nội (5), Sân bay Nội Bài (15), Ga Sài Gòn (25), Sân bay Tân Sơn Nhất (35).
- **2 ô Công ty (1.5M):** Điện lực EVN (12), Cấp nước & Viễn thông (28).
- **8 ô sự kiện & thuế:** 3 Cơ Hội (7, 22, 36), 3 Khí Vận (2, 17, 33), Thuế Thu Nhập 2M (4), Thuế Xa Xỉ 1M (38).

## 4. Luật chơi, State Machine & House Rules
- **Phases:** `LOBBY` -> `ROLL` -> `MOVING` -> `ACTION` -> `AUCTION` -> `DEBT_RESOLUTION` -> `END_TURN` -> `GAME_OVER`.
- **Luật chuẩn bắt buộc:**
  - Tung đôi đi tiếp; 3 lần đôi liên tiếp vào tù ngay lập tức.
  - Ra tù: tung đôi / nộp 500k / dùng thẻ Miễn Tù / bắt buộc nộp 500k ở lượt thứ 3.
  - Từ chối mua đất -> mở Đấu giá (đồng hồ 10s, reset 10s mỗi lần có người nâng giá).
  - Xây nhà đồng đều trong cùng bộ màu (tối đa 4 nhà -> 1 khách sạn); bán nhà nhận 50%; thế chấp nhận 50%, chuộc lại trả 55% (đất thế chấp không thu tiền thuê).
  - Giao dịch (Trade): trao đổi tiền + đất (chưa có nhà) + thẻ Miễn Tù giữa 2 người chơi, bên nhận xác nhận real-time.
  - Đất đang thế chấp không được giao dịch, phải chuộc lại trước.
  - Phá sản: nếu nợ người chơi -> chuyển toàn bộ đất & tiền cho chủ nợ; nếu nợ ngân hàng -> giải phóng đất về trạng thái chưa sở hữu.
- **Điểm nhấn Việt Nam (từ thẻ Cơ Hội / Khí Vận):**
  - 16 thẻ Cơ Hội + 16 thẻ Khí Vận hài hước đời thường VN, có thêm 2 hiệu ứng đặc biệt: **Lễ Hội** (chọn 1 ô đất của mình x2 tiền thuê trong 3 vòng) và **Cúp Điện** (tạm khóa thu tiền thuê 1 ô đất của đối thủ trong 1 vòng).
- **House Rules (Host bật/tắt ở Lobby):**
  - `speedMode`: Chia ngẫu nhiên sẵn 2 ô đất cho mỗi người lúc bắt đầu.
  - `freeParkingJackpot`: Tiền thuế/phạt gom vào ô Đỗ Xe Miễn Phí.
  - `doubleGoBonus`: Dừng đúng ô Xuất Phát nhận 4M thay vì 2M.

## 5. Multiplayer Online & UX
- Mã phòng 4 chữ cái in hoa (`cotyphuvn-XXXX`), hỗ trợ vào nhanh qua URL `?room=XXXX`.
- Giao thức bản tin: `JOIN_REQUEST`, `STATE_SYNC`, `PLAYER_ACTION`, `CHAT_MSG`, `EMOTE`, `PING`, `PONG`.
- Reconnect: lưu `playerId` + `roomCode` trong `sessionStorage`; Host lưu snapshot `GameState` trong `localStorage` để F5 vào lại đúng ghế, hiện chấm trạng thái Online/Offline.
- Bot AI (3 tính cách: Hổ báo, Cò đất, Chắc cốp) do Host điều khiển tự động để lấp chỗ trống hoặc tiếp quản người bị rớt mạng.