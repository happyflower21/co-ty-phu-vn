CỜ TỶ PHÚ VIỆT NAM: CÁC FILE CÓ THỂ THẢ THÊM

Thiếu file nào cũng được: game tự dùng mô hình, tranh vẽ và nhạc có sẵn.
Tên file phải đúng từng chữ, toàn chữ thường.
Khi chạy "npm run dev": thả file vào là trang tự nạp lại.
Bản đưa lên mạng: thả file xong phải chạy lại "npm run build" rồi mới đăng.


1. MÔ HÌNH 3D: public/models/*.glb

  Quân cờ (không kèm đế, vì game tự vẽ một vòng mảnh màu người chơi quanh chân):
    robot.glb              Robot Nón Lá
    cub.glb                Xe Cub Đỏ
    pho.glb                Bát Phở
    phin.glb               Phin Cà Phê
    dragon.glb             Rồng Con Đồng
    cyclo.glb              Xích Lô

  Công trình biểu tượng:
    go-gate.glb            Cổng tam quan ở ô Xuất Phát
    parking-pavilion.glb   Đình ở ô Đỗ Xe Miễn Phí
    landmark81.glb         Tháp cấp 3 trên ô Landmark 81

  Nhà trên đất (đặt trên bệ màu chủ đất):
    house-lv1.glb          Cấp 1: nhà nhỏ
    house-lv2.glb          Cấp 2: biệt thự
    hotel-lv3.glb          Cấp 3: khách sạn

  Đạo cụ:
    for-sale-sign.glb      Biển gỗ cắm ở góc ô đang bán được hoặc thế chấp được

  Cách xuất file:
    - Kích thước tùy ý, game tự co cho vừa chỗ và đặt đáy chạm đất.
    - Trục Y hướng lên, mặt trước quay về +Z (mặc định khi xuất glTF từ Blender).
    - Nén Draco được, không nén cũng được. Không dùng nén Meshopt hoặc texture KTX2.
    - Mô hình tĩnh, không xương, không hoạt hình.
    - Vật liệu có tên chứa "OwnerTint" sẽ được sơn theo màu chủ. Nên để vật liệu này màu trắng, không gắn texture đậm.
    - Nên dưới 1 MB và 20.000 tam giác mỗi file, vì một nhà có thể đứng trên nhiều ô cùng lúc.
    - File hỏng hoặc tải quá 8 giây thì ván đó dùng mô hình có sẵn.


2. ẢNH ĐẠI DIỆN LINH VẬT: public/avatars/

    robot   cub   pho   phin   dragon   cyclo
    Đuôi .webp hoặc .png. Có cả hai thì lấy .webp.
    Nền trong suốt, khung dọc 160 x 190 (nên làm 480 x 570), chân chạm mép dưới.


3. ICON THỦ CÔNG: public/icons/

    sell-house             Bảng giá Bán nhà
    mortgage-seal          Bảng giá Thế chấp
    gold-coin              Đồng xu cạnh số tiền
    warning-pin            Con dấu báo ô nguy hiểm (thuê cao, Thuế, Vào Tù)
    Đuôi .webp, vuông 512 x 512, nền trong suốt. Thiếu file thì game dùng hình vẽ sẵn.


4. NHẠC NỀN: public/audio/ (thiếu thì game tự gảy nhạc ngũ cung)

    bgm-lobby.mp3          Trang chủ, tủ đồ và phòng chờ
    bgm-match.mp3          Trong trận
    Nhạc lặp lại liên tục, nên cắt cho đầu và cuối khớp nhau.


TỰ TẠO FILE BẰNG SCRIPT (tùy chọn, cần Python 3 và mạng)

    py -m venv .venv-assets
    .venv-assets\Scripts\python -m pip install gradio_client Pillow
    .venv-assets\Scripts\python scripts\generate-assets.py

    Chỉ tạo một loại: thêm music, avatars, icons hoặc models vào cuối lệnh.
    File nào có rồi thì giữ nguyên, nên hết lượt miễn phí trong ngày thì hôm sau chạy lại lệnh cũ là làm tiếp.
    Có token Hugging Face thì được nhiều lượt hơn: đặt vào biến môi trường HF_TOKEN trước khi chạy, đừng ghi vào file.
    Nén riêng file .glb thô trong tmp_assets/raw_glb/: node scripts/optimize-glb.mjs


VẼ LẠI ẢNH ĐẠI DIỆN VÀ ICON BẰNG BLENDER (tùy chọn, cần Blender 4.2 trở lên, không cần mạng)

    py scripts/render-illustrated-assets.py              Vẽ lại cả 10 hình
    py scripts/render-illustrated-assets.py cub phin     Chỉ vẽ lại hình có tên

    Lệnh này ghi đè file .webp cùng tên trong public/avatars/ và public/icons/.
    Muốn sửa tay: mở file .blend trong tmp_assets/blend/, chỉnh xong bấm F12,
    rồi chọn Image > Save As, định dạng WebP, kênh màu RGBA, lưu đè lên file cùng tên.
    Blender cài ở chỗ khác: đặt đường dẫn blender.exe vào biến môi trường BLENDER.


Thư mục public/draco/ là bộ giải nén Draco của Three.js, đừng xóa hay sửa.
Chỉ thả những file bạn có quyền sử dụng.
