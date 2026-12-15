'use client';
import { useState, type FormEvent } from 'react';
import {
  Search,
  ShieldCheck,
  ShieldOff,
  Ban,
  CircleCheck,
  LogOut,
} from 'lucide-react';
import type { AdminUserList } from '@/services/admin';
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeading,
  Panel,
} from '@/components/ui';
import { useAction } from '@/features/use-action';
import { useProgressRouter as useRouter } from '@/lib/navigation';
import { performAdminAction } from '@/app/admin/actions';
import { formatTime, pageHref, Pagination } from './shared';

type Row = AdminUserList['users'][number];
type Pending =
  | { kind: 'role'; user: Row }
  | { kind: 'revoke'; user: Row }
  | { kind: 'ban'; user: Row };

export function UsersPage({
  data,
  selfId,
}: {
  data: AdminUserList;
  selfId: string;
}) {
  const { run, pending } = useAction(performAdminAction);
  const router = useRouter();
  const [query, setQuery] = useState(data.q);
  const [pendingAction, setPendingAction] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('');
  const [modalError, setModalError] = useState('');

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(pageHref('/admin/users', { q: query.trim(), page: 1 }));
  }
  async function apply(input: Record<string, unknown>) {
    const result = await run(
      pendingAction!.kind === 'ban'
        ? 'banUser'
        : pendingAction!.kind === 'revoke'
          ? 'revokeSessions'
          : 'setRole',
      {
        userId: pendingAction!.user.id,
        ...input,
      },
    );
    if (result.ok) {
      setPendingAction(null);
      setReason('');
      setDays('');
      setModalError('');
    } else setModalError(result.message);
  }
  async function toggleBan(user: Row) {
    if (user.banned) {
      const result = await run('unbanUser', { userId: user.id });
      if (result.ok) setPendingAction(null);
      else setModalError(result.message);
      return;
    }
    await apply({ reason, ...(days ? { days: Number(days) } : {}) });
  }

  return (
    <>
      <PageHeading
        title="用户管理"
        description={`共 ${data.total} 个账号，${data.admins} 位管理员。角色、封禁与下线操作都会写入审计日志。`}
      />
      <Panel>
        <form
          className="toolbar"
          onSubmit={search}
          role="search"
          aria-label="搜索账号"
        >
          <div className="admin-search">
            <Input
              aria-label="按邮箱或昵称搜索"
              placeholder="输入邮箱或昵称"
              value={query}
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button type="submit" variant="secondary" size="sm">
              <Search size={15} />
              搜索
            </Button>
          </div>
        </form>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>账号</th>
                <th>角色</th>
                <th>状态</th>
                <th>注册时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((user) => {
                const self = user.id === selfId;
                return (
                  <tr key={user.id}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <Avatar
                          name={user.name}
                          src={user.image}
                          size="small"
                        />
                        <div>
                          <div className="admin-cell-main">{user.name}</div>
                          <div className="admin-cell-sub">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {user.role === 'admin' ? (
                        <Badge tone="primary">
                          <ShieldCheck size={12} /> 管理员
                        </Badge>
                      ) : (
                        <Badge>普通用户</Badge>
                      )}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {user.emailVerified ? (
                          <Badge tone="success">已验证</Badge>
                        ) : (
                          <Badge tone="warm">未验证</Badge>
                        )}
                        {user.banned && (
                          <Badge tone="danger">
                            <Ban size={12} /> 封禁
                            {user.banExpires
                              ? `至 ${formatTime(user.banExpires)}`
                              : ''}
                          </Badge>
                        )}
                      </div>
                      {user.banned && user.banReason && (
                        <div
                          className="admin-cell-sub"
                          style={{ marginTop: 4 }}
                        >
                          原因：{user.banReason}
                        </div>
                      )}
                    </td>
                    <td className="admin-cell-sub">
                      {formatTime(user.createdAt)}
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending || self}
                          title={self ? '不能修改自己的角色' : undefined}
                          onClick={() => {
                            setModalError('');
                            setPendingAction({ kind: 'role', user });
                          }}
                        >
                          {user.role === 'admin' ? (
                            <ShieldOff size={14} />
                          ) : (
                            <ShieldCheck size={14} />
                          )}
                          {user.role === 'admin' ? '撤销管理员' : '设为管理员'}
                        </Button>
                        {user.role !== 'admin' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={pending || self}
                            title={
                              self
                                ? '不能封禁自己'
                                : user.banned
                                  ? '解封'
                                  : '封禁'
                            }
                            onClick={() => {
                              setModalError('');
                              setReason('');
                              setDays('');
                              setPendingAction({ kind: 'ban', user });
                            }}
                          >
                            {user.banned ? (
                              <CircleCheck size={14} />
                            ) : (
                              <Ban size={14} />
                            )}
                            {user.banned ? '解封' : '封禁'}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending || self}
                          title={
                            self ? '请到个人设置管理自己的登录设备' : undefined
                          }
                          onClick={() => {
                            setModalError('');
                            setPendingAction({ kind: 'revoke', user });
                          }}
                        >
                          <LogOut size={14} />
                          强制下线
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.users.length === 0 && (
            <EmptyState
              icon={<Search size={26} />}
              title={data.q ? `没有找到与“${data.q}”匹配的账号` : '还没有账号'}
              description={
                data.q ? '换一个邮箱或昵称试试。' : '新用户注册后会出现在这里。'
              }
            />
          )}
        </div>
        {data.total > 0 && (
          <Pagination page={data.page} pages={data.pages} total={data.total} />
        )}
      </Panel>

      <ConfirmDialog
        open={pendingAction?.kind === 'role'}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title={
          pendingAction?.user.role === 'admin' ? '撤销管理员角色' : '任命管理员'
        }
        description={
          pendingAction?.user.role === 'admin'
            ? `撤销后 ${pendingAction.user.email} 将无法进入管理后台，但仍是普通用户。`
            : `${pendingAction?.user.email ?? ''} 将可以进入管理后台，管理用户、邮件配置与站点设置。`
        }
        confirmLabel={
          pendingAction?.user.role === 'admin' ? '撤销管理员' : '任命管理员'
        }
        pending={pending}
        onConfirm={() =>
          void apply({
            role: pendingAction?.user.role === 'admin' ? 'user' : 'admin',
          })
        }
      >
        {modalError && (
          <p className="danger-text" role="alert">
            {modalError}
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={pendingAction?.kind === 'revoke'}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title="强制全部设备下线"
        description={`${pendingAction?.user.email ?? ''} 的所有登录会话会立即失效，下次访问需要重新登录。账号与数据不受影响。`}
        confirmLabel="强制下线"
        pending={pending}
        onConfirm={() => void apply({})}
      >
        {modalError && (
          <p className="danger-text" role="alert">
            {modalError}
          </p>
        )}
      </ConfirmDialog>
      <Modal
        open={pendingAction?.kind === 'ban'}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title={`封禁 ${pendingAction?.user.email ?? ''}`}
        description="封禁后该账号立即下线且无法登录，直到解封或封禁到期。管理员需先撤销角色才能封禁。"
      >
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void toggleBan(pendingAction!.user);
          }}
        >
          <Field id="ban-reason" label="封禁原因" hint="可选，会记录在审计日志">
            <Input
              id="ban-reason"
              value={reason}
              maxLength={200}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Field id="ban-days" label="封禁天数" hint="可选，留空为永久封禁">
            <Input
              id="ban-days"
              type="number"
              min={1}
              max={3650}
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
          </Field>
          {modalError && (
            <p className="danger-text" role="alert">
              {modalError}
            </p>
          )}
          <div className="form-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPendingAction(null)}
            >
              取消
            </Button>
            <Button type="submit" variant="danger" loading={pending}>
              确认封禁
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
