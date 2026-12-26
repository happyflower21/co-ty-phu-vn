# SPEC: Cờ Tỷ Phú Việt Nam Online (Saigon–Hanoi Tabletop Edition)

## 1. Tech Stack & Deploy
- Vite + React 19 + TypeScript + Tailwind CSS v4 + Lucide React
- Test: Vitest (bắt buộc PASS 100% cho `src/engine/`)
- Multiplayer: PeerJS (WebRTC P2P, Host-Authoritative) + Google STUN (`stun:stun.l.google.com:19302`)
- Sound: Web Audio API tổng hợp cơ học (mỗi bộ xúc xắc một tiếng riêng, chuông khi đổ đôi, bước nảy gỗ, thu tiền, còi tù, xây nhà "cộp", thắng cuộc, trống hội) + `window.speechSynthesis` hô điểm xúc xắc (`"Sáu!"`, `"Sáu! Đổ đôi!"`) nếu máy có giọng tiếng Việt, không có thì im lặng. Nhạc nền ngũ cung cũng tổng hợp tại chỗ (`src/audio/folkTunes.ts`): đàn tranh 88 BPM ở trang chủ, tủ đồ và phòng chờ; marimba gỗ và mõ 112 BPM trong trận, nhanh hơn một chút khi còn dưới 2 phút hoặc có người đã đủ 2/3 nhóm màu. Có file `bgm-lobby.mp3` / `bgm-match.mp3` thì phát file. `fanfare-start`, `fanfare-win` và 5 file `sfx-*` cũng vậy: nạp sẵn vào `AudioBuffer`, thiếu hoặc hỏng thì dùng tiếng tổng hợp. Nhạc nền nhỏ lại khi kéo rèm và dừng khi ván kết thúc. Nhạc bắt đầu sau lần chạm đầu tiên, mờ ra 0,5s rồi mờ vào 0,5s khi đổi màn; tab bị ẩn thì mọi âm thanh dừng hẳn. Nút loa tắt tất cả.
- Deploy: Static build `npm run build` -> `dist/` trên Cloudflare Pages (không cần backend server, không cần `_redirects`: game chỉ có một trang, mã phòng nằm ở `?room=`). Mọi đường dẫn đều tương đối (`base: './'`).
- PWA: `manifest.webmanifest`, `favicon.svg`, `icon-192.png`, `icon-512.png` và `sw.js` trong `public/`. Service worker chỉ đăng ký ở bản build, chỉ đụng tới file của chính game (PeerJS, máy chủ khác và mọi thứ không phải GET đi thẳng ra mạng), trang luôn lấy bản mới nhất trước, mất mạng vẫn chơi được với máy. Mỗi bản build có bộ nhớ đệm riêng, bản mới lên thì bản cũ tự xóa. Ai để game mở sẵn (nhất là bản cài trên điện thoại) thì lúc quay lại trang chủ game tự tải bản mới, đang trong phòng hay trong ván thì không. `public/_headers` cấm giữ lại trang và `sw.js`, cho giữ `/assets/*` một năm; `public/assets/404.html` để file cũ đã mất báo 404 chứ không trả về trang chủ.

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
- **4 bộ xúc xắc** (của từng người, cả bàn đều thấy và nghe khi người đó tung):
  - `Ngà Cổ Điển`: sứ ngà mờ, chấm mực, mặt 1 chấm đỏ có vòng hoa. Vòng bụi gỗ mịn khi chạm, vệt sáng lướt nhanh qua cạnh khi dừng. Tiếng gỗ.
  - `Gốm Lam Bát Tràng`: men rạn vẽ lam bằng tay. Mỗi mặt chừa một ô trắng góc lượn trên nền cô-ban còn vệt bút, cành lá và hoa trắng quấn liền qua cạnh, chấm là giọt mực lam, mặt 1 hoa sen. Gợn sóng lam ngọc lan dưới đáy, ánh men lướt qua mặt khi dừng. Tiếng gốm thanh.
  - `Gỗ Trắc Sơn Mài`: gỗ trắc đánh bóng, chỉ đồng mảnh, góc bịt đồng, cạnh và chấm khảm xà cừ (ngả rất nhẹ giữa hồng và xanh nhạt theo góc nhìn), mặt 1 hoa mai. Vài đốm vàng khi chạm, tia sáng vàng ấm quét chéo thân và bụi vàng mịn nổi chậm quanh đĩa khi dừng. Tiếng gỗ trầm chắc.
  - `★ Rồng Vàng Hoàng Gia` (huy hiệu "★ Đặc biệt · Full hiệu ứng"): kim loại vàng vân vảy rồng, góc đỏ son, mặt 1 là trống đồng. Vệt kim sa đỏ vàng khi bay, vòng hoa văn trống đồng viền vàng khi chạm, hào quang vàng đỏ ấm quanh đĩa, mặt trống đồng (chim Lạc quanh mặt trời) xoay chậm dưới 2 viên, ánh kim chạy dọc cạnh khi dừng; đổ đôi (nên cả tổng 12) thì tia sáng và bụi vàng bùng lên gọn. Tiếng trống đồng trầm, đổ đôi hoặc tổng từ 10 trở lên có thêm một nhịp trống hội.
  - Chung cho mọi cú tung, trong trận và khi `Tung thử` như nhau: bóng rộng và nhạt khi viên xúc xắc ở cao, gom lại và đậm dần khi rơi; vòng va chạm mảnh dưới đáy ở hai cú nảy đầu; bàn rung rất nhẹ ở cú nảy đầu. Đổ đôi thì có thêm vòng sóng đôi, tiếng chuông và bàn rung thêm 0,12s lúc dừng. Hạt bụi luôn tròn, mềm và mờ dần.
  - Lúc xúc xắc đang lăn (3 bộ trên, bộ Ngà để trơn): hai góc đối nhau của mỗi viên quét ra hai nét cọ khô theo đúng vòng xoay, lăn chậm lại thì nhạt dần, kèm hạt văng theo chiều quay. Gốm: lam cô-ban và trắng men, giọt men rơi xuống. Gỗ: chỉ vàng và xà cừ mảnh. Rồng: vàng lá và đỏ son bản rộng.
  - Lúc xúc xắc xoay chậm trên đĩa trong Tủ đồ (cũng 3 bộ đó): hai nét cọ cùng màu chạy quanh vành đĩa, ánh sáng lướt qua mỗi 4,2s và vài hạt bay lên. Trên bàn cờ thì xúc xắc đã dừng là yên, để không tốn pin và không rối mắt.
  - Hai viên dừng hẳn thì tổng điểm bật lên ngay (0,85 → 1,05 → 1 trong 0,3s), rõ nét ~1,1s rồi mờ đi trong 0,25s; camera đợi đọc xong mới bám quân. Máy đặt "giảm chuyển động" thì chỉ có xúc xắc và tổng điểm.
  - Huy hiệu tổng điểm đẹp dần theo bậc: đĩa giấy dó → đĩa sứ viền lam, họa tiết xoay chậm → bát giác sơn mài chỉ vàng, 4 đinh đồng → ấn trống đồng đỏ son viền đồng kép, tia mặt trời xoay chậm. Chỉ khi hai viên giống nhau mới có thẻ `ĐỔ ĐÔI`. Hai bậc trên có thêm vệt sáng lướt qua chữ số, thẻ `ĐIỂM CAO` khi từ 10 trở lên mà không phải đổ đôi, và đốm vàng bay ra mỗi khi có thẻ; riêng Rồng Vàng đổ 12 thì ghi `12 · CỰC PHẨM`.
- **Bố cục 3 tầng của một ô đất,** để nhà không bao giờ che chữ:
  - Tầng ngoài (sát khung gỗ, khoảng 35% chiều sâu): công trình.
  - Tầng giữa: tên địa danh; quân cờ đứng lệch về phía trong.
  - Dải màu nhóm Monopoly nằm ngang, ngăn tầng giữa với tầng trong.
  - Tầng trong (giáp biển): dải chân ô in **giá mua**, có chủ rồi thì đổi thành **tiền thuê hiện tại** (`150k`, `1.79M`, công ty là `15k/nút`, đang thế chấp hoặc cúp điện là `0`).
- **Màu của từng linh vật** (`TOKEN_INK` trong `src/scene/print.ts`). Trong phòng không ai chọn trùng linh vật, nên mỗi người một màu:

  | Linh vật | `primary` | `tileTint` |
  |---|---|---|
  | Xe Cub Đỏ | `#C9332B` | `#F6D6D3` |
  | Bát Phở | `#2469B3` | `#D4E6F7` |
  | Xích Lô | `#1F8A70` | `#CFEFE6` |
  | Rồng Con Đồng | `#D4941A` | `#F8E9C2` |
  | Robot Nón Lá | `#D96B27` | `#F9DFCC` |
  | Phin Cà Phê | `#633C22` | `#E8D8C8` |

- **Nhận ra chủ đất từ xa bằng 3 lớp:** nền giấy của ô đổi sang `tileTint` với viền `primary` (chưa có chủ là kem `#FFFDF7`); mái ngói, mái hiên, khung cửa và bệ của công trình sơn theo màu chủ; đế quân cờ và thẻ người chơi ở góc cùng màu đó. Không dùng cột cờ. Đủ Monopoly thì cả nhóm ô có thêm viền vàng đồng.
- **Công trình & Quân cờ:**
  - **File tùy chọn** (danh sách và cách xuất: `public/ASSETS_README.txt`): mô hình `public/models/*.glb` (nén Draco được, bộ giải nén ở `public/draco/`) và ảnh linh vật `public/avatars/` được ưu tiên khi có; thiếu hoặc hỏng thì dùng mô hình và SVG thủ công có sẵn. `src/assets/dropIns.ts` biết sẵn file nào có từ lúc build nên không bao giờ hỏi máy chủ file không tồn tại. `src/scene/assetLoader.ts` tải mỗi file một lần, co cho vừa chỗ và không che tên đất, đặt đáy chạm đất, nhuộm vật liệu `OwnerTint` theo màu chủ. Bệ nhà luôn là của game để giữ màu chủ; quân cờ từ file thì đứng thẳng trên bàn, trong một vòng mảnh màu người chơi thay cho đế.
  - 4 trạng thái của ô đất đã có chủ: Cấp 0 hàng rào gỗ thấp + biển chủ đất → Cấp 1 nhà nhỏ mái ngói → Cấp 2 biệt thự 2 tầng có mái hiên → Cấp 3 khách sạn mái cong (riêng `Landmark 81` là tháp thu nhỏ).
  - 6 quân cờ miniature có đế tròn: Robot Nón Lá vỏ đồng, Xe Cub/Dream Đỏ, Bát Phở Gốm Sứ, Phin Cà Phê Sữa Đá, Rồng Con Đồng Cổ, Xích Lô Gỗ.
  - Ô `Thăm Tù / Trong Tù` có 2 vùng: người bị giam đứng trong khung song sắt, người ghé thăm đứng ở lối đi mép ngoài.
  - Chính giữa bàn cờ: Sa bàn bản đồ Việt Nam nổi khối (đủ Hoàng Sa, Trường Sa), 2 chồng thẻ Cơ Hội / Khí Vận kiểu tem in truyền thống, Quỹ Đỗ Xe, chỗ tung 2 viên xúc xắc, và **đồng hồ trận đấu 3D**: bảng phiến xám khung gỗ óc chó viền đồng cổ trên 2 trụ chân, đứng trước ô Đỗ Xe Miễn Phí, nhìn thẳng về camera (đếm ngược, còn dưới 2 phút thì chuyển cam đỏ; chế độ Sinh tồn thì đếm giờ đã chơi kèm nhãn `SINH TỒN`).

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
- **Chế độ `Phá sản tới cùng` (Sinh tồn,** `survivalMode: true` + `matchDurationSec: null`): không giới hạn giờ, gom đủ 3 nhóm màu vẫn chơi tiếp (Monopoly vẫn x2 tiền thuê và mở khóa Cấp 3), chỉ kết thúc bằng `BANKRUPTCY` khi còn đúng 1 người chưa phá sản.
- **Xếp hạng Nhất – Nhì – Ba – Tư** (`getFinalRankings`): người thắng đứng đầu; rồi tới người còn trụ, theo tổng tài sản giảm dần; cuối cùng là người đã phá sản, phá sản càng muộn hạng càng cao (`eliminatedOrder`, kèm `eliminatedAtTurn` của từng người).
- **Luật chuẩn bắt buộc:**
  - Tung đôi đi tiếp; 3 lần đôi liên tiếp vào tù ngay lập tức.
  - Ra tù: tung đôi / nộp 100k / dùng Giấy Thoát Tù / bắt buộc nộp 100k ở lượt thứ 3.
  - Từ chối mua đất -> mở Đấu giá (đồng hồ 10s, reset 10s mỗi lần có người nâng giá, mỗi lần nâng ít nhất 20k). Người thắng luôn nhận đất Cấp 0.
  - **3 cấp công trình** (`level: 0 | 1 | 2 | 3`): Chỉ đất -> Nhà nhỏ -> Biệt thự -> Khách sạn. Mỗi ô xây riêng, không bắt buộc xây đồng đều trong nhóm.
    - Mua đất trống: chọn Cấp 0 (giá đất), Cấp 1 (cộng `c1 × 1.2`) hoặc Cấp 2 (cộng `c1 × 1.2` và `c2 × 1.35`), phụ phí xây sớm làm tròn 10k từng cấp. Không mua thẳng được Cấp 3.
    - Dừng ở đất của mình (chưa thế chấp, chưa hết cấp, đủ tiền mặt): được nâng cấp tại chỗ bằng giá xây gốc hoặc bỏ qua. Chưa đủ nhóm màu chỉ lên tối đa Cấp 2.
    - Bán từng cấp, nhận 50% giá xây gốc của cấp đó (làm tròn 10k, không hoàn phụ phí xây sớm).
  - **Mua lại (Buyout):** dừng ở 1 trong 22 ô đất của đối thủ (chưa thế chấp), trả đủ tiền thuê ngay rồi mà tiền mặt còn đủ, thì được mua lại hoặc bỏ qua. Giá = `round10((giá đất + tổng giá xây gốc hiện có) × 1.5)`, trả cho chủ cũ. Đất sang tên kèm nguyên nhà, Lễ Hội và Cúp Điện. Ô đã lên Cấp 3 thì không ai mua lại được. Ga và công ty không mua lại.
  - **Monopoly (Độc quyền khu):** sở hữu đủ mọi ô của một nhóm màu, kể cả ô đang thế chấp -> tiền thuê cả nhóm x2 ở mọi cấp, mở khóa Cấp 3, và được xây ở mọi ô chưa thế chấp trong nhóm lúc `ROLL` / `END_TURN` từ Sổ Đỏ.
  - Thế chấp nhận 50% giá đất, làm tròn 10k; chuộc lại trả 55%, làm tròn lên 10k (đất thế chấp không thu tiền thuê). Phải bán hết nhà trên ô đó trước khi thế chấp.
  - Giao dịch (Trade): trao đổi tiền + đất + Giấy Thoát Tù giữa 2 người chơi, bên nhận xác nhận real-time. Người giao đất phải bán hết nhà của mình trong nhóm màu đó trước. Bên nhận có thể `Trả giá lại` (`COUNTER_TRADE`), khi đó người đề nghị là người trả lời. Mỗi lượt ra tối đa 5 đề nghị, tính cả các lần trả giá lại. Quyền sở hữu và số dư được kiểm tra lại đúng lúc hai bên đồng ý.
  - Đất đang thế chấp không được giao dịch, phải chuộc lại trước.
  - Phá sản: nếu nợ người chơi -> chuyển toàn bộ đất & tiền cho chủ nợ; nếu nợ ngân hàng -> giải phóng đất về trạng thái chưa sở hữu.
- **Điểm nhấn Việt Nam (từ thẻ Cơ Hội / Khí Vận):**
  - 16 thẻ Cơ Hội + 16 thẻ Khí Vận hài hước đời thường VN, có thêm 2 hiệu ứng đặc biệt: **Lễ Hội** (chọn 1 ô đất của mình x2 tiền thuê trong 3 vòng) và **Cúp Điện** (tạm khóa thu tiền thuê 1 ô đất của đối thủ trong 1 vòng).
- **House Rules (Host chỉnh ở Lobby):**
  - `startingCash`: Tiền khởi điểm `2000` (mặc định) / `3000` / `5000`.
  - `matchDurationSec`: Thời gian trận `900` (mặc định) / `1200` / `1800` giây, hoặc `null` (chỉ đi cùng `survivalMode`).
  - `survivalMode`: `Phá sản tới cùng (∞)`, chọn cùng hàng với `15 phút` / `20 phút` / `30 phút`.
  - `speedMode`: Chia ngẫu nhiên sẵn 2 ô đất cho mỗi người lúc bắt đầu.
  - `freeParkingJackpot`: Tiền thuế/phạt gom vào ô Đỗ Xe Miễn Phí.
  - `doubleGoBonus`: Dừng đúng ô Xuất Phát nhận 600k thay vì 300k.

## 5. Multiplayer Online & UX
- Mã phòng 4 chữ cái in hoa (`cotyphuvn-XXXX`), hỗ trợ vào nhanh qua URL `?room=XXXX`.
- Giao thức bản tin: `JOIN_REQUEST`, `STATE_SYNC`, `CHRONICLE`, `PLAYER_ACTION`, `READY`, `CHAT_MSG`, `EMOTE`, `PING`, `PONG`.
- Reconnect: lưu `playerId` + `roomCode` trong `sessionStorage`; Host lưu snapshot `GameState` trong `localStorage` để F5 vào lại đúng ghế. Trạng thái của từng người: `Online`, `Đang kết nối lại`, `Bot đang chơi thay`, `Mất kết nối`; thẻ của mình có thêm vạch sóng ping.
- **F5 và bản lưu:** snapshot giữ thời gian còn lại của trận, lượt, đấu giá và đề nghị giao dịch. Vào lại là đếm tiếp từ đó, tải lại trang không được thêm giây nào. Chơi với máy thì lúc trang đóng không tính giờ. Lỡ đóng tab thì trang chủ có nút `Tiếp tục ván` (phòng online: trong 24 giờ). Bản lưu cũ không đọc được thì báo rõ.
- **Mất chủ phòng (Host Migration):** khách thấy bảng `Mất kết nối với chủ phòng` đếm ngược 30s, mọi đồng hồ dừng. Chủ phòng quay lại kịp thì đồng bộ lại hết. Không kịp thì khách ngồi đầu tiên theo thứ tự ghế thay thế, mở lại đúng mã phòng với nguyên tiền, đất, lượt đi, lịch sử và đồng hồ; bảng cũng có nút `Khôi phục ván`, `Thử lại`, `Về sảnh`.
  - Chống hai chủ phòng: máy chủ PeerJS chỉ cho một máy giữ một mã phòng; người thay phải gom được quá nửa số khách còn lại (tính cả mình); mỗi lần đổi chủ tăng `term`, chủ cũ quay lại thấy mã đã có người giữ thì vào với tư cách khách.
  - Mỗi người giữ khóa bí mật (`secret`) của riêng mình; các máy khác chỉ có dấu niêm (`seal`, mã băm một chiều) để nhận ra họ.
  - Giới hạn: phòng chỉ có 1 khách thì không có đa số để hỏi, nên khi đứt mạng giữa hai người thì cả hai có thể chơi tiếp riêng cho tới khi chủ cũ liên lạc lại được với máy chủ. Muốn loại hẳn cần một backend giữ quyền chủ phòng.
- Bot AI (3 tính cách: Hổ báo, Cò đất, Chắc cốp) do Host điều khiển tự động để lấp chỗ trống hoặc tiếp quản người bị rớt mạng. Bot biết mua lại đất để chốt nhóm màu của mình, hoặc để phá người sắp đủ 3 nhóm màu.
- **Đồng hồ do Host giữ**, gửi kèm mọi `STATE_SYNC`:
  - `matchElapsedSec`: trận đã chơi được bao lâu; mỗi máy tự tính ra giờ còn lại, hoặc đếm lên ở chế độ Sinh tồn. Hết giờ lúc quân đang đi thì đợi quân đi xong mới tính.
  - `turnRemainingSec`: `ROLL` 15s; `ACTION`, `END_TURN` và `DEBT_RESOLUTION` 20s, tính từ lúc màn hình chiếu xong diễn biến trước đó. Hết giờ thì Host tự tung xúc xắc / bỏ qua mua / kết thúc lượt; nợ và thẻ chờ chọn ô thì xử lý như Bot.
  - `offerRemainingSec`: đề nghị giao dịch có 18s để trả lời, trong lúc đó đồng hồ lượt dừng. Soạn đề nghị thì vẫn tính vào giờ của lượt.
  - Chơi với máy thì các đồng hồ dừng khi tab bị ẩn.
- **Tốc độ bot (chỉ khi chơi với máy):** `x1` / `x2` / `x3` và `Bỏ qua hoạt ảnh lượt bot`, chỉ rút ngắn thời gian nghĩ và phần chiếu của bot. Giờ quyết định của người, đồng hồ trận, xúc xắc và cách bot tính toán giữ nguyên.
- **Trò chuyện và biểu cảm** (phòng online): tin nhắn ngắn, 8 câu nhắn nhanh, 6 biểu cảm hiện 3s trên thẻ người gửi. Gửi quá nhanh thì Host bỏ qua và người gửi được nhắc.
- **Lịch sử** (`chronicle`): mỗi máy tự ghi 100 việc gần nhất và số liệu thống kê, lưu cùng snapshot; người vào sau nhận qua `CHRONICLE`.
- **Diễn biến** (`GameState.news`): mỗi bước đi kèm danh sách việc vừa xảy ra. Host và mọi màn hình chiếu theo cùng một nhịp (`src/network/pace.ts`): xúc xắc lăn xong mới hô điểm, thẻ sự kiện hiện 2,5s rồi mới tới việc kế tiếp.
- **Bảng Quản Trị** (`AdminDashboard`, tải riêng khi mở): mở bằng `Ctrl+Shift+A`, `F9`, `?admin=1` hoặc chạm nhanh 5 lần vào tên game ở trang chủ hay thanh diễn biến trong trận. Bản chạy thật hỏi mã PIN một lần mỗi phiên (`VITE_ADMIN_PIN`, mặc định `8888`). Mã này nằm trong bundle nên chỉ ngăn người tò mò; thứ bảo vệ ván đấu là chỉ Host (hoặc người chơi với máy) sửa được state, mọi `ADMIN_*` từ khách đều bị từ chối. Việc Admin làm hiện trên thanh diễn biến của cả phòng, trừ khi bật `Im lặng`. Ván đã bị chỉnh thì không tính vào thống kê thắng thua của ai (`isTampered`). `FPS` ở tab `Kiểm tra` là số lần `renderer.render(...)` thật sự chạy trong giây vừa qua, không phải tần số quét màn hình.
- **Lưu trên máy** (`localStorage`): hồ sơ (tên, linh vật, bộ xúc xắc), số trận đã chơi và đã thắng, sân đấu, công tắc loa, âm lượng nhạc nền và hiệu ứng, chất lượng đồ họa, camera, tốc độ bot, tắt thông báo chat.

## 6. Màn hình
- **Sảnh chính:** hồ sơ (tên; đã chơi, thắng, tỉ lệ thắng khi đã có trận) và các nút `Tạo phòng mới`, `Vào phòng`, `Chơi với máy`, `Tủ đồ`, `Hướng dẫn chơi`; có bản lưu thì thêm `Tiếp tục ván` ở trên cùng. Trình duyệt cho cài thì có thêm nút nhỏ `Cài App`, cài rồi hoặc đang mở như ứng dụng thì ẩn.
- **Cài đặt** (nút thanh trượt ở trang chủ, phòng chờ và trong trận): `Chất lượng đồ họa`, hai thanh `Nhạc nền (BGM)` và `Hiệu ứng (SFX)`; trong trận có thêm góc nhìn, camera và cảnh nền. Nút loa bên cạnh tắt tiếng ngay.
- **Chất lượng đồ họa** (lưu trên máy, đổi có tác dụng ngay, có cả ở tab `Kiểm tra` của Bảng Quản Trị), mặc định `Cân bằng`:

  | Mức | pixelRatio tối đa | Bản đồ bóng | Cảnh hai bờ | FPS khi có chuyển động | FPS khi đứng yên |
  | --- | --- | --- | --- | --- | --- |
  | `Êm máy` | 1.0 | 512 | Ẩn | 30 | 20, thường là 0 vì không có gì để vẽ lại |
  | `Cân bằng` | 1.5 | 1024 | Có | 60 | 20 |
  | `Đẹp nhất` | 2.0 | 2048 | Có | 60 | 24 |

  Đứng yên là quá 1,5s không có quân, xúc xắc hay camera nào chuyển động. Tab bị ẩn thì ngừng vẽ hẳn, trang chủ và phòng chờ không chạy WebGL. Loại card đồ họa xin trình duyệt cấp chỉ đổi từ bàn cờ kế tiếp.
- **Đổ bóng:** chỉ quân cờ, xúc xắc, nhà trên ô, công trình ở góc, khung bàn và các tòa nhà hàng đầu hai bờ. Bờ sông, đồi, sen, mây, thuyền, cửa sổ và gờ mái thì không.
- **Số tam giác:** ở góc nhìn mặc định đầu trận, `renderer.info.render.triangles` phải dưới 60.000 mỗi khung hình, kể cả khung hình vẽ lại bóng. Độ mịn của mọi hình khối do sai số cho phép của `Kit` quyết định (nửa điểm ảnh ở góc nhìn mặc định), hai bờ thô hơn, Tủ đồ và ảnh nhà cửa mịn hơn. Mặt nào không góc máy quay nào thấy được thì không dựng.
- **Phòng chờ:** biển mã phòng, `Copy link mời`, `Mã QR`; điện thoại xếp người chơi thành thẻ nhỏ 2 cột, `Luật nâng cao` và `Đổi tên, linh vật` gập lại. Nút `Bắt đầu` (chủ phòng) hoặc `Sẵn sàng` (khách) luôn nằm ở mép dưới. Chưa ai sẵn sàng thì chủ phòng vẫn bắt đầu được.
- **Tủ đồ:** 3 tab `Linh vật`, `Xúc xắc`, `Sân đấu`, xem trước bằng mô hình 3D, chọn là lưu ngay. Mỗi bộ xúc xắc ghi rõ chất liệu và hiệu ứng, nút `Tung thử` nằm ngay trong khung xem trước.
- **Khai cuộc:** rèm mở ~0,6s, rồi dải băng `"Trận đấu bắt đầu!"` với thứ tự lượt đi, bấm để bỏ qua.
- **Tâm bàn cờ:** tới lượt mình là nút `Đổ xúc xắc (15s)` hoặc `Kết thúc lượt (20s)`; lượt người khác là thẻ `"[Tên] đang đổ xúc xắc 3"`.
- **Thẻ sự kiện** (Cơ Hội, Khí Vận, Thuế, Vào Tù, Quỹ Đỗ Xe, Monopoly): lật 3D giữa màn hình, tự đóng sau ~2,5s, rồi tiền và huy hiệu trên thẻ góc mới đổi. Lễ Hội và Cúp Điện sau đó chuyển xuống khung dưới để chờ chọn ô.
- **Người khác mua đất:** dải băng `Đã mua [Tên ô]` lướt qua ~1,2s.
- **Popup Mua / Nâng cấp / Mua lại:** hình công trình đổi theo cấp đang chọn, đếm ngược 20s, `Đang có` và `Còn lại sau khi mua`. Mỗi cấp ghi tổng tiền, phí xây sớm, tiền thuê và số lần thu để hoàn vốn. Bảng còn báo các ô thiếu để trọn nhóm màu, và cảnh báo khi tiền còn lại không đủ trả ô đắt nhất mà lượt tới có thể dừng. Thiếu tiền thì nút mua đổi thành `Bán nhà / Thế chấp`. Thu gọn được để xem bàn cờ hoặc thế chấp thêm đất.
- **Hợp đồng đổi đất:** nút `Giao dịch` trong lượt mình mở hai cột `Bạn đưa ra` / `Bạn muốn nhận` (tiền, đất, Giấy Thoát Tù, tổng giá trị). Các ô đang bàn sáng lên trên bàn cờ. Có cảnh báo khi đối thủ sẽ trọn nhóm màu hoặc thắng ngay. Bên nhận có `Đồng ý`, `Trả giá lại`, `Từ chối`; bên gửi có `Hủy đề nghị`. Ký xong thì con dấu đỏ đóng xuống ~2,2s rồi mới tới thẻ Monopoly.
- **Bóng dự báo:** xúc xắc nằm yên (hoặc đọc xong thẻ) thì ô sắp tới hiện bóng mờ của quân đang đi, vòng xoay và thẻ ghim `"+8 · Hội An"`, các ô ở giữa có dấu chỉ đường tắt dần khi quân đi qua; 0,25s sau quân mới nhảy. Đường vào tù thì mọi thứ màu đỏ. Ô thuế, Vào Tù và đất đối thủ thu từ 150k trở lên thì thẻ ghim thành con dấu đỏ son `"Hội An · -460k"`. Quân tới nơi thì bóng tan trong 0,2s.
- **Chọn ô trên bàn:** khi thiếu nợ, khi bấm `Bán nhà / Thế chấp` trong lượt mình, hay khi chọn nơi mở Lễ Hội / Cúp Điện, cả bàn tối đi và chỉ những ô chọn được còn sáng. Ô bán hoặc thế chấp được có biển gỗ nhỏ ở góc và **bảng giá** phía trên (`BÁN NHÀ +330k`, `THẾ CHẤP +100k`): bấm thẳng vào là làm luôn, bấm đúp cũng chỉ tính một lần. Trên điện thoại bảng giá thu gọn còn icon và số tiền, chạm lần đầu để phóng to, chạm lần nữa mới bán. Lời nhắc và nút `Xong` nằm dưới đáy, không che bảng giá nào. Bán hay thế chấp xong thì nhà (hoặc ô) bay lên tan đi cùng số tiền.
- **Chữ nổi trên bàn** (bảng giá, thẻ ghim, điểm xúc xắc, tiền bay) là DOM do `BoardCalloutOverlay` vẽ; cảnh 3D ghi thẳng vị trí vào `style` mỗi khung hình, React chỉ chạy khi có nhãn mới hoặc bớt nhãn. Các bảng giá tự né nhau, tổng điểm nhích lên trên thẻ ghim, hết chỗ thì sang bên cạnh.
- **Trên đỉnh:** diễn biến mới nhất, bấm vào để mở `Lịch sử trận đấu` (lọc theo người và loại); ván đã bị Admin chỉnh thì có nhãn `Ván có Admin can thiệp`; màn hình nhỏ có thêm đồng hồ trận, còn màn hình lớn xem đồng hồ 3D trên bàn cờ.
- **4 thẻ góc:** giấy kem viền đồng trên lớp màu của linh vật.
  - Trái: linh vật trong khung vòm, vương miện cho người đang dẫn đầu, chấm Online/Offline, song sắt khi ở tù, dấu `Hạng X · Phá sản` khi bị loại (cả thẻ phai màu).
  - Phải: tên (nhãn `Bạn`, hoặc tính cách của máy: `Liều` / `Buôn` / `Kỹ`), tiền mặt đếm mượt kèm số bay `+300k` / `-150k`, 3 ô con dấu nhóm màu (2/3 thì nhấp nháy viền vàng; chế độ Sinh tồn là các chấm màu đã gom), số đất và số công trình.
  - Hàng huy hiệu, rê chuột hoặc chạm để đọc giải thích: thiếu tiền trả nợ, mất kết nối, `Tù 1/3`, chuỗi đổ đôi `×1` / `×2`, Giấy Thoát Tù (`×2`), Lễ Hội, Cúp Điện. Huy hiệu mới nảy nhẹ vào chỗ. Quá nhiều cùng lúc thì bớt số `×2`, còn chật nữa thì xếp chồng nhau, không tràn khỏi thẻ.
  - Tới lượt: thẻ nhô lên, nhãn `Tới lượt` và thanh đếm giờ dọc mép dưới.
- **Kết quả:** bảng Hạng 1 / 2 / 3 / 4 với huy chương vàng, bạc, đồng, trạng thái (`Người chiến thắng` / `Trụ tới hết ván` / `Phá sản ở lượt X`), số nhóm màu và tổng tài sản, danh hiệu (`Trùm bất động sản`, `Vua thu tiền thuê`, `Thánh đổ đôi`, `Khách quen nhà tù`, `Đại gia xây dựng`, `Vua đấu giá`). `Thống kê trận` mở ra số liệu từng người. `Chơi lại` đưa cả nhóm về phòng chờ cũ để đổi luật rồi bắt đầu ván mới.
- **Điện thoại dọc, màn hình thấp:** các bảng hỏi và thẻ ô đất bung ra từ mép dưới, tạm phủ 2 thẻ dưới; không gì được che mất chữ hay nút của chúng. Bảng nào cao hơn màn hình thì cuộn bên trong.
- **Tai thỏ và thanh vuốt:** bàn cờ phủ kín màn hình, mọi thứ bấm được nằm trong `safe-area-inset` (`safe-inset`, `safe-page`, `below-bar` trong `index.css`). Ở cạnh trái có nút đổi nhanh `2D` / `3D` và nút đưa bàn cờ về giữa. Một ngón xoay bàn (ở 2D là kéo bàn), hai ngón phóng to, chạm hai lần không làm trang bị zoom.