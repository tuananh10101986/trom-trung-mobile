# Hướng dẫn tạo file cài đặt Windows (.exe) cho Steal an Egg

Môi trường chạy thử trực tuyến hiện tại là máy chủ Linux nên không thể xuất trực tiếp file `.exe` ngay tại đây. Toàn bộ cấu hình đóng gói Electron đã được chuẩn bị sẵn trong dự án để bạn tạo file cài đặt `.exe` chỉ trong vài phút trên máy tính Windows.

## Cách 1: Tự động (khuyên dùng)

1. Tải toàn bộ mã nguồn dự án về máy tính Windows và giải nén.
2. Cài đặt **Node.js (bản LTS)** nếu máy chưa có: https://nodejs.org
3. Nhấn đúp chạy file **`build-windows-exe.bat`**.
4. Chờ quá trình hoàn tất — thư mục **`release/`** sẽ tự động mở ra chứa:
   - **`Steal an Egg Setup 0.0.0.exe`**: File cài đặt đầy đủ (cho chọn thư mục, tạo shortcut trên Desktop & Start Menu).
   - **`Steal an Egg 0.0.0.exe`**: Bản portable chạy ngay không cần cài đặt.

## Cách 2: Chạy lệnh thủ công

Mở Terminal / Command Prompt tại thư mục dự án và chạy lần lượt:

```bash
npm install --legacy-peer-deps
npm install --save-dev --legacy-peer-deps electron electron-builder
npm run build
set CSC_IDENTITY_AUTO_DISCOVERY=false
npx electron-builder --config electron-builder.json --win --publish never
```

## Ghi chú

- Ứng dụng Electron tự chạy một máy chủ tĩnh cục bộ trên `127.0.0.1` (cổng ngẫu nhiên) để hiển thị đầy đủ hình ảnh, âm thanh và lưu tiến trình chơi (`localStorage`) hoàn toàn offline.
- Để thay đổi phiên bản hoặc tên file cài đặt, sửa `"version"` trong `package.json` hoặc `"productName"` trong `electron-builder.json`.
