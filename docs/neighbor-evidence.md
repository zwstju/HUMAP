# 近邻核验组件与交接说明

> 集成版请先阅读根目录 README.md。独立工作台入口为 /neighbor.html，三图联动入口为 /。下文保留 dyj 原分支说明。

本次交付分支为 `dyj`。`NeighborView.tsx` 是可独立接入的近邻模块；`web/src/evidence/main.tsx` 是主页面尚未交接时使用的验收入口，不替代主系统的层级导航。没有改动 `contract.ts`。

## 启动与验收

已在 Node.js 24、Python 3.13 环境验证。项目根目录执行：

```powershell
cd web
npm ci
npm test
npm run build
npm run dev -- --port 5173
```

打开 `http://127.0.0.1:5173/`，默认是 96 条**模拟联调**数据。输入 `M007` → 查看样本：HUMAP、k=5 保留 M025/M029，误差 60%；M034 为高维第 24、二维第 4。点击 M034 后中心仍是 M007。切到 t-SNE 后误差为 80%。

切 k 为 5/15/30 不改变点位。三图支持点击、框选与相同 ID 高亮；空选区显示 0。按类别筛选只改变统计中心，不裁剪候选邻居。邻域误差着色为 `1 - overlap_count/k`，不等同于 trustworthiness 或 continuity。

自动化浏览器验收（另开终端，保持 5173 服务运行）：

```powershell
npx --yes --package @playwright/cli playwright-cli -s=humap-dyj open http://127.0.0.1:5173/
npx --yes --package @playwright/cli playwright-cli -s=humap-dyj run-code --filename=tests/check_neighbor_ui.js
```

浏览器检查的真实数据部分需要先执行下一节。截图和下载位于已忽略的 `output/playwright/`。

## 使用组内真实交接数据

把组内文件按原目录解压到项目根目录：

- `data/pilot/fashion/`：input.npz、samples.json、manifest.json、images。
- `results/pilot/fashion/r1/`：umap.json、tsne.json、baseline-params.json；HUMAP 完成后再放入 levels.json、hierarchy.json。

```powershell
python -m pip install -r requirements-metrics.txt
python tools/prepare_evidence.py
```

脚本校验 ID、类别、行号、有限坐标，以原指标模块 `ranks/scores` 重新计算完整高维与二维排名，排除自身，并列按 ID 稳定排序。每种方法导出两侧前 30 名并集及实际双排名、三个 k 的质量表，以及第 3 问的分子分母汇总。

输出到 `web/public/real/pilot/fashion/r1/`，含输入 SHA-256 和可用方法清单。缺少 HUMAP 时明确跳过，界面禁用对应核验选项，绝不把 fixture 作为真实结果。真实数据与截图、报告仅保存在被忽略的 `delivery/` 和 `web/public/real/` 中。

脚本也接受 `--data`、`--results`、`--output`。组件可接 MNIST/PBMC，独立入口当前仅提供 fixture 和 Fashion-MNIST pilot；扩展主入口由主页面模块处理。

## 接入共享状态

```tsx
import { useState } from 'react'
import NeighborView from './views/NeighborView'

// 在主页面组件中；state/actions 来自组内共享 store。
const [inspectedId, setInspectedId] = useState<string | null>(null)

<NeighborView
  state={state}
  actions={{ hover: actions.hover }}
  scopeIds={currentBranch?.member_ids ?? null}
  inspectedId={inspectedId}
  onLocate={setInspectedId}
/>
```

主页面三幅图应同时绘制 `state.focusId` 的中心环和 `inspectedId` 的邻居环。不要在 `onLocate` 中调用 `actions.focus`，否则中心会被邻居替换。悬停借用 `actions.hover`，持久邻居定位使用 `inspectedId`。新选中心、切换算法或数据集时清空 inspectedId/hoverId；重放时恢复 inspectedId。独立入口示范了这些处理。

`baseUrl` 可覆盖自动目录。组件默认 fixture 为 `/fixture`，真实目录为 `/real/{mode}/{dataset}/{run}`。组件只请求当前方法的近邻文件和样本表；用数据目录/方法隔离组件，取消旧请求，防止迟到响应覆盖新数据。支持读取失败提示及重试。

`scopeIds` 是当前层级覆盖的底层 ID；`null` 表示全体，`[]` 表示空集。最终统计中心为 scopeIds、selectedIds 与 activeClass 的交集。焦点独立保留，空统计集时不显示旧近邻列表。不要传代表点 node_id 作为 focusId；需要先取底层样本 ID。

可省略 `inspectedId` 和 `onLocate`：组件内部仍显示核验邻居卡，并调用 hover。但要实现跨图持久定位和完整状态重放，建议传入这两个属性。

## 第 3 问统计口径

令 S 为筛选后的中心点集合，L_k(i)、H_k(i) 分别为在**全部底层样本中**得到的二维、高维前 k 邻居：

- 分母 D：所有 i∈S、j∈L_k(i) 且 label(i)≠label(j) 的有向关系数。
- 分子 N：上述关系中同时满足 j∈H_k(i) 的数量。
- 显示 N/D；D=0 显示“不适用”，不是 0%。
- A→B 与 B→A 独立计数，因为两端的排名可能不同。
- 缺中心记录、缺排名或未知候选类别时提示数据不完整，不输出有效比例。

样本卡直接采用 `origin/data-baselines` 的 `e92b829` 提交中 `SampleCard.tsx`，内容未修改，原作者贡献保留在此说明中。不是重新实现或冒领数据同学的交付。

## 测试与边界

`npm test` 核对三种方法 × 三个 k 的全部 fixture 质量表、M007 固定值、空集/全体、层级交集、类别筛选、有向关系、分母为零、缺失与重复记录。浏览器脚本检查焦点保留、k 不移动坐标、框选联动、数据切换、真实样本图、状态往返和窄屏布局。

正式三条发现保存在本地 `delivery/evidence/E01..E03`，每条含实际页面截图、导出的 state 文件和记录。`delivery/报告合稿_待团队补齐.md` 汇总已验证的第 3 问与数据处理，明确列出其他负责人尚未交接的部分。不得将它标成全组三数据集的最终报告。独立组员复核与课程模板仍需团队补充。
