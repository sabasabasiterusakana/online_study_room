import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@manabi/study-core"],
  devIndicators: false,
};

export default nextConfig;
