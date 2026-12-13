# 极夜勘探 · Polar Night Drive

手机和电脑都能玩的实时 3D 冰原驾驶小游戏。开车穿过极光下的冰湖，靠近并扫描三座科考信标。

V1.0：支持恢复本机扫描进度、记录最佳用时，以及通关后重开。存档只保存在当前浏览器，不跨设备同步。

**[打开早期试玩](https://polar-night-drive.cheekyflounder16.chatgpt.site)**

- 手机：按住画面上的方向、油门和刹车按钮，靠近信标后点「扫描」。
- 电脑：WASD 或方向键驾驶，E 扫描，C 切换镜头，R 回营。

## 本地运行

无需安装 npm 依赖，也无需构建。在仓库根目录运行：

```bash
python3 -m http.server 8000
```

浏览器打开 http://localhost:8000/ 。页面需要支持 WebGL 的浏览器。

`index.html` 是入口，`style.css` 是界面样式，`drive.js` 包含场景与玩法；第三方库 `three.js` 保留原 MIT 许可声明。
