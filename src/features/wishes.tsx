'use client';
import { useState, type FormEvent } from 'react';
import { Check, Copy, Heart, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeading,
  Panel,
  Select,
  Textarea,
} from '@/components/ui';
import { relationships, type Workspace } from '@/lib/types';
import { defaultWishes, type Wish } from '@/lib/default-wishes';
import { includesTokens } from '@/lib/search';
import { useAction } from '@/features/use-action';
// Curated wishes are shared read-only templates; editing one saves a personal copy.
const curated = (wish: Wish) => wish.id.startsWith('default-');
export function Wishes({
  workspace,
  initialQuery = '',
}: {
  workspace: Workspace;
  initialQuery?: string;
}) {
  const [relationship, setRelationship] = useState('');
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState(initialQuery);
  const [editing, setEditing] = useState<Wish | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Wish | null>(null);
  const [recording, setRecording] = useState<Wish | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<{
    id: string;
    content: string;
  } | null>(null);
  const [count, setCount] = useState(0);
  const { run, pending } = useAction();
  const contactName = new Map(workspace.contacts.map((c) => [c.id, c.name]));
  const sentDate = new Intl.DateTimeFormat('zh-CN', {
    timeZone: workspace.timeZone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const hasActiveContact = workspace.contacts.some((c) => !c.archivedAt);
  const filtering = !!relationship || !!query;
  // Opening a curated wish saves a personal copy rather than editing the template.
  const basedOnCurated =
    editing !== null && editing !== 'new' && curated(editing);
  const list = (
    tab === 'custom'
      ? workspace.wishes
      : tab === 'default'
        ? defaultWishes
        : [...workspace.wishes, ...defaultWishes]
  )
    .filter((w) => !relationship || w.relationship === relationship)
    .filter((w) => includesTokens(`${w.title} ${w.content}`, query));
  function edit(wish: Wish | 'new') {
    setEditing(wish);
    setCount(wish === 'new' ? 0 : wish.content.length);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = await run('saveWish', {
      id:
        editing && editing !== 'new' && !curated(editing)
          ? editing.id
          : undefined,
      title: data.get('title'),
      content: data.get('content'),
      relationship: data.get('relationship'),
    });
    if (result.ok) setEditing(null);
  }
  async function copy(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      toast.success('祝福语已复制，把心意送给对方吧');
    } catch {
      toast.error('复制失败，请手动选择文字复制');
    }
  }
  return (
    <>
      <PageHeading
        title="有些心意，值得好好说"
        description="收藏一句恰到好处的祝福，在重要的日子送给重要的人。"
      >
        <Button onClick={() => edit('new')}>
          <Plus size={16} />
          写一段祝福
        </Button>
      </PageHeading>
      <div
        className="row-between"
        style={{ marginBottom: 24, flexWrap: 'wrap' }}
      >
        <div className="filter-status">
          {[
            ['all', '全部祝福'],
            ['custom', '我的收藏'],
            ['default', '精选祝福'],
          ].map(([value, label]) => (
            <button
              key={value}
              className={tab === value ? 'active' : ''}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row flex-wrap">
          <div className="search-input" style={{ width: 210 }}>
            <Search size={17} />
            <Input
              aria-label="按关键词查找祝福"
              placeholder="搜索标题或内容…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            aria-label="按关系筛选祝福"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            style={{ width: 155 }}
          >
            <option value="">所有关系</option>
            {Object.entries(relationships).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {list.length ? (
        <div className="wishes-grid">
          {list.map((wish) => (
            <Panel className="wish-card" key={wish.id}>
              <div className="wish-card-top">
                <h2>{wish.title}</h2>
                <Badge tone="primary">{relationships[wish.relationship]}</Badge>
              </div>
              <blockquote>{wish.content}</blockquote>
              <div className="wish-card-foot">
                <span className="small muted">
                  {curated(wish) ? 'BdayMate 精选' : '我的收藏'}
                </span>
                <div className="row">
                  {curated(wish) ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`基于${wish.title}创建我的版本`}
                      onClick={() => edit(wish)}
                    >
                      <Pencil size={14} />
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`编辑${wish.title}`}
                        onClick={() => edit(wish)}
                      >
                        <Pencil size={14} />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`删除${wish.title}`}
                        onClick={() => setDeleting(wish)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`记录已发送${wish.title}`}
                    onClick={() => setRecording(wish)}
                  >
                    <Check size={16} />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void copy(wish.content)}
                  >
                    <Copy size={14} />
                    复制
                  </Button>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <EmptyState
            icon={<Heart size={29} />}
            title={filtering ? '没有匹配的祝福' : '收好你的第一份祝福'}
            description={
              filtering
                ? '换一个关键词，或调整关系筛选试试。'
                : '写下真心话，或先去精选祝福里找一点灵感。'
            }
            action={filtering ? '清除筛选' : '写一段祝福'}
            onAction={() => {
              if (!filtering) return edit('new');
              setQuery('');
              setRelationship('');
            }}
          />
        </Panel>
      )}
      {workspace.wishRecords.length > 0 && (
        <Panel className="wishes-history">
          <div className="panel-heading">
            <h2>最近送出的祝福</h2>
            <span className="small muted">
              {workspace.wishRecords.length} 条记录
            </span>
          </div>
          {workspace.wishRecords.slice(0, 10).map((record) => (
            <div className="queue-item" key={record.id}>
              <div className="row-between">
                <p className="small muted">
                  送给 {contactName.get(record.contactId) ?? '已删除的联系人'} ·{' '}
                  {sentDate.format(new Date(record.sentAt))}
                </p>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="删除这条祝福记录"
                  onClick={() => setDeletingRecord(record)}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
              <p
                style={{
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.9,
                  marginTop: 9,
                }}
              >
                {record.content}
              </p>
            </div>
          ))}
          {workspace.wishRecords.length > 10 && (
            <p className="field-hint" style={{ padding: '0 24px 18px' }}>
              仅显示最近 10 条，完整记录可在联系人详情中查看。
            </p>
          )}
        </Panel>
      )}
      <Modal
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        title={
          editing === 'new'
            ? '写一段生日祝福'
            : basedOnCurated
              ? '基于精选祝福，写一个自己的版本'
              : '编辑祝福语'
        }
        description={
          basedOnCurated
            ? '精选祝福会原样保留；保存后会新增一条属于你的祝福语。'
            : '字数不必很多，真诚就很好。'
        }
      >
        <form onSubmit={save} className="stack">
          <Field id="wish-title" label="祝福标题 *">
            <Input
              id="wish-title"
              name="title"
              required
              maxLength={100}
              defaultValue={editing && editing !== 'new' ? editing.title : ''}
            />
          </Field>
          <Field id="wish-relationship" label="适合的关系">
            <Select
              id="wish-relationship"
              name="relationship"
              defaultValue={
                editing && editing !== 'new' ? editing.relationship : 'FRIEND'
              }
            >
              {Object.entries(relationships).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="wish-content"
            label="祝福内容 *"
            hint={`${count} / 3000 字`}
          >
            <Textarea
              id="wish-content"
              name="content"
              required
              maxLength={3000}
              rows={6}
              defaultValue={editing && editing !== 'new' ? editing.content : ''}
              onChange={(e) => setCount(e.target.value.length)}
            />
          </Field>
          <div className="form-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditing(null)}
            >
              取消
            </Button>
            <Button type="submit" loading={pending}>
              保存祝福语
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!recording}
        onOpenChange={(open) => !open && setRecording(null)}
        title="记录一份已送出的祝福"
        description="这里仅保存记录，不会向联系人发送消息或邮件。"
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            if (
              (
                await run('recordWish', {
                  contactId: data.get('contactId'),
                  content: data.get('content'),
                })
              ).ok
            )
              setRecording(null);
          }}
          className="stack"
        >
          <p className="small muted">来自「{recording?.title}」</p>
          <Field
            id="record-contact"
            label="送给哪位联系人"
            hint={hasActiveContact ? undefined : '请先添加一位联系人。'}
          >
            <Select
              id="record-contact"
              name="contactId"
              required
              defaultValue=""
            >
              <option value="" disabled>
                请选择联系人
              </option>
              {workspace.contacts
                .filter((c) => !c.archivedAt)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field
            id="record-content"
            label="祝福内容 *"
            hint="可以直接使用，也可以针对这位联系人修改后再记录。"
          >
            <Textarea
              id="record-content"
              name="content"
              required
              maxLength={3000}
              rows={5}
              defaultValue={recording?.content}
            />
          </Field>
          <div className="form-actions">
            <Button
              type="submit"
              disabled={!hasActiveContact}
              loading={pending}
            >
              保存发送记录
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="删除这段祝福语？"
        description="这条自定义祝福语将被永久删除。"
        pending={pending}
        onConfirm={async () => {
          if (deleting && (await run('deleteWish', { id: deleting.id })).ok)
            setDeleting(null);
        }}
      />
      <ConfirmDialog
        open={!!deletingRecord}
        onOpenChange={(open) => !open && setDeletingRecord(null)}
        title="删除这条祝福记录？"
        description="只删除这条送出记录，不会影响联系人和祝福语。"
        pending={pending}
        onConfirm={async () => {
          if (
            deletingRecord &&
            (await run('deleteWishRecord', { id: deletingRecord.id })).ok
          )
            setDeletingRecord(null);
        }}
      />
    </>
  );
}
