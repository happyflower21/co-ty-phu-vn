CỜ TỶ PHÚ VIỆT NAM: CÁC FILE CÓ THỂ THẢ THÊM

Thiếu file nào cũng được: game tự dùng mô hình, tranh vẽ có sẵn, còn nhạc thì im lặng.
Tên file phải đúng từng chữ, toàn chữ thường.
Khi chạy "npm run dev": thả file vào là trang tự nạp lại.
Bản đưa lên mạng: thả file xong phải chạy lại "npm run build" rồi mới đăng.


1. MÔ HÌNH 3D: public/models/*.glb

  Quân cờ (đặt trên đế tròn màu người chơi):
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


3. NHẠC NỀN: public/audio/

    bgm-lobby.mp3          Trang chủ, tủ đồ và phòng chờ
    bgm-match.mp3          Trong trận
    Nhạc lặp lại liên tục, nên cắt cho đầu và cuối khớp nhau.


Thư mục public/draco/ là bộ giải nén Draco của Three.js, đừng xóa hay sửa.
Chỉ thả những file bạn có quyền sử dụng.
