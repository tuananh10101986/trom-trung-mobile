# Trộm Trứng — Phi Vụ Lén Lút Sân Trại Đêm Trăng

Game lén lút 2D: lẻn qua đàn gà mái tuần tra, núp trong đống rơm, né đèn lồng quét sáng, và mang trứng vàng về hang an toàn. Bản này đã được Việt hóa toàn bộ giao diện và đóng gói sẵn để chạy như một ứng dụng Android (qua Capacitor).

## 📱 Cách lấy file APK để cài vào điện thoại

APK được **tự động build** mỗi khi có code mới được đẩy lên nhánh `main`, thông qua GitHub Actions (không cần cài gì trên máy bạn).

1. Vào tab **Actions** của repo này trên GitHub.
2. Chọn lần chạy mới nhất có dấu ✅ (của workflow **"Build APK"**).
3. Kéo xuống phần **Artifacts**, tải file **`trom-trung-apk`** về (đây là file `.zip` chứa `app-debug.apk` bên trong).

   Hoặc đơn giản hơn: vào tab **Releases** của repo, tải thẳng file **`app-debug.apk`** ở bản phát hành mới nhất.
4. Chuyển file `.apk` vào điện thoại Samsung (qua cáp USB, Google Drive, Zalo gửi cho chính mình, v.v.)
5. Trên điện thoại, mở file `.apk` để cài. Nếu máy báo chặn "Nguồn không xác định", vào **Cài đặt → Bảo mật → Cho phép cài ứng dụng từ nguồn này** rồi thử lại.

## 🕹️ Cách chơi

- **Di chuyển:** WASD / phím mũi tên (hoặc nút cảm ứng trên điện thoại)
- **Lén lút:** giữ `Shift`
- **Lướt (Dash):** phím `Space`
- **Làm choáng lính canh:** phím `F`
- **Ném đá dụ:** phím `Q`
- **Rút lui / Bỏ trứng:** phím `E`

Mục tiêu: trộm đủ số trứng yêu cầu và mang về hang mà không bị phát hiện để đạt 3 sao.

## 🛠️ Build thủ công (dành cho người muốn tự build)

```bash
npm install
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

File APK sẽ nằm ở: `android/app/build/outputs/apk/debug/app-debug.apk`

## 📦 Công nghệ sử dụng

- React 19 + Vite + TailwindCSS
- Capacitor (đóng gói web app thành ứng dụng Android native)
- GitHub Actions (tự động build APK)
