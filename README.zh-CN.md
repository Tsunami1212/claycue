# ClayCue 排演台

[English](README.md) · 简体中文

**ClayCue 是一个带建模 Agent 的 3D 导演台，给已经在画布上做分镜的团队用。** 剧本、参考图和评审意见留在原画布。需要试一个镜头时，到导演台摆演员、排走位、切机位。场景里少一道门或一排货架，可以让 Agent 出方案，再由 Blender 搭出来给你看。

一次排演带回**两个文件**：MP4 放回画布给人看，`.claycue.json` 留着下次改戏。v0.1.0 靠这两个文件和现有画布配合，也能独立使用。它还不是装到任意画布就能用的插件，不会自动把结果写回原节点。

[怎么接已有画布](docs/canvas-integration.zh-CN.md) · [配置建模 Agent](docs/model-setup.zh-CN.md) · [项目介绍](docs/about.zh-CN.md)

[![装卸间里的两名演员：一人走过检验架，向另一人靠近。](docs/media/loading-bay.jpg)](docs/media/loading-bay.mp4)

[下载这段 5 秒的白模视频和可编辑场景](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0)。发布页里的 `loading-bay.json` 就是可编辑项目，不用改名。开头是入场全景，到第 72 帧切近。检验架和门口的两根护柱是 Blender 根据**固定示例**搭出来的，没有调用模型。打开项目移走架子，演员还是在原来的位置碰面。

## 在已有画布里怎么用

- **用现成工具：** 在 Obsidian Canvas 里把 MP4 放成媒体卡；在带有 `Load Video` 节点的 ComfyUI 工作流里，把它作为视频输入。JSON 一起留存，改镜头时再用。接入指南附有一张能和发布页两个示例文件配套使用的 Obsidian 画布。
- **开发自己的画布：** 可以在 React Flow 节点或 tldraw 卡片上分别保存项目和预览视频的资产引用。[接入指南](docs/canvas-integration.zh-CN.md)写了哪些需要画布侧开发。如果只想让本机程序从项目文件导出视频，已有命令可用。

## 在本机打开

下载并解压[源码](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0)，或者克隆仓库。在包含 `studio.py` 的目录运行：

```sh
python3 studio.py
```

新开一个浏览器标签，在地址栏输入 `http://127.0.0.1:4173/`。端口被占用时可运行 `python3 studio.py --port 4180`，用终端打印的地址。不需要主站账号，也没有 npm 或 pip 依赖要装。工作台界面为中文。

| 你想做什么 | 本机需要什么 |
| --- | --- |
| 摆演员、取景、保存项目 | Python 3.9 或以上、现代桌面浏览器 |
| 把提案搭成布景 | Blender 4.5 LTS；将可执行文件放在 PATH 上，或用 `CLAYCUE_BLENDER` 指定 |
| 导出 MP4 | Node.js 22 或以上、PATH 中的 FFmpeg（带 `libx264`）和 ffprobe |
| 按自己的文字或参考图生成提案 | 兼容 Chat Completions 的模型服务、模型 ID 和自己的 API Key；发图需要视觉模型 |

## 第一次排演

1. 在「场景清单」点演员，进「对象」修改走位终点，拖动播放头查看位置。
2. 在「自由视角」里环绕取景，移到还没有切点的帧，点「插入镜头」。切到「镜头视角」查看实际会导出的画面。
3. 在「布景提案」点「载入示例提案」，再点「用 Blender 生成预览」。点「采用布景」才会写入项目，可以一次撤销；不合适就点「放弃提案」。Agent 只能增加布景，不能改走位或机位。
4. 「保存」下载含网格的项目文件。「导出 MP4」完成后点「下载 MP4」。视频按镜头序列输出，不跟随自由观察视角。

要让 Agent 响应新指令，把 `.env.example` 复制为 `.env`，填好供应商配置并重启，切到「使用已配置的模型」。只有明确点击请求才会发送。[发送哪些内容、什么时候需要 Key、谁收费](docs/model-setup.zh-CN.md)。

## 白模视频的范围

每段 1 至 20 秒。演员在两个地面标记之间走直线，镜头按切点切换。输出是 960 × 540、24 fps 的无声 H.264 MP4。Blender 负责做道具网格，工作台负责画面，FFmpeg 负责编码。没有面部表演、物理碰撞或照片级渲染。

[场景文件与导出命令](docs/format.zh-CN.md) · [源码及示例来源](NOTICE.md) · [GPL-3.0-or-later](LICENSE)
