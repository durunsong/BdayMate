'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import {
  Avatar,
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
import { relationships, type TagDTO, type Workspace } from '@/lib/types';
import { includesTokens } from '@/lib/search';
import { useAction } from '@/features/use-action';
const colors = [
  '#6366F1',
  '#8B5CF6',
  '#DB7093',
  '#D97745',
  '#C29A3A',
  '#42947B',
  '#468AB8',
  '#64748B',
];
export function Groups({
  workspace,
  initialQuery = '',
}: {
  workspace: Workspace;
  initialQuery?: string;
}) {
  const [editing, setEditing] = useState<TagDTO | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TagDTO | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [color, setColor] = useState(colors[0]);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState('created');
  const { run, pending } = useAction();
  const active = workspace.contacts.filter((c) => !c.archivedAt);
  const members = (tagId: string) =>
    active.filter((c) => c.tags.some((t) => t.id === tagId));
  const others = workspace.tags.filter((t) => t.id !== deleting?.id);
  const tags = workspace.tags
    .filter((t) => includesTokens(`${t.name} ${t.description ?? ''}`, query))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'zh-CN')
        : sort === 'count'
          ? b.count - a.count
          : 0,
    );
  function edit(tag: TagDTO | 'new') {
    setEditing(tag);
    setColor(tag === 'new' ? colors[0] : tag.color);
  }
  function remove(tag: TagDTO) {
    setDeleting(tag);
    setMoveTo('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = await run('saveTag', {
      id: editing && editing !== 'new' ? editing.id : undefined,
      name: data.get('name'),
      description: data.get('description') || undefined,
      color,
    });
    if (result.ok) setEditing(null);
  }
  return (
    <>
      <PageHeading
        title="让每一种关系，有自己的颜色"
        description="关系帮你整理生活，标签帮你记住那些特别的细节。"
      >
        <Button onClick={() => edit('new')}>
          <Plus size={16} />
          创建标签
        </Button>
      </PageHeading>
      <div className="panel-heading" style={{ paddingLeft: 0, paddingTop: 0 }}>
        <h2>关系分组</h2>
        <span className="small muted">点击查看这个分组的联系人</span>
      </div>
      <div className="relationship-grid">
        {Object.entries(relationships).map(([key, label]) => (
          <Link
            href={`/contacts?relationship=${key}`}
            className="relationship-card"
            key={key}
          >
            <strong>{label}</strong>
            <span>{active.filter((c) => c.relationship === key).length}</span>
          </Link>
        ))}
      </div>
      <div className="panel-heading" style={{ paddingLeft: 0 }}>
        <h2>我的标签</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <span className="small muted">{workspace.tags.length} 个标签</span>
          <div className="search-input" style={{ width: 190 }}>
            <Search size={17} />
            <Input
              aria-label="按关键词查找标签"
              placeholder="搜索标签…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            aria-label="标签排序方式"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            style={{ width: 124 }}
          >
            <option value="created">创建顺序</option>
            <option value="name">按名称</option>
            <option value="count">按联系人数</option>
          </Select>
        </div>
      </div>
      {tags.length ? (
        <div className="tag-grid">
          {tags.map((tag) => (
            <Panel className="tag-card" key={tag.id}>
              <div className="row-between">
                <h3>
                  <span
                    className="color-dot"
                    style={{ background: tag.color }}
                  />
                  {tag.name}
                </h3>
                <div className="row">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`编辑标签${tag.name}`}
                    onClick={() => edit(tag)}
                  >
                    <Pencil size={14} />
                    编辑
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`删除标签${tag.name}`}
                    onClick={() => remove(tag)}
                  >
                    <Trash2 size={14} />
                    删除
                  </Button>
                </div>
              </div>
              <p>{tag.description || '为这一份特别的联系，留一个标记。'}</p>
              <div className="tag-card-foot">
                <div className="tag-members" title={`${tag.count} 位联系人`}>
                  {members(tag.id)
                    .slice(0, 4)
                    .map((c) => (
                      <span key={c.id} title={c.name}>
                        <Avatar name={c.name} src={c.avatar} size="small" />
                      </span>
                    ))}
                  <span>{tag.count} 位联系人</span>
                </div>
                <Link className="text-link" href={`/contacts?tag=${tag.id}`}>
                  查看联系人 →
                </Link>
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <EmptyState
            icon={<Tags size={29} />}
            title={query ? '没有匹配的标签' : '给重要的人，一个特别的标记'}
            description={
              query
                ? '换一个关键词试试。'
                : '例如“需要准备礼物”“很久没联系”。一个联系人可以拥有多个标签。'
            }
            action={query ? '清除搜索' : '创建第一个标签'}
            onAction={() => (query ? setQuery('') : edit('new'))}
          />
        </Panel>
      )}
      <Modal
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === 'new' ? '创建一个新标签' : '编辑标签'}
        description="用颜色和一句描述，记住这份联系的独特之处。"
      >
        <form onSubmit={save} className="stack">
          <Field id="tag-name" label="标签名称 *">
            <Input
              id="tag-name"
              name="name"
              required
              maxLength={40}
              defaultValue={editing && editing !== 'new' ? editing.name : ''}
              placeholder="例如：需要准备礼物"
            />
          </Field>
          <div className="field">
            <label>标签颜色</label>
            <div className="color-picker">
              {colors.map((value) => (
                <button
                  type="button"
                  className={`color-choice ${color.toLowerCase() === value.toLowerCase() ? 'active' : ''}`}
                  style={{ background: value }}
                  key={value}
                  aria-label={`选择颜色 ${value}`}
                  aria-pressed={color.toLowerCase() === value.toLowerCase()}
                  onClick={() => setColor(value)}
                />
              ))}
            </div>
            <Input
              type="color"
              aria-label="自定义标签颜色"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              style={{ width: 75 }}
            />
          </div>
          <Field id="tag-description" label="标签描述">
            <Textarea
              id="tag-description"
              name="description"
              maxLength={300}
              defaultValue={
                editing && editing !== 'new' ? (editing.description ?? '') : ''
              }
              placeholder="这个标签，对你意味着什么？"
            />
          </Field>
          <div className="form-actions">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setEditing(null)}
            >
              取消
            </Button>
            <Button type="submit" loading={pending}>
              保存标签
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`删除“${deleting?.name}”？`}
        description={
          deleting?.count
            ? `${deleting.count} 位联系人带有这个标签。联系人本身会被保留，你可以把他们转移到另一个标签，或直接取消关联。`
            : '这会移除联系人与该标签的关联，联系人本身会被保留。'
        }
        pending={pending}
        onConfirm={async () => {
          if (
            deleting &&
            (
              await run('deleteTag', {
                id: deleting.id,
                moveTo: moveTo || undefined,
              })
            ).ok
          )
            setDeleting(null);
        }}
      >
        {deleting?.count ? (
          others.length ? (
            <Field id="tag-move" label="把这些联系人转移到">
              <Select
                id="tag-move"
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
              >
                <option value="">不转移，仅取消关联</option>
                {others.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="field-hint">
              这是你唯一的标签，删除后这些联系人将不再带有标签。
            </p>
          )
        ) : null}
      </ConfirmDialog>
    </>
  );
}
