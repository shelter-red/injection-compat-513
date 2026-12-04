# 注射剂配伍海报与临床应用检索表

[打开在线海报](https://hosp.shelter.red/ic513)

Cloudflare Worker 的访问路由为 `hosp.shelter.red/ic513`。站点收录 400 项注射剂配伍数据和 114 列临床检索资料，支持提交纠错、查看投票历史，以及导出已合并修订的 HTML 和 JSON。

- [部署说明](部署说明.md)
- [定期回存海报到 GitHub](docs/海报快照.md)

## 域名和路径

若 `hosp.shelter.red` 专用于本 Worker，可在 Cloudflare 控制台的 **Workers & Pages → 对应 Worker → Settings → Domains & Routes → Add → Custom Domain** 中填写 `hosp.shelter.red`，由 Cloudflare 配置 DNS 与证书。站点路径为 `/ic513`。

若该主机与其他服务共用，先在 `shelter.red` 的 DNS 设置中配置 `hosp` 的源站记录并开启代理，再添加覆盖 `hosp.shelter.red/ic513` 和 `hosp.shelter.red/ic513/*` 的 Worker 路由。可将定时快照的仓库变量 `POSTER_SITE_URL` 设为 `https://hosp.shelter.red/ic513`。
