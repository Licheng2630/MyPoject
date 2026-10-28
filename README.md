# L’Étranger · 局外人 — 一册书的三维肖像

加缪《局外人》上海译文出版社 2013 年精装本（柳鸣九 译，ISBN 978-7-5327-6176-0）的交互式 3D 书模。可以在浏览器里拖动、缩放，查看封面、书脊、封底、书口和腰封，观察布面、纸张、书页切口与桌面光影。

页面是纯静态的：**双击 `index.html` 即可打开**，不需要联网、不需要 Node.js、不需要本地服务器。

![默认视角](shots/final-default.png)

## 打开方式

1. 找到本目录下的 `index.html`。
2. 双击，或把它拖进浏览器窗口。
3. 等待约一两秒的“装帧”进度条结束，书模出现。

推荐使用较新的 Edge、Chrome、Firefox 或 Safari，并保持硬件加速开启。首次载入时会在本地生成全部布纹、纸纹与书页纹理，低性能设备可能需要多等片刻。

如果浏览器对 `file://` 下的脚本有限制，也可以在目录中启动一个临时静态服务器：

```powershell
python -m http.server 8123
```

然后访问 `http://127.0.0.1:8123/`。这只是备选方案，正常双击即可。

## 操作

| 操作 | 效果 |
| --- | --- |
| 按住拖动 | 绕书旋转 |
| 滚轮 / 双指捏合 | 拉近、拉远 |
| 双击画面 | 回到初始视角 |
| 下方“正面 / 书脊 / 封底 / 书口” | 切换到对应视角 |
| “腰封”开关 | 取下或装回腰封（滑升 + 淡出动画） |
| “自转” | 让书缓慢旋转；再次点击停止 |
| “复位” | 恢复默认视角、腰封与按钮状态 |
| `1` `2` `3` `4` | 正面、书脊、封底、书口 |
| `B` | 腰封开合 |
| `S` 或空格 | 自转开关 |
| `R` | 复位 |
| `Esc` | 关闭“关于”弹窗 |

也可以在地址末尾加 `#front`、`#spine`、`#back`、`#fore`，启动后会自动切到对应视角。

## 还原了什么

**直接取自实物扫描**

- 封面上半部的灰绿色布面、手写签名与“加缪作品”字样。
- 腰封正面的人像、书名、手稿底纹与出版社信息。

**依据版式与比例推演重建**

- 书脊、封底、腰封的侧面与内衬。
- 腰封取下后露出的封面下半部（用扫描中的干净布面延展补全，并补上压凹书名）。
- 书页切口、堵头布、书板厚度与倒角。书口页线沿书高竖排、按纸厚分布；书头页线横排。
- 桌面的绗缝布、接触阴影与长投影。

**全部由程序绘制**

- 布面经纬纹理与法线、纸张纤维、书页切边、手稿笔迹、西西弗斯线稿、条码与二维码、出版社标志、环境反射与光晕。
- 除上述两张扫描裁片外，没有使用任何外部图片素材；所有纹理都在页面载入时用 Canvas 2D 生成。

模型尺寸按可信的书籍比例设定：书宽 150 mm、书高 215 mm、书厚 27 mm；书板厚 2.6 mm，纸块 146 × 209 × 21.6 mm，书口头尾留 3 mm 飘口、书口留 2.6 mm。腰封高 109 mm，包住封面下部约一半，书脊段沿弧面外扩 0.65 mm，四角与书脊折面独立映射。

## 资料来源

- 豆瓣书目（版次、页数、装帧信息，封面扫描来源）  
  https://book.douban.com/subject/24257486/
- 上海译文出版社  
  https://www.yiwen.com.cn/
- 维基百科：异乡人（局外人）  
  https://zh.wikipedia.org/wiki/%E7%95%B0%E9%84%89%E4%BA%BA_(%E5%8D%A1%E7%B9%86)
- 馆藏书目记录（ISBN、出版信息核对）  
  https://opac.ouc.edu.cn/mspace/searchDetailLocal/m1ff273b036a382097612496e4cf75a6d

版本信息：上海译文出版社，2013 年 8 月，精装，160 页，柳鸣九 译，定价 32.00 元，ISBN 978-7-5327-6176-0。

## 文件结构

```text
camus-letranger-3d/
├─ index.html              页面结构与“关于”弹窗
├─ styles.css              版式、响应式、加载层与界面动效
├─ main.js                 Three.js 场景、书模、轨道控制、视角与腰封动画
├─ textures.js             全部程序化纹理（布、纸、书页、绗缝、阴影、环境）
├─ assets/
│  ├─ cover_ref.jpg        豆瓣封面扫描原图（仅作参考与裁切源）
│  ├─ cover_top.jpg        封面上半部裁片
│  ├─ band_front.jpg       腰封正面裁片
│  └─ embedded.js          上述裁片的 base64 data URI（离线关键）
├─ vendor/
│  ├─ three.min.js         Three.js r160 UMD
│  └─ THREE-LICENSE.txt
├─ tools/
│  ├─ prepare_assets.py    裁切扫描并生成 embedded.js
│  └─ shoot.mjs            通过 CDP 批量截图的开发脚本
├─ shots/                  各视角验证截图
├─ README.md               本文件
└─ PROGRESS.md             实现与交接记录
```

页面加载顺序固定为：`vendor/three.min.js` → `assets/embedded.js` → `textures.js` → `main.js`。`embedded.js` 把扫描转成 data URI，因此 `file://` 下不会触发跨域读取限制。

## 重新生成素材与截图

### 素材

需要 Python 3 与 Pillow。在项目根目录执行：

```powershell
python tools/prepare_assets.py
```

脚本会从 `assets/cover_ref.jpg` 重新裁出封面与腰封，并重写 `assets/embedded.js`。如果你替换了扫描图，请保持裁切坐标与图片比例大致一致。

### 截图

截图脚本只用于开发验证，观看页面不需要它。需要 Node.js 22+（内置 `WebSocket`）和 Microsoft Edge；脚本里的 Edge 路径是：

```text
C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
```

如果路径不同，请修改 `tools/shoot.mjs` 顶部的 `EDGE` 常量。先启动本地服务：

```powershell
python -m http.server 8123
```

再执行：

```powershell
node tools/shoot.mjs "http://127.0.0.1:8123/" "shots/final.png" default,front,spine,back,fore,bandoff 1440 900
```

多视角会输出 `shots/final-default.png`、`shots/final-front.png` 等文件。第 7 个参数可以追加一段调试用 JS，例如：

```powershell
node tools/shoot.mjs "http://127.0.0.1:8123/" "shots/noband.png" front 1440 900 "window.__camus.band.visible=false;"
```

调试句柄 `window.__camus` 暴露了 `scene`、`camera`、`renderer`、`book`、`band`、`textures`、`orbit`、`applyView()`、`toggleBand()`、`reset()` 和 `settle()`。

## 实现要点

- Three.js r160，经典 `<script>` 加载，无打包器、无模块服务器。
- `MeshPhysicalMaterial` 的 sheen 模拟布面绒光；程序化法线贴图提供经纬起伏。
- ACES Filmic 色调映射、暖色棚拍环境贴图、三点布光。
- 纸块、书脊与腰封使用 VSM 软阴影，书板只接收阴影；书模落在地面的长投影是预先绘制的柔和剪影，避免低角度光下出现“纸片”硬边。
- 接触阴影是一张独立的软斑贴图，不随视角旋转，只做极轻微的呼吸位移。
- 腰封为闭合环带：前、后、书脊、书口与四个圆角分别映射到同一张图集。
- 书脊头尾由纸背圆弧、布面翻边与堵头布封闭，纸背圆弧复用书头纸边的材质与 UV；2.6 mm 书板挤出侧边改用纯色布边，避免侧面的贴图被拉伸成白色条纹。
- 书口页线在旋转坐标系里绘制：沿书高竖排、按纸厚分布，书头仍为横排；两者都不使用法线贴图，避免横向瓦楞感。
- 移动端重新排版：标题上移、底栏改为纵向两行，画布始终占满视口；视角预设会自动退到完整取景，避免竖屏下把书裁出画面。

## 已知取舍

- 腰封取下后，封面上下两半的接缝处有一道极淡的色阶过渡；这是扫描与延展布面的交界，近看仍能辨认。
- 背封腰封上的手写与西西弗斯线稿印得较淡，接近实际纸张上的银灰色印刷。
- 书脊、封底与腰封侧面的文字与纹样是推演重建，并非逐字扫描；近看可能与实物有个别差异。
- 书脊头的翻边与堵头布是简化几何，极近特写能看到翻边端头；正常观看角度不可见。
- 书脊布纹与书口纸纹为程序化近似，近看比实物更规整；默认视角下布纹略强，是为了让小屏幕仍能辨认布面质感。

## 版权与用途

这是一个**非官方、非商业**的三维练习，仅用于个人学习与作品展示。

封面人像、手稿、书名、出版社标志及相关出版信息版权归原权利人所有；扫描图仅作为还原参考，不构成对原出版物的替代。请勿将本模型或其截图用于商业宣传、再出版或任何可能误导来源的用途。

Three.js 以 MIT 许可证发布，许可证文本见 `vendor/THREE-LICENSE.txt`。
