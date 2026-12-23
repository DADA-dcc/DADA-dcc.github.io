# 平台短片日更

DSH 调度在北京时间 20:00 启动。调度使用已登录的 Tabbit 会话生成并导出成片。审核成片的画面、声音及实际制作署名后，在最新发布基线的站点 checkout 中运行以下命令。输入 MP4 和 PNG 取自站点目录以外的本地文件。

```sh
python scripts/publish_platform_film.py --platform muse --slug after-the-last-bus --title '末班之后' --credit 'Muse' --video ../xs-platform-films/muse/after-the-last-bus.mp4 --poster ../xs-platform-films/muse/after-the-last-bus-poster.png --approved
```

`--platform` 可选 `claude`、`gemini` 或 `muse`。`--slug` 对同一作品保持稳定。`--credit` 填可公开的实际工具及分工，例如 `Google Flow / Veo 3.1 Lite` 或 `Claude / XS（声音）`。输入需要 FFmpeg、FFprobe 和 Python 3.11+。视频为 H.264（yuv420p）MP4，音轨如有则为 AAC，海报为 PNG。

- `added` 返回 `changed`，包含栏目页、原始成片和海报。汇总当日新增文件后，在完整 checkout 运行 `node .github/scripts/build-sitemap.mjs`，将生成后有变化的 `sitemap.xml` 和 `.github/sitemap-state.json` 一并纳入候选。验证通过后由调度的发布步骤走现有主线发布流程。
- `duplicate` 返回已存在的作品路径和空 `changed`。可用上面的命令重跑验证。相同视频字节即使更换作品标识，也只收录一次。
- `skipped` 表示平台尚无成片。仅生成脚本等情况运行 `python scripts/publish_platform_film.py --platform gemini`，原栏目保留。
- `blocked` 返回非零状态及原因。保留上次已发版本，报告失败的平台。遇到入库锁时，先确认是否有其他任务正在写同一 checkout。

脚本只写本地候选文件。Git 发布身份由现有发布流程提供，Tabbit 登录始终由浏览器会话持有。
