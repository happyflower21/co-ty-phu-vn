CỜ TỶ PHÚ VIỆT NAM: CÁC FILE CÓ THỂ THẢ THÊM

Thiếu file nào cũng được: game tự dùng mô hình, tranh vẽ, nhạc và tiếng động có sẵn.
Xem file nào game đã nhận: Bảng Quản Trị, tab Kiểm tra, nút "Kiểm tra Asset".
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
    for-sale-sign.glb      Biển gỗ cắm ở góc ô đang bán được hoặc thế chấp được (đã có, dựng bằng Blender)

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


4. NHẠC VÀ TIẾNG ĐỘNG: public/audio/*.mp3 (thiếu file nào thì game tự tạo tiếng đó)

  Nhạc nền (ACE-Step), lặp lại liên tục nên cắt cho đầu và cuối khớp nhau:
    bgm-lobby.mp3          Trang chủ, tủ đồ và phòng chờ
    bgm-match.mp3          Trong trận, dừng khi ván kết thúc

  Nhạc hiệu ngắn, phát một lần, dừng ngay khi rời màn hình (đã có cả hai, tổng hợp bằng script; thay bằng bản YuE 2 lúc nào cũng được):
    fanfare-start.mp3      Kéo rèm "Trận đấu bắt đầu!", nhạc nền tự nhỏ lại tới khi phát xong. Dài 6 đến 8 giây.
    fanfare-win.mp3        Mở bảng kết quả. Dài 12 đến 15 giây.

  Tiếng động (SFX), nạp sẵn vào bộ nhớ nên cắt sát, không để khoảng lặng ở đầu:
    sfx-dice.mp3           Xúc xắc Ngà Cổ Điển và Gỗ Trắc Sơn Mài. Gốm Lam Bát Tràng và Rồng Vàng giữ tiếng riêng.
                           Cả tiếng dài 1,35 giây, viên xúc xắc chạm bàn ở giây 0,46 / 0,81 / 1,05 / 1,2.
    sfx-coins.mp3          Thu tiền, trả tiền
    sfx-drum.mp3           Đổ đôi, độc quyền một khu
    sfx-card.mp3           Lật thẻ, đổi đất
    sfx-jail.mp3           Vào tù

    Cả nhạc hiệu lẫn tiếng động đều theo thanh "Hiệu ứng (SFX)" trong Cài đặt. File hỏng thì game dùng tiếng có sẵn.


5. TRANH TRÊN THẺ SỰ KIỆN: public/cards/*.webp (tùy chọn)

    gain                   Được tiền
    loss                   Mất tiền
    jail                   Vào tù
    free                   Giấy Thoát Tù
    repair                 Sửa nhà
    festival               Lễ Hội
    blackout               Cúp Điện
    Vuông 512 x 512, vẽ kín khung. Nhiều thẻ Cơ Hội, Khí Vận dùng chung một tranh. Thẻ đi tới ô khác luôn vẽ linh vật.


TỰ TẠO FILE BẰNG SCRIPT (tùy chọn, cần Python 3 và mạng)

    py -m venv .venv-assets
    .venv-assets\Scripts\python -m pip install gradio_client Pillow
    .venv-assets\Scripts\python scripts\generate-assets.py

    Chỉ tạo một loại: thêm music, avatars, icons hoặc models vào cuối lệnh.
    Tranh trên thẻ chỉ tạo khi được gọi tên: thêm --only cards vào cuối lệnh.
    Tiếng động chưa có trong script này, bạn tự tạo rồi thả vào public/audio/. Nhạc hiệu thì xem phần dưới.
    File nào có rồi thì giữ nguyên, nên hết lượt miễn phí trong ngày thì hôm sau chạy lại lệnh cũ là làm tiếp.
    Có token Hugging Face thì được nhiều lượt hơn: đặt vào biến môi trường HF_TOKEN trước khi chạy, đừng ghi vào file.


NHẠC HIỆU: TỔNG HỢP LẠI HOẶC THAY BẰNG BẢN TỪ YUE 2

    Hai bản đang dùng do script viết ra từng nốt: đàn tranh, sáo trúc, phách gỗ, trống hội, chiêng đồng. Muốn sửa giai điệu
    hay nhịp thì sửa trong scripts/synth-fanfare.py rồi chạy:
    .venv-assets\Scripts\python -m pip install numpy               Một lần
    .venv-assets\Scripts\python scripts\synth-fanfare.py win       Hoặc start. Lệnh này ghi đè win_raw.wav trong tmp_assets/raw_audio/
    .venv-assets\Scripts\python scripts\trim-fanfare.py win

    Thay bằng bản từ YuE 2: đặt file thô vào tmp_assets/raw_audio/, tên win_raw và start_raw, đuôi nào cũng được (.mp3, .wav, .flac), rồi chạy:
    .venv-assets\Scripts\python -m pip install imageio-ffmpeg       Một lần, nếu máy chưa có ffmpeg
    .venv-assets\Scripts\python scripts\trim-fanfare.py
    File thô của script vẫn nằm đó: file .wav cùng tên thì ghi đè lên, còn .mp3 và .flac để cạnh nó sẽ được lấy trước.
    Script tự lấy đoạn sôi động nhất, chỉnh về khoảng -14 LUFS, nén MP3 128 kbps và ghi vào public/audio/.
    Nó không nghe được lời hát, nên bạn nghe lại. Muốn đoạn khác thì tự chỉ giây bắt đầu:
    .venv-assets\Scripts\python scripts\trim-fanfare.py win --from 41.5


BIẾN MÔ HÌNH THÔ TỪ HUNYUAN3D THÀNH ĐỒ THỦ CÔNG (cần Blender 4.2 trở lên)

    Đặt file vào tmp_assets/raw_glb/, ví dụ tmp_assets/raw_glb/robot.glb, rồi chạy:
    py scripts/stylize-glb-blender.py                         Mọi file mới
    py scripts/stylize-glb-blender.py robot cub               Chỉ những file có tên
    py scripts/stylize-glb-blender.py robot --render-avatar   Chụp lại cả ảnh đại diện từ mô hình

    Kết quả nằm ở public/models/: khoảng 4.500 mặt, đứng giữa, cao hoặc rộng nhất là 1, bề mặt lì, màu ấm hơn, nén Draco và WebP.
    Không có --render-avatar thì ảnh trong public/avatars/ giữ nguyên.
    Thiếu for-sale-sign.glb thì lệnh này dựng lại biển gỗ.
    Máy không có Blender thì chỉ nén được, không đổi chất liệu: node scripts/optimize-glb.mjs


VẼ LẠI ẢNH ĐẠI DIỆN VÀ ICON BẰNG BLENDER (tùy chọn, cần Blender 4.2 trở lên, không cần mạng)

    py scripts/render-illustrated-assets.py              Vẽ lại cả 10 hình
    py scripts/render-illustrated-assets.py cub phin     Chỉ vẽ lại hình có tên

    Lệnh này ghi đè file .webp cùng tên trong public/avatars/ và public/icons/.
    Muốn sửa tay: mở file .blend trong tmp_assets/blend/, chỉnh xong bấm F12,
    rồi chọn Image > Save As, định dạng WebP, kênh màu RGBA, lưu đè lên file cùng tên.
    Blender cài ở chỗ khác: đặt đường dẫn blender.exe vào biến môi trường BLENDER.


Thư mục public/draco/ là bộ giải nén Draco của Three.js, đừng xóa hay sửa.
Chỉ thả những file bạn có quyền sử dụng.
