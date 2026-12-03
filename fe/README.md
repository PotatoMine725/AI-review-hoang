# AI-review-FE

Web app của **AI Review Content Factory & Affiliate Network**: giao diện mock Creator tạo video và Admin quản lý người dùng, token, gói đăng ký, PKB.

Backend, schema DB và tài liệu (PRD, ADR, log) nằm ở [AI-review-BE](https://github.com/PotatoMine725/AI-review-BE).

## Stack
Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui, pnpm.

## Cấu trúc

```
AI-review-FE/
├── src/
│   ├── app/             # App Router: layout.tsx, page.tsx, globals.css
│   ├── components/ui/   # component shadcn/ui (thêm bằng: pnpm dlx shadcn@latest add <tên>)
│   ├── features/        # (khi có) code theo tính năng: features/<module>/
│   └── lib/
│       ├── utils.ts
│       ├── api/         # (khi có) MỌI lời gọi HTTP tới worker/service đi qua đây
│       └── supabase/    # (khi có) client Supabase server + browser
├── components.json      # cấu hình shadcn/ui
├── .env.example
└── .github/             # CI (ci.yml), PR/issue template, CODEOWNERS
```

## Chạy local

Yêu cầu: Node.js 24, pnpm (phiên bản trong `packageManager` của `package.json`).

```bash
pnpm install
cp .env.example .env.local    # tùy chọn khi cấu hình kết nối; giao diện mock không cần backend
pnpm dev                      # http://localhost:3000
```

## Mô tả giao diện

Trang `/` dùng minh họa Creative bằng chữ trắng/bạc, nút phát và dải phim trên nền trong suốt để giới thiệu sáng tạo video sản phẩm cùng AI. Có thể đổi phong cách, khung hình và phát/tạm dừng chuyển động minh họa. Navigation trong suốt trên hero, có menu Cài đặt thả xuống để chuyển Việt/Anh và sáng/tối, cùng menu điều hướng di động. Các trang `/price` (gói minh họa và câu hỏi thường gặp), `/about` (giới thiệu Reviewlab) và `/credits` dùng chung header/footer với landing. Đăng nhập, đăng ký là các trang riêng không có navigation/footer, dùng cùng bảng màu xám/trắng của workspace, minh họa 3D nhân vật tương tác với video AI và các chi tiết bong bóng/ngôi sao nhẹ. Liên kết Crawl4AI nằm trong footer. Các trang này xem được khi chưa đăng nhập. Hình minh họa không gọi AI hoặc tạo video; navigation giữ đủ Home / Create / Price / About (có bản dịch Việt/Anh), bảng giá vẫn là dữ liệu mẫu, chưa có thanh toán.

Đăng nhập tại `/login`, đăng ký tại `/signup` bằng Supabase Auth (không còn tài khoản mẫu). Khi dev local có thể bật `NEXT_PUBLIC_AUTH_BYPASS=1` (xem `.env.example`).

Khu làm việc nằm dưới `/app` (cần đăng nhập), thanh bên gồm **Tạo video mới**, **Dự án**, **Video**, **Cài đặt**:

- `/app`: dán link sản phẩm để tạo dự án và chạy crawl ngay; bên dưới là các dự án gần đây.
- `/app/projects`: danh sách dự án kèm trạng thái và tìm kiếm.
- `/app/projects/<id>`: luồng chính, 4 bước **Sản phẩm → Kịch bản → Phong cách → Video**. Mỗi bước có một nút "Xác nhận và tiếp tục"; bước hiện tại suy ra từ dữ liệu (job crawl, trạng thái PKB, kịch bản, job video) nên tải lại trang vẫn đúng. Có thể bấm bước đã qua để xem lại và dựng thêm bản video khác.
- `/app/videos`: mọi video đã dựng xong từ mọi dự án (xem và tải MP4).
- `/app/settings`: tài khoản, giao diện sáng/tối, và mục Nâng cao (`assets_path`, `permitted_assets`) khi worker báo thiếu tài nguyên.

Các trang mock cũ (Creator/Admin/thư viện review dữ liệu mẫu) đã bỏ vì chưa có endpoint BE; `/creator/*` và `/admin/*` chuyển hướng về `/app`. Khu `/app` hiện chỉ có tiếng Việt.

Kiểm tra: `corepack pnpm test`, `corepack pnpm lint`, `corepack pnpm exec tsc --noEmit`. Khi dev server đang chạy, dùng `node tests/landing.browser.cjs` để kiểm tra landing, navigation, Việt/Anh, giao diện và đăng nhập. Có thể đặt `TEST_BASE_URL` khi server dùng host/cổng khác.

## Tài liệu

- [CONTRIBUTING.md](CONTRIBUTING.md): Git flow, commit, PR, Definition of Done
- [AI-review-BE/docs](https://github.com/PotatoMine725/AI-review-BE/tree/dev/docs): PRD, API contract và tài liệu backend
