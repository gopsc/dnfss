# dnfs2 — C++20 树状网络文件系统

dnfs 的 C++ 重实现，接口与 Python dnfs 兼容（例外：get_notes 已元数据化，内容走 get_note_content，见下），修复 P0/P1 安全问题。基于 libhttp + libmsg + boost::json。

## 架构

```
ca :8443 (验签 /whoami，验签通过后经 gateway 转发)
   │  Bearer Token
   ▼
dnfs2 :8006 ──pymsg──► db2 :8005 (execute 路由) ──► SQLite
   │                     ▲
   │                  libmsg (RpcClient)
   └──HTTP──► ai_review :8007 (内容审核)
```

- **HTTP 服务**: libhttp `HttpServer`（Boost.Beast 异步，多线程）
- **Token 验签**: HttpClient POST ca `/whoami`（CLI 参数 `--gateway-url` 指向 ca:8443），fail-closed（503）
- **数据操作**: libmsg `RpcClient` 调 db2 `execute` 路由
- **内容审核**: HttpClient POST ai_review `/review`，fail-closed
- **异步日志**: libmsg `AsyncQueue` → db2 Logs 表

## 接口

| 路由 | 鉴权 | 说明 |
|------|------|------|
| POST /get_notes | 否（可选 Token，用于可见性过滤与 can_operate） | 返回子节点**元数据**数组（不含 content，含 sp_type；过滤当前用户不可见的私有节点）；携带 `page`/`page_size` 时返回分页对象（见下） |
| POST /get_note_content | 否（可选 Token，用于私有节点可见性） | `{id}` → `{id, content}` 单节点内容；不存在 404、无权 403、id 非法 400；不计 views、不送审核 |
| POST /add_note | 是 | 校验 Token → 添加权限 → AI 审核 → 插入 |
| POST /delete_note | 是 | 校验 Token → 检查子节点 → 所有权 → 删除 |
| POST /update_note | 是 | 校验 Token → 所有权 → 移动权限（pid 变更时） → AI 审核 → 更新 |

请求/响应 JSON 格式兼容 Python dnfs，新增可选字段 `is_public` / `everyone_editable`（见下）。
**例外（破坏性变更）**：get_notes 响应不再包含 `content`，见下节。

## get_notes 元数据化（破坏性变更）

get_notes 列表项不再下发 `content`（文件节点 base64 可达数 MB，首屏 payload 过大），
改为新增 `sp_type` 字段标注特殊节点信封类型（`js|code|file|style|theme`，普通文本为 `null`；
服务端用 parse_sp 识别，单条非法信封兜底为 null）。内容由前端按 id 通过
`POST /get_note_content {id}` 单独拉取（整页分批加载）。
依赖列表项含 content 的旧客户端（如 lci/extra 实验脚本）需改用 get_note_content。

## get_notes 分页

请求可选参数（任一携带即进入分页模式）：

- `page`：页码，整数 ≥1，缺省 1；超出总页数时**服务端钳制到末页**（前端以此实现"新增后直达末页"）。
- `page_size`：每页条数，整数 1–100，缺省 10。

分页模式响应为对象：`{"items":[...], "total":N, "page":p, "page_size":s, "total_pages":t}`；
不携带分页参数时保持旧版裸数组响应（祖先主题继承 `noread` 查询使用；注意项内同样不含 content）。

实现为两段查询（db2 where 不支持 OR，无法把"公开 OR 自己的私有"下推 SQL）：
先按 pid 取轻量元数据列（id/owner/is_public）做可见性过滤得到精确 total 与
按 id 升序的页内 id 切片，再用 `id IN (...)` 取整行。私有节点不占页内名额。
参数非法（非整数 / page<1 / page_size 越界）返回 400。

## 节点权限（patch_003/004 起）

Notes 表两个标志列（0/1，add_note 可传布尔或整数）：

- `is_public`：1=公开（任何人可见），0=私有（仅拥有者/管理员可见）。
  get_notes 打开私有节点返回 403，列表中他人的私有节点被过滤。
- `everyone_editable`：1=任何登录用户可在该节点下添加子节点，0=仅拥有者/管理员。

规则：

- **根节点（pid=0）**：所有人可见，仅管理员可添加子节点（代码强制，与列值无关）。
- **add_note**：pid≠0 时要求父节点对当前用户可见，且满足 管理员/拥有者/everyone_editable。
  缺省 `is_public=1`、`everyone_editable=0`。
- **update_note**：编辑/删除仍仅拥有者/管理员；`is_public`/`everyone_editable`
  仅在请求显式携带时更新，缺省保留原值。**移动节点（pid 变更）对新父节点按
  add_note 同口径校验添加权限**，防止借移动绕过限制。
- 存量节点经 patch_004 统一设为「公开 + 禁止他人添加子节点」。

## 配置

纯 CLI + 环境变量 + 默认值，不依赖 confs。

| 配置项 | CLI 参数 | 环境变量 | 默认值 |
|--------|---------|---------|--------|
| 绑定地址 | `--host` / `--addr` / `-a` | `LISTEN_ADDR` | 127.0.0.1 |
| 监听端口 | `--port` / `-p` | `LISTEN_PORT` | 8006 |
| 工作线程 | `--threads` / `-t` | — | 4 |
| 数据库地址 | `--db-host` | `DB_HOST` | 127.0.0.1 |
| 数据库端口 | `--db-port` | `DB_PORT` | 8005 |
| 数据库超时 | `--db-timeout` | — | 10 |
| AI 审核URL | `--review-url` | `REVIEW_URL` | http://127.0.0.1:8007/review |
| AI 审核超时 | `--review-timeout` | — | 10 |
| ca 验签URL | `--gateway-url` | `GATEWAY_URL` | http://127.0.0.1:8443/whoami |
| 网关超时 | `--gateway-timeout` | — | 5 |
| 日志级别 | `--log-level` | — | info |
| 实例名 | `--instance` | — | dnfs2 |

优先级: CLI > 环境变量 > 默认值

## 构建

```bash
./_set.sh    # 编译
./_run.sh    # 运行
```

依赖: libhttp, libmsg, boost::json, OpenSSL, libcurl

## 安全修复（相比 Python dnfs）

| 编号 | 问题 | 修复方案 |
|------|------|---------|
| P0-4 | 父节点删除 TOCTOU + 未检查 success | 统一封装 `_call_db()` 检查 `success` 后再访问 `data` |
| P1-6 | 请求体无限制 | `server.setMaxBodySize(10MB)` |
| P1-7 | log_client 配置不一致 | 日志客户端复用主配置 |
| P1-8 | update_note 改 pid 未校验父节点 | pid≠0 时校验父节点存在 |
| P1-9 | db RPC 未启用启动等待 | `RpcClient(retry_on_refused=true)` |
| P1-11 | note_id 无强制类型转换 | 显式 `as_int64()` + 类型校验 |
| L-1 | update_note 允许创建循环 | `_is_descendant` 祖先走查：拒绝新父节点为自身或位于自身子树内（深度上限 64，防存量环死循环） |

## 已知限制（P2，设计决策不修复）

- L-2: delete_note TOCTOU 残余（需 db2 事务支持）
- L-4: 无速率限制（gateway/WAF 职责）
- L-5: title/content 无最大长度校验
- L-6: AI 审核不可用时阻断写入（fail-closed 设计决策）
