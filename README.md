# Pickleball 3D

Game pickleball 3D đánh đơn 1-1 với máy, chơi ngay trên trình duyệt máy tính. Không cần cài đặt, không có bước build.

**Chơi:** https://pickleball.tanninh.id.vn

![Màn chính](docs/menu.webp)
![Giữa pha bóng](docs/rally.webp)

## Có gì trong bản này (v1)

- **Luật pickleball thật:** giao bóng thấp tay chéo sân, đứng sau vạch cuối; **luật 2 lần nảy** (cú giao và cú trả giao đều phải để bóng nảy); **vùng bếp** (vùng cấm vô-lê sát lưới) có cảnh báo đỏ khi bạn đứng trong đó; ván tới 11, cách 2; chọn *pha nào cũng tính điểm* hoặc *chỉ bên giao ghi điểm* (kiểu truyền thống, có gọi điểm).
- **4 cú đánh:** đánh mạnh (bóng cao tự thành **đập**), **bỏ nhỏ** (dink) vào bếp, **lốp** qua đầu, giao bóng có thanh lực.
- **Điều khiển:** chuột trái đánh, chuột phải bỏ nhỏ, Space lốp, rê chuột chọn chỗ bóng rơi, WASD chạy (có chế độ tự chạy tới bóng cho người mới).
- **Máy 3 mức** (Dễ / Vừa / Khó): máy tự đứng cuối sân khi trả giao, lên lưới sau cú bỏ nhỏ, không vô-lê trong bếp.
- **4 nhân vật chibi 3D** từ bộ Kenney Mini Characters (CC0), đổi màu và gắn vợt bằng code; động tác đánh/bỏ nhỏ/đập/lốp/ăn mừng điều khiển từng khớp theo cú đánh. Tải lỗi thì tự quay về người dựng bằng khối.
- **Ảnh 2D vẽ bằng AI riêng cho game:** chân dung nhân vật, logo, ảnh bìa màn chờ.
- Khán đài nhảy theo điểm, bình luận viên chọc vui, âm thanh "póc" tổng hợp bằng Web Audio.
- Thống kê cuối trận và kỷ lục lưu trong trình duyệt.

## Cấu trúc

```
game/
  logic.js    luật + vật lý bóng + máy chơi (không đụng DOM, chạy được trong Node)
  gfx3d.js    cảnh 3D bằng three.js: sân, lưới võng, nhân vật, máy quay sau lưng
  main.js     vòng lặp 60 Hz cố định, điều khiển, HUD, menu, âm thanh
  config.js   số tinh chỉnh (trọng lực, độ nảy, tốc độ cú đánh…)
  models/     nhân vật Kenney (CC0) + CREDITS.txt
  img/        chân dung, logo, ảnh bìa (vẽ bằng AI)
  dev/pose.html  trang thử tư thế nhân vật
tools/
  sim-test.js     bot người chơi × 3 mức máy × nhiều seed: tỉ lệ thắng, độ dài pha, lý do mất điểm
  shots.js        chụp màn hình headless các khoảnh khắc chính
  mouse-check.js  chơi bằng chuột thật qua Playwright
```

Luật nằm riêng trong `logic.js`, nên lớp hình ảnh có thể thay (2D, 3D, máy chủ chơi online) mà không đụng luật.

## Chạy ở máy

```bash
cd game && python3 -m http.server 8107
# mở http://127.0.0.1:8107
node tools/sim-test.js 12   # cân bằng độ khó
```

## Cân bằng độ khó (bot giả lập, 12 trận mỗi ô)

| Máy \ người chơi | yếu | vừa | giỏi |
|---|---|---|---|
| Dễ | 12/12 | 12/12 | 12/12 |
| Vừa | 3/12 | 7/12 | 11/12 |
| Khó | 1/12 | 4/12 | 2/12 |

Đây là số đo bằng bot, chưa chứng minh game hay với người thật.

## Lộ trình

- **v2: chế độ stream.** Khán giả gõ chat YouTube Live để dự đoán điểm, "đổi gió", ném chướng ngại; có lớp hiển thị để thêm vào OBS (phần mềm phát stream) và bảng xếp hạng người xem.
- v3: đánh đôi 2v2 online theo phòng.

---

Nhân vật 3D: [Kenney](https://kenney.nl) — Mini Characters, CC0.

Fan game làm cho vui, không liên kết với cá nhân hay công ty nào. Nhân vật là hình chibi chung chung.
