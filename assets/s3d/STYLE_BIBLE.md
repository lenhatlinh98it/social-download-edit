# Style bible 2D-3D

Đo tự động từ 20 reference shorts (2026-11-30) bằng `tools/style/run_all.py`, mỗi video quét đủ 30 frame/giây.
Giá trị là trung vị của các video; khoảng là 80% video ở giữa. Engine đọc `style.json` bên cạnh.

## Camera

| Chỉ số | Giá trị | Khoảng | Số video |
|---|---|---|---|
| Độ dài một shot (giây) | 12.6999 | 2.7866 – 40.93 | 20 |
| Số lần cắt cứng mỗi phút | 3.437 | 0.6941 – 10.3378 | 20 |
| Số cú lia nhanh mỗi phút | 3.9819 | 0.9823 – 13.7746 | 20 |
| Một cú lia nhanh kéo dài (frame) | 8.0 | 3.0 – 11.0 | 19 |
| Tỷ lệ thời gian camera chuyển động trong shot | 0.7674 | 0.5744 – 0.8698 | 20 |
| Tốc độ camera (bề ngang khung hình mỗi frame) | 0.0096 | 0.0046 – 0.015 | 20 |
| Zoom mỗi giây (log tỷ lệ, + là đẩy vào) | 0.0573 | 0.0038 – 0.0973 | 20 |
| Tỷ lệ shot đẩy vào gần | 0.6667 | 0.3933 – 1.0 | 20 |
| Tỷ lệ shot lùi ra xa | 0.1938 | 0.0 – 0.5 | 20 |
| Lúc camera nhanh nhất (0 = đầu cú máy, 1 = cuối) | 0.4721 | 0.3607 – 0.6393 | 20 |
| Nền xa chuyển động so với cận cảnh (1 = như nhau) | 0.8176 | 0.5396 – 0.9958 | 20 |

## Nhân vật

| Chỉ số | Giá trị | Khoảng | Số video |
|---|---|---|---|
| Chiều cao người (số đầu) | 3.0169 | 2.2274 – 3.3074 | 20 |
| Đường kính đầu so với chiều cao khung hình | 0.0823 | 0.0665 – 0.1107 | 20 |
| Số nhân vật mỗi khung hình | 0.0 | 0.0 – 1.0 | 20 |
| Nét viền đầu ở đỉnh (so với đường kính đầu) | 0.0326 | 0.029 – 0.0458 | 20 |
| Nét viền đầu hai bên | 0.0475 | 0.0324 – 0.0551 | 20 |
| Nét viền đầu ở cằm | 0.0586 | 0.0557 – 0.0723 | 20 |
| Một lần chớp mắt (frame) | 2.0 | 2.0 – 2.6 | 5 |
| Khoảng cách giữa hai lần chớp (giây) | chưa đo được | | |

## Màu và ánh sáng

| Chỉ số | Giá trị | Khoảng | Số video |
|---|---|---|---|
| Độ sáng (0-100) | 47.7026 | 33.5261 – 56.5031 | 20 |
| Độ tương phản | 20.6507 | 18.4164 – 23.8814 | 20 |
| Độ bão hoà (0-100) | 43.4952 | 33.613 – 54.1951 | 20 |
| Độ ấm (+ vàng cam, - xanh) | -0.325 | -10.4249 – 6.6841 | 20 |
| Góc ảnh so với giữa ảnh (dưới 1 = góc tối hơn) | 0.7431 | 0.5806 – 0.8557 | 20 |

Màu da: `#f7edec`, màu nét mực: `#27182a`.

## Đường tốc độ một cú máy

20 điểm từ lúc camera bắt đầu chạy tới lúc dừng (1 = nhanh nhất):

`0.17 0.34 0.40 0.45 0.47 0.47 0.48 0.49 0.50 0.50 0.50 0.50 0.50 0.49 0.48 0.46 0.41 0.37 0.30 0.15`

## Bảng màu chính

| Màu | Tỷ lệ |
|---|---|
| `#261e2c` | 14.9% |
| `#e4e0df` | 9.3% |
| `#424249` | 5.8% |
| `#120f25` | 5.4% |
| `#6d6c6c` | 4.9% |
| `#39456a` | 3.8% |
| `#2d3583` | 3.7% |
| `#5c362e` | 3.5% |
| `#7f4331` | 3.2% |
| `#939491` | 3.2% |
