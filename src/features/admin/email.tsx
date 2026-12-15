'use client';
import { useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Plug,
  RotateCcw,
  Send,
} from 'lucide-react';
import type { SmtpView } from '@/services/admin';
import {
  Button,
  ConfirmDialog,
  Field,
  FormMessage,
  Input,
  Modal,
  PageHeading,
  Panel,
} from '@/components/ui';
import { useAction } from '@/features/use-action';
import { performAdminAction } from '@/app/admin/actions';
import { formatTime, SourceBadge } from './shared';

export function EmailSettingsPage({ data }: { data: SmtpView }) {
  const { run, pending } = useAction(performAdminAction);
  const [showPassword, setShowPassword] = useState(false);
  const [testing, setTesting] = useState<'connection' | 'mail' | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [resetOpen, setResetOpen] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run('saveSmtp', {
      host: String(form.get('host') ?? ''),
      port: String(form.get('port') ?? ''),
      secure: form.get('secure') === 'on',
      user: String(form.get('user') ?? ''),
      pass: String(form.get('pass') ?? ''),
      from: String(form.get('from') ?? ''),
      fromName: String(form.get('fromName') ?? ''),
    });
  }
  async function testConnection() {
    setTesting('connection');
    try {
      await run('testSmtpConnection', {});
    } finally {
      setTesting(null);
    }
  }
  async function sendTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTesting('mail');
    setTestMessage('');
    try {
      const result = await run('sendTestMail', { recipient: recipient.trim() });
      if (result.ok) {
        setTestOpen(false);
        setRecipient('');
      } else setTestMessage(result.message);
    } finally {
      setTesting(null);
    }
  }

  return (
    <>
      <PageHeading
        title="邮件服务配置"
        description="验证邮件、密码重置、生日提醒和祝福都经由这个通道发出。保存后立即生效，无需重新部署。"
      />
      <Panel>
        <div className="panel-heading">
          <div>
            <h2>当前生效的配置</h2>
            <p>
              {data.source === 'database'
                ? `来自管理后台${data.updatedAt ? `，最后修改于 ${formatTime(data.updatedAt)}` : ''}。`
                : data.source === 'environment'
                  ? '来自部署环境的环境变量；在下方保存后会改为使用数据库里的配置。'
                  : '尚未配置，所有邮件都不会发出。'}
            </p>
          </div>
          <SourceBadge source={data.source} />
        </div>
        <form onSubmit={save}>
          <section
            className="settings-section"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <div className="form-grid">
              <Field
                id="smtp-host"
                label="SMTP 主机 *"
                hint="例如 smtp.qq.com、smtp.gmail.com"
              >
                <Input
                  id="smtp-host"
                  name="host"
                  required
                  maxLength={253}
                  defaultValue={data.host}
                  placeholder="smtp.example.com"
                />
              </Field>
              <Field
                id="smtp-port"
                label="端口 *"
                hint="直接 TLS 常用 465；STARTTLS 常用 587"
              >
                <Input
                  id="smtp-port"
                  name="port"
                  type="number"
                  min={1}
                  max={65535}
                  required
                  defaultValue={data.port}
                />
              </Field>
              <Field id="smtp-secure" label="加密方式">
                <select
                  id="smtp-secure"
                  name="secure"
                  className="input select"
                  defaultValue={data.secure ? 'on' : 'off'}
                >
                  <option value="on">直接 TLS（连接即加密）</option>
                  <option value="off">STARTTLS（连接后升级）</option>
                </select>
              </Field>
              <Field
                id="smtp-user"
                label="账号"
                hint="外部服务商通常需要；本机测试服务可留空"
              >
                <Input
                  id="smtp-user"
                  name="user"
                  autoComplete="off"
                  maxLength={254}
                  defaultValue={data.user ?? ''}
                />
              </Field>
              <Field
                id="smtp-pass"
                label="密码"
                hint={
                  data.source === 'database'
                    ? data.hasPassword
                      ? '已保存密码。留空表示保留原密码；输入新值会覆盖。'
                      : '尚未保存密码。'
                    : data.hasPassword
                      ? '当前由环境变量提供。留空保存后需先填写密码才能切换到数据库配置。'
                      : '尚未提供密码。'
                }
              >
                <div className="password-input">
                  <Input
                    id="smtp-pass"
                    name="pass"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={512}
                    placeholder={
                      data.hasPassword ? '••••••••（留空保留）' : '输入密码'
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </Button>
                </div>
              </Field>
              <Field
                id="smtp-from"
                label="发件邮箱 *"
                hint="必须与服务商允许的发件地址一致"
              >
                <Input
                  id="smtp-from"
                  name="from"
                  type="email"
                  required
                  maxLength={254}
                  defaultValue={data.from}
                  placeholder="noreply@example.com"
                />
              </Field>
              <Field id="smtp-from-name" label="发件人名称 *">
                <Input
                  id="smtp-from-name"
                  name="fromName"
                  required
                  maxLength={80}
                  defaultValue={data.fromName}
                />
              </Field>
            </div>
            <div className="form-actions" style={{ flexWrap: 'wrap' }}>
              <Button type="submit" loading={pending && testing === null}>
                <KeyRound size={15} />
                保存并生效
              </Button>
              <Button
                type="button"
                variant="secondary"
                loading={testing === 'connection'}
                disabled={pending}
                onClick={() => void testConnection()}
              >
                <Plug size={15} />
                测试连接
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setTestMessage('');
                  setTestOpen(true);
                }}
              >
                <Send size={15} />
                发送测试邮件
              </Button>
              {data.source === 'database' && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setResetOpen(true)}
                >
                  <RotateCcw size={15} />
                  恢复为环境变量
                </Button>
              )}
            </div>
          </section>
        </form>
      </Panel>
      <Panel>
        <section className="settings-section">
          <h2>需要知道的事</h2>
          <div className="stack-sm small muted">
            <p>
              数据库里的配置优先于环境变量；没有保存过配置时才会使用环境变量。
            </p>
            <p>
              密码会加密保存，页面与审计日志都不会显示它。留空保存只保留原密码。
            </p>
            <p>
              对外发送强制 TLS
              并校验证书；只有本机（localhost、127.0.0.1）测试服务允许明文。
            </p>
            <p>测试邮件每个账号每分钟一封，结果会写入邮件记录。</p>
          </div>
        </section>
      </Panel>

      <Modal
        open={testOpen}
        onOpenChange={(open) => !open && setTestOpen(false)}
        title="发送测试邮件"
        description="用当前生效的配置向一个你可控的邮箱发送一封测试邮件，确认链路畅通。"
      >
        <form className="stack" onSubmit={sendTest}>
          <Field id="test-recipient" label="收件邮箱">
            <Input
              id="test-recipient"
              type="email"
              required
              maxLength={254}
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              placeholder="you@example.com"
            />
          </Field>
          <FormMessage message={testMessage} />
          <div className="form-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTestOpen(false)}
            >
              取消
            </Button>
            <Button type="submit" loading={testing === 'mail'}>
              <Mail size={15} />
              发送
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={(open) => !open && setResetOpen(false)}
        title="恢复为环境变量配置"
        description="会删除数据库里保存的邮件配置与密码，改用部署环境变量中的值。环境变量未配置时邮件将无法发送。"
        confirmLabel="删除并恢复"
        pending={pending}
        onConfirm={async () => {
          const result = await run('resetSmtp', {});
          if (result.ok) setResetOpen(false);
        }}
      />
    </>
  );
}
