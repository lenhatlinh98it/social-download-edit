# Grabber

Ứng dụng Windows cho người làm video ngắn (TikTok, Reels, Shorts). Grabber làm được những việc sau:
- Tải hàng loạt Shorts / Reels từ YouTube, Facebook, Douyin, Instagram.
- Chỉnh sửa video.
- Cắt video dài thành nhiều video dọc bằng AI.
- Biến kịch bản thành video hoạt hình có giọng đọc.
- Đăng TikTok theo lịch.
- Tìm kênh YouTube chưa có mặt trên TikTok.

Cần **Windows 10/11 (64-bit)** và có kết nối internet.

![Tải danh sách Shorts của một kênh YouTube: lượt xem, độ dài, thời gian đăng trên mỗi thẻ](docs/images/fetch.jpg)

---

## Mục lục

1. [Cài đặt](#1-cài-đặt)
2. [Thiết lập lần đầu (tab Settings)](#2-thiết-lập-lần-đầu-tab-settings)
3. [Tải video (YouTube / Facebook / Douyin / Instagram)](#3-tải-video)
4. [Saved và Downloaded](#4-saved-và-downloaded)
5. [Editor: chỉnh sửa video](#5-editor-chỉnh-sửa-video)
6. [Smart cut: cắt video dài thành video ngắn](#6-smart-cut-cắt-video-dài-thành-video-ngắn)
7. [Story: kịch bản → video hoạt hình](#7-story-kịch-bản--video-hoạt-hình)
8. [Stickman: video vẽ bằng code](#8-stickman-video-vẽ-bằng-code)
9. [Đăng lên TikTok](#9-đăng-lên-tiktok)
10. [Research: tìm kênh chưa có trên TikTok](#10-research-tìm-kênh-chưa-có-trên-tiktok)
11. [Accounts, Sync, Logs](#11-accounts-sync-logs)
12. [Câu hỏi thường gặp / lỗi hay gặp](#12-câu-hỏi-thường-gặp--lỗi-hay-gặp)
13. [Dành cho người phát triển](#13-dành-cho-người-phát-triển)

---

## 1. Cài đặt

### Cách A: nhận file `Grabber.zip` (dễ nhất)

1. Giải nén `Grabber.zip` vào một thư mục cố định, ví dụ `D:\Grabber`. **Đừng chạy thẳng trong file zip.**
2. Mở `Grabber.exe` trong thư mục vừa giải nén.
3. Nếu Windows hiện "Windows protected your PC", bấm **More info → Run anyway**.
4. Nếu máy chưa có **Microsoft Edge WebView2** (thường Windows 11 đã có sẵn), tải và cài từ trang của Microsoft rồi mở lại app.

Bản zip đã kèm ffmpeg và không cần license key.

### Cách B: cài từ mã nguồn

1. Clone repo này.
2. Bấm đúp **`setup.bat`**. Script sẽ:
   - cài Python 3.12 (qua winget; máy không có winget như Windows 10 thì tải bản cài từ python.org) nếu máy chưa có Python 3.10–3.13
   - tạo `.venv` và cài các thư viện trong `requirements.txt`
   - cài Chromium cho Facebook / Douyin / Instagram
   - tải ffmpeg bản portable vào `bin\`
   - cài WebView2 nếu thiếu
   - tạo shortcut **Grabber** ngoài Desktop
3. Mở **Grabber** từ Desktop, hoặc chạy `run.bat`.

Muốn sửa lỗi hay cập nhật thì chạy lại `setup.bat` bất cứ lúc nào.

Máy không có PowerShell: `setup.bat` tự chuyển sang `setup_cmd.bat`. Bản này làm đủ các bước trên bằng `curl` và `tar` có sẵn trong Windows 10 bản 1803 trở lên.

### Phần mềm phụ (chỉ cần cho một số chức năng)

| Phần mềm | Cần cho | Ghi chú |
|---|---|---|
| [Google Chrome Portable](https://portableapps.com/apps/internet/google_chrome_portable) | Đăng TikTok, Story, Stickman, AI voiceover của Smart cut, Research | Mỗi profile Chrome là một tài khoản riêng |
| [Ollama](https://ollama.com) + `ollama pull qwen2.5vl:3b` | Smart cut (không bắt buộc) | AI chạy trên máy, giúp chọn đoạn hay và đoán vật cần theo dõi chính xác hơn |
| Gemini API key (miễn phí) | Hashtag, Story, AI voiceover | Lấy ở [Google AI Studio](https://aistudio.google.com) → *Get API key* |
| Pixabay API key (miễn phí) | Stock footage trong Story | Đăng nhập Pixabay → trang *API docs*, key hiện ở đó |
| YouTube Data API v3 key (miễn phí) | Research | Google Cloud Console → bật *YouTube Data API v3* → *Credentials* → *Create API key* |

---

## 2. Thiết lập lần đầu (tab Settings)

Làm một lần, các chức năng phía sau sẽ dùng lại.

1. **Chrome Portable folder** → bấm **Choose folder**, chọn thư mục `GoogleChromePortable`. Các profile Chrome sẽ hiện ra trong mục **Profiles**.
2. Ở **Profiles**, chọn quốc gia mà VPN của từng profile phải hiện (app tự đoán từ tên profile, ví dụ `TT-JP-Leather` → JP). Nếu không dùng VPN thì chọn *No VPN check*.
3. Ở **Hashtags**, dán **Gemini API key** rồi bấm **Add key**. Nên thêm nhiều key: khi một key hết lượt miễn phí, app tự chuyển sang key kế tiếp.
4. Ở **Stock footage** (cho Story), dán **Pixabay API key** rồi bấm **Save key**.
5. Mở từng profile Chrome Portable và **đăng nhập sẵn**:
   - profile đăng TikTok: đăng nhập TikTok
   - profile dùng cho Story / AI voiceover: đăng nhập Google, mở thử [Flow](https://labs.google/fx/tools/flow) và [AI Studio](https://aistudio.google.com) một lần để đồng ý điều khoản
   - profile tên **Research**: đăng nhập TikTok, dùng cho chức năng Research

> ⚠️ **Tắt hết cửa sổ Chrome Portable trước khi app dùng Chrome** (đăng bài, Story, Research). App phải tự mở Chrome ở chế độ điều khiển. Chrome bạn mở tay thì app không điều khiển được.

---

## 3. Tải video

Các tab **YouTube**, **Facebook**, **Douyin**, **Instagram** dùng giống nhau:

1. Dán link kênh / trang / profile vào ô trên cùng, bấm **Fetch**.
2. Mỗi thẻ video hiện lượt xem (Douyin hiện lượt thích), **độ dài** (`1m30s`, `59s`…) và **thời gian đăng** (`6 hours ago`; rê chuột lên để xem ngày giờ chính xác).
3. Tick các video muốn lấy, bấm tải. Tên file đặt theo tiêu đề hoặc caption của video.
4. Video đã tải (hoặc đã bấm **Add to downloaded**) sẽ tự ẩn ở lần Fetch sau.

| Nền tảng | Dán link dạng | Ghi chú |
|---|---|---|
| **YouTube Shorts** | `https://www.youtube.com/@kenh/shorts` | |
| **YouTube video dài** | `https://www.youtube.com/@kenh` (không có `/shorts`) | Hiện tab Videos. Chọn một video rồi bấm **Smart cut** để cắt |
| **Facebook Reels** | `https://www.facebook.com/page/reels` | Bấm **Connect Facebook** để đăng nhập trong app trước |
| **Douyin** | `https://www.douyin.com/user/MS4wLjABAAAA...` | Chưa đăng nhập chỉ thấy khoảng 20 video mới nhất |
| **Instagram Reels** | `https://www.instagram.com/username/reels/` | Chưa đăng nhập chỉ thấy khoảng 12 reel mới nhất. Tải 1080p khi có |

YouTube Shorts không có sẵn độ dài và ngày đăng. Nếu đã nhập YouTube API key (key của Research) thì app điền hết một lần; nếu chưa có key thì app tra từng thẻ đang hiện trên màn hình, chậm hơn.

Nút **yt-dlp** ở góc trên bên phải dùng để cập nhật bộ tải. Khi YouTube tải lỗi, bấm nút này trước tiên.

![Video dài của một kênh YouTube: chọn một video rồi bấm Smart cut](docs/images/youtube-long.jpg)

---

## 4. Saved và Downloaded

- **Saved**: nút ★ cạnh nút Fetch lưu link kênh lại để lần sau mở nhanh.
- **Downloaded**: danh sách mọi video đã tải, kèm các profile TikTok mà video đã được đăng. Tick nhiều video rồi:
  - **Edit selected**: mở tất cả trong Editor (hàng đợi)
  - **Post selected**: đăng hàng loạt lên TikTok

---

## 5. Editor: chỉnh sửa video

Tab **Editor** có các chế độ trên thanh trên cùng: **Edit · Batch · Merge · Smart cut · Story · Stickman**.

![Editor với hàng đợi hai video: Apply to all, Export all, Post all](docs/images/editor.jpg)

### Edit (sửa từng video)

1. Bấm **Open video**, hoặc kéo thả file video vào cửa sổ.
2. Chỉnh ở panel bên phải:
   - cắt khung theo tỉ lệ hoặc tự do
   - zoom, có thể cho zoom chuyển động (*Animate zoom over the clip*)
   - xoay / lật, cắt đầu cuối (trim)
   - màu sắc và filter có sẵn, tốc độ, âm lượng
   - nhạc nền (*Mute original audio* để tắt tiếng gốc), fade
3. **Text và ảnh**: thêm bao nhiêu cũng được (banner trên/dưới, tên kênh, tiêu đề hook, logo…).
   - Bấm vào một lớp trên khung xem trước để chọn, rồi kéo đến chỗ muốn đặt.
   - Ảnh kéo được ra ngoài khung và phóng to đến 300%.
   - Ảnh luôn nằm dưới chữ.
   - Có sẵn font tiếng Nhật (hiện đầu danh sách font).
4. **Join clips at the end**: nối thêm clip vào cuối (outro, phần 2). Mọi chỉnh sửa áp dụng cho cả video sau khi nối.
5. Đặt **File name**. Nên giữ tick *Remove metadata*. Bấm Export.

![Ba lớp chữ và một logo, mỗi lớp được kéo vào vị trí trên khung xem trước](docs/images/editor-layers.jpg)

**Hàng đợi.** Khi mở nhiều video cùng lúc, mỗi video giữ chỉnh sửa riêng:
- **Apply to all**: chép chỉnh sửa hiện tại sang các video khác (trim vẫn riêng từng video).
- **Export all**: xuất lần lượt từng video.
- **Post all**: đăng các file đã xuất lên TikTok.

Undo/Redo và phím tắt: bấm nút bàn phím trên thanh Editor để xem (`Space` phát/dừng, `I`/`O` đặt điểm trim, `Ctrl+Z`/`Ctrl+Y`…).

### Batch

Lưu một bộ chỉnh sửa thành **preset**, rồi áp preset đó cho nhiều video một lần.

### Merge

Ghép nhiều clip thành một video. Chọn kiểu nền (nền mờ, viền đen, hoặc crop) và có thể bật crossfade giữa các clip.

---

## 6. Smart cut: cắt video dài thành video ngắn

Cắt một video ngang dài thành nhiều video ngắn: theo dạng **series Part 1, Part 2…** hoặc **best moments**. Không bao giờ cắt giữa câu, và có phụ đề chạy theo từng chữ. Phần AI chạy ngay trên máy bạn.

![Smart cut: video 13 phút được cắt thành Part 1/2 và Part 2/2](docs/images/smartcut.jpg)

### Cách dùng

1. Vào **Editor → Smart cut**, chọn nguồn bằng một trong ba cách:
   - **Choose video…**: chọn file trên máy
   - dán **link YouTube / Douyin** rồi bấm **Use link** (app tự tải về `<thư mục tải>\Smart cut\`)
   - bấm **Smart cut** trên một video dài trong tab YouTube hoặc Research
2. Chọn kiểu video ngắn (**Shorts**):
   - **Series (Part 1, 2…)**: giữ các đoạn quan trọng theo đúng thứ tự câu chuyện, chia thành N phần. Có thể hiện nhãn "Part 1/3" ở đầu mỗi phần.
   - **Best moments**: mỗi video là một bản tổng hợp các khoảnh khắc hay nhất, lấy đều từ đầu đến cuối video gốc.
   - **How many parts**: số video muốn tạo. **Length of each short**: 1 phút / 1:30 / 2 phút / 2:30.
3. Chọn **Frame** (tỉ lệ khung):
   - **9:16** (TikTok, Reels, Shorts)
   - **4:5** (feed Facebook / Instagram)
   - **4:3**
4. Chọn **Reframe** (cách lấy khung từ video ngang):
   - **Follow faces**: bám theo khuôn mặt. Hợp với video có người nói.
   - **Follow action**: bám theo chỗ có chuyển động (tay đang làm, xe đang rửa, người đang đi). Hợp với video **không có mặt người** (nấu ăn, ASMR, POV). Chạy chậm hơn nhưng chính xác.
   - **Centre**: lấy giữa khung.
   - **Fit + blur**: giữ nguyên cả khung trên nền mờ. Hợp với slide, quay màn hình, video nhiều chữ.
5. **Captions**: phụ đề sáng lên theo từng chữ đang đọc; chọn vị trí Bottom / Middle / Top.
6. **AI voiceover** (không bắt buộc): tick *Add an AI commentary over each clip*, rồi chọn **How much it talks**:

   | Lựa chọn | Hoạt động |
   |---|---|
   | **Read the text on the video** | AI đọc chữ có sẵn trên video (caption, chú thích), mỗi dòng đọc đúng lúc nó hiện ra. Hợp với video có chữ nhưng không có lời. |
   | **A little** | Chỉ khoảng 3 câu: hook, một nhận xét, một câu hỏi. Giữ được âm thanh gốc (ASMR). |
   | **A lot** | Bình luận suốt cả clip. |

   - **Commentary language**: ngôn ngữ đọc. Nếu chữ trên video đã đúng ngôn ngữ này thì app không dịch lại.
   - **Voice** / **How it reads**: chọn giọng AI Studio và cách đọc.
   - Cần: Gemini key và profile Chrome đã chọn ở tab **Story** (đăng nhập Google, đã mở AI Studio). Tiếng gốc của clip tự nhỏ đi khi giọng AI đọc.
7. **AI (runs on this computer)**:
   - **Speech model**: `small` (nhanh), `medium`, hoặc `large-v3-turbo` (chính xác nhất, cần card NVIDIA). Chọn *Off* nếu video không có lời; khi đó không có phụ đề.
   - **Spoken language**: để *Detect* hoặc chọn đúng ngôn ngữ của video.
   - **Pick the moments with a local LLM (Ollama)**: nếu đã cài Ollama, AI sẽ chọn đoạn hay và viết caption. Không cài thì app tự chọn bằng quy tắc có sẵn.
8. Bấm **Make clips**. Các clip được lưu trong thư mục `<tên video> - smart cut` cạnh video gốc. Bấm **Open all in Editor** để sửa tiếp hoặc **Post all to TikTok** để đăng.

![Tuỳ chọn Smart cut với Follow action](docs/images/smartcut-action.jpg)

**Mẹo**
- Lần chạy thứ hai trên cùng một video nhanh hơn nhiều, vì phần nhận giọng, cảnh cắt và chuyển động đã được lưu cache.
- Máy có card NVIDIA (CUDA 12 / cuDNN 9) thì nhận giọng nhanh hơn; không có thì app tự chạy bằng CPU.
- Lần đầu dùng mỗi speech model, app tải model về (vài trăm MB).

---

## 7. Story: kịch bản → video hoạt hình

Dán kịch bản, app làm ra một video dọc hoàn chỉnh:
- có nhân vật chính vẽ bằng Google Flow, cảnh chuyển động như hoạt hình vẽ tay
- xen stock footage thật
- có giọng đọc AI, nhạc nền và phụ đề

![Các khung hình của một video Story hoàn chỉnh](docs/images/story-frames.jpg)

**Cần chuẩn bị:**
- Chrome Portable có một profile **đã đăng nhập Google**, đã mở Flow và AI Studio một lần
- Gemini API key và Pixabay API key (tab Settings)

![Story: nhân vật, kịch bản và các cảnh, cài đặt giọng và nhạc](docs/images/story.jpg)

### Cách dùng

1. **Main character** (nhân vật chính):
   - Chọn **＋ New character**, nhập tên và mô tả ngoại hình (ví dụ *"an ordinary friendly man in his early 30s, plain teal t-shirt"*), rồi bấm **Draw in Flow**. Flow vẽ một sheet nhân vật gồm mặt trước, nghiêng 3/4, nghiêng, sau lưng.
   - Có thể nhập **Art style**, ví dụ *"3D animated cartoon, soft rounded shapes…"*. Bỏ trống thì dùng hoạt hình 2D.
   - Hoặc bấm **Use a picture…** để dùng ảnh nhân vật có sẵn.
   - Hoặc chọn **No character (scenes only)** để làm video chỉ có cảnh, không có nhân vật.
   - Nhân vật được lưu vào thư viện, lần sau chọn lại trong danh sách.
2. **Script** (kịch bản):
   - Nhập **tiêu đề** và dán **lời đọc**, đúng từng chữ, bằng tiếng Anh, mỗi câu một dòng.
   - Bấm **Split into scenes**: Gemini chia thành các cảnh, khoảng 1–2 câu một hình.
   - Sửa được từng cảnh: nội dung hình, tiêu đề mở đầu, bộ đếm DAY / LV, chữ nổi (*LEVEL UP!*), kiểu chuyển cảnh.
3. Panel bên phải:
   - **Google account**: chọn profile Chrome đã đăng nhập Google.
   - **Voice / How it reads**: giọng AI Studio và cách đọc. Nên chọn giọng sôi nổi và cách đọc nhanh.
   - **Music**:
     - *None*: không nhạc
     - *Make in Flow Music*: nhập prompt, nên bắt đầu bằng "Instrumental only, no vocals."
     - *My file*: dùng file nhạc của bạn
   - **Motion**: *Dynamic* (cắt cảnh, nhấn vào từ khoá, hiệu ứng ánh sáng) hoặc *Simple* (zoom chậm).
   - **Length**:
     - *Over 1 minute* luôn ≥ 1:02. Nếu lời đọc ngắn hơn, cuối video quay lại hình mở đầu. Muốn video đẹp thì nên viết kịch bản khoảng 210 từ.
     - *Short*: dài đúng bằng lời đọc.
   - **Stock footage**: xen cảnh quay thật từ Pixabay.
   - **Scene motion**: mỗi cảnh vẽ thêm 1–4 hình rồi phát lặp để tạo chuyển động. Đẹp hơn nhưng lâu hơn. *Scenes at once* là số tab Flow chạy song song; nếu Flow báo *unusual activity* thì giảm xuống.
   - **Captions**: bật/tắt phụ đề và chọn vị trí.
   - **Remove the corner mark**: xoá dấu góc của ảnh AI.
   - **2K pictures**: hình nét hơn nhưng lâu hơn.
4. Bấm **3 · Render video**. Video được đưa vào **Queue** (hàng đợi): có thể dán tiếp kịch bản khác và bấm Render tiếp. App xử lý lần lượt từng video.
5. Mỗi video xong có các nút **Open in Editor**, **Post to TikTok**, **Show file**. Bấm **Post all finished** để đăng hết những video đã xong.

**Lưu ý**
- Video lưu tại `<thư mục tải>\Story video\<tiêu đề>\<tiêu đề>.mp4`, cùng thư mục với hình, giọng, nhạc và `project.json`.
- Render lại cùng một tiêu đề sẽ **dùng lại** những gì không đổi. Cảnh chỉ được vẽ lại khi bạn sửa mô tả hình của cảnh đó.
- Video bị dừng hoặc lỗi giữa chừng thì bấm thử lại: app chạy tiếp từ chỗ dừng.
- Trong lúc Story chạy, **đừng đóng cửa sổ Chrome mà app mở** và đừng dùng profile đó cho việc khác.
- Nếu Flow / AI Studio hiện hộp thoại điều khoản, bạn bấm đồng ý trong cửa sổ Chrome; app sẽ chờ.
- Khi đăng TikTok, **bật nhãn "AI-generated content"**.

---

## 8. Stickman: video vẽ bằng code

**Editor → Stickman**: video dạng người que, mọi khung hình được vẽ bằng code, không dùng ảnh AI.

1. Nhập tiêu đề và dán lời đọc, rồi bấm **Split into scenes**. Gemini chọn một mẫu cảnh cho từng câu; bạn đổi được trước khi render.
2. **Voice**: chọn *AI Studio reads it* (cần profile Chrome đăng nhập Google) hoặc *My voice file*. Nếu dùng file giọng của bạn thì có thể để trống kịch bản: lời trong file sẽ thành kịch bản.
3. Chọn **Music**, bảng màu (**Look**), **Length**, **Captions**.
4. Bấm **2 · Render video**.

---

## 9. Đăng lên TikTok

![Đăng hai video theo lịch hằng ngày 11:00, 18:00 và 21:00](docs/images/post-many.jpg)

Cần làm xong [mục 2](#2-thiết-lập-lần-đầu-tab-settings): chọn thư mục Chrome Portable và đăng nhập TikTok trong từng profile.

### Đăng 1 video

Bấm nút **✈** (ở Downloaded, Batch, Merge hoặc Editor):
1. Chọn **Profile** và sửa **Title / caption**.
2. Bấm **# Hashtags**: Gemini gợi ý 5 hashtag phổ biến theo thị trường của profile (JP, US…).
3. Tick **Schedule** nếu muốn hẹn giờ: bước 5 phút, sớm nhất 15 phút từ bây giờ, xa nhất khoảng 30 ngày.
4. Tick **Stop before Post** nếu muốn tự kiểm tra trong Chrome rồi tự bấm Post.

### Đăng nhiều video

Dùng **Post selected** (Downloaded), **Post all** (hàng đợi Editor, Smart cut) hoặc **Post all finished** (Story):
- Mỗi video có caption và giờ đăng riêng.
- Rải giờ theo kiểu *every N minutes/hours* (cách đều từ một giờ bắt đầu), hoặc *each day at* giờ cố định, ví dụ `11:00, 18:00, 21:00`: 30 video sẽ được rải đều trong 10 ngày.
- **# Hashtags for all**: gợi ý hashtag cho tất cả video cùng lúc.

![Hộp thoại đăng: nút # Hashtags cạnh caption, hẹn giờ](docs/images/post-hashtags.jpg)

### App làm gì khi đăng

1. App mở Chrome Portable và chờ VPN báo đúng quốc gia đã đặt.
2. App mở TikTok Studio, điền video, caption, giờ hẹn, rồi bấm Post.
3. Chrome vẫn mở sẵn cho lần đăng sau.

> ⚠️ **Tắt hết Chrome Portable trước lần đăng đầu tiên.** Tự động đăng bài có thể vi phạm điều khoản của TikTok; bạn tự chịu trách nhiệm với tài khoản của mình.

---

## 10. Research: tìm kênh chưa có trên TikTok

Tìm các kênh YouTube Shorts đang lên trong một ngách hot mà **chưa có mặt trên TikTok**.

![Các ngách hot được chấm điểm cho thị trường US](docs/images/research-niches.jpg)

**Cần chuẩn bị:**
- YouTube Data API v3 key: dán vào ô trên cùng của tab **Research**. Muốn đổi key sau này thì bấm chip *API today*.
- Một profile Chrome Portable tên **Research** đã đăng nhập TikTok.

### Cách dùng

1. Chọn thị trường (US / UK / DE / JP / KR), bấm **Research niches**: app chấm điểm 10 ngách theo tốc độ tăng view. Bấm lại để chấm 10 ngách kế tiếp. Bạn cũng có thể tự gõ tên ngách.
2. Bấm **Find channels**: app lọc các kênh Shorts đủ điều kiện:
   - tạo trong 36 tháng gần đây
   - 2K–1M subscriber
   - ≥ 60 % là Shorts
   - còn hoạt động
   - đúng ngôn ngữ của thị trường
3. App kiểm tra tối đa 25 kênh trên TikTok, dùng chính ô tìm kiếm của TikTok: tìm theo handle, tên kênh, tiêu đề video, ảnh đại diện, và so sánh khung hình video.
4. Mỗi kênh nhận một kết luận:
   - **On TikTok**: đã có trên TikTok
   - **Likely on TikTok**: nhiều khả năng đã có
   - **Check suspects**: có tài khoản nghi ngờ, cần tự kiểm tra
   - **Only re-uploads**: chỉ có người khác đăng lại, chủ kênh chưa có
   - **Not on TikTok**: chưa có, đây là cơ hội
5. App dừng khi đã tìm được 5 kênh chưa có trên TikTok.

![Kết quả: các tài khoản TikTok tìm được và bằng chứng](docs/images/research-channels.jpg)

- Công tắc **Long-video channels**: tìm kênh video dài (4–20 phút, 20+ phút) để cắt bằng Smart cut. Mỗi kênh có nút **Smart cut** mở thẳng video.
- **Check on TikTok**: kiểm tra riêng một link kênh YouTube.
- Nếu TikTok bắt đăng nhập, kênh sẽ được đánh dấu **Not verified**: đăng nhập TikTok trong profile **Research** rồi chạy lại.
- Nếu TikTok hiện captcha, bạn tự giải trong cửa sổ Chrome; app sẽ chờ.
- Bước kiểm tra TikTok mất vài phút cho mỗi kênh. Nên bấm chạy rồi để máy tự làm.

---

## 11. Accounts, Sync, Logs

### Accounts

Bảng tính nhỏ để quản lý tài khoản, mỗi quốc gia một sheet (bấm **+ Sheet** để thêm). Cột mật khẩu được che, tick *Show passwords* để xem. Có thể dán một khối ô chép từ Google Sheets. Dữ liệu lưu **không mã hoá** trong `accounts.json` trên máy.

![Accounts: mỗi quốc gia một sheet, mật khẩu được che (dữ liệu mẫu)](docs/images/accounts.jpg)

### Sync (đồng bộ giữa 2 máy)

Nút **Sync** ở góc trên đồng bộ các dữ liệu: kênh đã lưu, video đã tải, accounts, lịch sử đăng TikTok, cache research, preset. Dữ liệu được **mã hoá** (AES-GCM) rồi lưu vào một **repo GitHub private**.

1. Tạo repo private (ví dụ `ten-ban/grabber-data`) và một fine-grained token chỉ có quyền với repo đó (*Contents: read and write*).
2. Trong **Sync**, nhập repo, token và passphrase (≥ 8 ký tự, giống nhau trên cả 2 máy).
3. **Upload** ở máy này, **Fetch** ở máy kia. File bị thay thế được giữ lại dưới dạng `*.before-sync`.

Đăng nhập, cookie và settings không được đồng bộ; mỗi máy giữ riêng.

![Hộp thoại Sync: repo private, token, passphrase, Upload và Fetch](docs/images/sync.jpg)

### Logs

Ghi lại các hoạt động: tải, xuất, Smart cut, Story, Research và từng bước đăng TikTok (kèm chi tiết lỗi). Có bộ lọc theo nguồn và lọc chỉ lỗi. **Khi gặp lỗi, mở tab Logs và chụp màn hình gửi cho người hỗ trợ.**

---

## 12. Câu hỏi thường gặp / lỗi hay gặp

| Hiện tượng | Cách xử lý |
|---|---|
| YouTube Fetch / tải bị lỗi | Bấm nút **yt-dlp** góc trên để cập nhật bộ tải, rồi thử lại |
| Facebook / Douyin / Instagram chỉ hiện ít video | Đăng nhập (Connect) trong app |
| "Chrome Portable is not answering" / app không điều khiển được Chrome | Tắt **hết** cửa sổ Chrome Portable rồi chạy lại |
| Đăng TikTok đứng ở bước kiểm tra VPN | Bật VPN trong profile đó, hoặc đặt đúng quốc gia / *No VPN check* ở tab Settings |
| Gemini báo hết lượt | Thêm nhiều Gemini key ở tab Settings |
| Story dừng vì Flow báo *unusual activity* | Đợi một lúc rồi bấm thử lại (app giữ các hình đã vẽ); giảm *Scenes at once* |
| Chữ tiếng Nhật / Hàn hiện ô vuông | Chọn font có ghi *(JP)* ở đầu danh sách font |
| Smart cut chạy lâu | Chọn speech model `small`; *Follow action* vốn chậm hơn *Follow faces*; lần chạy thứ hai trên cùng video sẽ nhanh hơn |

**Dữ liệu của app nằm ở đâu?**
- Cài đặt, lịch sử, log, model AI: `%USERPROFILE%\.yt-shorts-downloader\`
- Video Story và thư viện nhân vật: `<thư mục tải>\Story video\`

---

## 13. Dành cho người phát triển

### Phiên bản (edition)

`edition.py` chọn bản build:
- **owner** (branch `main`): đủ mọi chức năng, có tab **Keys** để tạo license key.
- **commercial** (branch `commercial`): bị khoá đến khi nhập key, không có Research / Smart cut / Story / Accounts / Sync.

Kích hoạt bản commercial:
1. Người mua gửi **Machine ID** hiện trên màn hình kích hoạt.
2. Bạn tạo key ở tab **Keys** hoặc bằng lệnh `python tools/keygen.py issue <MACHINE-ID> --note "tên"`.
3. Người mua dán key vào là xong. Key chỉ chạy trên đúng máy đó.

Khoá ký nằm ở `%USERPROFILE%\.grabber-keygen\private.key`: **ở ngoài repo, phải backup và không bao giờ chia sẻ.**

### Build file `.exe`

```bat
.venv\Scripts\python -m pip install pyinstaller
.venv\Scripts\python build.py
```

Kết quả nằm ở `dist\Grabber\`. Thêm `--no-shortcut` nếu không muốn tạo shortcut.

**Bản gửi cho người khác** (không có tab Keys, không khoá, mã nguồn được biên dịch):

```bat
.venv\Scripts\python -m pip install nuitka pyinstaller
.venv\Scripts\python build_release.py
```

Kết quả nằm ở `dist\release\Grabber\` và `dist\release\Grabber.zip`. Cần Visual Studio Build Tools (C++) cho Nuitka.

### Cấu trúc mã nguồn

| File | Vai trò |
|---|---|
| `app.py` | Backend và cửa sổ pywebview |
| `editor.py` | Pipeline ffmpeg (crop, màu, chữ/ảnh, nhạc, preset, merge) |
| `smartcut.py` | Smart cut: nhận giọng, quét cảnh/chuyển động, chọn đoạn, reframe, phụ đề, AI voiceover, render |
| `story.py` | Story: chia cảnh, xoá dấu góc, canh thời gian, phụ đề, bộ đếm, camera Dynamic, render |
| `stickman.py` | Video Stickman vẽ bằng code |
| `stock.py` | Stock footage cho Story (Pixabay) |
| `labs.py` | Điều khiển Google Flow, AI Studio, Flow Music qua Chrome Portable (CDP) |
| `hashtags.py` | Gợi ý hashtag bằng Gemini |
| `tiktok.py` | Đăng TikTok qua Chrome Portable (CDP) |
| `research.py` | Chấm điểm ngách, tìm kênh, kiểm tra TikTok |
| `facebook.py` / `douyin.py` / `instagram.py` | Lấy danh sách video bằng Playwright |
| `sync.py` | Đồng bộ dữ liệu mã hoá qua GitHub |
| `license.py` / `ed25519.py` / `edition.py` / `keygen.py` | License và phiên bản |
| `engine.py` | Cập nhật yt-dlp ngay trong app |
| `build.py` / `build_release.py` | Đóng gói `.exe` |
| `web/` | Giao diện |
| `docs/images/` | Ảnh minh hoạ trong README |

---

## Miễn trừ trách nhiệm

Chỉ dùng công cụ này với nội dung bạn sở hữu hoặc được phép tải. Tôn trọng điều khoản dịch vụ của YouTube, Facebook, Douyin, Instagram, TikTok, Google và luật bản quyền. Việc tự động hoá tài khoản có thể vi phạm điều khoản của các nền tảng; bạn tự chịu trách nhiệm với tài khoản mình dùng. Phần mềm được cung cấp nguyên trạng, cho mục đích cá nhân.
