# 交接 / build notes

## 目标
加缪《局外人》（上海译文出版社 2013，柳鸣九译，ISBN 978-7-5327-6176-0）的交互式 3D 书模，尽可能还原真实纸张、布面、腰封与光影；可拖动查看。最终交付应能离线双击 `index.html` 运行。

## 当前状态
已完成并通过桌面、移动端与 `file://` 离线验证。最近一轮针对书脊头尾、腰封贴合与书口材质的修复已完成，没有已知的代码阻塞。主要文件：

- `index.html` / `styles.css`：页面、UI、关于弹窗、加载层、响应式。
- `main.js`：Three.js 场景、书模、轨道控制、视角补间、腰封动画、交互。
- `textures.js`：全部程序化纹理。
- `assets/embedded.js`：封面/腰封扫描的 base64 data URI。
- `README.md`：打开方式、操作、资料来源、版权与重建说明。
- `shots/`：验证截图。

## 已完成的关键修复
1. **封面被书板遮住**：书板 `ExtrudeGeometry` 的最外平面在 z=±0.0135，而印刷面原先在 ±0.01322。现将 `faceZ = T/2 + 0.00007 ≈ 0.01357`，封面与封底平面尺寸 `W-0.00068 × H-0.00068`，已确认签名、布面与腰封接缝正常。
2. **腰封右侧“翻片”**：由腰封内衬/前口面板在特定视角下的可见面造成；现已通过几何与材质调整消除，默认与正面视角均干净。
3. **近裁剪面横带**：相机 `near=0.005`，默认视角 `theta=-0.52, phi=1.32`，fog `0xe9e1d2, 1.1, 2.7`。
4. **硬边“纸片”阴影**：动态阴影在低角度光下会沿书板边缘投出楔形硬边。现改为：
   - `renderer.shadowMap.type = THREE.VSMShadowMap`；
   - key shadow `radius=14`、`blurSamples=16`；
   - 书板 `castShadow=false`（纸块与书脊仍投影）；
   - 地面 `receiveShadow=false`；
   - 书模长投影改为 `makeCastShadow()` 烘焙贴图：0.0..0.44 × -0.30..0.14 的投影多边形，三次 blur `[28,0.16] [85,0.13] [190,0.09]`，再加径向淡出；平面 0.44×0.44，位置 `(0.22, 0.0004, -0.08)`，`renderOrder=1`；
   - 接触阴影平面 0.46×0.30，opacity 0.72，位于书根 `(0.135,0.0008,0)`，不再随视角旋转，`contactGroup.position.x` 只做 ±0.004 呼吸。
5. **背视图书名与书模重叠**：新增 `baseTargetX()` 与 `targetXFor('back')`；背视图相机目标右移 0.044。`camTween` 现在同时补间 `orbit.target.x`。双击复位也恢复 `targetX`。
6. **腰封取下后封面下半部空白/接缝**：`makeFrontCover()` 在扫描接缝下方，取扫描底部、紧邻腰封的干净布面 `(24,560,w-48,185)`，竖向拉伸铺满下半部，叠 `lg` 明暗与 `fold` 极淡折痕，再画压凹的 `局外人` / `L'Étranger` / 作者 / 出版社。改用扫描底部而非顶部，是因为顶部布面比接缝处暗约 10 个 RGB 级，会形成明显色阶；现在接缝只剩一道极淡过渡。
7. **书页切口材质（重做）**：书口页线改为在旋转坐标系里绘制——页线沿书高竖排、按纸厚分布（约 380 条低对比页线 + 4 组书帖阴影 + 5 道极淡书帖缝），书头仍为横排约 84 条；移除 `pageNormal` 法线贴图，避免横向瓦楞/条带感。纸块同步加厚至 21.6 mm，书口亮度实测约 RGB(210,201,186)，不再过曝。
8. **布纹过强**：`frontMat.normalScale=0.16`、`backMat=0.08`、`clothMat=0.22`、`spineMat=0.2`；封底与书脊文字不再“起波纹”。
9. **腰封背面的手写/西西弗斯太淡**：`makeBandBack` 的手写 alpha 提到 `0.46 / 0.18`，更接近实物银灰印刷。
10. **关于弹窗文案**：已明确“封面上半部与腰封正面取自扫描；书脊、封底、腰封侧面及腰封覆盖处的封面为推演重建”。
11. **竖屏视角裁切**：书脊/正面等预设的固定近距离半径在 390×844 下会把书放大到出画。`applyView()` 与调试用 `settle()` 现在都取 `Math.max(预设半径, framingRadius()*0.97)`，竖屏下自动退到完整取景。
12. **截图中的视角按钮状态**：`settle()` 现在同步调用 `setActiveView()`，封底/书脊/书口截图会高亮对应按钮，不再一律显示“正面”。
13. **书脊头尾的镂空与白缝**：旧纸块比书板窄 8 mm，头尾像敞开的盒子。现在纸块 146 × 209 × 21.6 mm，头尾留 3 mm 飘口；`addSpineRound()` 用纸背圆弧填补平纸块与弧形书脊布之间的月牙空腔（`ROUND_Z = PAGE_D/2 + 0.00006`，距书板内面约 0.04 mm），并复用书头 `topMat` 与 UV，使圆弧顶面与书头纸边同色同纹。`addSpineHeadTail()` 用布面翻边、短垂边和奶油色堵头布封住头尾；翻边改为纯色 `0xa3ada4`（去掉在此掠射角下产生摩尔纹的布纹贴图）。书板 2.6 mm 挤出侧边改用纯色布边 `0x8f9b91`（`edgeMat`），不再出现被拉伸的白色条纹。
14. **腰封与书脊处的缝隙**：腰封闭合路径改为严格沿书脊弧面外扩 0.65 mm，`BAND_A=0.0758`、`BAND_B=0.01435`、`BAND_R=0.0016`、`BAND_CX=0`；前后板与书脊之间用约 1 mm 的短折面连接（`cornerBL`/`cornerFL`），四个前口圆角与书脊折面独立映射。四角与头尾近景确认无可见缝隙。

## 规格备忘
- 书 W=0.150、H=0.215、T=0.027；书板厚 0.0026；纸块 0.146×0.209×0.0216，x 中心 -0.0006；书口飘口 2.6 mm，头尾飘口 3 mm；纸块与书板内面仅约 0.04 mm 间隙。书脊为 z 向弧面，外凸 0.0036。
- 书板外表面 z=±0.0135；封面/封底印刷面 z=±0.01357；腰封前/后面 z=±0.01435。书板以 `[clothMat, edgeMat]` 双材质渲染，2.6 mm 侧边为纯色 `0x8f9b91`。
- 书脊纸背：`ROUND_Z=0.01086`，`spineRoundX(z)=spineSurfaceX(z)+0.0007`；翻边顶面 y=±(H/2−0.00006)，垂边至 ±(PAGE_TOP+0.00006)；翻边 `0xa3ada4`；堵头布圆管半径 0.00046，颜色 `0xf0e5d2`。
- 腰封：A=0.0758、B=0.01435、R=0.0016、中心 x=0；底 y=-0.1075、高 0.109、顶 y=+0.0015；书脊段沿 `spineSurfaceX(z)` 外扩 0.65 mm；纸厚 `BAND_SKIN=0.00026`。
- 腰封图集顺序：front → cornerFR → fore → cornerBR → back → cornerBL → spine → cornerFL；`main.js` 生成 3024×900 的 band atlas。
- 封面扫描上 49.32% 为布面，下 50.68% 为腰封；`makeFrontCover` 按 1085/2200 处理。
- 书页材质：书口 1024×1024，约 380 条竖排页线（沿书高、按纸厚分布）+ 4 组书帖阴影 + 5 道书帖缝；书头 1024×512，约 84 条横排页线；都不使用法线贴图。`foreMat.color=0xffffff`、`emissive=0x3a3124, intensity=0.55`；`topMat.color=0xf2e8d6`。
- Three.js r160 物理光照：`renderer.useLegacyLights=false`；ACES tone mapping；key 2.9、fill 0.72、rim 2.1、hemi 0.42。
- 相机：默认 `theta=-0.52`、`phi=1.32`；`baseTargetX() = 0.135 - (innerWidth<820 ? 0.006 : 0.023)`；背视图再加 0.044。
- 材质：布面 roughness 0.8–0.84 + sheen 0.22–0.26；腰封纸 roughness 0.7；书页 0.92；地面 0.98。
- 页面加载顺序：`vendor/three.min.js` → `assets/embedded.js` → `textures.js` → `main.js`。

## 截图 / 调试
本地服务（备选，正常可 `file://` 打开）：

```powershell
python -m http.server 8123
```

批量截图：

```powershell
node tools/shoot.mjs "http://127.0.0.1:8123/" "shots/final.png" default,front,spine,back,fore,bandoff 1440 900
```

- 多视角输出 `shots/final-<name>.png`。
- 第 7 个参数可注入调试 JS，例如 `window.__camus.band.visible=false;`。
- 移动端：`node tools/shoot.mjs "http://127.0.0.1:8123/" "shots/mobile.png" default 390 844`。
- 离线：把 URL 换成 `index.html` 的 `file:///...` URL。
- 调试句柄：`window.__camus`（`scene`、`camera`、`renderer`、`book`、`band`、`textures`、`orbit`、`applyView()`、`toggleBand()`、`reset()`、`settle()`）。
- 截图脚本依赖 Node 22+ 与 Edge；Edge 路径写死在 `tools/shoot.mjs` 顶部。

## 验证记录
已检查以下截图（最后一批）：

- `shots/final-default.png`：默认 3/4 视角，书模落地，长投影柔和，封面签名清晰。
- `shots/final-front.png`：正面，腰封与封面上半部衔接正常。
- `shots/final-spine.png`：书脊弧面、竖排书名与堵头布正常。
- `shots/final-back.png`：封底，书名与书模不再重叠；腰封背面手写、西西弗斯与条码可辨。
- `shots/final-fore.png`：书口为竖排纸页线（沿书高、按纸厚分布），无横向瓦楞；书板与纸块层次正常。
- `shots/final-bandoff.png`：腰封取下，下半部布面与压凹书名补全，接缝只剩极淡过渡。
- `shots/final-detail-head.png`：书脊头近景，纸背圆弧、布翻边与堵头布连续，无镂空/白缝。
- `shots/final-detail-head-turnin.png`：后上方头尾翻边，纸背圆弧与书头同材质，翻边贴合书脊布。
- `shots/final-detail-band-corner.png`：腰封左上角（书脊侧）与书体贴合，无可见缝隙。
- `shots/final-detail-fore.png`：书口近景，竖排页线与腰封前口干净，无条带感。
- `shots/final-mobile.png`：390×844，标题、视角栏与底部按钮不重叠。
- `shots/final-offline.png`：`file://` 打开正常。
- `shots/final-about.png`：关于弹窗文案与排版正常。
- UI 脚本自检通过：腰封开合、自转、数字键切换视角、`R` 复位、`Esc` 关闭弹窗。

## 剩余可选打磨
- 书脊头的布翻边是“水平环带 + 短垂边 + 圆管堵头布”的简化几何，极近特写（`final-detail-head-turnin.png`）能看到环带端头；正常观看角度不可见。
- 纸背圆弧与平纸块的接缝在强侧光下有一道极淡边界；要彻底消除需把两者合并成同一网格并统一 UV。
- 腰封取下视图的 49.32% 接缝仍有一道极淡的色阶过渡；如要继续弱化，可再调 `makeFrontCover` 的 `fold` 透明度和标签位置。
- 背封腰封的手写与线稿在整幅远景中偏淡，裁切近看可辨；如需要可再提高 `drawHandwriting` / `drawSisyphus` 的 alpha，但要注意别破坏纸张的银灰感。
- 默认视角布纹略强于实物；已从 0.45 降到 0.16，继续降低会损失小屏上的布面辨识度。

## 资料与版权
- 豆瓣书目：https://book.douban.com/subject/24257486/
- 上海译文出版社：https://www.yiwen.com.cn/
- 维基百科：https://zh.wikipedia.org/wiki/%E7%95%B0%E9%84%89%E4%BA%BA_(%E5%8D%A1%E7%B9%86)
- 馆藏记录：https://opac.ouc.edu.cn/mspace/searchDetailLocal/m1ff273b036a382097612496e4cf75a6d
- 封面人像/手稿/书名版权归原权利人；页面与 README 均标注“非官方、非商业”。
