'use client';
import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import type { SiteSettings } from '@/lib/platform-settings';
import { Button, PageHeading, Panel } from '@/components/ui';
import { TimeZoneField } from '@/features/reminders';
import { useAction } from '@/features/use-action';
import { performAdminAction } from '@/app/admin/actions';

export function SiteSettingsPage({ site }: { site: SiteSettings }) {
  const { run, pending } = useAction(performAdminAction);
  const [allowRegistration, setAllowRegistration] = useState(
    site.allowRegistration,
  );
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run('saveSite', {
      allowRegistration,
      defaultTimeZone: String(form.get('timeZone') ?? ''),
    });
  }
  return (
    <>
      <PageHeading
        title="站点设置"
        description="这些设置作用于整个站点，对所有用户和新账户生效。"
      />
      <Panel>
        <form onSubmit={save}>
          <section className="settings-section">
            <h2>注册与默认值</h2>
            <div className="switch-row">
              <div>
                <h3>开放新用户注册</h3>
                <p>
                  {allowRegistration
                    ? '任何人都可以创建账户。'
                    : '注册接口会被拒绝，登录页和首页不再显示注册入口。'}
                </p>
              </div>
              <button
                type="button"
                className="switch"
                role="switch"
                aria-checked={allowRegistration}
                aria-label="开放新用户注册"
                onClick={() => setAllowRegistration((value) => !value)}
                disabled={pending}
              >
                <span />
              </button>
            </div>
            <div className="max-form">
              <TimeZoneField
                id="site-default-timezone"
                defaultValue={site.defaultTimeZone}
              />
              <p className="small muted" style={{ marginTop: -10 }}>
                新账户在保存自己的时区之前，生日日期与提醒时间按这个时区计算。
              </p>
            </div>
            <div className="form-actions">
              <Button type="submit" loading={pending}>
                <Save size={15} />
                保存站点设置
              </Button>
            </div>
          </section>
        </form>
      </Panel>
    </>
  );
}
