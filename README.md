<p align="center">
  <img src="icons/icon-preview.png" width="88" alt="LumaSwitch icon">
</p>

<h1 align="center">LumaSwitch</h1>

**项目介绍 / Project website:** [简体中文](https://suboy1219.github.io/suboy/tools/luma-switch/) · [English](https://suboy1219.github.io/suboy/en/tools/luma-switch/)

**LumaSwitch is a Chrome Manifest V3 extension for switching website light and dark modes while preserving media colors and existing dark areas.**

<p align="center">
  <strong>Light and dark themes for the web, without the glare.</strong><br>
  一键切换网页明暗外观，并保留那些本来就该是深色的区域。
</p>

<p align="center">
  Manifest V3 · Chrome 111+ · No telemetry · Current version 1.0.7
</p>

<p align="center">
  <a href="#zh">简体中文</a> · <a href="#en">English</a> · <a href="CHANGELOG.md">Changelog</a> · <a href="PRIVACY.md">Privacy</a>
</p>

## Preview / 效果预览

<table width="100%">
  <tr>
    <td width="50%" align="center"><img src="docs/images/demo-light.png" alt="LumaSwitch light mode preview" width="480"></td>
    <td width="50%" align="center"><img src="docs/images/demo-dark.png" alt="LumaSwitch dark mode preview" width="480"></td>
  </tr>
  <tr>
    <td align="center"><sub>Light mode / 亮色</sub></td>
    <td align="center"><sub>Dark mode / 暗色 · native dark sidebar preserved</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/options.png" alt="LumaSwitch settings page" width="680">
</p>
<p align="center"><sub>Settings / 设置页 · smart region compensation, media preservation, per-site overrides, GitHub link and manual update check</sub></p>

> **Privacy note / 隐私说明**<br>
> The dashboard screenshots use a fictional local demo page; the settings screenshot contains no account data. No real account, URL, payment, or browsing data is included.<br>
> 页面效果图来自本地虚构演示页；设置截图不包含账号数据。所有图片均不含真实账号、网址、支付或浏览数据。

<a id="zh"></a>

## 简体中文

### 简介

LumaSwitch 是一个轻量的 Chrome Manifest V3 扩展，用来把普通网页切换为暗色或亮色外观。它不注入第三方脚本，不加载远程代码，也不收集浏览数据。

### 功能

- **自动 / 亮色 / 暗色 / 原色** 四种模式。
- **智能反转**：检测网页原生明暗，只在必要时应用 `invert(1) hue-rotate(180deg)`，避免把原生深色网站反向变亮。
- **智能区域补偿**：识别原生深色侧边栏、页头、左上品牌区和大色块，单独抵消反色，避免深色区域被翻成亮色。
- **iframe 统一处理**：整页只反色一次，内嵌表单和支付框不会因多层反色出现黑底黑字；内嵌内容随整页一起切换。
- **媒体保色**：图片、视频、Canvas、元素背景图和装饰性伪元素背景保持原色。
- **网站独立设置**：为单个网站保存例外，不影响其他网站。
- **系统主题联动和快捷键**：自动模式跟随系统；`Alt + Shift + D` 快速切换当前网站。
- **Chrome 同步**：设置保存在 `chrome.storage.sync`，登录 Chrome 同步时可在设备间同步。

### 安装

1. 打开 `chrome://extensions/`。
2. 打开右上角的 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择本目录。
4. 建议将 LumaSwitch 固定到工具栏，然后刷新已经打开的网页。

修改代码后，在 `chrome://extensions/` 点击扩展卡片上的刷新按钮，再刷新目标网页。

### 使用

1. 点击工具栏中的 LumaSwitch 图标。
2. 选择 **自动**、**亮色**、**暗色** 或 **原色**。
3. 打开 **仅此网站** 后，当前模式只保存给当前网站。
4. 在设置页管理网站例外、媒体保色和智能区域补偿。

快捷键可在 `chrome://extensions/shortcuts` 中修改。

### 隐私与权限

LumaSwitch **不收集、不出售**个人数据，不上传网页内容或外观设置，也没有分析、广告或遥测代码。

弹出面板和设置页提供“GitHub 项目主页”和“检查更新”。仅点击检查时连接 GitHub API，比对当前版本与最新正式版；有新版时提供发布页下载链接，安装仍由你手动完成。网络失败或请求受限会显示提示，不影响外观设置。

| 权限 | 用途 | 数据处理 |
| --- | --- | --- |
| `storage` | 保存外观、网站例外和显示选项 | 只保存设置；可能通过 Chrome 自身同步 |
| `activeTab` / `scripting` | 为已打开页面补充注入主题 | 在本地修改页面外观 |
| `<all_urls>` | 在普通网页中应用主题 | 颜色检测和主题处理只在本地完成 |

- 扩展不读取输入框内容、密码或支付信息，也不保存网页截图。
- 网站独立设置会保存该网站的 `origin`；用户可随时在设置页清除。
- 主题和区域补偿全部在浏览器本地执行，不请求远程服务。
- 本仓库中的效果图来自虚构演示页，不含真实账号、网址、支付或浏览数据。

完整说明见 [PRIVACY.md](PRIVACY.md)。

### 工作原理

内容脚本采样视口背景和文字颜色，判断网页原生明暗，再决定是否应用反转滤镜。对于混合明暗页面，区域补偿会识别侧边栏、页头、左上品牌区等原生深色区域并再次反转，让这些区域保持原样。媒体保色会单独抵消图片、视频、Canvas、元素背景图和装饰性伪元素背景的反色，保留原始色彩。内嵌 iframe 由整页滤镜统一处理，不再单独反色，避免嵌套框架重复反色造成黑底黑字。

### 已知限制

- `chrome://` 内部页面、Chrome 应用商店、内置 PDF 查看器等受保护页面无法修改。
- 极少数依赖 WebGL、复杂合成层或固定定位布局的网页，在滤镜模式下可能出现轻微视觉差异；可切换为 **原色**。
- 智能反转基于视口颜色采样，背景图很多或颜色极不均匀的页面可能需要手动选择外观。
- 区域补偿只处理视口中较大的纯色或半透明色块，以及贴近左上角的紧凑品牌区；纯图片背景、Canvas 绘制区域和打开中的弹层不会自动补偿。图片背景的颜色由「保留媒体原色」单独处理。
- 内嵌 iframe 统一跟随整页反色；原生深色 iframe 可能被一并调亮，内部媒体也不一定保留原色。
- 网站设置按 `origin` 保存；所有 `file://` 本地页面共用一个设置。

### 打包与发布

Chrome 扩展不需要编译。运行发布打包脚本即可生成可上传到 Chrome 应用商店的 ZIP：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

输出：

- `dist/lumaswitch-<版本>.zip`
- `dist/lumaswitch-<版本>.zip.sha256`

Chrome 应用商店需要在 [开发者后台](https://chrome.google.com/webstore/devconsole) 手动上传 ZIP 并提交审核；上传需要扩展所有者的开发者账号。

### 项目结构

```text
lumaswitch/
├─ manifest.json       扩展清单
├─ background.js       快捷键与动态注入
├─ shared.js           设置存储和公共工具
├─ content.js          明暗检测与区域补偿
├─ content.css         页面主题样式
├─ popup.html/css/js   工具栏弹窗
├─ options.html/css/js 设置页
├─ icons/              扩展图标与图标源文件
├─ docs/images/        README 效果图
├─ scripts/package.ps1 发布打包脚本
├─ CHANGELOG.md        版本记录
├─ PRIVACY.md          隐私政策
└─ README.md           中文 / English 说明
```

### 环境

- Chrome 111 或更高版本（Manifest V3）。
- 运行扩展无需 Node.js 或 npm；发布包由 PowerShell 脚本生成。

<a id="en"></a>

## English

### Overview

LumaSwitch is a lightweight Chrome Manifest V3 extension that switches ordinary web pages between light and dark themes. It uses no third-party runtime code, performs page processing locally, and does not collect browsing data.

### Features

- **Auto / Light / Dark / Off** modes.
- **Smart inversion**: detects the page's native polarity and only applies `invert(1) hue-rotate(180deg)` when needed.
- **Smart region compensation**: preserves native dark surfaces such as sidebars, headers, and compact top-left brand areas when the rest of the page is inverted.
- **Unified iframe handling**: the page is inverted once, so embedded forms and payment frames no longer become dark-on-dark through stacked inversions.
- **Media preservation**: images, video, Canvas, element background images, and decorative pseudo-element backgrounds retain their original colors.
- **Per-site overrides**, system theme following, `Alt + Shift + D` switching, and Chrome Sync storage.

### Install

1. Open `chrome://extensions/`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this repository.
4. Pin LumaSwitch to the toolbar and refresh any open tabs.

### Usage

Click the toolbar icon and choose **Auto**, **Light**, **Dark**, or **Off**. Enable **Only this site** to keep an override for the current website. The options page manages site exceptions, media preservation, and smart region compensation.

### Privacy & permissions

LumaSwitch **does not collect or sell personal data**, or upload page content or appearance settings. It contains no analytics, ads, or telemetry.

The popup and settings page include a GitHub project link and a Check for updates button. Only clicking the button contacts GitHub for the latest stable release; a newer version offers a release-page link for manual installation. Network errors do not affect appearance settings. GitHub receives normal connection information such as your IP address; see [PRIVACY.md](PRIVACY.md).

| Permission | Purpose | Data handling |
| --- | --- | --- |
| `storage` | Save appearance, exceptions, and display options | Settings only; may sync through Chrome Sync |
| `activeTab` / `scripting` | Add the theme to already-open tabs | Local page styling only |
| `<all_urls>` | Apply themes to ordinary web pages | Color detection and theming stay local |

- The extension does not read form values, passwords, or payment information, and does not capture screenshots.
- Per-site overrides store the site `origin`; they can be cleared from Settings at any time.
- Theme processing runs entirely in the browser; no remote service is contacted.
- README screenshots are generated from a fictional demo and contain no real account, URL, payment, or browsing data.

See [PRIVACY.md](PRIVACY.md) for the full policy.

### How it works

The content script samples viewport backgrounds and text colors to estimate the native theme. Smart region compensation samples prominent surfaces and counter-inverts native dark regions, including compact top-left brand areas, so they stay dark. Media preservation counter-inverts images, video, Canvas, element background images, and decorative pseudo-element backgrounds so they keep their original colors. Embedded iframes follow the same single page-level inversion, avoiding stacked filters that could produce dark text on a dark background.

### Limitations

- Protected pages such as `chrome://` pages, the Chrome Web Store, and the built-in PDF viewer cannot be modified.
- Pages with WebGL, complex compositing, or unusual fixed layouts may show minor visual differences in filter mode.
- Automatic polarity detection is heuristic; image-heavy or highly uneven pages may need a manual mode.
- Region compensation only handles large solid or semi-transparent surfaces in the viewport and compact brand areas anchored to the top-left corner. Background images retain their colors through media preservation instead.
- Embedded iframes follow the page inversion; natively dark iframes may be lightened, and their internal media may not retain its original colors.
- Site settings are stored by `origin`; all `file://` pages share one setting.

The in-extension UI is currently in Simplified Chinese.

### Build a release

Chrome extensions do not need compilation. Run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

This creates `dist/lumaswitch-<version>.zip` and a SHA-256 checksum. Upload the ZIP manually in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole); a developer account is required.

### Project layout

Runtime files are `manifest.json`, `background.js`, `shared.js`, `content.js`, `content.css`, the popup files, the options files, and `icons/`. Documentation images live in `docs/images/`; `scripts/package.ps1` builds the release ZIP.

### Notes

- Chrome 111+ (Manifest V3).
- No Node.js or npm is required to run the extension.
- See [CHANGELOG.md](CHANGELOG.md) for release history.
