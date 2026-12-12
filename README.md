# AppMyLife — Lịch Vạn Niên & Nhật ký cá nhân (PWA)

Ứng dụng web cá nhân chạy độc lập, offline, cài được lên Desktop và điện thoại.

## Chạy nhanh
- **Windows:** nháy đúp `Mo_App.bat` → tự bật server `python -m http.server 8080` và mở http://localhost:8080
- Thủ công: `python -m http.server 8080` trong thư mục này rồi mở http://localhost:8080
- Có thể mở thẳng `index.html` (file://) nhưng khi đó không có Service Worker/cài đặt PWA.

## Cài đặt (PWA)
- **PC (Chrome/Edge):** bấm nút "Cài app" trên thanh trên cùng hoặc biểu tượng ⊕ trên thanh địa chỉ.
- **Android (Chrome):** menu ⋮ → "Cài đặt ứng dụng / Thêm vào màn hình chính".
- **iPhone (Safari):** Chia sẻ → "Thêm vào MH chính".

> Service Worker chỉ hoạt động trên `https://` hoặc `localhost`. Để cài lên điện thoại đầy đủ offline,
> hãy đưa thư mục này lên hosting tĩnh có HTTPS (GitHub Pages, Netlify, Cloudflare Pages...).

## Dữ liệu & đồng bộ
- Lưu trong **IndexedDB** của trình duyệt (tự dự phòng sang localStorage).
- Mỗi trình duyệt/địa chỉ (vd. `localhost:8080` và `file://`) có kho dữ liệu riêng.
- **Export Backup** → tải file `.json`; **Import Backup** trên thiết bị khác → chọn *Gộp* hoặc *Ghi đè*.

## Cấu trúc
```
index.html            Giao diện (Tailwind CDN)
css/style.css         Style bổ sung
js/lunar.js           Thuật toán lịch âm (thiên văn, GMT+7), Can Chi, tiết khí, ngày lễ
js/db.js              Lưu trữ IndexedDB
js/app.js             Logic ứng dụng
manifest.json         PWA manifest
service-worker.js     Cache offline
icons/                Icon (SVG + PNG); make_icons.py để sinh lại PNG
tests/lunar-test.html Trang kiểm thử chuyển đổi âm lịch
```

## Phím tắt (PC)
`N` nhập nhanh · `← →` đổi ngày · `↑ ↓` lùi/tiến 1 tuần · `Esc` đóng hộp thoại
