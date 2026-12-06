import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f3f0e8",
        card: "#fffcf7",
        ink: "#1e1a16",
        muted: "#6b645c",
        line: "#e2dcd2",
        accent: "#0c5c56",
        slack: "#e5f4ee",
        slackink: "#0f6b4c",
        ok: "#f8efd8",
        okink: "#7a5b16",
        over: "#f8e2de",
        overink: "#8f2d24",
        leave: "#ece8e1",
        leaveink: "#5c564e",
      },
      fontFamily: {
        sans: ["Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
