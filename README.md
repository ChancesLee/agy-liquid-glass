# agy-liquid-glass

基于 **Google Antigravity 2.0** 官方插件（`plugin.json` + `sidecars`）与本地 CDP 渲染注入的独立插件，将 Kollektiva 的**液态玻璃视觉体系**与**本地只读上下文 / 速度 / 用量监控面板**带入 Antigravity。

## 核心能力

1. **100% Kollektiva 液态玻璃质感**
   - 完整移植 Kollektiva 日间暖米灰 / 夜间深炭径向光影棚底色（`.cast-light` + `.cast-shade`）与双套玻璃变量；
   - `backdrop-filter: blur(18~32px) saturate(190~200%)` + 4 层内折射光晕（`--studio-glass-edge`）+ `1px` 斜角高光描边（`--studio-glass-rim`）+ `0.5px` 卡片光学微边 + 柔和白色焦点环；
   - 分段导航自带 JS 计算的**弹性滑动玻璃胶囊**（`260ms` spring 过渡）；
   - 完整保留 `prefers-reduced-transparency`、`forced-colors` 与 `prefers-reduced-motion` 无障碍降级。
2. **输入框遥测胶囊**
   - 上下文窗口圆环（百分比 + 点击展开分类拆解与 Token 明细）；
   - 实时生成速率（`tok/s` + 点击展开均速、首字延迟 TTFT、缓存命中率与近期速率柱图）。
3. **左侧栏「Liquid Glass」6 页签工作台**
   - **概览**：请求数、Token 拆解、缓存命中与估算节省、平均速度、近 14 天活动柱图、分模型统计表；
   - **请求事件**：按模型/会话关键词过滤的最新 200 次请求流水；
   - **错误事件**：报错与重试分类汇总及明细日志；
   - **额度**：基于本地 SQLite 历史用量与参考预算的 5 小时 / 周限额节奏估算；
   - **价格**：可在线修改并持久化的分模型输入 / 缓存 / 输出单价表（支持 USD / CNY）；
   - **设置**：实时切换主题、调节玻璃模糊强度（50%–130%）、开关输入框指标胶囊与预算参考。

## 合规与安全边界

- **不修改安装包**：不改动 `app.asar` 或任何官方程序二进制，不影响 macOS 应用签名；
- **零凭据接触**：不读取、导出或复用任何官方 OAuth Token，不向外部接口发起代理或轮询；
- **只读快照解析**：通过 Node.js 原生 `node:sqlite` 复制只读临时快照读取本地 `~/.gemini/antigravity/conversations/*.db`，读完立即清理，绝不锁库或写入官方数据库；
- **无第三方依赖**：纯 Node.js >= 22.13（`node:sqlite` + 原生 `WebSocket`）。

## 安装与卸载

```bash
# 安装并自动启用（可选附加 --disable-powertools 停用旧插件避免界面重复）
node scripts/install.mjs --disable-powertools

# 卸载并恢复（可选附加 --restore-powertools 恢复旧插件）
node scripts/uninstall.mjs --restore-powertools
```

若重启 Antigravity 后未看到样式挂载，请确认客户端带调试端口启动：

```bash
# macOS
open -a Antigravity --args --remote-debugging-port=0
```
