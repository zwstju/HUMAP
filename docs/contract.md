# 数据交接表

A 给出 data/{mode}/{dataset}/ 目录。mode 为 pilot 或 main，dataset 为 fashion、mnist、pbmc。所有人使用同一份数据，禁止自行打乱后按数组位置跨表拼接。

| 文件 | 负责 | 内容 |
|---|---|---|
| manifest.json | A | 数据源、版本、特征口径、维度、条数 |
| input.npz | A | X、ids、labels 三个数组，图像集另附 images，按行对齐 |
| samples.json | A | id、source_id、label、row。D 按 row 读取导出的缩略图，A 补充按 ID 命名的缩略图或图集索引 |
| umap.json、tsne.json | A | 各自为底层坐标数组，每项含 id、x、y |
| levels.json | B | level、node_id、x、y，底层必须附样本 id。约定 L0 为底层。以实测结果映射库内编号 |
| hierarchy.json | B | level、node_id、child_ids、member_ids。子节点引用下一级，member_ids 是去重的底层 ID 数组 |
| quality-<method>.json | C | method、id、k、overlap_count、error。另存 summary.csv，含全局及分组的统计口径与样本数 |
| neighbors-<method>.json | C | method、id、neighbor_id、rank_high、rank_2d。保存两侧最近 30 名的并集、双向实际排名，注意排除自身 |
| state.json | D | dataset、mode、run、path、selectedIds、focusId、k、colorMode、filters、viewports。D 负责重放，E 负责每条发现单独归档 |
| evidence/编号/ | E 汇总 | 每条发现单独存放 PNG、操作记录和 state.json，B/C/E 交分析内容，A/D 交叉复核 |

从 umap.json 到 neighbors-<method>.json 的输出保存在 results/{mode}/{dataset}/{run}/。同目录加运行参数和依赖版本。大 JSON 可按方法分片，D 统一转成网页可读资源。正式演示不在现场重跑算法。各交付物文件名是组内建议。

## 验收

- B 查 3 个代表点，D 展示实际下级成员，覆盖数按底层 ID 并集。若出现多父关系保留连边，不臆造单父树。
- 选上层分支看组成与覆盖，进入底层后按相同 ID 高亮三种算法。选区只改变汇总范围，近邻默认在该数据集完整底层计算。
- C 核对逐点误差等于 1 减去共同近邻数除以 k。Trustworthiness 检查错误引入，Continuity 检查错误遗漏，另行计算排名惩罚，不能直接用误差代替。按类别汇总时记清全体候选与中心点类别。
- E 先验证可复查的异类样本排名，再对选区统计占比。不同算法布局可旋转、平移，跨图只比较对应 ID 的邻域。
- 三必答分别由 B、C、E 主笔。自拟问题由 C 验证改变评价 k 后优势是否稳定。成员各写一段 AI 使用说明和本人核验过程。

## 分工与筛选

同一结果目录用 humap、umap、tsne 替换 <method>。每个方法一对质量和近邻文件。每次仅需加载当前方法的近邻表；Web 读取 CSV 时要正确处理引号。模拟数据集只是验证事件与数值，正式数据还需要原图。所有选区均以下层样本 ID 为准。请选择当前层级覆盖与框选的交集，再按类别筛选。类别比较图保留类别筛选前的各行作参照，突出选中行。不要在选区内部重新搜索邻居。底层样本点使用自身误差；上层显示代表点的覆盖与组成，如显示均值请明确写“所覆盖底层样本的平均误差”。区分代表点与原始样本。点击回退需要还原状态及视口。
