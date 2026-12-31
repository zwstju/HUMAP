# HUMAP 三分支集成版

本地分支 `hupeiliang` 合并了 ui-core 3683eda、data-baselines bbb76dd 和 dyj 0c43d67，保留公共 contract 和 fixture。main 434a174 可用于对照。以下命令使用 Node.js 22.19，前端依赖按 ui-core 锁文件安装。

```sh
cd web
npm ci
npm test
npm run build
npm run dev
```

打开终端给出的地址进入三图联动页，在同一地址追加 `/neighbor.html` 进入独立近邻核验工作台。两页分开构建，独立工作台支持模拟数据和 Fashion 试验批次。离线单文件仅封装三图联动页及内置近邻面板。

## 实验和验收

首次启动可直接使用模拟数据。点击 A0、B0、返回，覆盖数应依次为 64、16、64。进入 A0 后展开图下方的分支比较表，查看各子分支的人数和类别占比。分母为每个分支去重后的全部成员。模拟数据没有代表样本映射，页面会标记未提供。

真实数据请从组内包解压 data 和 results 到根目录，按 [接入与复现](docs/新版接入与复现.md) 运行 stage_hierarchy.py，再构建页面。该步骤同时为两个入口生成需要的资源。原 dyj 的 prepare_evidence.py 面向单独的近邻工作台，勿在同一目录交替生成两套资源。真实数据及生成目录均未纳入 Git。

在 pilot/fashion/r1 下钻 A28，展开比较表，核对三名子分支代表的类别和分支占比。点击 B121 后覆盖 12 个样本，返回恢复 16 个。筛选仅影响高亮，比较表始终统计完整分支。主实验基线为本地联调结果。

## 以下为原始分工和开发说明

仓库已完成前端初始化，无需再创建项目。旧说明中的独立近邻工作台地址统一改为 /neighbor.html。

# HUMAP 组内开发包 · 从这里开始

> `dyj` 分支已提供可运行的近邻核验模块：进入 `web` 执行 `npm ci`、`npm run dev`。组件接口、真实交接数据准备和验收步骤见 [近邻核验交接说明](docs/neighbor-evidence.md)。默认启动模拟联调；真实分析材料保存在本地 `delivery/`。

**先双击本目录的 五人分工演示.html，用电脑浏览器打开。** 点 A0、B0、查看 M007、t-SNE，然后重置，点“衬衫”这一行，拖动框选散点。姓名旁是每人需要做的模块。演示用原生 JavaScript 写成，可直接参考 tools/demo.html.in 中的事件处理。演示只筛选底层 ID，正式系统还需实现层级坐标切换。修改模拟数据后运行 python tools/demo.py 重新生成演示，使用 node tests/check_demo.cjs 检查关键逻辑。

再看 docs/自己姓名.md，每人负责一个能在同一页面演示的功能。赵文帅建一个组内私有仓库。第一次发包用这个完整目录即可，不要再叠加旧包。已有工作的组员请先对比后合并，勿覆盖。下方命令除注明外都在解压后的 humap-explorer 根目录执行。

**已有** 数据获取与抽样脚本、逐点指标计算、可复算模拟输入、用于前端联调的 JSON、TypeScript 类型、五人操作单与测试。**待开发** 真实数据投影、层间映射、缩略图、前端组件和真实分析报告。web 不是能直接启动的网页。没有创建远程仓库。所有示例层次与二维坐标均为人工生成；不要当成算法输出。使用 AI 生成的规划、代码与测试要如实写入报告。

## 1　赵文帅先发包，冯世杰先提交网页骨架

GitHub 新建空的 Private 仓库，邀请本组四人。新仓库可用以下命令，最后的地址自行替换。已有仓库则在新分支合入所需文件，不要重建。大矩阵和实验结果另行组内传输。

    git init -b main
    git add .
    git status
    git commit -m "Add team tasks and synthetic fixtures"
    git remote add origin <私有仓库地址>
    git push -u origin main

冯世杰先发基础工程，其他成员在同步主分支后用 git switch -c 分支名 开自己的分支，提交代码后 git push -u origin 分支名，向 main 提交合并请求。前端可用已安装的兼容 Node.js 版本，在项目根目录执行以下命令，初始化到临时目录以防误删联调文件。

    npm create vite@latest ui-temp -- --template react-ts

把 ui-temp 的工程文件合入 web，保留原 web/public/fixture 和 web/src/contract.ts，不要把 ui-temp 也提交进仓库。进入 web 运行 npm install、npm install echarts、npm run dev。其他成员在同步含 package-lock.json 的工程后执行 npm ci 和 npm run dev。选用 React + TypeScript + ECharts 只是建议。

## 2　不用等真数据就能做视图

web/public/fixture 已备好 96 个模拟样本。Vite 中 fetch('/fixture/samples.json')，其余表同路径。不要先等全部算法跑完。详见 docs/contract.md。模拟模式的页面标题始终标注“模拟联调”。固定测试路径如下。

- 进入 A0，看 64 个底层 ID。点 B0 是 16 个。退回 A0 恢复 64 个。
- 进入底层，选 M007，方法 humap，k=5。两列近邻交集为 M025、M029，误差 0.6。切成 tsne 后误差 0.8。改 k 时不重新拟合也不移动点。
- 切换数据集，清空旧选中。使用正式结果时另设数据目录，将入口从 fixture 切到真实版本目录，始终以 manifest 区分来源。

## 3　赵文帅的离线自测和真数据计算

建议 Python 3.11 独立虚拟环境。可用 python -m venv .venv，Windows PowerShell 执行 .\.venv\Scripts\Activate.ps1，macOS/Linux 用 source .venv/bin/activate。下列命令会重建模拟目录，不会触碰真的 results 文件。

    python -m pip install -r requirements-metrics.txt
    python tools/mock.py
    python tests/check_metrics.py

已给的 metrics.py 逐批计算欧氏距离及排名，并以 ID 排序处理并列。高维和低维都排除自身。trust、continuity 字段是对每个中心点的归一化贡献，聚合均值对应总体得分。逐点显示优先用 error。若出现大量并列，需在报告中说明排序规则。

真实投影准备好后，先让杨皓博、胡沛亮把 umap.json、tsne.json、levels.json、hierarchy.json 放到 results/pilot/fashion/r1。真实结果来自三种算法；不能把模拟表改名放进去。按如下方式运行，每次更换数据集和批次时相应更换路径。

    python src/metrics/metrics.py data/pilot/fashion/input.npz results/pilot/fashion/r1 results/pilot/fashion/r1

程序在指定结果目录生成 summary.csv 和各方法的近邻及质量文件。把本批次 samples.json、manifest.json 及缩略图目录也放入展示数据中，复制到前端可读的实际版本目录。用投影 ID 回查原始样本后再截图。

## 4　杨皓博获取真实数据

    python -m pip install -r requirements-data.txt
    python tests/test_data.py
    python src/data/prepare.py fashion --mode pilot

首轮统一用 data/pilot/fashion，主实验用以下命令。数据首次下载需要联网，当前包未验证真实数据下载或投影运行。

    python src/data/prepare.py fashion --mode main
    python src/data/prepare.py mnist --mode main
    python src/data/prepare.py pbmc --mode main

分别使用 Keras 训练集的分层样本和 Scanpy 的处理版 PBMC 3k。图像用 784 维归一化像素，PBMC 默认取前 30 个 PCA 分量；建议另用处理后的表达矩阵复查选中的关键邻居。louvain 只作参考。采用的抽样量和特征表示是组内决定，需在报告中说明。
- https://keras.io/api/datasets/fashion_mnist/
- https://keras.io/api/datasets/mnist/
- https://scanpy.scverse.org/en/1.12.x/generated/scanpy.datasets.pbmc3k_processed.html
- https://github.com/wilsonjr/humap

## 5　验收

交代码与可运行系统、预计算展示数据、依赖和启动说明、按指定模板编写的报告与证据。按当期课程通知准备答辩或展示视频。报告必须给出三必答和一自拟、至少三条由真实交互得到的发现，每条有操作路径、截图和推理，另附 AI 用途与组员本人判断。界面里不要默认显示事先挑好的结论。旧包的技术清单若与本包文件名冲突，以本包 README 和 docs/contract.md 为准。
