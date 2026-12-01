# HỒ SƠ THIẾT KẾ KIẾN TRÚC & BẢN VẼ LẮP RÁP HỆ THỐNG GIÀN PHƠI IOT
## ÁP DỤNG CHO CĂN HỘ CHUNG CƯ TIÊU CHUẨN (KHU VỰC BAN CÔNG / LOGIA)

> **File Word hoàn chỉnh đã được cập nhật**: [CacSoDo.docx](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/CacSoDo.docx) (và bản tại [docs/CacSoDo.docx](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/CacSoDo.docx)).
> Hồ sơ này tích hợp trọn vẹn 2 giai đoạn: **Khảo sát hiện trạng tiền lắp đặt (Baseline)** và **Thiết kế lắp ráp hoàn chỉnh hệ thống giàn phơi thông minh**, đặc biệt phân tách riêng biệt 2 sơ đồ động học: **Kéo ra đón nắng (100%)** và **Thu gọn vào mái hiên (0%)**.

---

# PHẦN I: KHẢO SÁT HIỆN TRẠNG BAN CÔNG (CHƯA LẮP HỆ THỐNG)

### 1. BẢNG THÔNG SỐ HÌNH HỌC VÀ CƠ ĐIỆN HIỆN TRẠNG
- **Kích thước thông thủy**: Rộng 3.500 mm × Sâu 1.500 mm × Trần cao 2.700 mm.
- **Dầm trần chịu lực**: Bê tông cốt thép Mác 300 (400 × 600 mm), chịu tải kéo neo tắc kê sắt > 150 kg.
- **Nguồn điện chờ**: Ổ cắm chống nước IP66 cấp nguồn 220VAC/50Hz có dây tiếp địa PE tại cao độ +450 mm.
- **Lan can an toàn**: Kính cường lực 12mm cao 1.400 mm theo quy chuẩn chung cư cao tầng.
- **Thoát sàn**: Sàn dốc 2% hướng về phễu thu nước Ø100mm ở góc vách.

### 2. CÁC BẢN VẼ HIỆN TRẠNG BAN CÔNG BAN ĐẦU
1. **Phối cảnh 3D không gian kiến trúc ban công hiện trạng (Hình 1.1)**:
   ![Phối cảnh 3D hiện trạng](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/empty_balcony_3d_view.jpg)
2. **Mặt cắt bên kỹ thuật ban công hiện trạng (Hình 1.2)**:
   ![Mặt cắt bên hiện trạng](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/empty_balcony_sideview.jpg)
3. **Mặt bằng ban công nhìn từ trên xuống (Hình 1.3)**:
   ![Mặt bằng hiện trạng](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/empty_balcony_floor_plan.jpg)

---

# PHẦN II: THIẾT KẾ LẮP RÁP HỆ THỐNG GIÀN PHƠI IOT (BỔ SUNG MỚI)

---

### 5. SƠ ĐỒ MẶT CẮT BÊN: GIÀN PHƠI KÉO RA NGOÀI ĐÓN NẮNG (EXTENDED - 100%)

![Mặt cắt bên khi giàn phơi kéo ra ngoài đón nắng](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/installed_sideview_extended.jpg)
*Hình 2.1: Sơ đồ mặt cắt bên - Giàn phơi vươn ra ngoài đón nắng 100% (Bản vẽ DWG INST-EXT-01)*

#### Đặc tính vận hành khi Kéo ra:
- **Cơ cấu chuyển động**: Tay đòn xếp gấp vươn 1.200 mm ra phía ngoài mép lan can kính đón nắng và gió.
- **Độ cao thông thủy**: Thanh phơi duy trì ở cao độ **+2.100 mm**, đảm bảo an toàn thông thủy phía dưới.
- **Công tắc hành trình Limit Switch EXT (GPIO 19)**: Chạm cữ chặn mở hết, ngắt tín hiệu PWM điều khiển motor, khóa chiều quay mở.
- **Cảm biến môi trường**: Quang trở LDR (GPIO 32) xác nhận trời nắng, Cảm biến mưa (GPIO 34) khô ráo (ADC > 3000).
- **Trạng thái LED trên tủ**: Đèn xanh `LED_OK (GPIO 14)` sáng liên tục, thông báo hệ thống hoạt động ổn định.

---

### 6. SƠ ĐỒ MẶT CẮT BÊN: GIÀN PHƠI THU GỌN VÀO MÁI HIÊN TRÁNH MƯA (RETRACTED - 0%)

![Mặt cắt bên khi giàn phơi thu gọn vào trong mái hiên](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/installed_sideview_retracted.jpg)
*Hình 2.2: Sơ đồ mặt cắt bên - Giàn phơi thu gọn an toàn trong mái hiên khi trời mưa (Bản vẽ DWG INST-RET-01)*

#### Đặc tính vận hành khi Thu lại:
- **Khu vực bảo vệ**: Toàn bộ thanh phơi và quần áo được kéo sâu vào bên trong mái che bê tông cốt thép, cách mép lan can ngoài trời > 1.200 mm, tránh 100% mưa tạt và gió giật.
- **Độ cao thu gọn**: Nâng sát đáy dầm trần ở cao độ **+2.550 mm** (khoảng hở đáy với sàn đạt > 2.100 mm, hoàn toàn không cản trở lối đi).
- **Công tắc hành trình Limit Switch RET (GPIO 18)**: Chạm cữ chặn gốc, ngắt lập tức motor kéo, bảo vệ chống kẹt và đứt cáp kéo.
- **Báo động mưa bão**: Cảm biến mưa (GPIO 34) phát hiện giọt nước (ADC < 1500) -> Đèn đỏ `LED_RAIN (GPIO 12)` nhấp nháy, Còi Buzzer (GPIO 15) phát tiếng bíp cảnh báo.

---

### 7. SƠ ĐỒ MẶT BẰNG LẮP RÁP HỆ THỐNG NHÌN TỪ TRÊN XUỐNG (TOP-DOWN INSTALLATION PLAN)

![Mặt bằng lắp ráp hệ thống giàn phơi nhìn từ trên xuống](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/installed_topdown_plan.jpg)
*Hình 2.3: Bản vẽ mặt bằng bố trí lắp ráp thiết bị hệ thống từ trên xuống (Bản vẽ DWG INST-PLAN-01)*

#### Bảng tọa độ định vị thiết bị trên mặt bằng (3.500 mm × 1.500 mm):
| Thiết bị / Cụm chi tiết | Tọa độ lắp đặt (X, Y, Z) | Quy cách kỹ thuật | Yêu cầu thi công |
| :--- | :---: | :--- | :--- |
| **Cụm Động cơ DC & Hộp số** | Tâm trần (X=1750, Y=750, Z=+2700) | Motor DC 12V 45W có hộp giảm tốc trục vít | Bắt 4 tắc kê nở sắt M8 vào dầm bê tông cốt thép |
| **Cơ cấu tay đòn xếp gấp đôi** | Đối xứng 2 bên (Cách tâm 800 mm) | Hợp kim nhôm định hình 6063-T5 | Khớp nối đinh tán Inox 304, bôi trơn mỡ silicone |
| **Thanh phơi nhôm** | Dài 2.000 mm gắn đầu tay đòn | Ống nhôm Ø25mm có khoen định vị móc | Tải trọng phơi đồ tối đa 35 kg |
| **Tủ điều khiển trung tâm IP65** | Vách tường trái (X=300, Y=500, Z=+1400) | Hộp nhựa ABS IP65 chống nước (200×150×100mm) | Gần ổ cắm 220V chờ, tránh ánh nắng trực tiếp |
| **Cảm biến mưa & LDR ngoài trời** | Đỉnh lan can kính (X=3200, Y=1450, Z=+1400) | Mạch cảm biến mạ vàng chống rỉ sét | Nghiêng góc 15° để ráo nước nhanh sau cơn mưa |
| **Cảm biến nhiệt ẩm DHT22** | Vách dưới mái hiên thoáng mát (Z=+2300) | Vỏ hộp thoáng khí chống bức xạ mặt trời | Đo nhiệt độ và độ ẩm môi trường chính xác |

---

### 8. BẢN VẼ CHI TIẾT MẶT TRƯỚC TỦ ĐIỀU KHIỂN & BẢNG NÚT BẤM (CONTROL BOX FRONT PANEL)

![Mặt trước tủ điều khiển IP65](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/docs/images/control_box_front_panel.jpg)
*Hình 2.4: Bản vẽ chi tiết mặt trước tủ điều khiển IP65 và bảng nút bấm (Bản vẽ DWG CTRL-PNL-01)*

#### Bố trí linh kiện HMI trên mặt tủ điều khiển:
1. **Màn hình OLED 0.96 inch (I2C SDA=21, SCL=22)**: Hiển thị nhiệt độ (°C), độ ẩm (%), trạng thái FSM hiện tại (`IDLE`, `EXTENDING`, `RETRACTING`, `RAIN_DELAY`, `ERROR`, `MANUAL`), cường độ mưa và IP Wi-Fi.
2. **Đèn LED Đỏ - Báo mưa (`PIN_LED_RAIN` - GPIO 12)**: Sáng cảnh báo khi phát hiện mưa hoặc giọt bắn ngoài ban công.
3. **Đèn LED Vàng - Báo Motor chạy (`PIN_LED_MOTOR` - GPIO 13)**: Sáng khi động cơ đang quay kéo giàn phơi ra hoặc thu vào.
4. **Đèn LED Xanh - Hệ thống sẵn sàng (`PIN_LED_OK` - GPIO 14)**: Sáng khi ESP32 kết nối Wi-Fi & MQTT thành công.
5. **Còi Buzzer âm thanh (`PIN_BUZZER` - GPIO 15)**: Báo tiếng bíp khi chuyển động, cảnh báo liên tục khi kẹt giàn phơi.
6. **Nút bấm Kéo ra (`SW_EXTEND`)**: Nút nhấn kim loại nắp silicon chống nước điều khiển kéo giàn ra thủ công.
7. **Nút bấm Thu vào (`SW_RETRACT`)**: Nút nhấn thủ công thu giàn vào trong mái hiên an toàn.
8. **Nút Dừng khẩn cấp / Đổi chế độ (`E-STOP / MODE`)**: Nút nấm đỏ lớn Ø40mm ngắt nguồn khẩn cấp khi gặp sự cố.

---

### 9. BẢNG SƠ ĐỒ ĐẤU NỐI DÂY CƠ ĐIỆN (PINOUT MAPPING) KHỚP 100% VỚI CODE FIRMWARE

| Chân ESP32 | Tên định nghĩa trong code | Loại tín hiệu | Thiết bị ngoại vi kết nối | Ghi chú kỹ thuật |
| :---: | :---: | :---: | :--- | :--- |
| **GPIO 34** | `PIN_RAIN` | Analog ADC (In) | Cảm biến nước mưa ngoài trời | Đo điện áp ADC, giảm khi có giọt nước |
| **GPIO 33** | `PIN_WIND` | Analog ADC (In) | Cảm biến tốc độ gió | Phát hiện gió giật tầng cao chung cư |
| **GPIO 32** | `PIN_LDR` | Analog ADC (In) | Cảm biến ánh sáng quang trở LDR | Phân biệt ngày nắng và ban đêm |
| **GPIO 4** | `PIN_DHT` | Digital 1-Wire | Cảm biến nhiệt độ & độ ẩm DHT22 | Đọc dữ liệu nhiệt ẩm môi trường |
| **GPIO 25** | `PIN_IN1` | Digital Output | Driver L298N - Cổng IN1 (`led_in1`) | Điều khiển chiều quay Motor (Thu vào) |
| **GPIO 26** | `PIN_IN2` | Digital Output | Driver L298N - Cổng IN2 (`led_in2`) | Điều khiển chiều quay Motor (Kéo ra) |
| **GPIO 27** | `PIN_ENA` | PWM Output | Driver L298N - Cổng ENA | Băm xung điều khiển tốc độ quay Motor |
| **GPIO 16 (RX2)** | `PIN_SERVO` | PWM Output (50Hz) | Động cơ Servo mô phỏng Tay đòn | Quay góc 0° (Thu 0%) ↔ 180° (Mở 100%) |
| **GPIO 18** | `PIN_SW_RET` | Input Pullup | Limit Switch Thu hết (Retracted) | Ngắt motor khi giàn thu gọn sát trần |
| **GPIO 19** | `PIN_SW_EXT` | Input Pullup | Limit Switch Mở hết (Extended) | Ngắt motor khi giàn vươn tối đa đón nắng |
| **GPIO 23** | `PIN_BTN_EXT` | Input Pullup | Nút nhấn cơ học Kéo ra tại tủ IP65 | Mở giàn thủ công tại chỗ (khóa Manual) |
| **GPIO 17 (TX2)** | `PIN_BTN_RET` | Input Pullup | Nút nhấn cơ học Thu vào tại tủ IP65 | Thu giàn thủ công tại chỗ (khóa Manual) |
| **GPIO 5** | `PIN_BTN_STOP` | Input Pullup | Nút nhấn E-Stop / Mode tại tủ IP65 | Dừng khẩn cấp, Reset lỗi hoặc đổi Auto/Manual |
| **GPIO 12** | `PIN_LED_RAIN` | Digital Output | Đèn LED Đỏ trên mặt tủ IP65 | Báo hiệu trạng thái có mưa |
| **GPIO 13** | `PIN_LED_MOTOR` | Digital Output | Đèn LED Vàng trên mặt tủ IP65 | Báo hiệu motor đang chuyển động |
| **GPIO 14** | `PIN_LED_OK` | Digital Output | Đèn LED Xanh trên mặt tủ IP65 | Báo hiệu hệ thống kết nối MQTT tốt |
| **GPIO 15** | `PIN_BUZZER` | Digital Output | Còi Buzzer 5V phát âm thanh | Cảnh báo khi di chuyển hoặc lỗi quá tải |
| **GPIO 21** | `SDA (I2C)` | Data Bus I2C | Màn hình OLED 128x64 (Địa chỉ 0x3C) | Truyền dữ liệu hiển thị giao diện HMI |
| **GPIO 22** | `SCL (I2C)` | Clock Bus I2C | Màn hình OLED 128x64 (Địa chỉ 0x3C) | Đồng bộ xung nhịp truyền thông I2C |

---
*Toàn bộ hồ sơ trên đã được biên soạn và cập nhật trực tiếp vào file Word [CacSoDo.docx](file:///d:/DoAn/IoT/DanPhoi_IoT_N14/CacSoDo.docx).*
