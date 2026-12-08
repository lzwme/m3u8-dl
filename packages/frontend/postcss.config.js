export default {
  plugins: {
    // Tailwind v4 由 @tailwindcss/vite 统一处理，这里不要再挂 @tailwindcss/postcss，
    // 也不要用 postcss-cascade-layers / postcss-nested：它们会把原生 @layer 改写成
    // 高特异性选择器，反而压掉组件内的 scoped 布局样式。
    autoprefixer: {}, // 将自动读取项目根目录的 .browserslistrc 配置
  },
}
