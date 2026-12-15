# BookVault

本地优先的网页收藏夹。书签、图标、访问统计与使用深度都存在浏览器里，可选把 JSON 备份到你指定的文件夹。
<img width="1910" height="925" alt="image" src="https://github.com/user-attachments/assets/bc477503-dd0a-4a00-a6a6-9159e1245254" />
<img width="1920" height="930" alt="image" src="https://github.com/user-attachments/assets/7ee50df5-5cfb-4aed-a06b-6a13dc5987fa" />

![License](https://img.shields.io/badge/license-MIT-blue)
![Platform](https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-green)

## 功能

- **书签管理**：文件夹嵌套、拖拽排序、收藏、搜索、右键菜单
- **网站图标**：自动拉取并缓存 favicon，失败时有字母兜底
- **ASCII 开屏**：可交互的字符散射动画，点击或等待后进入主界面
- **深色 / 浅色**：主题色可切换；暗色模式可选降雪背景
- **访问统计**：总点击、活跃站点、本周点击与排行
- **使用深度**：按打开时长可视化每日使用强度（3D 图表）
- **备份 / 导入**：合并书签与深度数据为单一 JSON；可配置备份文件夹后一键写入

数据默认保存在 `localStorage`，不依赖账号与云服务。

## 快速开始

### 方式一：直接打开（最简单）

用 **Chrome** 或 **Edge** 打开 `index.html` 即可使用。

> 部分能力（文件夹备份）依赖 File System Access API，请优先使用 Chromium 内核浏览器。

### 方式二：本地静态服务

```bash
# 任意静态服务器均可，例如：
npx --yes serve -l 5173 .
# 或
python -m http.server 5173
```

浏览器访问：`http://localhost:5173`

### 方式三（可选）：带 API 的本地服务

若需要通过 HTTP 把备份写到项目内 `backup/` 目录：

```bash
node server.mjs
```

访问：`http://localhost:5173`

日常「只在浏览器里用」不必跑 Node；在设置里选择备份文件夹后，点击 **备份到文件夹** 即可。

## 备份说明

1. 打开侧栏 **控制台**
2. **选择备份文件夹**（例如仓库里的 `backup/`，或任意目录）
3. 需要备份时点击 **备份到文件夹**

会写入：

- `bookvault-latest.json` — 最新一份
- `bookvault-时间戳.json` — 带时间的快照

JSON 结构概览：

```json
{
  "type": "bookvault-bundle",
  "version": 1,
  "exportedAt": "...",
  "bookmarks": { "type": "folder", "id": "root", "children": [] },
  "depth": { "type": "bookvault-depth", "days": {} }
}
```

可用同一文件通过 **导入 JSON** 恢复。

未配置文件夹时，备份会改为浏览器默认下载。

## 项目结构

```
Vaults/
├── index.html          # 主页面
├── style.css           # 样式
├── script.js           # 主逻辑（书签 / 设置 / 开屏）
├── backup.js           # 备份（文件夹写入 / 下载）
├── snow.js             # 暗色降雪叠加
├── depth.js            # 使用时长采集
├── depth-embed.html    # 深度可视化嵌入页
├── depth-viz.js / css  # 3D 深度图表
├── server.mjs          # 可选：静态文件 + /api/backup
├── BookVault.ico
└── backup/             # 建议的备份目录（可自选）
```

## 使用提示

| 操作 | 说明 |
|------|------|
| 开屏 | 移动光标推散字符；点击 / Enter / 等待后进入 |
| 侧栏 | 右上角面板按钮可收起为图标栏 |
| 剪贴板 | 设置中开启后，仅在已授权时自动填 URL，不反复弹窗 |
| 降雪 | 仅暗色模式；设置里可开关 |
| 首字母 | 可选把书签英文名规范为首字母大写 |

## 技术栈

- 原生 HTML / CSS / JavaScript（无构建步骤）
- `localStorage` 持久化
- Canvas ASCII 开屏、WebGL2 降雪
- Three.js（使用深度 3D 图，由嵌入页加载）
- File System Access API（可选文件夹备份）

## License

MIT
