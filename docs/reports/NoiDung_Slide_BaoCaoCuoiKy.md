# NỘI DUNG CHỈNH SỬA TOÀN DIỆN SLIDE BÁO CÁO CUỐI KỲ (GIANPHOI.PDF)
## HỆ THỐNG GIÀN PHƠI QUẦN ÁO THÔNG MINH IOT - NHÓM 14

Tài liệu này cung cấp **toàn bộ nội dung chữ, bảng biểu, số liệu và hướng dẫn hình ảnh** để bạn chỉnh sửa file slide (PowerPoint/Canva) chuẩn bị cho buổi bảo vệ **Báo cáo Đồ án Cuối kỳ**.

---

### 📌 TRANG 1: TRANG BÌA CHÍNH THỨC
* **Đơn vị:** BỘ CÔNG THƯƠNG - TRƯỜNG ĐẠI HỌC CÔNG THƯƠNG TP. HỒ CHÍ MINH
* **Tên đề tài:** 
  # HỆ THỐNG GIÀN PHƠI QUẦN ÁO THÔNG MINH IOT
* **Cấp độ báo cáo:** **BÁO CÁO ĐỒ ÁN MÔN HỌC CUỐI KỲ** *(thay cho "Báo cáo tiến độ")*
* **Thành viên thực hiện:** Nguyễn Xuân Bình | Nguyễn Trần Anh Thư
* **Nhóm:** Nhóm 14

---

### 📌 TRANG 2: NỘI DUNG TRÌNH BÀY (MỤC LỤC)
Đổi tên 5 bước mũi tên thành:
1. **BÀI TOÁN & THIẾT KẾ**
2. **KIẾN TRÚC & ĐIỀU KHIỂN (FSM)**
3. **GIÁM SÁT & ĐIỀU KHIỂN TỪ XA**
4. **THÔNG BÁO TỰ ĐỘNG (NTFY.SH)** *(Mới)*
5. **KẾT QUẢ NGHIỆM THU & ĐÁNH GIÁ** *(Thay cho "Kế hoạch tiếp theo")*

---

### 📌 TRANG 3 - 6: BÀI TOÁN & THIẾT KẾ BAN CÔNG
*(Giữ nguyên vì bản vẽ 3D và kích thước 3.5m x 1.5m rất đẹp và chuẩn kỹ thuật).*

---

### 📌 TRANG 7: LUỒNG TỰ ĐỘNG HÓA & CẢNH BÁO ĐẨY
* **Thêm tiêu đề Slide:** **Luồng Tự Động Hóa & Cảnh Báo Thông Minh (Node-RED & ntfy.sh)**
* **Ghi chú 3 nhánh chính bên dưới hình ảnh:**
  * **Nhánh 1:** *Đọc Telemetry cảm biến từ MQTT ➔ Phân tích ngưỡng mưa, gió ➔ Tự động phát lệnh điều khiển.*
  * **Nhánh 2:** *Lắng nghe nhịp tim Keep-Alive ➔ Phát hiện sự cố kẹt motor/E-Stop ➔ Bắn thông báo đẩy ntfy.sh về điện thoại.*
  * **Nhánh 3:** *Định kỳ 15 phút quét API dự báo thời tiết Open-Meteo ➔ Cảnh báo xác suất mưa > 70%.*

---

### 📌 TRANG 8 - 10: KIẾN TRÚC & THUẬT TOÁN ĐIỀU KHIỂN
*(Giữ nguyên Trang 8, 9, 10 vì FSM 9 trạng thái và các mốc 1.5s xác nhận mưa, 5s rain delay, 8s motor timeout đã khớp 100% với firmware).*

---

### 📌 TRANG 11: MÔ HÌNH PHẦN CỨNG MÔ PHỎNG WOKWI
* **Thêm tiêu đề Slide:** **Mô Hình Phần Cứng Thử Nghiệm Trên Wokwi**
* **Thay thế ảnh:** Dán ảnh chụp màn hình Wokwi mới nhất (với **Thanh trượt Mưa Slide Potentiometer** và **Bo quang trở LDR màu xanh**).
* **Bổ sung 4 chú thích linh kiện:**
  * *Cảm biến Mưa FC-37 (Thanh trượt ADC giả lập giọt nước).*
  * *Cảm biến Ánh sáng LDR (Thang đo chuẩn Lux: 0 - 1000 lx).*
  * *Cảm biến Nhiệt độ & Độ ẩm DHT22.*
  * *2 Công tắc hành trình (SW1: Thu giàn 0% | SW2: Mở giàn 100%).*

---

### 📌 TRANG 12 - 14: GIÁM SÁT & ĐIỀU KHIỂN TỪ XA
* **Trang 13 (Web Dashboard):** 
  * **Thay thế ảnh:** Dán ảnh Web Dashboard lúc đang **ONLINE XANH LÁ**, có đồ thị Chart.js vẽ sóng và điểm sấy khô Smart Drying Index (~90 điểm).
  * **Các tính năng nổi bật:** *Điều khiển 2 chiều (Mở/Thu/Dừng khẩn cấp), Giám sát vi khí hậu, Đặt lịch hẹn tự động (Schedule), Nút phát cảnh báo thử nghiệm.*

---

### 📌 TRANG 15 - 16: MỨC ĐỘ HOÀN THIỆN ĐỒ ÁN (THAY THẾ TOÀN BỘ)
* **Tiêu đề Slide:** **Mức Độ Hoàn Thiện: 100% Mục Tiêu Đề Tài**
* **Thanh tiến độ (Tất cả đều đạt 100%):**
  * *Bản vẽ thiết kế & Kiến trúc:* **100% Hoàn thành**
  * *Firmware FSM & Thuật toán chống cháy motor:* **100% Hoàn thành**
  * *Backend Node.js & CSDL MySQL:* **100% Hoàn thành**
  * *Web Dashboard & Đồ thị Chart.js:* **100% Hoàn thành**
  * *Hệ thống Cảnh báo tức thì (ntfy.sh):* **100% Hoàn thành**
  * *Kiểm thử 15 Test Cases:* **100% PASS**

---

### 📌 TRANG 17: BẢN VẼ KỸ THUẬT LẮP RÁP THỰC TẾ
*(Giữ nguyên bản vẽ CAD mặt cắt ban công).*

---

### 📌 TRANG 18: BẢNG NGHIỆM THU 15 TEST CASES (NỘI DUNG MỚI CHO CUỐI KỲ)
* **Tiêu đề Slide:** **Kết Quả Nghiệm Thu 15 Test Cases Tiêu Chuẩn**
* **Nội dung bảng tổng kết:**

| Nhóm Kiểm Thử | Số Lượng TC | Nội Dung Trọng Tâm | Kết Quả |
| :--- | :---: | :--- | :---: |
| **Tầng Cảm Biến** | 4 TC (TC01 - TC04) | Đọc ADC Mưa, Gió, LDR, DHT22 và tính Smart Drying Index | **100% PASS** |
| **Máy Trạng Thái (FSM)** | 4 TC (TC05 - TC08) | Lọc nhiễu mưa 3 chu kỳ (1.5s), chuyển IDLE ➔ RETRACTING, Rain Delay | **100% PASS** |
| **An Toàn Phần Cứng** | 3 TC (TC09 - TC11) | Motor Timeout 8s, Dừng khẩn cấp E-Stop, Còi Buzzer & LED cảnh báo | **100% PASS** |
| **Giao Tiếp & Dữ Liệu** | 4 TC (TC12 - TC15) | MQTT QoS 1, Lưu CSDL MySQL, Web Dashboard & Khóa Manual Mode | **100% PASS** |

*Đánh giá chung: Hệ thống vượt qua 15/15 kịch bản thử nghiệm nghiêm ngặt, đảm bảo an toàn tuyệt đối cho động cơ và dữ liệu.*

---

### 📌 TRANG 19: TÍNH NĂNG NÂNG CAO - THÔNG BÁO TỨC THÌ (NTFY.SH) (NỘI DUNG MỚI)
* **Tiêu đề Slide:** **Hệ Thống Cảnh Báo Thông Minh Thời Gian Thực (ntfy.sh)**
* **3 Ưu điểm vượt trội:**
  * **Không cần đăng ký tài khoản:** Người dùng chỉ cần truy cập kênh `https://ntfy.sh/danphoi_n14` trên trình duyệt điện thoại là nhận được thông báo đẩy tức thì.
  * **Chống spam tin nhắn thông minh:** Tích hợp bộ đệm Debounce 60 giây giữa các lần cảnh báo kéo dài.
  * **5 Kịch bản cảnh báo chuyên nghiệp:**
    1. *Trời đổ mưa (Tự động thu giàn bảo vệ quần áo).*
    2. *Gió tầng cao nguy hiểm (Thu giàn chống rách/bay đồ).*
    3. *Sự cố kẹt motor quá 8 giây (Ngắt điện và báo động khẩn).*
    4. *Kích hoạt nút dừng khẩn cấp E-Stop từ xa.*
    5. *Chế độ ban đêm (Thu giàn tránh sương đêm ẩm mốc).*

---

### 📌 TRANG 20: KẾT LUẬN & HƯỚNG PHÁT TRIỂN
* **Tiêu đề Slide:** **Kết Luận & Hướng Phát Triển Tương Lai**
* **Kết luận đạt được:**
  * Xây dựng thành công hệ sinh thái IoT 4 tầng hoàn chỉnh (Phần cứng, Mạng truyền thông MQTT, Backend/MySQL, Giao diện Web).
  * Giải quyết trọn vẹn bài toán phơi đồ tại các ban công chung cư và nhà phố.
  * Đảm bảo tính an toàn cơ khí cao nhờ cơ chế bảo vệ kép (Công tắc hành trình + Timeout 8s).
* **Hướng phát triển trong tương lai:**
  * Tích hợp mô hình AI Machine Learning dự báo chính xác thời gian quần áo khô dựa trên vi khí hậu.
  * Ứng dụng pin năng lượng mặt trời mini để giàn phơi hoạt động hoàn toàn độc lập với lưới điện.

---

### 📌 TRANG 21: TRANG KẾT THÚC
* **Tiêu đề:** **Cảm Ơn Quý Thầy Cô Và Các Bạn Đã Lắng Nghe!**
* *(Lưu ý: Xóa số "17" bị dính đè ở góc dưới bên trái).*
