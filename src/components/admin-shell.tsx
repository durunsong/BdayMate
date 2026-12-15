'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Menu,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { Brand } from '@/components/app-shell';
import { Avatar, Button } from '@/components/ui';
import { authClient } from '@/lib/auth-client';
import { useProgressRouter as useRouter } from '@/lib/navigation';
import { useNavigation } from '@/stores/navigation';
import { ThemeToggle } from '@/components/theme-provider';
import { cn } from '@/lib/utils';
import './admin-shell.css';

const navigation = [
  { href: '/admin', label: '概览', icon: LayoutDashboard, exact: true },
  { href: '/admin/users', label: '用户管理', icon: Users },
  { href: '/admin/email', label: '邮件配置', icon: Mail },
  { href: '/admin/site', label: '站点设置', icon: SlidersHorizontal },
  { href: '/admin/queue', label: '邮件队列', icon: ListChecks },
  { href: '/admin/audit', label: '审计日志', icon: ScrollText },
];

function Navigation({
  onNavigate,
  path,
}: {
  onNavigate?: () => void;
  path: string;
}) {
  return (
    <>
      <Brand href="/admin" />
      <div className="sidebar-caption">管理后台 · 平台配置与运维</div>
      <nav className="main-navigation" aria-label="管理导航">
        {navigation.map((item) => {
          const active = item.exact
            ? path === item.href
            : path.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn('nav-link', active && 'active')}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {active && <span className="nav-dot" />}
            </Link>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        <Link href="/dashboard" className="nav-link" onClick={onNavigate}>
          <ArrowLeft size={19} />
          回到生日空间
        </Link>
        <Link href="/settings" className="nav-link" onClick={onNavigate}>
          <Settings size={19} />
          个人设置
        </Link>
        <span className="sidebar-footer">Never Miss a Special Day.</span>
      </div>
    </>
  );
}

export function AdminShell({
  actor,
  children,
}: {
  actor: { name: string; email: string; image: string | null };
  children: ReactNode;
}) {
  const { open, setOpen } = useNavigation();
  const [signingOut, setSigningOut] = useState(false);
  const path = usePathname();
  const router = useRouter();
  const current =
    navigation.find((n) =>
      n.exact ? path === n.href : path.startsWith(n.href),
    )?.label ?? '管理后台';
  async function signOut() {
    setSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        toast.error('退出失败，请重试');
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      toast.error('网络异常，请重试');
    } finally {
      setSigningOut(false);
    }
  }
  return (
    <div className="app-shell admin-shell">
      <a className="skip-link" href="#main-content">
        跳转到内容
      </a>
      <aside className="sidebar">
        <Navigation path={path} />
      </aside>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="mobile-sidebar">
            <Dialog.Title className="sr-only">管理导航</Dialog.Title>
            <Dialog.Description className="sr-only">
              访问管理后台的各个页面
            </Dialog.Description>
            <Dialog.Close
              className="mobile-nav-close button button-ghost button-icon"
              aria-label="关闭菜单"
            >
              <X size={20} />
            </Dialog.Close>
            <Navigation path={path} onNavigate={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="app-body">
        <header className="topbar">
          <div className="topbar-left">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="打开菜单"
              onClick={() => setOpen(true)}
            >
              <Menu size={22} />
            </Button>
            <span className="breadcrumb">
              管理后台 <ChevronRight size={14} />
              <strong>{current}</strong>
            </span>
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            <span className="header-divider" />
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <button className="user-trigger" aria-label="账户菜单">
                  <Avatar name={actor.name} src={actor.image} size="small" />
                  <span>{actor.name}</span>
                  <ChevronDown size={14} />
                </button>
              </Dropdown.Trigger>
              <Dropdown.Portal>
                <Dropdown.Content
                  className="dropdown-content user-dropdown"
                  align="end"
                  sideOffset={12}
                >
                  <div className="dropdown-heading user-menu-heading">
                    <strong>{actor.name}</strong>
                    <span>{actor.email}</span>
                  </div>
                  <Dropdown.Item asChild>
                    <Link href="/dashboard" className="dropdown-item">
                      <ArrowLeft size={16} />
                      回到生日空间
                    </Link>
                  </Dropdown.Item>
                  <Dropdown.Item
                    className="dropdown-item"
                    disabled={signingOut}
                    onSelect={() => void signOut()}
                  >
                    <LogOut size={16} />
                    {signingOut ? '正在退出…' : '退出登录'}
                  </Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Portal>
            </Dropdown.Root>
          </div>
        </header>
        <main id="main-content" className="main-content admin-main">
          {children}
        </main>
      </div>
    </div>
  );
}
