# 注射剂配伍海报与临床应用检索表

[打开在线海报](https://hosp.shelter.red/) · [提交纠错](https://hosp.shelter.red/correct) · [查看修订历史](https://hosp.shelter.red/history)

本站还原《新版 513 种中西药注射剂配伍变化及临床应用检索表》。配伍部分收录编号 1–400 的药品，包括 197 行矩阵和 198–400 号清单。右侧六张临床检索表按实物格线计为 114 个药品列，保留原印标题“113种”。

## 数据与依据

[站点基线数据](public/base.json)保存药名、规格、pH、配伍关系、临床字段和图例。当前基线中有 16,914 条按“药对和颜色”计的关系，矩阵有 11,217 个标记。

- **文献归类**有 231 对。每条记录可追溯到说明书或研究的适用条件。[文献依据页](public/literature_sources.html)
- **原图同组推定**有 283 对，海报用 `†` 标识。其中 271 对倾向图例 5，12 对倾向图例 6。证据记录包含原图行号及其参照药对。[同组推断记录](scripts/print-group-decisions.json)
- **深色待辨**有 1,609 对，用灰色斜纹显示。第 314 号己酮可可碱 5% 的一个深色圆点统领 `77、121、122、319、370`，五个编号按原图保留为一组。该行的说明书资料和修订依据见[314 号核对记录](https://hosp.shelter.red/literature_sources.html#row314)。

## 仓库里有什么

| 位置 | 内容 |
|---|---|
| [`public/`](public/) | 可离线打开的海报 HTML、站点基线 JSON、文献依据页、缩放与纠错表单所用的浏览器脚本。 |
| [`src/`](src/) | Cloudflare Worker 源码，负责展示海报、校验纠错、计算投票、合并修订、导出和限流。 |
| [`migrations/`](migrations/) | D1 建表及迁移 SQL，定义修订记录、投票与每日写入额度。线上记录保存在站点绑定的 D1 数据库。 |
| [`scripts/`](scripts/) 和 [`prepare.py`](prepare.py) | 海报排版和矩阵压缩工具、原图同组推断清单及其应用脚本、文献页生成和快照校验。重新从照片提取阶段的产物构建时，`prepare.py` 从上一级目录读取完整输入。 |
| [`tests/`](tests/) | 纠错与投票、D1 初始化、同组推断、矩阵绘制、缩放和子路径访问的回归测试。 |
| [部署配置](wrangler.jsonc)、[依赖清单](package.json)和[锁文件](package-lock.json) | Worker 入口、D1 和限流绑定，以及运行、测试和部署所用的工具版本。 |
| [快照工作流](.github/workflows/poster-snapshot.yml) | 自动下载并校验当前生效的 HTML。首次成功回存后，快照会出现在 `snapshots/injection_compat.html`。 |

## 纠错、导出与回存

纠错表单可提交两种药品的配伍图例，或临床表中某一列的字段，并填写来源或备注。同一位置采用最新且“顶数 ≥ 踩数”的修订，包括刚提交的 0 比 0。站点在内存中将生效修订合并到基线，供主页和下载使用。[导出 HTML](https://hosp.shelter.red/export.html) · [导出 JSON](https://hosp.shelter.red/export.json)

下载的 JSON 有两个顶层键。

- `drugs` 以字符串编号 `"1"` 至 `"400"` 为键。`drugs["1"].name` 为 `氯化钠`。药品记录含 `name`、`category`、`spec`、`ph` 和 `compat`。`compat` 以中文配伍结论为键，值为按编号升序排列的字符串数组。`drugs["1"].compat["可配伍"]` 列出配伍对象的编号，每个编号都可以直接用于 `drugs[id]`。同一药对有多个结论时，该编号会列在每个适用结论下。深色待辨的键为 `深色标记（图例 5/6 待确认）`。
- `clinical` 是含 114 个药品对象的数组，按原表从上到下、每表从左到右排列。`clinical[0]` 对应 401 号，`clinical[113]` 对应 514 号。每项包含 `name`、`spec`、`ph`、`effect`、`usage`、`adverse`、`caution`。

部署新站可直接使用仓库内已生成的静态资源。启用每日回存时，将 GitHub Actions 仓库变量 `POSTER_SITE_URL` 设为 `https://hosp.shelter.red`。工作流使用 GitHub 签发的短期令牌，仅在快照内容变化时提交。[部署说明](部署说明.md) · [快照配置](docs/海报快照.md)
