# HUMAP 层级导航

## 最快验收

本模块沿用 `web/src/contract.ts`，无需改动其他人的入口、共享状态或数据脚本。独立联调页把 React 组件及数据打包成一个可离线打开的 HTML，开发依赖仅装在 `tools/hierarchy-preview/` 下。使用 Node.js 22。

```sh
cd tools/hierarchy-preview
npm ci
npm test
npm run build
```

打开 `dist/index.html`。从重置状态开始，点 A0 左侧箭头只展开目录，覆盖仍为 96。点 A0 编号切换到 L1，覆盖 64。点击 HUMAP 的“放大选区”，再点 B0 进入 L0，覆盖 16。点“返回”应恢复 A0 的 64 个 ID、原选区和缩放。点击路径中的“全部”回到 L2。空白处框选得到 0，清除框选还原当前分支，重置还原 96。类别名可切换筛选。

真实批次准备好后，在同一目录执行下列命令。参数按批次追加，每个批次读取 `data/{mode}/{dataset}` 的样本表、清单和 `results/{mode}/{dataset}/{run}` 的层级文件。基线缺失时对应区域显示待接入。

```sh
node build.cjs dist/real.html pilot/fashion/r1 main/fashion/r1 main/mnist/r1 main/pbmc/r1
```

真实页面包含样本和投影信息，仅供组内传递。切换批次会清除路径、选区、焦点和视口。重放时先选择相同批次，再打开本页保存的状态文件。根字段与 State 对齐，额外的 history 记录逐级返回所需的快照。

## 从输入导出层级

以下命令在仓库根目录执行。Python 3.11 独立环境使用 conda-forge 的 [HUMAP 0.2.8](https://anaconda.org/conda-forge/humap) 二进制包。输入优先使用组内统一的 `input.npz`，旁边如有样本表会自动核对 ID、行号和类别。自行生成输入时另按原 README 配置数据环境，Keras 3.8.0 的 NumPy 后端在本机还需要 JAX 0.4.35 和 jaxlib 0.4.35。

```sh
conda env create -f environment-humap.yml
conda activate humap-levels
python src/hierarchy/fit_humap.py data/pilot/fashion/input.npz results/pilot/fashion/r1
python src/hierarchy/fit_humap.py data/main/fashion/input.npz results/main/fashion/r1
python src/hierarchy/fit_humap.py data/main/mnist/input.npz results/main/mnist/r1
python src/hierarchy/fit_humap.py data/main/pbmc/input.npz results/main/pbmc/r1
python tests/test_hierarchy.py
```

每次只写目标目录的以下三份文件。重跑同目录会替换它们。要保留已有结果，请改用新运行编号。

| 文件 | 内容 |
|---|---|
| levels.json | 每层独立调用 transform(level) 的全层坐标。L0 的 id 与 node_id 均为原始样本 ID。上层只用 node_id，L2 为 A 序号，L1 为 B 序号。 |
| hierarchy.json | 每个代表点一条记录。child_ids 引向紧邻的下一层，member_ids 是递归得到的底层 ID 并集。多父连边保留。 |
| humap-run.json | 输入 SHA-256、运行参数、层数、环境与命令。representative_ids 记录上层代表点来自哪个输入样本。checks 保存三个代表点的局部下级索引、原始 ID 和底层成员。 |

默认参数为 `--ratios 0.2 0.2 --neighbors 15 --min-dist 0.15 --seed 42`。这里的 15 用于拟合，评价 k 单独控制。42 是抽样和 NumPy 种子，HUMAP 原生部分开启 reproducible，作者接口未单独开放原生种子。不同版本或平台可能产生不同的层级，回放结果请使用同批次预计算文件。

[作者实现](https://github.com/wilsonjr/humap) 的 original_indices 给出原始行号。transform 的 indices 参数用本层局部序号，返回的第 3 项是下一层局部序号。Windows 下极小子图单独布局可能导致原生库退出。因此在各层完整投影保存后，按父节点编号的二进制位分成互补组，调用作者的下钻接口，读取各组返回的子索引。若同一子节点在一对互补组都出现，再逐个核验候选父节点。独立按序号模 3 分组复查索引并集。临时子图的坐标全部丢弃，类别不传入拟合过程。

## 接入共享页面

`web/src/views/HierarchyView.tsx` 配套同目录的 `hierarchy.ts`、`HierarchyView.css`。页面负责加载 JSON，切换数据时重建索引，初始 level 使用 index.top。示例实现见 `tools/hierarchy-preview/preview.tsx`。

```tsx
const index = useMemo(() => indexHierarchy({ samples, levels, hierarchy }),
  [samples, levels, hierarchy])
const linked = selection(index, state)
return <HierarchyView index={index} state={state} actions={actions} />
```

- 已有 store 可直接接收 drill(branch)、back()、brush(ids)、focus(id)。跨层点击时会连续派发，状态更新应读取上一次派发后的值。也可用 `setNav(n => drill(n, index, branch))` 和 `setNav(back)` 接入本模块提供的纯函数。初始 nav 是 `{state, history: []}`。
- HUMAP 使用 linked.projection 中的 point.x、point.y 画当前全层。related 标记真实子节点，highlighted 再考虑选区与类别。UMAP 和 t-SNE 始终画原来的底层坐标，用 linked.active.has(point.id) 判断高亮。上层圈选先调用 expandBrush(index, nodeIds)，多节点按底层 ID 去重。
- linked.coverage 表示路径覆盖，linked.brushed 表示与框选相交的集合，linked.active 再叠加类别筛选。selectedIds 为 null 时不限制，空数组保持空集。返回恢复路径、焦点、选区及三图视口，保留用户当前评价 k 和显示模式。

## 第 1 问复算

从真实页面选中一个混合节点，记录编号及两类原始标签。下面的参数替换为对应批次、节点和类别。把结果与同一批 ID 的上下层截图、状态文件一起留在组内。

```sh
python src/hierarchy/analyze_branch.py data/main/fashion/samples.json results/main/fashion/r1 <节点编号> <类别一> <类别二> --out results/main/fashion/r1/branch-check.json
```

统计分母为每个分支去重后的样本数。核对代表点原始类别是否缺失、含两类的混合分支及其成员并集。仅在下一层同一坐标系内，比较两类纯分支代表点的最小类间距离与各自最大类内距离。样本数不足时为 null。此比较只描述局部代表点，不能由纯度推出全部底层样本已经分开。
