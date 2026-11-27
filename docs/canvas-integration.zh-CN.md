# 现有画布怎么接 ClayCue

[English](canvas-integration.md) · 简体中文 · [返回首页](../README.zh-CN.md)

画布管分镜和资产，导演台管一场戏里的演员、布景和机位。两边交接两个文件：项目 JSON 是可编辑的底稿，MP4 是这一版的预览。只有视频，不能还原演员走位和机位。

下面的接法依据各工具的官方文件格式和扩展接口，不是 ClayCue 已实测或认证的插件名单。下载示例画布时，请在 GitHub 的文件页下载原始 `.canvas` 文件，不要把网页另存为 HTML。

| 你手里是什么画布 | v0.1.0 能怎么接 | 谁负责放回画布 |
| --- | --- | --- |
| 支持 MP4 的现成白板或工作流 | 保存项目、导出视频，再挂到分镜旁 | 使用者手动添加 |
| 能读取项目文件的本地应用 | 调现有命令，把已经保存的场景渲染为 MP4 | 你的应用保存视频、更新卡片 |
| 你能改代码的网页画布 | 增加导演台卡片，分别挂项目和预览 | 节点和上传由画布方实现。本版没有一键打开指定场景或自动回传。 |

## 不写代码，先接一次

**Obsidian Canvas。** 从[示例发布页](https://github.com/Tsunami1212/claycue/releases/tag/v0.1.0)下载 `loading-bay.mp4`、`loading-bay.json`，再下载[示例画布](examples/loading-bay.canvas)。三个文件保持原名，都放在一个空 Obsidian 库的**根目录**。打开 `loading-bay.canvas`：一张文字卡讲这个镜头，视频是媒体卡，JSON 是附件。要改戏，启动 ClayCue，点「打开」选择这个 JSON；改好后保存项目、导出同版 MP4，给分镜附上这一对新文件。Obsidian 不必能预览 JSON；能否播放视频也取决于设备解码器。参见[官方 Canvas 帮助](https://obsidian.md/help/plugins/canvas)、[支持的格式](https://obsidian.md/help/file-formats)和 [JSON Canvas 文件节点规范](https://jsoncanvas.org/spec/1.0/)。

**ComfyUI。** 若所用版本有内置 [Load Video](https://docs.comfy.org/built-in-nodes/LoadVideo) 节点，在文件选择器上传 MP4，或者把视频放到该实例的 input 目录再选中。其 `VIDEO` 输出接到支持这个类型的下游节点。把 ClayCue JSON 单独留存，它不是 ComfyUI 工作流，也不是 Load Video 的输入。选择视频不等于运行下游模型。

**其他在线画布。** 如果能上传视频，但不能挂 JSON，就把 MP4 放在分镜旁，项目放到团队有权限的共享素材目录，在卡片里写同版文件链接。这样不需要插件。平台没开放扩展接口时，不应把文件互通说成已经支持内嵌或自动回传。

## 给自有画布做一张导演台卡片

下面是建议的**画布侧**数据结构，不是 ClayCue 已发布的接口或返回值：

```json
{
  "id": "shot-07",
  "type": "director",
  "data": {
    "revision": 3,
    "sceneAssetId": "shot-07-r3-project",
    "previewAssetId": "shot-07-r3-video"
  }
}
```

1. 卡片上放「下载可编辑项目」「附上新版」「播放上次预览」三个操作。新分镜可以没有资产。提供本机启动命令和可复制的地址，让用户在新标签的地址栏打开。续改时，先从卡片下载底稿，再在导演台点「打开」。只打开工作台看到的是它自己的本机草稿，不会自动定位到该节点。
2. 返回画布时，用户选择这次保存的 JSON 和导出的 MP4，用画布原有的素材上传和权限检查接收。两个文件都成功后，把它们的持久资产 ID 一起写回原节点。不要把网格塞进整张画布的数据里，也不要把临时下载地址当资产 ID。
3. 新版没传完，旧版仍能播放。只改了项目、没重新导出视频时，标明「预览待更新」。写回前比较节点版本，避免两个人同时改戏时覆盖对方。

用 [React Flow](https://reactflow.dev/learn/customization/custom-nodes)，在 `nodeTypes` 注册自定义节点，按钮和预览放在节点组件里，资产引用放在 [`node.data`](https://reactflow.dev/api-reference/types/node)。如果下游要消费视频，可为预览资产加输出连接点；实际取文件和检查下游类型仍由画布负责。

用 [tldraw SDK](https://tldraw.dev/docs/shapes)，通过 `ShapeUtil` 和 `shapeUtils` 注册一张导演台卡片，在可序列化的属性里存项目引用。视频进入画布的[资产存储](https://tldraw.dev/docs/assets)，由卡片或视频图形按 ID 引用。这是给**你自己的 SDK 应用**做扩展，不是给 tldraw 官网安装插件。

## 可以先自动化哪一步

如果画布是桌面应用，或你控制一段可信的本机程序，可以直接用已有导出命令。从 ClayCue 仓库目录运行：

```sh
node scripts/export.mjs examples/loading-bay.json shot-07-r3.mp4
```

输出路径必须是新文件。[导出器](../scripts/export.mjs)会校验场景，用 ffprobe 核对成片。进程返回 0 后再把视频挂回节点。需要 Node.js 22 或以上、带 `libx264` 的 FFmpeg 和 ffprobe。导出读取项目里已经保存的网格，不需要再次调用 Blender、启动工作台服务或填写 API Key。桌面应用启动进程时，把路径作为独立参数传递；网页本身不能直接运行本机命令。

## 哪些还需要开发

[本机服务](../studio.py)只监听回环地址，检查 Host 和 Origin，拒绝标记为跨站的请求，写请求需要会话请求头，也禁止放进 iframe（`frame-ancestors 'none'`）。从在线画布直接点外链也可能被浏览器标记为跨站；复制地址后在新标签的地址栏打开，不必让画布获得访问本机服务的权限。每个人电脑上的 `127.0.0.1` 都是他自己的电脑。

v0.1.0 没有打开指定项目的深链接、`postMessage` 消息通道、回调或多人云端 API。若要求「点原节点就恢复这场戏，保存后自动回来」，下一步应做经用户配对的本机程序，或画布方自己的鉴权项目服务。每次交接只针对特定用户、项目、节点和版本；凭证要过期，重复送达只更新同一版。模型 Key 不能写进画布，模型调用仍由用户明确发起。不要关闭上述防护或把本机服务用隧道暴露到公网。

验收一个接入时，用返回的 JSON 再开同一场戏，移走一个道具，把两个新版文件挂回原卡片，在那里播放新镜头。删掉一张卡片，也不应误删其他分镜仍在用的资产。[场景格式与限制](format.zh-CN.md) · [开源许可证](../LICENSE)。
