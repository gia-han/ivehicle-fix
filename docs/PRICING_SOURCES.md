# Nguồn giá tham khảo (kiểm tra 14/10/2026)

App dùng **giá giữa khoảng** của các nguồn dưới đây. Đây là giá quảng cáo/tham khảo từ gara, đơn vị cứu hộ và trang tổng hợp, **không phải bảng giá chính thức** của hãng hay đối tác. Cần thay bằng báo giá thật của chi nhánh trước khi phát hành.

## Gói bảo dưỡng (sedan hạng B: Honda City, Vios…) — `AppStore.packages`

| Gói | Khoảng thị trường | App |
|---|---|---|
| Cấp nhỏ 5.000 km | 600.000 – 700.000 đ | 650.000 đ |
| Cấp trung bình 10.000 km | 1.000.000 – 1.600.000 đ | 1.300.000 đ |
| Cấp trung bình lớn 20.000 km | 1.500.000 – 2.000.000 đ | 1.750.000 đ |
| Cấp lớn 40.000 km | 4.500.000 – 6.000.000 đ | 5.250.000 đ |
| Kiểm tra động cơ | **Chưa có nguồn VN** | 450.000 đ (giữ nguyên, tạm) |

Lịch cấp: nhỏ 5k/15k/25k…, trung bình 10k/30k/50k…, trung bình lớn 20k/60k/100k, lớn 40k/80k.

- [oto.com.vn – Chi phí bảo dưỡng Honda City theo các mốc](https://oto.com.vn/cham-soc-va-bao-duong-o-to/Hang-muc-chi-phi-dinh-ky-honda-city-theo-cac-moc-articleid-6iepogz) (11/2022)
- [atomauto.vn – Các mốc bảo dưỡng Honda City](https://atomauto.vn/kien-thuc/cac-moc-bao-duong-o-to-honda-city.html)
- [hondaphuctho.vn – Bảo dưỡng Honda City](https://hondaphuctho.vn/tin-xe/honda-city/bao-duong-honda-city.html)

## Gói theo loại xe — `AppStore.packages`, chọn theo `Vehicle.serviceClass`

Ô tô hạng A–B dùng bảng ở trên. Hạng C–D và SUV/xe sang lấy giữa khoảng **giá gara** của NATcenter (nguồn duy nhất có đủ các cấp theo phân khúc; giá đại lý cao hơn ~20–40%).

| Gói | Hạng C–D | SUV & xe sang |
|---|---|---|
| Cấp nhỏ 5.000 km | 900k – 1,5tr → **1.200.000** | 2,0 – 3,2tr → **2.600.000** |
| Cấp trung bình 10.000 km | 1,4 – 2,0tr → **1.700.000** | 2,8 – 4,8tr → **3.800.000** |
| Cấp trung bình lớn 20.000 km | 2,8 – 4,0tr → **3.400.000** | 5,6 – 9,5tr → **7.550.000** |
| Cấp lớn 40.000 km | 4,8 – 6,5tr → **5.650.000** | 9,5 – 16tr → **12.750.000** |

Lưu ý: A–B (nguồn khác) ở mốc 20k/40k lệch tỉ lệ so với C–D vì hai nguồn tính khác nhau; ô tô điện đang dùng giá theo phân khúc như xe xăng (chưa có nguồn riêng).

| Xe máy | Khoảng thị trường | App |
|---|---|---|
| Thay nhớt (xe số/ga phổ thông) | 150.000 – 250.000 đ (gara); 250–350k tại HEAD | **200.000** |
| Bảo dưỡng cơ bản | 300.000 – 500.000 đ | **400.000** |
| Bảo dưỡng tổng quát 14 bước | 450.000 – 900.000 đ | **650.000** |
| Xe máy điện: kiểm tra định kỳ | 20.000 – 100.000 đ/lần, chưa gồm phụ tùng (VinFast: một số mẫu miễn phí các lần đầu) | **60.000** |

- [natcenter.vn – Chi phí bảo dưỡng xe ô tô (29/01/2026)](https://natcenter.vn/chi-phi-bao-duong-xe-o-to/)
- [vinawash.vn – Chi phí bảo dưỡng ô tô](https://vinawash.vn/chi-phi-bao-duong-o-to-het-bao-nhieu/)
- [atomauto.vn – Bảo dưỡng ô tô 10.000 km](https://atomauto.vn/dich-vu/bao-duong-dinh-ky/bao-duong-o-to-10000km)
- [dienmaylucky.vn – Chi phí bảo dưỡng xe Honda](https://dienmaylucky.vn/bao-duong-xe-may-honda-mat-bao-nhieu-tien/)
- [xemayhonda.org – Bảo dưỡng xe máy bao nhiêu tiền](https://xemayhonda.org/bao-duong-xe-may-bao-nhieu-tien/)
- [hoabinhminhxemay.com – Bảo dưỡng Honda Vision](https://hoabinhminhxemay.com/bao-duong-xe-honda-vision-dinh-ky/)
- [vinfastauto.com – Nguyên tắc và chi phí bảo dưỡng xe máy điện](https://vinfastauto.com/vn_vi/nguyen-tac-va-chi-phi-bao-duong-xe-may-dien-vinfast)
- [dantri.com.vn – Chi phí sử dụng xe máy điện VinFast](https://dantri.com.vn/o-to-xe-may/chi-phi-su-dung-cua-xe-may-dien-vinfast-20240726130301019.htm)

## Báo giá má phanh trước (demo) — `AppStore` seed

| Dòng | Khoảng thị trường | App |
|---|---|---|
| Má phanh trước Honda City chính hãng | 750.000 đ (bảng giá 04/2024); hạng A/B 450.000 – 900.000 đ | 750.000 đ |
| Công thay | 100.000 đ/bộ (xe phổ thông); 200.000 đ cả 4 bánh | 100.000 đ |
| VAT | 8% đến 31/12/2026 (NQ 204/2025/QH15, NĐ 174/2025/NĐ-CP); sửa chữa ô tô không thấy trong danh mục loại trừ theo nguồn thứ cấp — **cần kế toán xác nhận** | 68.000 đ |

- [mytour.vn – Bảng giá phụ tùng Honda chính hãng 04/2024](https://mytour.vn/vi/blog/bai-viet/bang-gia-phu-tung-o-to-honda-chinh-hang-thang-04-2024.html)
- [otomydinhthc.com – Má phanh ô tô, cách thay và giá](https://otomydinhthc.com/ma-phanh-o-to-cach-thay-va-gia-ma-phanh/)
- [1cargara.vn – Thay má phanh ô tô giá bao nhiêu](https://1cargara.vn/thay-ma-phanh-o-to-gia-bao-nhieu.html)
- [MISA – Nghị định 174/2025 về giảm thuế GTGT](https://sme.misa.vn/345453/nghi-dinh-174-ve-giam-thue-gtgt/)

## Cứu hộ (TP.HCM) — `RescuePricingEngine`

| Dịch vụ | Khoảng thị trường | App |
|---|---|---|
| Kéo ô tô 4–5 chỗ ≤ 10 km | 500.000 – 600.000 đ trọn gói | 550.000 đ |
| Kéo ô tô, km tiếp theo | 20.000 – 25.000 đ/km (10–50 km); 24.000 đ/km | 25.000 đ/km |
| Kích bình ô tô | 150.000 – 250.000 đ | 200.000 đ |
| Vá/thay lốp ô tô | 200.000 – 300.000 đ | 250.000 đ |
| Giao xăng ô tô | 100.000 – 150.000 đ + tiền xăng | 125.000 đ (chưa gồm xăng) |
| Mở khóa ô tô (thường) | 350.000 – 500.000 đ | 425.000 đ |
| Phụ phí ban đêm ô tô | +100.000 – 300.000 đ | +200.000 đ |
| Xe máy: phí di chuyển | 50.000 – 100.000 đ | 75.000 đ |
| Xe máy: vá lốp / kích bình / chết máy | 50–100k / 100k / 100–200k | 75k / 100k / 150k |
| Kéo xe máy ≤ 5 km; 5–15 km | 150–200k; 200–350k | 175.000 đ + 15.000 đ/km sau 5 km |

**Quãng đường kéo:** app tự tính từ vị trí điện thoại tới chi nhánh iVehicle gần nhất (Quận 7, Quận 10, Bình Tân, Phú Nhuận, Thủ Đức) bằng khoảng cách đường chim bay × 1,3. Tọa độ chi nhánh đang đặt gần trung tâm quận nên có thể lệch ~3 km; khi chưa có vị trí, khách tự nhập.

**Chưa có nguồn (giá tạm):** xe máy hết xăng, mở khóa xe máy, sự cố "khác", phụ phí ban đêm xe máy (+100.000 đ), xe điện hết pin (tính như kéo xe). Khung giờ ngoài giờ: 22:00–06:00 (đã chốt 14/10/2026).

- [trungtamcuuho119.vn – Bảng giá cứu hộ giao thông](https://trungtamcuuho119.vn/bang-gia-cuu-ho-giao-thong/)
- [phugiaauto.vn – Bảng giá cứu hộ ô tô TP.HCM – Hà Nội](https://phugiaauto.vn/bang-gia-dich-vu-cuu-ho-o-to-tp-hcm-ha-noi/)
- [cuuhogiaothong567.com – Cứu hộ giao thông Sài Gòn](https://cuuhogiaothong567.com/)
- [laikey.vn – Mở khóa ô tô TP.HCM](https://laikey.vn/mo-khoa-o-to/)
- [acquyabaka.vn – Giá kích bình ô tô](https://acquyabaka.vn/gia-kich-binh-o-to-bao-nhieu)
- [cuuhoxemayhcm.webflow.io – Cứu hộ xe máy HCM](https://cuuhoxemayhcm.webflow.io/)
- [soshondadidong.com – Kéo xe máy về nhà TP.HCM](https://soshondadidong.com/keo-xe-may-ve-nha-tphcm/)
