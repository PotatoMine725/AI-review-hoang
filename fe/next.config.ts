import type { NextConfig } from "next";

// Bypass đăng nhập chỉ dành cho dev local: chặn cứng khi build/chạy production để không lọt lên môi trường thật.
if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_AUTH_BYPASS) {
  throw new Error("NEXT_PUBLIC_AUTH_BYPASS không được bật khi build production.");
}

const nextConfig: NextConfig = {
  devIndicators: false,
  // Các trang mock cũ đã bỏ; giữ đường dẫn cũ dẫn về khu làm việc mới.
  async redirects() {
    return [
      { source: "/creator/:path*", destination: "/app", permanent: false },
      { source: "/admin/:path*", destination: "/app", permanent: false },
    ];
  },
};

export default nextConfig;
