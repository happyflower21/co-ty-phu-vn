# Kiểm thử Cờ Tỷ Phú Việt Nam

Chạy `npm run qa` từ thư mục dự án trên Windows với Node, Chrome, Codex CLI và Claude Code đã đăng nhập. Sau khi lấy dự án mới, dùng `npm ci` để cài thư viện. Hai CLI dùng hạn mức tài khoản và nhận thông tin dự án. Dùng `npm run qa -- --check` để chỉ chạy test, build và chơi với máy tại địa chỉ loopback.

Mỗi lần chạy tạo thư mục logs/qa-<thời điểm>. Thư mục 0 là bản đầu. Sau mỗi bản sửa, thư mục mang số vòng chứa kết quả Vitest, Vite, ảnh JPEG và play.log. Ảnh di động dùng viewport Chrome 390 × 844. Lượt đi ngẫu nhiên nên không phải lần nào cũng có đề nghị mua đất. Tên ảnh mô tả thời điểm dự kiến, xem play.log để biết diễn biến thực tế.

Codex xem ảnh và nhật ký, Claude phản biện và đề xuất thay thế văn bản trong mã TypeScript, Codex duyệt lần nữa trước khi áp dụng. Dừng khi PASS hoặc sau 5 vòng. Lệnh dừng khi kiểm thử hay CLI lỗi, thay đổi không khớp hoặc file đích đã có chỉnh sửa. Hãy xem git diff và nhật ký khi đó. Không tự hoàn tác, commit, push hay deploy. Sau khi hoàn tất hoặc gặp lỗi, lệnh đầy đủ dùng kết nối Gmail của Codex CLI để gửi báo cáo tối đa 5 dòng đến địa chỉ trong `git config --global user.email`. Lệnh có --check không gọi hai AI và không gửi thư. Cần đăng nhập đúng tài khoản có Gmail. Mỗi lần chạy tạo email.txt và gmail.jsonl. Chỉ gmail.json có mã thư và nhãn SENT mới xác nhận gửi thành công. Nếu thiếu xác nhận, kiểm tra thư đã gửi trước khi chạy lại để tránh trùng. Nhật ký bị Git bỏ qua, giữ trên máy và kiểm tra trước khi chia sẻ.

Các lần chơi ngắn không đo được tỉ lệ thắng hay chất lượng âm thanh nghe thực tế. Đối với thay đổi luật hoặc kinh tế cần phê duyệt riêng.


## Đọc kết quả

- PASS nghĩa là hai bên không còn phát hiện đáng kể trong kịch bản đã chơi. VERIFIED nghĩa là bản sửa cuối đã qua test, build và chơi thử nhưng chưa có vòng đánh giá AI tiếp theo.
- REVIEW trả mã thoát 1 khi hết số vòng mà vẫn còn đề xuất chưa giải quyết. Thư báo cáo vẫn được gửi. Mã thoát 1 cũng có thể do lỗi lệnh hoặc Gmail chưa xác nhận. Kiểm tra nhật ký và biên nhận riêng.
- Lệnh gửi thư dùng cơ chế xét duyệt tự động của Codex CLI. Nếu bị từ chối, xem gmail.jsonl và kiểm tra hộp Đã gửi. Đừng đưa mật khẩu, mã truy cập hoặc cookie vào dự án.
- QA_ROUNDS nhận số từ 1 đến 5, mặc định 5. QA_FEEDBACK tùy chọn nhận đường dẫn tương đối của phản hồi Claude đã lưu, ví dụ logs/qa-1798219986815/0/2-claude.json. Đề xuất cũ cần được đánh giá lại trước khi áp dụng.

## Multiplayer và cân bằng kinh tế

Cả `npm run qa` và `npm run qa -- --check` chạy thêm hai bước sau mỗi bản cần kiểm tra. Bản đầy đủ đưa nhật ký, số liệu và một số ảnh hai máy cho Codex, gửi số liệu và phản hồi cho Claude rồi gửi Gmail một lần sau toàn bộ quy trình.

- `node scripts/multi-qa.mjs` tạo hai browser context độc lập trong Chrome. Playwright chuyển tiếp tín hiệu ghép nối PeerJS trong bộ nhớ và tắt STUN ngoài. Dữ liệu ván chạy qua RTCDataChannel thật. Chủ phòng tạo mã, khách vào phòng và sẵn sàng. Cả hai tung xúc xắc bằng nút trên màn hình. Kiểm tra kết nối, độ lệch đồng hồ tối đa 2 giây và cùng bản cập nhật về tiền, xúc xắc, vị trí, tài sản. Khách tải lại phải giữ ghế và hội tụ về cùng phiên bản trạng thái. Vite chỉ thêm bộ quan sát vào bản chạy thử, không đóng gói vào game. Xem multiplayer/session.log và 5 cặp ảnh, hậu tố 0 là chủ và 1 là khách. Chưa kiểm thử máy chủ ghép nối công cộng, NAT, chuyển chủ hoặc thiết bị thật.
- `node scripts/balance-qa.mjs` chạy 1.000 ván qua reducer và nextAutoMove của game, mỗi ván có một Hổ báo (AGGRESSIVE), một Cò đất (TRADER), một Chắc cốp (CAUTIOUS). Sáu hoán vị ghế luân phiên, mỗi kiểu bot ngồi mỗi ghế 333–334 lần. Tiền đầu 2M, 15 phút, các luật tùy chọn tắt. Thời gian mô phỏng dùng paceOf và cộng 2,5 giây cho di chuyển hoặc 1 giây cho quyết định. Đây là giả định tốc độ, không phải phép đo thời gian thật.
- balance.json tổng hợp tỷ lệ thắng, phá sản, trung vị tài sản và tiền mặt, số lượt, lý do kết thúc, tỷ lệ ván có ít nhất một lần thu thuê từ 2M. matches.json giữ kết quả từng ván và seed 1–1000. Đơn vị tiền là nghìn đồng. Mỗi lần kiểm tra lặp lại cùng mẫu, không cộng dồn thành nhiều mẫu độc lập. Chênh lệch là dấu hiệu để xem xét, không tự thay luật hoặc bot. Chưa suy rộng sang người thật, số người khác hoặc các luật phòng khác.
