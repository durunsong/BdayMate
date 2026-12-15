# Implementation plan

- [x] 固化 proposal、design、spec 与本清单。
- [x] Prisma：用户表新增角色与封禁字段，会话表新增插件要求的 `impersonatedBy`，新增平台配置表与审计表；增量迁移在一次性本地库上回放，并与 schema 比对无差异（未对线上库执行）。
- [x] 基础层（先写失败测试）：角色与跳转、密钥加密、平台配置读取与优先级、SMTP 配置构建与解析、队列重置资格。
- [x] 认证：接入 admin 插件（最小权限）、注册开关、`requireAdmin`、登录与认证页按角色跳转、首页与账户菜单入口、robots。
- [x] 管理端服务与 Server Action：用户、SMTP、站点、队列、调度、审计、概览，含最后一名管理员保护与审计写入。
- [x] 管理后台界面：布局、侧栏与六个页面。
- [x] 邮件服务异步解析配置、测试邮件收件人、Cron 状态记录。
- [x] 命令行 `admin:grant` / `admin:revoke`。
- [x] 文档：README、AGENTS.md、progress.md、.env.example。
- [x] 验证：lint、typecheck、format:check、test:unit、占位构建；集成与浏览器测试在一次性本地库上全部通过；编码检查。
