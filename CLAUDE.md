# CLAUDE.md — Cờ Tỷ Phú Việt Nam Online

## Kiến trúc & Nguyên tắc cốt lõi
- Đọc `SPEC.md` trước khi bắt đầu mỗi đợt. Chỉ làm đúng phạm vi của đợt được giao.
- Tách bạch tuyệt đối 3 tầng:
  1. `src/engine/`: Pure TypeScript, KHÔNG import React, DOM, hay PeerJS. Mọi thay đổi state đi qua reducer thuần túy `applyAction(state, action, rng)`.
  2. `src/network/`: Host-Authoritative qua PeerJS (WebRTC P2P). Chỉ Host chạy reducer và broadcast `STATE_SYNC`.
  3. `src/components/`, `src/scene/` & `src/audio/`: UI React + bàn cờ 3D Three.js (toàn bộ mã Three.js nằm trong `src/scene/`) + Web Audio API.
- Ngôn ngữ hiển thị trên UI: 100% tiếng Việt tự nhiên, không dịch thô. Code/comment/tên biến viết tiếng Anh.
- Sau mỗi đợt bắt buộc chạy kiểm tra (`npx vitest run` và/hoặc `npm run build`) xanh 100% trước khi báo xong.

## Quy tắc dùng Plugin / Skills (Tránh xung đột & tiết kiệm token)
- **Context7 MCP:** Luôn tra cứu tài liệu mới nhất qua Context7 trước khi viết cấu hình hoặc API cho `peerjs`, `react` (v19), `tailwindcss` (v4), và `vitest`.
- **Ponytail:** Giữ mặc định ở Đợt 1–2 để viết code tối giản, chống over-engineering nhưng bắt buộc đủ unit test cho edge-case. Ở Đợt 3 hạ nhẹ để không cắt animation/Web Audio/3D dice. Chạy `/ponytail-review` cuối mỗi đợt.
- **UI Design (Đợt 3–4):** Chỉ dùng `taste-skill` khi dựng UI (không kích hoạt chồng `ui-ux-pro-max`). Dùng `impeccable` ở Đợt 4 để audit & khử mùi AI.
- **Không dùng** `graphify` hay `diagram-design` trong dự án này.

## Anti-AI Visual Guardrails (Bắt buộc tuân thủ ở mọi màn hình)
- Phong cách: **Handcrafted Tabletop Miniature & Bright Saigon–Hanoi Daytime Diorama** (gỗ sồi mờ, bìa carton in offset sắc nét, nhà đất sét/gốm sơn tay, ánh sáng ban ngày ấm áp, bóng đổ chạm đất mềm).
- **Cấm tuyệt đối:** Gradient tím-xanh mặc định kiểu AI, hiệu ứng neon glow/bloom quá đà, kính mờ (glassmorphism) lạm dụng trên nền tối, bóng đổ bay lơ lửng không chạm bề mặt, chữ nhỏ khó đọc hoặc chi tiết thừa không có công năng.
- Mọi hình ảnh trong `public/assets/` phải có sẵn component SVG/CSS thủ công làm fallback sắc nét để game đẹp ngay cả khi chưa nạp file PNG ngoài.